mod yt;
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

/* ---------- Entrar no TeraBox por uma janela do próprio app (sem precisar do F12/DevTools) ---------- */
// O TeraBox passou a apagar a tela quando o DevTools abre. Aqui a pessoa entra na conta numa janela comum
// (sem DevTools) e o app lê o cookie `ndus` dessa janela e as variáveis da página (jsToken/bdstoken).
// A janela do TeraBox não tem nenhuma permissão do app (não está em capabilities).
const TB_LOGIN: &str = "terabox-login";

#[derive(serde::Serialize)]
struct TbLoginState {
    open: bool,
    host: Option<String>,
    ndus: Option<String>,
    /// JSON com { html, js, bd } lido da página (o app procura os tokens nele).
    page: Option<String>,
}

const TB_PAGE_JS: &str = r#"(function(){try{var o={html:'',js:'',bd:''};try{o.html=document.documentElement.outerHTML.slice(0,3000000)}catch(e){}
try{o.js=String(window.jsToken||'')}catch(e){}
try{var l=window.locals;o.bd=String((l&&(l.bdstoken||(typeof l.get==='function'&&l.get('bdstoken'))))||'')}catch(e){}
return JSON.stringify(o)}catch(e){return JSON.stringify({err:String(e)})}})()"#;

#[tauri::command]
async fn tb_login_open(app: tauri::AppHandle, host: String) -> Result<(), String> {
    use tauri::Manager;
    let host = host.trim().trim_start_matches("www.").to_string();
    let url = tauri::Url::parse(&format!("https://www.{host}/main")).map_err(|e| e.to_string())?;
    if !terabox_host_ok(&url) {
        return Err("site do TeraBox inválido".into());
    }
    if let Some(w) = app.get_webview_window(TB_LOGIN) {
        let _ = w.set_focus();
        return Ok(());
    }
    tauri::WebviewWindowBuilder::new(&app, TB_LOGIN, tauri::WebviewUrl::External(url))
        .title("Entrar no TeraBox (conta da igreja)")
        .inner_size(1100.0, 780.0)
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn tb_login_poll(app: tauri::AppHandle) -> Result<TbLoginState, String> {
    use tauri::Manager;
    let Some(w) = app.get_webview_window(TB_LOGIN) else {
        return Ok(TbLoginState { open: false, host: None, ndus: None, page: None });
    };
    let url = w.url().map_err(|e| e.to_string())?;
    if !terabox_host_ok(&url) {
        // ainda na página de login de outro site (ex.: Google) — espera
        return Ok(TbLoginState { open: true, host: None, ndus: None, page: None });
    }
    let host = url.host_str().unwrap_or("").trim_start_matches("www.").to_string();
    // No Windows, ler cookies fora de uma thread separada trava (problema conhecido do WebView2).
    let w2 = w.clone();
    let u2 = url.clone();
    let cookies = tauri::async_runtime::spawn_blocking(move || w2.cookies_for_url(u2))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
    let ndus = cookies.iter().find(|c| c.name() == "ndus").map(|c| c.value().to_string());
    let mut page = None;
    if ndus.is_some() {
        let (tx, rx) = std::sync::mpsc::channel::<String>();
        w.eval_with_callback(TB_PAGE_JS, move |r| {
            let _ = tx.send(r);
        })
        .map_err(|e| e.to_string())?;
        let raw = tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(6)).ok())
            .await
            .ok()
            .flatten();
        // o resultado vem como texto JSON de um texto JSON
        page = raw.map(|r| serde_json::from_str::<String>(&r).unwrap_or(r));
    }
    Ok(TbLoginState { open: true, host: Some(host), ndus, page })
}

#[tauri::command]
async fn tb_login_close(app: tauri::AppHandle) -> Result<(), String> {
    use tauri::Manager;
    if let Some(w) = app.get_webview_window(TB_LOGIN) {
        w.close().map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn rec_dir(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    use tauri::Manager;
    let base = app.path().video_dir().or_else(|_| app.path().document_dir()).map_err(|e| e.to_string())?;
    Ok(base.join("IBM Studio"))
}

/// Cria o arquivo da gravação em Vídeos\IBM Studio e devolve o caminho.
#[tauri::command]
fn rec_open(app: tauri::AppHandle, name: String) -> Result<String, String> {
    let clean: String = name.chars().filter(|c| !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')).collect();
    if clean.trim().is_empty() || clean.contains("..") {
        return Err("nome inválido".into());
    }
    let dir = rec_dir(&app)?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(clean.trim());
    std::fs::File::create(&path).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

/// Acrescenta um pedaço da gravação (corpo cru) ao arquivo aberto por rec_open.
#[tauri::command]
async fn rec_write(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> Result<(), String> {
    use base64::Engine;
    use std::io::Write;
    let b64 = request.headers().get("x-rec-path").ok_or("faltou x-rec-path")?.to_str().map_err(|e| e.to_string())?;
    let path = String::from_utf8(base64::engine::general_purpose::STANDARD.decode(b64).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    let path = std::path::PathBuf::from(path);
    if path.parent() != Some(rec_dir(&app)?.as_path()) {
        return Err("caminho fora da pasta de gravações".into());
    }
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("corpo vazio".into()) };
    let mut f = std::fs::OpenOptions::new().append(true).open(&path).map_err(|e| e.to_string())?;
    f.write_all(bytes).map_err(|e| e.to_string())
}

#[derive(Default)]
struct LiveState {
    session: Mutex<Option<ibm_native::live::LiveSession>>,
    encoder: Mutex<Option<String>>,
}

#[derive(Clone, serde::Serialize)]
struct LiveStatus {
    kind: &'static str,
    text: String,
}

/// Liga a live: escolhe o codificador do PC (na 1ª vez) e abre o ffmpeg apontando para o servidor RTMP.
#[tauri::command]
async fn live_start(app: tauri::AppHandle, state: State<'_, LiveState>, server: String, key: String, kbps: u32, fps: u32) -> Result<String, String> {
    use ibm_native::live::*;
    use tauri::{Emitter, Manager};
    if !(server.starts_with("rtmp://") || server.starts_with("rtmps://")) {
        return Err("O endereço do servidor precisa começar com rtmp:// ou rtmps://".into());
    }
    if let Some(old) = state.session.lock().map_err(|e| e.to_string())?.take() {
        old.stop(Duration::from_secs(3));
    }
    let ff = ffmpeg_path(app.path().resource_dir().ok().as_deref());
    let cached = state.encoder.lock().map_err(|e| e.to_string())?.clone();
    let enc = match cached {
        Some(e) => e,
        None => {
            let ff2 = ff.clone();
            let e = tauri::async_runtime::spawn_blocking(move || pick_encoder(&ff2)).await.map_err(|e| e.to_string())?
                .ok_or("Não achei o ffmpeg ou nenhum codificador de vídeo funcionou neste PC.")?;
            *state.encoder.lock().map_err(|e| e.to_string())? = Some(e.clone());
            e
        }
    };
    let args = build_args(&enc, &target_url(&server, &key), kbps, fps.clamp(15, 60));
    let a2 = app.clone();
    let session = LiveSession::start(&ff, &args, move |ev| {
        let (kind, text) = match ev {
            LiveEvent::Stats(s) => ("stats", s),
            LiveEvent::Log(s) => ("log", s),
            LiveEvent::Ended(c) => ("ended", c.map(|c| c.to_string()).unwrap_or_default()),
        };
        let _ = a2.emit("live-status", LiveStatus { kind, text });
    })
    .map_err(|e| format!("Não consegui abrir o ffmpeg: {e}"))?;
    *state.session.lock().map_err(|e| e.to_string())? = Some(session);
    Ok(enc)
}

/// Manda um pedaço de vídeo (corpo cru) para a live. Devolve quantos bytes ainda estão na fila.
#[tauri::command]
async fn live_write(state: State<'_, LiveState>, request: tauri::ipc::Request<'_>) -> Result<usize, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("corpo vazio".into()) };
    let guard = state.session.lock().map_err(|e| e.to_string())?;
    let s = guard.as_ref().ok_or("a live não está ligada")?;
    s.write(bytes.clone())?;
    Ok(s.pending())
}

#[tauri::command]
async fn live_stop(state: State<'_, LiveState>) -> Result<(), String> {
    let s = state.session.lock().map_err(|e| e.to_string())?.take();
    if let Some(s) = s {
        tauri::async_runtime::spawn_blocking(move || s.stop(Duration::from_secs(8))).await.map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(AppState { artnet: Mutex::new(None) })
        .manage(LiveState::default())
        .invoke_handler(tauri::generate_handler![artnet_send, tcp_ping, tb_http, tb_login_open, tb_login_poll, tb_login_close, rec_open, rec_write, live_start, live_write, live_stop, yt::yt_audio])
        .build(tauri::generate_context!())
        .expect("erro ao iniciar o IBM Studio")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                use tauri::Manager;
                // fecha a live (e o ffmpeg) se o app for fechado no meio
                if let Some(s) = app.state::<LiveState>().session.lock().ok().and_then(|mut g| g.take()) {
                    s.stop(Duration::from_secs(3));
                }
            }
        });
}
