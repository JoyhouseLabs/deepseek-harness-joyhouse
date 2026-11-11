fn main() {
    println!("cargo:rerun-if-env-changed=JOYHOUSE_RUNTIME_DOWNLOAD_BASE_URL");
    tauri_build::build()
}
