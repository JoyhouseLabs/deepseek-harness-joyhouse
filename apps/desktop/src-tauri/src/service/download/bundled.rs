//! 读取并校验安装包内的运行时资源。

use crate::config;
use serde_json::Value;
use std::path::Path;
use tauri::AppHandle;

const ASSETS: &str = include_str!("../../../runtime-assets.json");

fn bundled_pin(key: &str, target: &str) -> Result<(String, String), String> {
    let pins: Value = serde_json::from_str(ASSETS)
        .map_err(|e| format!("BUNDLED_RUNTIME_PIN: {e}"))?;
    let pin = if key == "node" {
        &pins["node"]["assets"][target]
    } else {
        &pins[key]
    };
    let name = pin["name"].as_str();
    let digest = pin["sha256"].as_str();
    match (name, digest) {
        (Some(name), Some(digest)) => Ok((name.to_string(), digest.to_string())),
        _ => Err(format!("BUNDLED_RUNTIME_PIN: {key} for {target}")),
    }
}

fn read_verified_archive(path: &Path, digest: &str) -> Result<Vec<u8>, String> {
    let bytes = std::fs::read(path)
        .map_err(|e| format!("BUNDLED_RUNTIME_READ: {}: {e}", path.display()))?;
    super::verify_sha256(&bytes, digest)
        .map_err(|e| format!("BUNDLED_RUNTIME_INTEGRITY: {}: {e}", path.display()))?;
    Ok(bytes)
}

pub(crate) async fn read_archive(
    app: &AppHandle,
    index: usize,
) -> Result<(String, Vec<u8>), String> {
    let target = config::runtime_target()?;
    let (name, digest) = match index {
        0 => bundled_pin("node", target)?,
        1 => {
            let asset = config::product_runtime_asset(&config::product_manifest(app)?)?;
            (asset.name, asset.digest)
        }
        2 => bundled_pin("pnpm", target)?,
        _ => return Err("INSTALL_TASK_INVALID: unknown bundled runtime".into()),
    };
    let path = config::bundled_runtime_dir(app)?.join(&name);
    let bytes = tauri::async_runtime::spawn_blocking(move || read_verified_archive(&path, &digest))
        .await
        .map_err(|e| format!("BUNDLED_RUNTIME_READ: {e}"))??;
    Ok((name, bytes))
}

#[cfg(all(windows, target_arch = "x86_64"))]
pub(crate) fn prepare_portable_webview2() -> Result<(), String> {
    use sha2::{Digest, Sha256};
    use std::{fs::File, os::windows::process::CommandExt, process::Command};
    use webview2_com::{Microsoft::Web::WebView2::Win32::GetAvailableCoreWebView2BrowserVersionString, CoTaskMemPWSTR};
    use windows_core::{PCWSTR, PWSTR};

    fn available() -> bool {
        let mut version = PWSTR::null();
        let result = unsafe { GetAvailableCoreWebView2BrowserVersionString(PCWSTR::null(), &mut version) };
        let _version = CoTaskMemPWSTR::from(version);
        result.is_ok() && !version.is_null()
    }

    if !config::ENTERPRISE || !config::BUNDLED_RUNTIME || available() {
        return Ok(());
    }
    let (name, digest) = bundled_pin("webview2", "win32-x64")?;
    let executable = std::env::current_exe().map_err(|e| format!("WEBVIEW2_PATH: {e}"))?;
    let installer = executable
        .parent()
        .ok_or("WEBVIEW2_PATH: application path has no parent")?
        .join("resources/joyhouse/runtime")
        .join(name);
    if !installer.is_file() {
        return Err("WEBVIEW2_MISSING: extract the complete Work OS package or rerun setup".into());
    }
    let mut file = File::open(&installer).map_err(|e| format!("WEBVIEW2_READ: {e}"))?;
    let mut hash = Sha256::new();
    std::io::copy(&mut file, &mut hash).map_err(|e| format!("WEBVIEW2_READ: {e}"))?;
    if format!("{:x}", hash.finalize()) != digest {
        return Err("WEBVIEW2_INTEGRITY: the packaged WebView2 installer failed verification".into());
    }
    let status = Command::new(installer)
        .args(["/silent", "/install"])
        .creation_flags(0x08000000)
        .status()
        .map_err(|e| format!("WEBVIEW2_INSTALL: {e}"))?;
    if !available() {
        return Err(format!("WEBVIEW2_INSTALL: WebView2 unavailable after setup ({status})"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use sha2::{Digest, Sha256};

    #[test]
    fn pins_match_runtime_versions() {
        for target in ["darwin-arm64", "darwin-x64", "linux-x64", "win32-x64"] {
            let (name, digest) = bundled_pin("node", target).unwrap();
            assert!(name.starts_with(&format!("node-{}-", config::NODE_VERSION)));
            assert_eq!(digest.len(), 64);
        }
        let (name, digest) = bundled_pin("pnpm", "win32-x64").unwrap();
        assert_eq!(name, format!("pnpm-{}.tgz", config::PNPM_VERSION));
        assert_eq!(digest, config::PNPM_SHA256);
    }

    #[test]
    fn damaged_and_missing_bundle_never_reach_extraction() {
        let path = std::env::temp_dir().join(format!("joyhouse-runtime-{}.zip", std::process::id()));
        let digest = format!("{:x}", Sha256::digest(b"archive"));
        assert!(read_verified_archive(&path, &digest).unwrap_err().starts_with("BUNDLED_RUNTIME_READ"));
        std::fs::write(&path, b"archive").unwrap();
        assert_eq!(read_verified_archive(&path, &digest).unwrap(), b"archive");
        std::fs::write(&path, b"damage!").unwrap();
        assert!(read_verified_archive(&path, &digest).unwrap_err().starts_with("BUNDLED_RUNTIME_INTEGRITY"));
        std::fs::remove_file(path).unwrap();
    }
}
