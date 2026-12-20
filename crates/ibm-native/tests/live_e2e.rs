//! Teste de ponta a ponta da live: pedaços WebM → ffmpeg → servidor RTMP local.
//! Só roda com IBM_LIVE_CHUNKS=<pasta com chunk-*.bin> e ffmpeg/ffprobe instalados.
use ibm_native::live::*;
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::time::Duration;

#[test]
fn envia_para_servidor_rtmp_local() {
    let Ok(dir) = std::env::var("IBM_LIVE_CHUNKS") else { eprintln!("pulado: defina IBM_LIVE_CHUNKS"); return };
    let out = std::env::temp_dir().join("ibm-live-e2e.flv");
    let _ = std::fs::remove_file(&out);
    let mut server = Command::new("ffmpeg")
        .args(["-hide_banner", "-loglevel", "error", "-listen", "1", "-i", "rtmp://127.0.0.1:19350/live/chave", "-c", "copy", "-y"])
        .arg(&out).spawn().expect("ffmpeg servidor");
    std::thread::sleep(Duration::from_millis(800));

    let ff = ffmpeg_path(None);
    let enc = pick_encoder(&ff).expect("nenhum codificador H.264");
    eprintln!("codificador: {enc}");
    let events = Arc::new(Mutex::new(Vec::<LiveEvent>::new()));
    let ev2 = events.clone();
    let url = target_url("rtmp://127.0.0.1:19350/live", "chave");
    let s = LiveSession::start(&ff, &build_args(&enc, &url, 3000, 30), move |e| ev2.lock().unwrap().push(e)).expect("start");
    let mut files: Vec<_> = std::fs::read_dir(&dir).unwrap().filter_map(|e| e.ok()).map(|e| e.path()).filter(|p| p.file_name().unwrap().to_string_lossy().starts_with("chunk-")).collect();
    files.sort();
    for f in files {
        s.write(std::fs::read(f).unwrap()).unwrap();
        std::thread::sleep(Duration::from_millis(500)); // tempo real, como no app
    }
    s.stop(Duration::from_secs(10));
    let _ = server.wait();

    let ev = events.lock().unwrap();
    assert!(ev.iter().any(|e| matches!(e, LiveEvent::Stats(_))), "sem estatísticas: {ev:?}");
    assert!(ev.iter().any(|e| matches!(e, LiveEvent::Ended(Some(0)))), "ffmpeg não terminou bem: {ev:?}");
    let probe = Command::new("ffprobe").args(["-v", "error", "-show_entries", "stream=codec_name:format=duration", "-of", "csv=p=0"]).arg(&out).output().unwrap();
    let info = String::from_utf8_lossy(&probe.stdout).to_string();
    eprintln!("recebido no servidor: {info:?}");
    assert!(info.contains("h264") && info.contains("aac"), "{info}");
    let dur: f64 = info.lines().last().unwrap_or("0").trim().parse().unwrap_or(0.0);
    assert!(dur > 4.0, "duração {dur}");
}
