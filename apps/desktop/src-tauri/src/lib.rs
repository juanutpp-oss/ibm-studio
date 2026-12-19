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

#[derive(serde::Deserialize)]
struct TbMeta {
    method: String,
    url: String,
    #[serde(default)]
    headers: std::collections::HashMap<String, String>,
    form: Option<std::collections::HashMap<String, String>>,
    file_field: Option<String>,
    file_name: Option<String>,
}

#[derive(serde::Serialize)]
struct TbResponse {
    status: u16,
    body: String,
}

/// Só fala com domínios do próprio TeraBox (ex.: 1024terabox.com, szb-cdata.1024terabox.com, terabox.app).
fn terabox_host_ok(url: &reqwest::Url) -> bool {
    if url.scheme() != "https" {
        return false;
    }
    let Some(host) = url.host_str() else { return false };
    let labels: Vec<&str> = host.split('.').collect();
    if labels.len() < 2 {
        return false;
    }
    let site = labels[labels.len() - 2];
    site.contains("terabox") || site.contains("1024tera")
}

/// Faz uma chamada HTTP ao TeraBox em nome da conta da igreja (o navegador bloquearia por CORS).
/// Metadados vêm no cabeçalho `x-tb-meta` (JSON em base64); o corpo cru da chamada é o pedaço do arquivo, se houver.
#[tauri::command]
async fn tb_http(request: tauri::ipc::Request<'_>) -> Result<TbResponse, String> {
    use base64::Engine;
    let meta_b64 = request
        .headers()
        .get("x-tb-meta")
        .ok_or("faltou x-tb-meta")?
        .to_str()
        .map_err(|e| e.to_string())?;
    let meta_json = base64::engine::general_purpose::STANDARD.decode(meta_b64).map_err(|e| e.to_string())?;
    let meta: TbMeta = serde_json::from_slice(&meta_json).map_err(|e| e.to_string())?;
    let bytes: Vec<u8> = match request.body() {
        tauri::ipc::InvokeBody::Raw(b) => b.clone(),
        _ => Vec::new(),
    };
    let url = reqwest::Url::parse(&meta.url).map_err(|e| e.to_string())?;
    if !terabox_host_ok(&url) {
        return Err(format!("endereço não permitido: {}", url.host_str().unwrap_or("?")));
    }
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(120))
        .build()
        .map_err(|e| e.to_string())?;
    let mut req = if meta.method.eq_ignore_ascii_case("POST") { client.post(url) } else { client.get(url) };
    for (k, v) in &meta.headers {
        req = req.header(k.as_str(), v.as_str());
    }
    if let Some(field) = meta.file_field {
        let part = reqwest::multipart::Part::bytes(bytes)
            .file_name(meta.file_name.unwrap_or_else(|| "blob".into()))
            .mime_str("application/octet-stream")
            .map_err(|e| e.to_string())?;
        let mut form = reqwest::multipart::Form::new();
        for (k, v) in meta.form.unwrap_or_default() {
            form = form.text(k, v);
        }
        req = req.multipart(form.part(field, part));
    } else if let Some(form) = meta.form {
        req = req.form(&form);
    }
    let res = req.send().await.map_err(|e| format!("sem conexão com o TeraBox: {e}"))?;
    let status = res.status().as_u16();
    let body = res.text().await.map_err(|e| e.to_string())?;
    Ok(TbResponse { status, body })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(AppState { artnet: Mutex::new(None) })
        .invoke_handler(tauri::generate_handler![artnet_send, tcp_ping, tb_http])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o IBM Studio");
}
