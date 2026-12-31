// Ponte entre o frontend e o backend nativo (Tauri v2 / Rust).
// No navegador (modo demonstração) cada função tem um fallback seguro.

export const isTauri = (): boolean => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke: inv } = await import('@tauri-apps/api/core');
  return inv<T>(cmd, args);
}

export type OutputKind = 'main' | 'stage' | 'lower';

const OUTPUT_TITLES: Record<OutputKind, string> = {
  main: 'IBM Studio — Telão',
  stage: 'IBM Studio — Retorno de Palco',
  lower: 'IBM Studio — Transmissão (Lower Third)',
};

const popups: Partial<Record<OutputKind, Window | null>> = {};

/** Quais janelas de saída estão realmente abertas agora (para não mostrar "aberto" com a janela fechada). */
export async function outputWindowsOpen(): Promise<Record<OutputKind, boolean>> {
  const kinds: OutputKind[] = ['main', 'stage', 'lower'];
  if (!isTauri()) return Object.fromEntries(kinds.map((k) => [k, !!popups[k] && !popups[k]!.closed])) as Record<OutputKind, boolean>;
  const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
  const found = await Promise.all(kinds.map((k) => WebviewWindow.getByLabel(`output-${k}`)));
  return Object.fromEntries(kinds.map((k, i) => [k, !!found[i]])) as Record<OutputKind, boolean>;
}

/** Abre uma saída de projeção. No Tauri: janela nativa (fullscreen no monitor escolhido). */
export async function openOutputWindow(kind: OutputKind, monitorIndex?: number): Promise<void> {
  const url = `${location.pathname}#/output/${kind}`;
  if (!isTauri()) {
    popups[kind] = window.open(url, `ibm-output-${kind}`, 'popup,width=960,height=540');
    return;
  }
  const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
  const { availableMonitors } = await import('@tauri-apps/api/window');
  const label = `output-${kind}`;
  const existing = await WebviewWindow.getByLabel(label);
  if (existing) { await existing.setFocus(); return; }
  const monitors = await availableMonitors();
  const m = monitorIndex !== undefined ? monitors[monitorIndex] : monitors[monitors.length > 1 ? 1 : 0];
  new WebviewWindow(label, {
    url,
    title: OUTPUT_TITLES[kind],
    x: m ? m.position.x / m.scaleFactor : undefined,
    y: m ? m.position.y / m.scaleFactor : undefined,
    width: 1280,
    height: 720,
    fullscreen: kind !== 'lower' && monitors.length > 1,
    decorations: kind === 'lower',
    transparent: kind === 'lower',
  });
}

export async function listMonitors(): Promise<{ name: string; width: number; height: number }[]> {
  if (!isTauri()) return [{ name: 'Monitor do navegador', width: screen.width, height: screen.height }];
  const { availableMonitors } = await import('@tauri-apps/api/window');
  return (await availableMonitors()).map((m, i) => ({ name: m.name ?? `Monitor ${i + 1}`, width: m.size.width, height: m.size.height }));
}

/** Envia um frame DMX via Art-Net (UDP 6454) pelo backend Rust. */
export async function artnetSend(targetIp: string, universe: number, data: Uint8Array): Promise<boolean> {
  if (!isTauri()) return false;
  await invoke('artnet_send', { targetIp, universe, data: Array.from(data) });
  return true;
}

/** Mede latência até a mesa de som. No Tauri: conexão TCP real; no navegador: tempo de resposta HTTP. */
export async function pingHost(host: string, port = 80): Promise<number | null> {
  if (isTauri()) {
    try { return await invoke<number>('tcp_ping', { host, port, timeoutMs: 1500 }); } catch { return null; }
  }
  const t0 = performance.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2000);
  try {
    await fetch(`http://${host}:${port}/`, { mode: 'no-cors', signal: ctrl.signal, cache: 'no-store' });
    return Math.round(performance.now() - t0);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Abre a interface web da mesa em janela nativa separada (evita bloqueios de iframe / mixed content). */
export async function openConsoleWindow(url: string): Promise<void> {
  if (!isTauri()) { window.open(url, 'ibm-console', 'popup,width=1400,height=900'); return; }
  const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
  const existing = await WebviewWindow.getByLabel('console');
  if (existing) await existing.close();
  new WebviewWindow('console', { url, title: 'Duonn Axios 24 — IBM Studio', width: 1400, height: 900 });
}

/** Grava arquivo exportado (foto) no disco. No navegador: download. */
export async function saveBlob(blob: Blob, filename: string): Promise<void> {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/** Abre um link no navegador do computador (no app instalado) ou numa nova aba (no navegador). */
export async function openExternal(url: string): Promise<void> {
  let ok = false;
  try { ok = ['http:', 'https:', 'mailto:', 'tel:'].includes(new URL(url).protocol); } catch { /* inválido */ }
  if (!ok) return;
  if (!isTauri()) { window.open(url, '_blank', 'noopener'); return; }
  const { openUrl } = await import('@tauri-apps/plugin-opener');
  await openUrl(url);
}

/** Chamada HTTP ao TeraBox pelo backend Rust (no navegador o TeraBox bloqueia por CORS). */
export async function teraboxHttp(req: import('@ibm/data').TbRequest): Promise<{ status: number; body: string }> {
  if (!isTauri()) throw new Error('O envio ao TeraBox funciona só no IBM Studio instalado no computador.');
  const meta = { method: req.method, url: req.url, headers: req.headers, form: req.form, file_field: req.file?.field, file_name: req.file?.name };
  const utf8 = new TextEncoder().encode(JSON.stringify(meta));
  let bin = '';
  for (let i = 0; i < utf8.length; i += 0x8000) bin += String.fromCharCode(...utf8.subarray(i, i + 0x8000));
  const { invoke: inv } = await import('@tauri-apps/api/core');
  return inv('tb_http', req.file?.bytes ?? new Uint8Array(0), { headers: { 'x-tb-meta': btoa(bin) } });
}

/** Janela de login do TeraBox dentro do app (sem DevTools). */
export interface TbLoginState { open: boolean; host: string | null; ndus: string | null; page: string | null }
export async function tbLoginOpen(host: string): Promise<void> { await invoke('tb_login_open', { host }); }
export async function tbLoginPoll(): Promise<TbLoginState> { return invoke<TbLoginState>('tb_login_poll'); }
export async function tbLoginClose(): Promise<void> { await invoke('tb_login_close').catch(() => {}); }

const b64utf8 = (s: string) => { const u = new TextEncoder().encode(s); let b = ''; for (const c of u) b += String.fromCharCode(c); return btoa(b); };
/** Gravação direto no disco (Vídeos\IBM Studio). Devolve null fora do app instalado. */
export async function recOpen(name: string): Promise<string | null> {
  if (!isTauri()) return null;
  return invoke<string>('rec_open', { name });
}
export async function recWrite(path: string, bytes: Uint8Array): Promise<void> {
  const { invoke: inv } = await import('@tauri-apps/api/core');
  await inv('rec_write', bytes, { headers: { 'x-rec-path': b64utf8(path) } });
}

// ---------- live direta (ffmpeg pelo backend Rust) ----------
export interface LiveStatusEvent { kind: 'stats' | 'log' | 'ended'; text: string }
export async function liveStart(server: string, key: string, kbps: number, fps: number): Promise<string> {
  if (!isTauri()) throw new Error('A live direta funciona só no IBM Studio instalado no computador.');
  return invoke<string>('live_start', { server, key, kbps, fps });
}
export async function liveWrite(bytes: Uint8Array): Promise<number> {
  const { invoke: inv } = await import('@tauri-apps/api/core');
  return inv<number>('live_write', bytes);
}
export async function liveStop(): Promise<void> { if (isTauri()) await invoke('live_stop'); }
export async function onLiveStatus(cb: (e: LiveStatusEvent) => void): Promise<() => void> {
  if (!isTauri()) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  return listen<LiveStatusEvent>('live-status', (e) => cb(e.payload));
}

/** Aba Estudos: baixa o áudio de um vídeo do YouTube pelo yt-dlp (só no app instalado). */
export async function ytAudio(url: string, onProgress: (p: { phase: 'install' | 'download'; pct: number }) => void): Promise<Uint8Array> {
  if (!isTauri()) throw new Error('Baixar do YouTube só funciona no app instalado no computador.');
  const { listen } = await import('@tauri-apps/api/event');
  const off = await listen<{ phase: 'install' | 'download'; pct: number }>('yt-progress', (e) => onProgress(e.payload));
  try {
    const buf = await invoke<ArrayBuffer>('yt_audio', { url });
    return new Uint8Array(buf);
  } finally { off(); }
}
