//! JoyHouse 产品清单与随安装包分发的 Workbench 资源。
//!
//! 产品清单把上游源码、可兼容的 DSH 运行时和 JoyHouse 插件版本分开记录。
//! 运行时只接受安装包内的清单与 tarball，不在用户机器上解析 npm `latest`。

use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::path::{Component, Path, PathBuf};
use tauri::{AppHandle, Manager};

use super::get_base_dir;

pub const MANAGED_PROFILE_ID: &str = "joyhouse";
pub const COMPATIBILITY_PROFILE_ID: &str = "web";

const PRODUCT_RESOURCE_DIR: &str = "joyhouse";
const PRODUCT_MANIFEST_FILE: &str = "product-manifest.json";

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductManifest {
    pub schema_version: u32,
    pub profile: ProductProfile,
    pub source: ProductSource,
    pub runtime: ProductRuntime,
    pub plugin: ProductPlugin,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductProfile {
    pub id: String,
    pub name: String,
    pub package: String,
    pub bundles: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductSource {
    pub repository: String,
    pub commit: String,
    pub version: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductRuntime {
    pub package: String,
    pub version: String,
    pub release: ProductRuntimeRelease,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductRuntimeRelease {
    pub repository: String,
    pub tag: String,
    pub commit: String,
    pub assets: HashMap<String, String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductPlugin {
    pub package: String,
    pub version: String,
    pub artifact: String,
    pub sha256: String,
}

fn product_dir_in(root: &Path) -> Option<PathBuf> {
    let flat = root.join(PRODUCT_RESOURCE_DIR);
    if flat.join(PRODUCT_MANIFEST_FILE).is_file() {
        return Some(flat);
    }
    let nested = root.join("resources").join(PRODUCT_RESOURCE_DIR);
    nested
        .join(PRODUCT_MANIFEST_FILE)
        .is_file()
        .then_some(nested)
}

fn source_product_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("resources")
        .join(PRODUCT_RESOURCE_DIR)
}

fn product_dir(app_handle: &AppHandle) -> Result<PathBuf, String> {
    if let Ok(resource_root) = app_handle.path().resource_dir() {
        if let Some(path) = product_dir_in(&resource_root) {
            return Ok(path);
        }
    }
    let source = source_product_dir();
    source
        .join(PRODUCT_MANIFEST_FILE)
        .is_file()
        .then_some(source)
        .ok_or_else(|| "PRODUCT_RESOURCES_MISSING: JoyHouse product manifest not found".to_string())
}

fn is_safe_artifact_name(name: &str) -> bool {
    let mut components = Path::new(name).components();
    matches!(components.next(), Some(Component::Normal(_))) && components.next().is_none()
}

fn sha256(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

fn validate_manifest(manifest: &ProductManifest) -> Result<(), String> {
    if manifest.schema_version != 1 {
        return Err(format!(
            "PRODUCT_MANIFEST_SCHEMA: unsupported schema {}",
            manifest.schema_version
        ));
    }
    if manifest.profile.id != MANAGED_PROFILE_ID
        || manifest.profile.name.trim().is_empty()
        || manifest.profile.package != format!("dsh-profile-{MANAGED_PROFILE_ID}")
    {
        return Err("PRODUCT_MANIFEST_PROFILE: invalid managed profile identity".to_string());
    }
    if manifest.source.repository.trim().is_empty()
        || manifest.source.commit.len() != 40
        || !manifest
            .source
            .commit
            .bytes()
            .all(|b| b.is_ascii_hexdigit())
        || manifest.source.version != manifest.runtime.version
    {
        return Err("PRODUCT_MANIFEST_SOURCE: invalid or incompatible source pin".to_string());
    }
    if manifest.runtime.package != "@deepseek-ai/dsh" || manifest.runtime.version.trim().is_empty()
    {
        return Err("PRODUCT_MANIFEST_RUNTIME: invalid DSH runtime pin".to_string());
    }
    let release_version = manifest
        .runtime
        .release
        .tag
        .strip_prefix("dsh-")
        .and_then(|value| value.rsplit_once('-').map(|pair| pair.0));
    if manifest.runtime.release.repository
        != "https://github.com/dsh-tauri-desk/deepseek-harness-pkg"
        || release_version != Some(manifest.runtime.version.as_str())
        || manifest.runtime.release.commit.len() != 40
        || !manifest
            .runtime
            .release
            .commit
            .bytes()
            .all(|b| b.is_ascii_hexdigit())
        || manifest.runtime.release.assets.values().any(|digest| {
            digest.len() != 71
                || !digest.starts_with("sha256:")
                || !digest[7..].bytes().all(|b| b.is_ascii_hexdigit())
        })
    {
        return Err("PRODUCT_MANIFEST_RELEASE: invalid runtime release pin".to_string());
    }
    if manifest.plugin.package != "@joyhouse/dsh-workbench"
        || manifest.plugin.version.trim().is_empty()
        || !is_safe_artifact_name(&manifest.plugin.artifact)
        || manifest.plugin.sha256.len() != 64
        || !manifest
            .plugin
            .sha256
            .bytes()
            .all(|b| b.is_ascii_hexdigit())
        || !manifest
            .profile
            .bundles
            .iter()
            .any(|bundle| bundle == &manifest.plugin.package)
    {
        return Err("PRODUCT_MANIFEST_PLUGIN: invalid JoyHouse plugin pin".to_string());
    }
    Ok(())
}

#[derive(Debug, Clone)]
pub struct ProductRuntimeAsset {
    pub name: String,
    pub digest: String,
}

pub fn product_runtime_asset(manifest: &ProductManifest) -> Result<ProductRuntimeAsset, String> {
    let name = match (std::env::consts::OS, std::env::consts::ARCH) {
        ("windows", _) => "deepseek-harness-pkg-windows.zip",
        ("macos", "aarch64") => "deepseek-harness-pkg-macos-arm64.zip",
        ("macos", "x86_64") => "deepseek-harness-pkg-macos-x64.zip",
        ("linux", _) => "deepseek-harness-pkg-linux.zip",
        (os, arch) => {
            return Err(format!(
                "PRODUCT_RUNTIME_PLATFORM: unsupported platform {os} {arch}"
            ))
        }
    };
    let digest = manifest
        .runtime
        .release
        .assets
        .get(name)
        .cloned()
        .ok_or_else(|| format!("PRODUCT_RUNTIME_ASSET: no digest for {name}"))?;
    Ok(ProductRuntimeAsset {
        name: name.to_string(),
        digest,
    })
}

fn load_manifest_from_dir(dir: &Path) -> Result<ProductManifest, String> {
    let path = dir.join(PRODUCT_MANIFEST_FILE);
    let raw = fs::read_to_string(&path)
        .map_err(|e| format!("PRODUCT_MANIFEST_READ: {}: {e}", path.display()))?;
    let manifest: ProductManifest = serde_json::from_str(&raw)
        .map_err(|e| format!("PRODUCT_MANIFEST_PARSE: {}: {e}", path.display()))?;
    validate_manifest(&manifest)?;
    Ok(manifest)
}

pub fn product_manifest(app_handle: &AppHandle) -> Result<ProductManifest, String> {
    load_manifest_from_dir(&product_dir(app_handle)?)
}

/// 校验安装包资源并把 tarball 暂存到稳定的应用数据目录。
///
/// profile 的 `file:` 依赖会持久化该路径，因此不能直接引用可能随应用升级改变的
/// `.app`/安装目录。相同摘要的文件保持不动，摘要不符时才精确替换该版本资源。
pub fn stage_product_plugin(app_handle: &AppHandle) -> Result<PathBuf, String> {
    let resource_dir = product_dir(app_handle)?;
    let manifest = load_manifest_from_dir(&resource_dir)?;
    let source = resource_dir.join(&manifest.plugin.artifact);
    let bytes =
        fs::read(&source).map_err(|e| format!("PRODUCT_PLUGIN_READ: {}: {e}", source.display()))?;
    let actual = sha256(&bytes);
    if actual != manifest.plugin.sha256 {
        return Err(format!(
            "PRODUCT_PLUGIN_INTEGRITY: expected {}, got {actual}",
            manifest.plugin.sha256
        ));
    }

    let destination_dir = get_base_dir(app_handle)
        .join("dependencies")
        .join("joyhouse");
    fs::create_dir_all(&destination_dir).map_err(|e| format!("PRODUCT_PLUGIN_MKDIR: {e}"))?;
    let destination = destination_dir.join(&manifest.plugin.artifact);
    if fs::read(&destination)
        .ok()
        .is_some_and(|existing| sha256(&existing) == manifest.plugin.sha256)
    {
        return Ok(destination);
    }

    let temporary = destination_dir.join(format!(
        ".{}.{}.tmp",
        manifest.plugin.artifact,
        std::process::id()
    ));
    fs::write(&temporary, bytes).map_err(|e| format!("PRODUCT_PLUGIN_STAGE: {e}"))?;
    if destination.exists() {
        fs::remove_file(&destination).map_err(|e| format!("PRODUCT_PLUGIN_REPLACE: {e}"))?;
    }
    fs::rename(&temporary, &destination).map_err(|e| format!("PRODUCT_PLUGIN_COMMIT: {e}"))?;
    Ok(destination)
}

pub fn validate_runtime_version(
    manifest: &ProductManifest,
    installed: Option<&str>,
) -> Result<(), String> {
    match installed {
        Some(version) if version == manifest.runtime.version => Ok(()),
        Some(version) => Err(format!(
            "PRODUCT_RUNTIME_MISMATCH: JoyHouse requires {}, installed {version}",
            manifest.runtime.version
        )),
        None => Err("PRODUCT_RUNTIME_UNKNOWN: installed DSH version is unavailable".to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bundled_product_manifest_and_digest_match() {
        let dir = source_product_dir();
        let manifest = load_manifest_from_dir(&dir).expect("valid product manifest");
        let artifact = fs::read(dir.join(&manifest.plugin.artifact)).expect("product tarball");
        assert_eq!(sha256(&artifact), manifest.plugin.sha256);
        assert_eq!(manifest.profile.id, MANAGED_PROFILE_ID);
        assert_eq!(manifest.runtime.version, "0.1.1-rc.2");
    }

    #[test]
    fn runtime_version_must_match_exactly() {
        let manifest = load_manifest_from_dir(&source_product_dir()).unwrap();
        assert!(validate_runtime_version(&manifest, Some("0.1.1-rc.2")).is_ok());
        assert!(validate_runtime_version(&manifest, Some("0.1.1-rc.3")).is_err());
        assert!(validate_runtime_version(&manifest, None).is_err());
    }

    #[test]
    fn artifact_name_rejects_path_traversal() {
        assert!(is_safe_artifact_name("workbench.tgz"));
        assert!(!is_safe_artifact_name("../workbench.tgz"));
        assert!(!is_safe_artifact_name("nested/workbench.tgz"));
        assert!(!is_safe_artifact_name("/tmp/workbench.tgz"));
    }
}
