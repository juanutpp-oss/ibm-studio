use std::sync::Mutex;
use std::time::Duration;

use ibm_native::artnet::ArtNetSender;
use tauri::State;

struct AppState {
    artnet: Mutex<Option<ArtNetSender>>,
}

/// Envia um frame DMX (até 512 canais) via Art-Net.
#[tauri::command]
fn artnet_send(state: State<'_, AppState>, target_ip: String, universe: u16, data: Vec<u8>) -> Result<(), String> {
    let mut guard = state.artnet.lock().map_err(|e| e.to_string())?;
    if guard.is_none() {
        *guard = Some(ArtNetSender::new().map_err(|e| e.to_string())?);
    }
    guard
        .as_ref()
        .unwrap()
        .send(&target_ip, universe, &data)
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// Mede a latência (ms) até a mesa de som abrindo uma conexão TCP.
#[tauri::command]
async fn tcp_ping(host: String, port: u16, timeout_ms: u64) -> Result<u64, String> {
    tauri::async_runtime::spawn_blocking(move || {
        ibm_native::net::tcp_ping(&host, port, Duration::from_millis(timeout_ms.clamp(100, 10_000)))
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(AppState { artnet: Mutex::new(None) })
        .invoke_handler(tauri::generate_handler![artnet_send, tcp_ping])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o IBM Studio");
}
