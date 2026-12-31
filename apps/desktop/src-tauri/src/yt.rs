//! Aba Estudos: baixar o áudio de um vídeo do YouTube (para estudo da equipe) com o yt-dlp.
//! O yt-dlp (domínio público, github.com/yt-dlp/yt-dlp) é baixado na 1ª vez das Releases oficiais,
//! conferido pelo SHA-256 publicado lá (SHA2-256SUMS) e guardado na pasta de dados do app.
//! Pede o áudio já em M4A/WebM (sem conversão), então não precisa de ffmpeg.
use sha2::{Digest, Sha256};
use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use tauri::{Emitter, Manager};

#[cfg(target_os = "windows")]
const ASSET: &str = "yt-dlp.exe";
#[cfg(target_os = "macos")]
const ASSET: &str = "yt-dlp_macos";
#[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
const ASSET: &str = "yt-dlp_linux";
const BASE: &str = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/";
/// Mais velho que isso, baixa de novo (o YouTube muda e o yt-dlp acompanha).
const MAX_AGE_DAYS: u64 = 14;

fn bin_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("bin");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join(ASSET))
}

fn youtube_url_ok(raw: &str) -> bool {
    let Ok(u) = reqwest::Url::parse(raw.trim()) else { return false };
    if !matches!(u.scheme(), "https" | "http") { return false; }
    matches!(u.host_str(), Some("youtube.com" | "www.youtube.com" | "m.youtube.com" | "music.youtube.com" | "youtu.be"))
}

async fn install(app: &tauri::AppHandle, force: bool) -> Result<PathBuf, String> {
    let path = bin_path(app)?;
    if !force {
        if let Ok(meta) = std::fs::metadata(&path) {
            let fresh = meta.modified().ok().and_then(|m| m.elapsed().ok()).map(|d| d.as_secs() < MAX_AGE_DAYS * 86400).unwrap_or(false);
            if fresh { return Ok(path); }
        }
    }
    let _ = app.emit("yt-progress", serde_json::json!({ "phase": "install", "pct": 0 }));
    let client = reqwest::Client::builder().user_agent("ibm-studio").build().map_err(|e| e.to_string())?;
    let sums = client.get(format!("{BASE}SHA2-256SUMS")).send().await.map_err(|e| e.to_string())?
        .error_for_status().map_err(|e| e.to_string())?.text().await.map_err(|e| e.to_string())?;
    let want = sums.lines().find_map(|l| {
        let mut it = l.split_whitespace();
        let (h, f) = (it.next()?, it.next()?);
        (f.trim_start_matches('*') == ASSET).then(|| h.to_lowercase())
    }).ok_or("Não achei a assinatura do baixador nas Releases do yt-dlp.")?;
    let bytes = client.get(format!("{BASE}{ASSET}")).send().await.map_err(|e| e.to_string())?
        .error_for_status().map_err(|e| e.to_string())?.bytes().await.map_err(|e| e.to_string())?;
    let got = format!("{:x}", Sha256::digest(&bytes));
    if got != want {
        if path.exists() { return Ok(path); } // fica com o que já tinha
        return Err("O baixador veio diferente da assinatura oficial; não vou usar. Tente mais tarde.".into());
    }
    let tmp = path.with_extension("download");
    std::fs::write(&tmp, &bytes).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o755)).map_err(|e| e.to_string())?;
    }
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    Ok(path)
}

fn run(app: &tauri::AppHandle, bin: &PathBuf, url: &str, out_dir: &PathBuf, nonce: &str) -> Result<PathBuf, String> {
    let mut cmd = Command::new(bin);
    cmd.args([
        "--ignore-config", "--no-playlist", "--newline", "--no-mtime", "--no-part",
        "--max-filesize", "80M",
        "-f", "bestaudio[ext=m4a]/bestaudio[acodec^=mp4a]/bestaudio",
        "-o",
    ])
    .arg(out_dir.join(format!("{nonce}.%(ext)s")))
    .arg("--")
    .arg(url.trim())
    .stdout(Stdio::piped())
    .stderr(Stdio::piped());
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // sem janela preta de console
    }
    let mut child = cmd.spawn().map_err(|e| format!("Não consegui abrir o baixador: {e}"))?;
    let stderr = child.stderr.take();
    let err_thread = std::thread::spawn(move || {
        let mut last = String::new();
        if let Some(s) = stderr { for l in BufReader::new(s).lines().map_while(Result::ok) { if l.contains("ERROR") { last = l; } } }
        last
    });
    if let Some(out) = child.stdout.take() {
        for line in BufReader::new(out).lines().map_while(Result::ok) {
            if !line.starts_with("[download]") { continue; }
            if let Some(p) = line.split_whitespace().find(|t| t.ends_with('%')).and_then(|t| t.trim_end_matches('%').parse::<f64>().ok()) {
                let _ = app.emit("yt-progress", serde_json::json!({ "phase": "download", "pct": p }));
            }
        }
    }
    let status = child.wait().map_err(|e| e.to_string())?;
    let err = err_thread.join().unwrap_or_default();
    let file = std::fs::read_dir(out_dir).map_err(|e| e.to_string())?
        .filter_map(Result::ok).map(|e| e.path())
        .find(|p| p.file_name().and_then(|n| n.to_str()).map(|n| n.starts_with(nonce)).unwrap_or(false));
    match (status.success(), file) {
        (true, Some(f)) => Ok(f),
        _ => Err(if err.is_empty() { "O YouTube não entregou o áudio deste vídeo.".into() } else { err.replace("ERROR: ", "") }),
    }
}

/// Baixa o áudio do vídeo e devolve os bytes (M4A ou WebM). O arquivo temporário é apagado em seguida.
#[tauri::command]
pub async fn yt_audio(app: tauri::AppHandle, url: String, update: Option<bool>) -> Result<tauri::ipc::Response, String> {
    if !youtube_url_ok(&url) { return Err("Cole um link do YouTube (youtube.com ou youtu.be).".into()); }
    let bin = install(&app, update.unwrap_or(false)).await?;
    let out_dir = std::env::temp_dir().join("ibm-studio-yt");
    std::fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;
    let nonce = format!("a{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0));
    let app2 = app.clone();
    let (b2, d2, n2) = (bin.clone(), out_dir.clone(), nonce.clone());
    let url2 = url.clone();
    let mut res = tauri::async_runtime::spawn_blocking(move || run(&app2, &b2, &url2, &d2, &n2)).await.map_err(|e| e.to_string())?;
    if res.is_err() && !update.unwrap_or(false) {
        // Falhou: pode ser o YouTube que mudou. Baixa o yt-dlp mais novo e tenta uma vez mais.
        if let Ok(bin) = install(&app, true).await {
            let app2 = app.clone();
            let (d2, n2) = (out_dir.clone(), format!("{nonce}b"));
            res = tauri::async_runtime::spawn_blocking(move || run(&app2, &bin, &url, &d2, &n2)).await.map_err(|e| e.to_string())?;
        }
    }
    let file = res?;
    let bytes = std::fs::read(&file).map_err(|e| e.to_string())?;
    let _ = std::fs::remove_file(&file);
    Ok(tauri::ipc::Response::new(bytes))
}
