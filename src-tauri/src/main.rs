#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#[tauri::command]
async fn desktop_play(url: String) -> Result<(), String> {
    if !url.starts_with("https://") || url.chars().any(char::is_control) {
        return Err("Fonte HTTPS inválida".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let status = std::process::Command::new("mpv")
            .args(["--no-config", "--no-ytdl", "--hwdec=auto-safe", "--network-timeout=15", "--force-window=yes", "--"])
            .arg(url).status().map_err(|e| format!("MPV indisponível: {e}"))?;
        if status.success() { Ok(()) } else { Err(format!("MPV encerrou com {status}")) }
    }).await.map_err(|e| e.to_string())?
}
fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![desktop_play])
        .run(tauri::generate_context!())
        .expect("Falha ao iniciar Velyon Play");
}
