#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#[tauri::command]
async fn desktop_play(url: String, position: Option<f64>, title: Option<String>) -> Result<(), String> {
    if !url.starts_with("https://") || url.chars().any(char::is_control) {
        return Err("Fonte HTTPS inválida".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let mut command = std::process::Command::new("mpv");
        let start=position.unwrap_or(0.0);
        if start.is_finite() && start>0.0 {command.arg(format!("--start={start}"));}
        if let Some(name)=title {command.arg(format!("--force-media-title={name}"));}
        let status = command
            .args(["--no-config", "--no-ytdl", "--hwdec=auto-safe", "--network-timeout=15", "--force-window=yes", "--osd-bar-align-y=0.85", "--osd-color=#FFFFFFFF", "--"])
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
