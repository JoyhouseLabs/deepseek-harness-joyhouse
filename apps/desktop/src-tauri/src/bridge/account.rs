//! 产品账号桥；认证凭据不离开宿主。
#[tauri::command]
pub async fn joyhouse_account(
    app_handle: tauri::AppHandle,
    method: String,
) -> Result<serde_json::Value, String> {
    crate::service::account::call(&app_handle, &method).await
}

/// The trusted shell owns this UI. The embedded Harness frame can only open it.
#[tauri::command]
pub async fn joyhouse_personal(
    app_handle: tauri::AppHandle,
    operation: crate::service::account::personal::Operation,
) -> Result<serde_json::Value, String> {
    crate::service::account::personal::call(&app_handle, operation).await
}
