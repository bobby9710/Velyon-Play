#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#[tauri::command]
async fn desktop_play(url: String, position: Option<f64>, title: Option<String>, live: Option<bool>) -> Result<Option<f64>, String> {
    if !url.starts_with("https://") || url.chars().any(char::is_control) { return Err("Fonte HTTPS inválida".into()); }
    tauri::async_runtime::spawn_blocking(move || {
        let mut command = std::process::Command::new("mpv");
        let start=position.unwrap_or(0.0);
        let live=live.unwrap_or(false);
        if live { command.arg("--fullscreen"); }
        if !live && start.is_finite() && start>0.0 {command.arg(format!("--start={start}"));}
        if let Some(name)=title {command.arg(format!("--force-media-title={name}"));}
        // Use MPV's native watch-later mechanism in a unique temporary directory.
        let dir=std::env::temp_dir().join(format!("velyon-{}-{}",std::process::id(),std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_err(|e|e.to_string())?.as_nanos()));
        std::fs::create_dir(&dir).map_err(|e|e.to_string())?;
        if !live {command.arg("--save-position-on-quit=yes").arg("--resume-playback=no").arg(format!("--watch-later-directory={}",dir.display()));}
        let result=command.args(["--no-config","--no-ytdl","--hwdec=auto-safe","--network-timeout=15","--force-window=yes","--"]).arg(url).status();
        let mut saved=None;
        if !live {if let Ok(entries)=std::fs::read_dir(&dir){for entry in entries.flatten(){if let Ok(data)=std::fs::read_to_string(entry.path()){for line in data.lines(){if let Some(value)=line.strip_prefix("start="){if let Ok(n)=value.parse::<f64>(){if n.is_finite()&&n>=0.0{saved=Some(n);}}}}}}}}
        let _=std::fs::remove_dir_all(&dir);
        let status=result.map_err(|e|format!("MPV indisponível: {e}"))?;
        if status.success(){Ok(saved.or(Some(0.0)))}else{Err(format!("MPV encerrou com {status}"))}
    }).await.map_err(|e|e.to_string())?
}
#[tauri::command]
async fn channel_fullscreen(window: tauri::Window, enabled: bool) -> Result<bool, String> {
    let previous = window.is_fullscreen().map_err(|e| e.to_string())?;
    if previous != enabled { window.set_fullscreen(enabled).map_err(|e| e.to_string())?; }
    Ok(previous)
}
fn main(){tauri::Builder::default().invoke_handler(tauri::generate_handler![desktop_play, channel_fullscreen]).run(tauri::generate_context!()).expect("Falha ao iniciar Velyon Play");}
