//! Private continuity state lives beside the native credential and is scoped to its device id.
//! Only fixed cloud routes accept the bearer. Neither it nor worker leases enter the webview.
use super::{clear, open, read, request, save, storage, valid, GATE};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
};
use tauri::{AppHandle, Emitter};
use time::{format_description::well_known::Rfc3339, OffsetDateTime};

const ROOT: &str = "/api/desktop/personal";
const OFFLINE: i64 = 900;
const BAD: &str = "PERSONAL_RESPONSE";
const STALE: &str = "PERSONAL_CONFLICT";
const DENIED: &str = "PERSONAL_REVOKED";
const STORAGE: &str = "JOYHOUSE_ACCOUNT_STORAGE";

#[derive(Deserialize)]
#[serde(
    tag = "action",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
pub enum Operation {
    List,
    Manage,
    Open {
        owner: String,
        grant_id: String,
    },
    Website {
        owner: String,
        grant_id: String,
    },
    Save {
        owner: String,
        grant_id: String,
        revision: String,
        text: String,
        operation_id: String,
    },
    Submit {
        owner: String,
        grant_id: String,
    },
    Claim {
        owner: String,
        operation_id: String,
    },
    Heartbeat {
        owner: String,
        job_id: String,
    },
    Result {
        owner: String,
        job_id: String,
        text: String,
    },
}

impl Operation {
    fn owner(&self) -> Option<&str> {
        match self {
            Self::List | Self::Manage => None,
            Self::Open { owner, .. }
            | Self::Website { owner, .. }
            | Self::Save { owner, .. }
            | Self::Submit { owner, .. }
            | Self::Claim { owner, .. }
            | Self::Heartbeat { owner, .. }
            | Self::Result { owner, .. } => Some(owner),
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Grant {
    id: String,
    kind: String,
    object_id: String,
    practice_id: String,
    title: String,
    expires_at: String,
    #[serde(default)]
    stale: bool,
}

#[derive(Clone, Serialize, Deserialize)]
struct Source {
    id: String,
    digest: String,
    label: String,
    text: String,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Draft {
    revision: String,
    text: String,
    operation_id: String,
    sent: bool,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Snapshot {
    grant: Grant,
    sources: Vec<Source>,
    revision: String,
    cache_until: String,
    #[serde(default)]
    fetched: i64,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Job {
    id: String,
    grant_id: String,
    kind: String,
    lease_id: String,
    lease_until: String,
    expires_at: String,
}
#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct Cache {
    owner: String,
    #[serde(default)]
    last_opened: Option<String>,
    snapshots: BTreeMap<String, Snapshot>,
    drafts: BTreeMap<String, Draft>,
    claim: Option<String>,
    job: Option<Job>,
    pending_result: Option<String>,
}

fn now() -> i64 {
    OffsetDateTime::now_utc().unix_timestamp()
}
fn seconds(iso: &str) -> Result<i64, String> {
    OffsetDateTime::parse(iso, &Rfc3339)
        .map(|x| x.unix_timestamp())
        .map_err(|_| BAD.into())
}
fn uuid(id: &str) -> bool {
    id.len() == 36
        && id.bytes().enumerate().all(|(i, c)| {
            if [8, 13, 18, 23].contains(&i) {
                c == b'-'
            } else {
                c.is_ascii_hexdigit()
            }
        })
}
fn valid_text(text: &str) -> bool {
    !text.trim().is_empty()
        && text.encode_utf16().count() <= 300
        && !text
            .chars()
            .any(|ch| ch.is_control() && !matches!(ch, '\n' | '\r' | '\t'))
}
impl Grant {
    fn check(&self) -> Result<(), String> {
        if !uuid(&self.id)
            || !uuid(&self.object_id)
            || !uuid(&self.practice_id)
            || !matches!(self.kind.as_str(), "project" | "practice")
        {
            return Err(BAD.into());
        }
        seconds(&self.expires_at)?;
        Ok(())
    }
}
impl Snapshot {
    fn usable(&self, t: i64) -> bool {
        self.fetched > 0
            && self.fetched <= t
            && t < self.fetched + OFFLINE
            && seconds(&self.cache_until).is_ok_and(|n| n > t)
            && seconds(&self.grant.expires_at).is_ok_and(|n| n > t)
    }
}
fn cache_path(credential: &Path) -> PathBuf {
    credential.with_file_name("personal-continuity-v1.json")
}
pub(super) fn forget(app: &AppHandle, credential: &Path) -> Result<(), String> {
    clear(&cache_path(credential))?;
    let _ = app.emit("joyhouse-continuity-reset", ());
    Ok(())
}
fn load(path: &Path, owner: &str) -> Result<Cache, String> {
    if fs::symlink_metadata(path).is_ok_and(|m| !m.is_file() || m.len() > 16 * 1024 * 1024) {
        return Err(STORAGE.into());
    }
    match fs::read(path) {
        Ok(bytes) => {
            let old: Cache = serde_json::from_slice(&bytes).map_err(|_| STORAGE)?;
            if old.owner == owner {
                return Ok(old);
            }
            clear(path)?;
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(_) => return Err(STORAGE.into()),
    }
    Ok(Cache {
        owner: owner.to_string(),
        ..Cache::default()
    })
}
impl Cache {
    fn clear_job(&mut self) {
        self.claim = None;
        self.job = None;
        self.pending_result = None;
    }
    fn reject_job(&mut self, error: &str) {
        if error == DENIED {
            if let Some(grant) = self.job.as_ref().map(|j| j.grant_id.clone()) {
                self.remove_grant(&grant);
            }
        } else if error == STALE {
            self.clear_job();
        }
    }
    fn remove_grant(&mut self, id: &str) {
        if self.last_opened.as_deref() == Some(id) {
            self.last_opened = None;
        }
        self.snapshots.remove(id);
        self.drafts.remove(id);
        if self.job.as_ref().is_some_and(|j| j.grant_id == id) {
            self.clear_job()
        }
    }
    fn prune(&mut self, t: i64) {
        self.snapshots.retain(|_, s| s.usable(t));
        if self
            .job
            .as_ref()
            .is_some_and(|j| seconds(&j.expires_at).unwrap_or(0) <= t)
        {
            self.clear_job()
        }
    }
    fn ui_job(&self) -> Value {
        self.job.as_ref().map_or(Value::Null,|j|json!({
        "id":j.id,"grantId":j.grant_id,"expiresAt":j.expires_at,"leaseUntil":j.lease_until,"pendingResult":self.pending_result
    }))
    }
    fn list_deadline(&self, grants: &[Grant]) -> i64 {
        grants
            .iter()
            .filter_map(|g| seconds(&g.expires_at).ok())
            .fold(now() + OFFLINE, i64::min)
            * 1000
    }
    fn opened(&self, id: &str, offline: bool) -> Result<Value, String> {
        let s = self
            .snapshots
            .get(id)
            .filter(|s| s.usable(now()))
            .ok_or("PERSONAL_OFFLINE_EXPIRED")?;
        let limit = (s.fetched + OFFLINE)
            .min(seconds(&s.cache_until)?)
            .min(seconds(&s.grant.expires_at)?);
        let cutoff = OffsetDateTime::from_unix_timestamp(limit)
            .map_err(|_| BAD)?
            .format(&Rfc3339)
            .map_err(|_| BAD)?;
        Ok(
            json!({"owner":self.owner,"grant":s.grant,"sources":s.sources,"revision":s.revision,"cacheUntil":cutoff,
            "offline":offline,"draft":self.drafts.get(id)}),
        )
    }
}

fn decode<T: serde::de::DeserializeOwned>(v: Value) -> Result<T, String> {
    serde_json::from_value(v).map_err(|_| BAD.into())
}
fn checked_grant(id: &str) -> Result<String, String> {
    if !uuid(id) {
        return Err(BAD.into());
    }
    Ok(format!("{ROOT}/grants/{id}"))
}
fn handled<T>(v: Result<T, String>, cache: &mut Cache, path: &Path, id: &str) -> Result<T, String> {
    if matches!(&v,Err(e) if e==STALE) {
        cache.snapshots.remove(id);
    }
    if matches!(&v,Err(e) if e==DENIED) {
        cache.remove_grant(id);
        save(path, cache)?;
    }
    v
}

pub async fn call(app: &AppHandle, op: Operation) -> Result<Value, String> {
    if crate::config::ENTERPRISE {
        return Err(DENIED.into());
    }
    let _account = GATE
        .get_or_init(|| tokio::sync::Mutex::new(None))
        .lock()
        .await;
    if matches!(op, Operation::Manage) {
        open(app, "/life-os/practices")?;
        return Ok(Value::Null);
    }
    let credential_path = storage(app)?;
    let c = read(&credential_path)?
        .filter(valid)
        .ok_or("JOYHOUSE_ACCOUNT_EXPIRED")?;
    if op.owner().is_some_and(|owner| owner != c.id) {
        return Err(DENIED.into());
    }
    let path = cache_path(&credential_path);
    let mut cache = load(&path, &c.id)?;
    cache.prune(now());
    let result = execute(app, &path, &c.token, &mut cache, op).await;
    if matches!(&result,Err(e) if e=="JOYHOUSE_ACCOUNT_EXPIRED") {
        forget(app, &credential_path)?;
    } else {
        save(&path, &cache)?;
    }
    result
}

async fn execute(
    app: &AppHandle,
    path: &Path,
    token: &str,
    cache: &mut Cache,
    op: Operation,
) -> Result<Value, String> {
    match op {
        Operation::Manage => unreachable!(),
        Operation::List => match request(&format!("{ROOT}/grants"), Some(token), None).await {
            Ok(value) => {
                if value["version"] != 1 {
                    return Err(BAD.into());
                }
                let grants: Vec<Grant> = decode(value["grants"].clone())?;
                for grant in &grants {
                    grant.check()?
                }
                let active: std::collections::HashSet<_> =
                    grants.iter().map(|g| g.id.as_str()).collect();
                let mut recoveries = Vec::new();
                for grant in grants.iter().filter(|g| g.stale) {
                    cache.snapshots.remove(&grant.id);
                    if cache.job.as_ref().is_some_and(|j| j.grant_id == grant.id) {
                        cache.clear_job();
                    }
                    if let Some(draft) = cache.drafts.get(&grant.id) {
                        recoveries.push(json!({"grantId":grant.id,"practiceId":grant.practice_id,"text":draft.text}));
                    }
                }
                cache.snapshots.retain(|id, _| active.contains(id.as_str()));
                cache.drafts.retain(|id, _| active.contains(id.as_str()));
                if cache
                    .job
                    .as_ref()
                    .is_some_and(|j| !active.contains(j.grant_id.as_str()))
                {
                    cache.clear_job()
                }
                Ok(
                    json!({"owner":cache.owner,"grants":grants,"offline":false,"job":cache.ui_job(),"recoveries":recoveries,"lastGrant":cache.last_opened,"displayUntil":cache.list_deadline(&grants)}),
                )
            }
            Err(e) if e == "JOYHOUSE_ACCOUNT_NETWORK" => Ok(
                json!({"owner":cache.owner,"offline":true,"recoveries":[],"lastGrant":cache.last_opened,
                    "displayUntil": cache.snapshots.values().map(|s|(s.fetched+OFFLINE).min(seconds(&s.grant.expires_at).unwrap_or(0)).min(seconds(&s.cache_until).unwrap_or(0))).min().unwrap_or(now()+OFFLINE)*1000,
                    "grants":cache.snapshots.values().map(|s|&s.grant).collect::<Vec<_>>(),"job":null}),
            ),
            Err(e) => {
                if e == DENIED {
                    *cache = Cache {
                        owner: cache.owner.clone(),
                        ..Cache::default()
                    };
                }
                Err(e)
            }
        },
        Operation::Open { grant_id, .. } => {
            let url = checked_grant(&grant_id)?;
            match handled(
                request(&url, Some(token), None).await,
                cache,
                path,
                &grant_id,
            ) {
                Ok(value) => {
                    if value["version"] != 1 {
                        return Err(BAD.into());
                    }
                    let mut s: Snapshot = decode(value)?;
                    s.grant.check()?;
                    if s.grant.id != grant_id || s.grant.stale || s.revision.is_empty() {
                        return Err(BAD.into());
                    }
                    s.fetched = now();
                    if !s.usable(s.fetched) {
                        cache.remove_grant(&grant_id);
                        return Err(DENIED.into());
                    }
                    if cache.snapshots.len() >= 24 && !cache.snapshots.contains_key(&grant_id) {
                        if let Some(old) = cache
                            .snapshots
                            .iter()
                            .min_by_key(|(_, v)| v.fetched)
                            .map(|(k, _)| k.clone())
                        {
                            cache.snapshots.remove(&old);
                        }
                    }
                    cache.last_opened = Some(grant_id.clone());
                    cache.snapshots.insert(grant_id.clone(), s);
                    cache.opened(&grant_id, false)
                }
                Err(e) if e == "JOYHOUSE_ACCOUNT_NETWORK" => cache.opened(&grant_id, true),
                Err(e) => Err(e),
            }
        }
        Operation::Website { grant_id, .. } => {
            let s = cache.snapshots.get(&grant_id).ok_or(DENIED)?;
            s.grant.check()?;
            open(
                app,
                &format!("/life-os/{}s/{}", s.grant.kind, s.grant.object_id),
            )?;
            Ok(Value::Null)
        }
        Operation::Save {
            grant_id,
            revision,
            text,
            operation_id,
            ..
        } => {
            let s = cache
                .snapshots
                .get(&grant_id)
                .ok_or("PERSONAL_OFFLINE_EXPIRED")?;
            if revision != s.revision {
                return Err(STALE.into());
            }
            if !uuid(&operation_id) || !valid_text(&text) {
                return Err("PERSONAL_TEXT".into());
            }
            let old = cache.drafts.get(&grant_id);
            if old.is_some_and(|d| d.sent && (d.revision != revision || d.text != text)) {
                return Err("PERSONAL_PENDING".into());
            }
            if old.is_none_or(|d| d.text != text || d.revision != revision) {
                cache.drafts.insert(
                    grant_id.clone(),
                    Draft {
                        revision,
                        text,
                        operation_id,
                        sent: false,
                    },
                );
            }
            Ok(json!({"draft":cache.drafts.get(&grant_id)}))
        }
        Operation::Submit { grant_id, .. } => {
            let url = checked_grant(&grant_id)?;
            let d = cache.drafts.get_mut(&grant_id).ok_or("PERSONAL_NO_DRAFT")?;
            d.sent = true;
            let body = json!({"operationId":d.operation_id,"revision":d.revision,"text":d.text,"confirmed":true});
            save(path, cache)?;
            let result = handled(
                request(&format!("{url}/preparations"), Some(token), Some(body)).await,
                cache,
                path,
                &grant_id,
            );
            match result {
                Ok(v) => {
                    if !v["receipt"]["recordId"].as_str().is_some_and(uuid) {
                        return Err(BAD.into());
                    }
                    cache.drafts.remove(&grant_id);
                    Ok(json!({"receipt":v["receipt"]}))
                }
                Err(e) => {
                    if e == STALE || e == "PERSONAL_TEXT" {
                        if let Some(d) = cache.drafts.get_mut(&grant_id) {
                            d.sent = false;
                        }
                    }
                    Err(e)
                }
            }
        }
        Operation::Claim { operation_id, .. } => {
            if !uuid(&operation_id) {
                return Err(BAD.into());
            }
            if cache.job.as_ref().is_some_and(|j| {
                seconds(&j.lease_until).unwrap_or(0) > now() || cache.pending_result.is_some()
            }) {
                return Ok(json!({"job":cache.ui_job()}));
            }
            if cache.job.is_some() {
                cache.clear_job()
            }
            let operation = cache.claim.get_or_insert(operation_id).clone();
            save(path, cache)?;
            let reply = request(
                &format!("{ROOT}/jobs/claim"),
                Some(token),
                Some(json!({"operationId":operation})),
            )
            .await;
            if matches!(&reply,Err(s) if s==STALE || s==DENIED) {
                cache.clear_job()
            }
            let value = reply?;
            if value["version"] != 1 {
                return Err(BAD.into());
            }
            let job: Option<Job> = decode(value["job"].clone())?;
            if let Some(j) = &job {
                if !uuid(&j.id)
                    || !uuid(&j.grant_id)
                    || !uuid(&j.lease_id)
                    || j.kind != "prepare-note"
                    || seconds(&j.lease_until)? <= now()
                {
                    cache.clear_job();
                    return Err(STALE.into());
                }
            } else {
                cache.claim = None;
            }
            cache.job = job;
            Ok(json!({"job":cache.ui_job()}))
        }
        Operation::Heartbeat { job_id, .. } => {
            let j = cache.job.as_mut().filter(|j| j.id == job_id).ok_or(STALE)?;
            let reply = request(
                &format!("{ROOT}/jobs/{job_id}/heartbeat"),
                Some(token),
                Some(json!({"leaseId":j.lease_id})),
            )
            .await;
            match reply {
                Ok(v) => {
                    j.lease_until = v["leaseUntil"].as_str().ok_or(BAD)?.to_string();
                    seconds(&j.lease_until)?;
                    Ok(json!({"job":cache.ui_job()}))
                }
                Err(e) => {
                    cache.reject_job(&e);
                    Err(e)
                }
            }
        }
        Operation::Result { job_id, text, .. } => {
            if !valid_text(&text) {
                return Err("PERSONAL_TEXT".into());
            }
            let j = cache.job.as_ref().filter(|j| j.id == job_id).ok_or(STALE)?;
            if cache
                .pending_result
                .as_ref()
                .is_some_and(|old| old != &text)
            {
                return Err("PERSONAL_PENDING".into());
            }
            let body = json!({"leaseId":j.lease_id,"text":text});
            cache.pending_result = Some(text);
            save(path, cache)?;
            let reply = request(
                &format!("{ROOT}/jobs/{job_id}/result"),
                Some(token),
                Some(body),
            )
            .await;
            match reply {
                Ok(v) => {
                    if v["id"] != job_id || v["status"] != "ready" {
                        return Err(BAD.into());
                    }
                    cache.clear_job();
                    Ok(json!({"ready":true}))
                }
                Err(e) => {
                    cache.reject_job(&e);
                    if e == "PERSONAL_TEXT" {
                        cache.pending_result = None;
                    }
                    Err(e)
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn grant_cache_denies_expiry_clock_rollback_and_offline_overrun() {
        let mut s:Snapshot=decode(json!({"grant":{"id":"a","objectId":"b","practiceId":"c","title":"title","kind":"practice","expiresAt":"2030-01-01T01:00:00Z"},"sources":[],"revision":"r","cacheUntil":"2030-01-01T00:15:00Z"})).unwrap();
        s.fetched = seconds("2030-01-01T00:00:00Z").unwrap();
        assert!(!s.usable(s.fetched - 1));
        assert!(s.usable(s.fetched + 899));
        assert!(!s.usable(s.fetched + 900));
        s.grant.expires_at = "2030-01-01T00:00:10Z".into();
        assert!(!s.usable(s.fetched + 10));
    }
    #[test]
    fn cloud_text_is_bounded_by_utf16_units() {
        assert!(valid_text(&"甲".repeat(300)));
        assert!(!valid_text(&"😀".repeat(151)));
        assert!(!valid_text("  "));
        assert!(!valid_text("hello\0"));
    }
    #[test]
    fn job_public_state_excludes_lease_and_other_device_state_is_purged() {
        let mut cache = Cache {
            owner: "test-device".into(),
            ..Cache::default()
        };
        cache.job = Some(Job {
            id: "job".into(),
            grant_id: "grant".into(),
            kind: "prepare-note".into(),
            lease_id: "private-lease".into(),
            lease_until: "later".into(),
            expires_at: "end".into(),
        });
        assert!(!cache.ui_job().to_string().contains("private-lease"));
        let path = std::env::temp_dir().join(format!(
            "jh-continuity-test-{}-{}",
            std::process::id(),
            OffsetDateTime::now_utc().unix_timestamp_nanos()
        ));
        save(&path, &cache).unwrap();
        let other = load(&path, "new-device").unwrap();
        assert!(other.job.is_none());
        assert!(!path.exists());
    }
}
