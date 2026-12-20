//! Live direto (RTMP/RTMPS) com o ffmpeg rodando escondido.
//! O app manda pedaços de vídeo (WebM do MediaRecorder) para a entrada do ffmpeg, que converte
//! para H.264 + AAC e envia para o YouTube/Facebook. Sem dependência do Tauri (testável com `cargo test`).

use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

#[derive(Debug, Clone)]
pub enum LiveEvent {
    /// Linha de estatística do ffmpeg (frame=… fps=… bitrate=… speed=…).
    Stats(String),
    /// Aviso ou erro do ffmpeg.
    Log(String),
    /// O ffmpeg terminou (código de saída).
    Ended(Option<i32>),
}

fn command(ffmpeg: &Path) -> Command {
    #[allow(unused_mut)] // só o Windows precisa de mut (creation_flags)
    let mut c = Command::new(ffmpeg);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: sem janela preta
    }
    c
}

/// ffmpeg embutido no app (pasta de recursos) ou, se não houver, o do sistema (PATH).
pub fn ffmpeg_path(resource_dir: Option<&Path>) -> PathBuf {
    if let Some(dir) = resource_dir {
        for name in ["ffmpeg/ffmpeg.exe", "ffmpeg/ffmpeg"] {
            let p = dir.join(name);
            if p.is_file() {
                return p;
            }
        }
    }
    PathBuf::from(if cfg!(windows) { "ffmpeg.exe" } else { "ffmpeg" })
}

/// Codificadores H.264 em ordem de preferência: placa de vídeo primeiro, CPU por último.
pub const ENCODERS: [&str; 6] = ["h264_nvenc", "h264_qsv", "h264_amf", "h264_mf", "libopenh264", "libx264"];

/// Testa de verdade cada codificador (aparecer na lista não garante que a placa exista).
pub fn pick_encoder(ffmpeg: &Path) -> Option<String> {
    ENCODERS.iter().find(|enc| {
        command(ffmpeg)
            .args(["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=black:s=640x360:r=30", "-frames:v", "5", "-pix_fmt", "yuv420p", "-c:v", enc, "-f", "null", "-"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
    }).map(|s| s.to_string())
}

/// Junta servidor e chave ("rtmp://a.rtmp.youtube.com/live2" + "xxxx-xxxx").
pub fn target_url(server: &str, key: &str) -> String {
    let s = server.trim().trim_end_matches('/');
    let k = key.trim().trim_start_matches('/');
    if k.is_empty() { s.to_string() } else { format!("{s}/{k}") }
}

pub fn build_args(encoder: &str, url: &str, video_kbps: u32, fps: u32) -> Vec<String> {
    let kb = video_kbps.clamp(500, 12_000);
    let mut a: Vec<String> = ["-hide_banner", "-loglevel", "warning", "-stats", "-fflags", "+genpts", "-thread_queue_size", "1024", "-i", "pipe:0", "-map", "0:v:0", "-map", "0:a:0?", "-c:v", encoder]
        .iter().map(|s| s.to_string()).collect();
    match encoder {
        "libx264" => a.extend(["-preset", "veryfast", "-tune", "zerolatency"].map(String::from)),
        "h264_nvenc" => a.extend(["-preset", "p4"].map(String::from)),
        _ => {}
    }
    let gop = (fps * 2).to_string();
    a.extend([
        "-b:v".into(), format!("{kb}k"), "-maxrate".into(), format!("{kb}k"), "-bufsize".into(), format!("{}k", kb * 2),
        "-pix_fmt".into(), "yuv420p".into(), "-r".into(), fps.to_string(), "-g".into(), gop,
        // quadro-chave a cada 2 s (YouTube/Facebook pedem), vale para qualquer codificador
        "-force_key_frames".into(), "expr:gte(t,n_forced*2)".into(),
        "-c:a".into(), "aac".into(), "-b:a".into(), "160k".into(), "-ar".into(), "44100".into(), "-ac".into(), "2".into(),
        "-f".into(), "flv".into(), url.to_string(),
    ]);
    a
}

pub struct LiveSession {
    tx: Option<Sender<Vec<u8>>>,
    pending: Arc<AtomicUsize>,
    child: Arc<Mutex<Child>>,
    writer: Option<thread::JoinHandle<()>>,
}

impl LiveSession {
    pub fn start(ffmpeg: &Path, args: &[String], on_event: impl Fn(LiveEvent) + Send + Sync + 'static) -> std::io::Result<Self> {
        let mut child = command(ffmpeg).args(args).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::piped()).spawn()?;
        let mut stdin = child.stdin.take().expect("stdin");
        let mut stderr = child.stderr.take().expect("stderr");
        let on_event = Arc::new(on_event);
        let child = Arc::new(Mutex::new(child));

        // escreve os pedaços em ordem, sem travar quem chama
        let (tx, rx) = channel::<Vec<u8>>();
        let pending = Arc::new(AtomicUsize::new(0));
        let p2 = pending.clone();
        let writer = thread::spawn(move || {
            for chunk in rx {
                let n = chunk.len();
                let ok = stdin.write_all(&chunk).is_ok();
                p2.fetch_sub(n, Ordering::Relaxed);
                if !ok { break; }
            }
            // fecha a entrada: o ffmpeg termina de enviar e sai
        });

        // lê o que o ffmpeg fala (estatísticas com \r, avisos com \n)
        let ev = on_event.clone();
        let ch = child.clone();
        thread::spawn(move || {
            let mut buf = [0u8; 4096];
            let mut line = Vec::new();
            let mut last_stats = Instant::now() - Duration::from_secs(5);
            loop {
                let n = match stderr.read(&mut buf) { Ok(0) | Err(_) => break, Ok(n) => n };
                for &b in &buf[..n] {
                    if b == b'\r' || b == b'\n' {
                        let s = String::from_utf8_lossy(&line).trim().to_string();
                        line.clear();
                        if s.is_empty() { continue; }
                        if s.starts_with("frame=") || s.contains(" bitrate=") {
                            if last_stats.elapsed() >= Duration::from_millis(900) { last_stats = Instant::now(); ev(LiveEvent::Stats(s)); }
                        } else {
                            ev(LiveEvent::Log(s));
                        }
                    } else {
                        line.push(b);
                    }
                }
            }
            let code = ch.lock().ok().and_then(|mut c| c.wait().ok()).and_then(|s| s.code());
            ev(LiveEvent::Ended(code));
        });

        Ok(Self { tx: Some(tx), pending, child, writer: Some(writer) })
    }

    pub fn write(&self, chunk: Vec<u8>) -> Result<(), String> {
        let n = chunk.len();
        self.pending.fetch_add(n, Ordering::Relaxed);
        self.tx.as_ref().ok_or("live encerrada")?.send(chunk).map_err(|_| {
            self.pending.fetch_sub(n, Ordering::Relaxed);
            "o ffmpeg parou".to_string()
        })
    }

    /// Bytes ainda na fila (cresce quando a internet não dá conta).
    pub fn pending(&self) -> usize { self.pending.load(Ordering::Relaxed) }

    /// Encerra: fecha a entrada e espera o ffmpeg terminar (mata depois de `grace`).
    pub fn stop(mut self, grace: Duration) {
        drop(self.tx.take());
        if let Some(w) = self.writer.take() { let _ = w.join(); }
        let start = Instant::now();
        loop {
            let done = self.child.lock().map(|mut c| matches!(c.try_wait(), Ok(Some(_)))).unwrap_or(true);
            if done { break; }
            if start.elapsed() > grace {
                if let Ok(mut c) = self.child.lock() { let _ = c.kill(); }
                break;
            }
            thread::sleep(Duration::from_millis(100));
        }
    }
}

impl Drop for LiveSession {
    /// Se a sessão sumir sem stop() (app fechando), não deixa o ffmpeg órfão rodando.
    fn drop(&mut self) {
        if self.tx.is_some() {
            drop(self.tx.take());
            if let Ok(mut c) = self.child.lock() { let _ = c.kill(); }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn junta_servidor_e_chave() {
        assert_eq!(target_url("rtmp://a.rtmp.youtube.com/live2/", " abc-123 "), "rtmp://a.rtmp.youtube.com/live2/abc-123");
        assert_eq!(target_url("rtmps://x:443/rtmp/", ""), "rtmps://x:443/rtmp");
    }

    #[test]
    fn argumentos_basicos() {
        let a = build_args("libx264", "rtmp://h/app/k", 99_999, 30);
        assert!(a.windows(2).any(|w| w[0] == "-b:v" && w[1] == "12000k"));
        assert!(a.windows(2).any(|w| w[0] == "-g" && w[1] == "60"));
        assert_eq!(a.last().unwrap(), "rtmp://h/app/k");
        assert!(a.contains(&"zerolatency".to_string()));
    }
}
