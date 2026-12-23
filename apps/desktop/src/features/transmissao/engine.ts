// Motor do estúdio de transmissão: captura (câmeras/tela), desenho das cenas em canvas,
// mixer de áudio (Web Audio) e gravação (MediaRecorder). Tudo roda dentro do app.
import { containFit, stripComments, coverCrop, gradientStops, wrapLines, type BroadcastScene, type BroadcastSource } from '@ibm/core';
import type { ProjectionState } from '../projecao/state';

export const OUT_W = 1280, OUT_H = 720;

// ---------- captura de vídeo ----------
const videos = new Map<string, HTMLVideoElement>(); // chave: "cam:<deviceId>" | "screen"
const images = new Map<string, HTMLImageElement>();

function videoFor(stream: MediaStream): HTMLVideoElement {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.srcObject = stream;
  void v.play().catch(() => {});
  return v;
}
export async function listDevices() {
  const all = await navigator.mediaDevices.enumerateDevices();
  return { cameras: all.filter((d) => d.kind === 'videoinput'), mics: all.filter((d) => d.kind === 'audioinput') };
}
/** Pede permissão uma vez para os nomes dos aparelhos aparecerem. */
export async function unlockDeviceLabels() {
  const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: true }).catch(() => navigator.mediaDevices.getUserMedia({ video: true }));
  s.getTracks().forEach((t) => t.stop());
}
export async function ensureCamera(deviceId?: string): Promise<void> {
  const key = `cam:${deviceId ?? ''}`;
  if (videos.has(key)) return;
  const stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: deviceId ? { exact: deviceId } : undefined, width: { ideal: 1920 }, height: { ideal: 1080 } } });
  videos.set(key, videoFor(stream));
}
export async function startScreen(): Promise<void> {
  stopVideo('screen');
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
  stream.getVideoTracks()[0]?.addEventListener('ended', () => videos.delete('screen'));
  videos.set('screen', videoFor(stream));
}
export function stopVideo(key: string) {
  const v = videos.get(key);
  (v?.srcObject as MediaStream | null)?.getTracks().forEach((t) => t.stop());
  videos.delete(key);
}
export const hasVideo = (key: string) => videos.has(key);
function imageFor(url: string): HTMLImageElement | null {
  let img = images.get(url);
  if (!img) { img = new Image(); img.src = url; images.set(url, img); if (images.size > 40) images.delete(images.keys().next().value!); }
  return img.complete && img.naturalWidth ? img : null;
}

// ---------- desenho ----------
function placeholder(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, label: string) {
  ctx.fillStyle = '#111827'; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#334155'; ctx.setLineDash([8, 6]); ctx.strokeRect(x + 4, y + 4, w - 8, h - 8); ctx.setLineDash([]);
  ctx.fillStyle = '#64748b'; ctx.font = `600 ${Math.max(12, h * 0.06)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2);
}
function fillBackground(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, css?: string) {
  const stops = css ? gradientStops(css) : [];
  if (css && /gradient/.test(css) && stops.length >= 2) {
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
    ctx.fillStyle = g;
  } else ctx.fillStyle = css && !/gradient|url\(/.test(css) ? css : '#000';
  ctx.fillRect(x, y, w, h);
}
function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, h: number, o: { size: number; color: string; weight?: number; family?: string; shadow?: boolean; box?: string; align?: CanvasTextAlign; valign?: 'top' | 'middle' | 'bottom' }) {
  let size = o.size;
  const font = (s: number) => `${o.weight ?? 700} ${s}px ${o.family || 'system-ui, sans-serif'}`;
  let lines: string[] = [];
  for (let i = 0; i < 8; i++) { // diminui até caber
    ctx.font = font(size);
    lines = wrapLines(text, w * 0.92, (s) => ctx.measureText(s).width);
    if (lines.length * size * 1.25 <= h * 0.9 || size < 12) break;
    size *= 0.85;
  }
  const lh = size * 1.25, total = lines.length * lh;
  const top = o.valign === 'top' ? y + h * 0.05 : o.valign === 'bottom' ? y + h * 0.95 - total : y + (h - total) / 2;
  if (o.box && o.box !== 'transparent') { ctx.fillStyle = o.box; ctx.fillRect(x, y, w, h); }
  ctx.font = font(size); ctx.textBaseline = 'top'; ctx.textAlign = o.align ?? 'center';
  const tx = ctx.textAlign === 'left' ? x + w * 0.04 : ctx.textAlign === 'right' ? x + w * 0.96 : x + w / 2;
  if (o.shadow !== false) { ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = size * 0.15; ctx.shadowOffsetY = size * 0.04; }
  ctx.fillStyle = o.color;
  lines.forEach((l, i) => ctx.fillText(l, tx, top + i * lh));
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
}

function drawSource(ctx: CanvasRenderingContext2D, src: BroadcastSource, proj: ProjectionState, W: number, H: number) {
  const x = src.rect.x * W, y = src.rect.y * H, w = src.rect.w * W, h = src.rect.h * H;
  switch (src.kind) {
    case 'color': ctx.fillStyle = src.value || '#000'; ctx.fillRect(x, y, w, h); break;
    case 'camera': case 'screen': {
      const v = videos.get(src.kind === 'screen' ? 'screen' : `cam:${src.value ?? ''}`);
      if (!v || v.readyState < 2) { placeholder(ctx, x, y, w, h, src.kind === 'screen' ? 'Tela: clique em “Capturar tela”' : 'Câmera desligada'); break; }
      const c = coverCrop(v.videoWidth, v.videoHeight, w, h);
      ctx.drawImage(v, c.sx, c.sy, c.sw, c.sh, x, y, w, h);
      break;
    }
    case 'image': {
      const img = src.value ? imageFor(src.value) : null;
      if (!img) { placeholder(ctx, x, y, w, h, 'Escolha uma imagem'); break; }
      const f = containFit(img.naturalWidth, img.naturalHeight, w, h);
      ctx.drawImage(img, x + f.dx, y + f.dy, f.dw, f.dh);
      break;
    }
    case 'text':
      drawText(ctx, src.value || '', x, y, w, h, { size: h * 0.42 * (src.fontScale ?? 1), color: src.color || '#fff', box: src.background, shadow: true });
      break;
    case 'telao': {
      if (proj.blackout) { if (src.style === 'full') { ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, h); } break; }
      const t = proj.theme;
      if (src.style === 'full') {
        fillBackground(ctx, x, y, w, h, proj.background?.kind === 'color' || proj.background?.kind === 'gradient' ? proj.background.value : t?.bg_color);
        const bgImg = proj.background?.kind === 'image' ? imageFor(proj.background.value) : null;
        if (bgImg) { const c = coverCrop(bgImg.naturalWidth, bgImg.naturalHeight, w, h); ctx.drawImage(bgImg, c.sx, c.sy, c.sw, c.sh, x, y, w, h); }
        const m = proj.media?.kind === 'image' ? imageFor(proj.media.url) : null;
        if (m) { const f = containFit(m.naturalWidth, m.naturalHeight, w, h); ctx.drawImage(m, x + f.dx, y + f.dy, f.dw, f.dh); }
      }
      const tx = proj.text;
      const lyric = tx?.text ? stripComments(tx.text) : '';
      if (!tx || !lyric || proj.hideText) break;
      const body = t?.style?.uppercase ? lyric.toUpperCase() : lyric;
      if (src.style === 'lower') {
        const bh = h * 0.3, by = y + h - bh - h * 0.04;
        const g = ctx.createLinearGradient(0, by - bh * 0.3, 0, y + h);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.35, 'rgba(0,0,0,.72)'); g.addColorStop(1, 'rgba(0,0,0,.85)');
        ctx.fillStyle = g; ctx.fillRect(x, by - bh * 0.3, w, y + h - (by - bh * 0.3));
        drawText(ctx, body, x + w * 0.05, by, w * 0.9, bh * (tx.reference ? 0.78 : 1), { size: bh * 0.3, color: '#fff', weight: t?.style?.weight ?? 700, family: t?.font_family });
        if (tx.reference) drawText(ctx, tx.reference, x + w * 0.05, by + bh * 0.76, w * 0.9, bh * 0.24, { size: bh * 0.14, color: '#cbd5e1', weight: 600 });
      } else {
        const valign = t?.alignment === 'top' ? 'top' : t?.alignment === 'bottom' ? 'bottom' : 'middle';
        drawText(ctx, body, x + w * 0.06, y + h * 0.06, w * 0.88, h * (tx.reference ? 0.76 : 0.88), { size: (t?.font_size ?? 56) * (h / 1080) * 1.4, color: t?.text_color || '#fff', weight: t?.style?.weight, family: t?.font_family, shadow: t?.style?.shadow !== false, box: t?.style?.box, align: t?.style?.text_align, valign });
        if (tx.reference) drawText(ctx, tx.reference, x, y + h * 0.84, w, h * 0.1, { size: h * 0.045, color: t?.text_color || '#fff', weight: 600 });
      }
      break;
    }
  }
}

export function drawScene(ctx: CanvasRenderingContext2D, scene: BroadcastScene | undefined, proj: ProjectionState, W = ctx.canvas.width, H = ctx.canvas.height) {
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (!scene) return;
  for (const s of scene.sources) if (s.visible) drawSource(ctx, s, proj, W, H);
}

// ---------- áudio ----------
export interface AudioInput { id: string; label: string; gain: GainNode; analyser: AnalyserNode; stream: MediaStream }
let actx: AudioContext | null = null;
let mixDest: MediaStreamAudioDestinationNode | null = null;
export const audioInputs = new Map<string, AudioInput>();
function audio() {
  if (!actx) {
    actx = new AudioContext();
    mixDest = actx.createMediaStreamDestination();
    // fonte de silêncio sempre ligada: sem ela, sem microfone, a saída não gera amostras e o gravador não solta nada
    const silence = actx.createConstantSource();
    silence.offset.value = 0;
    silence.connect(mixDest);
    silence.start();
  }
  return { ctx: actx, dest: mixDest! };
}
export async function addAudioInput(deviceId: string, label: string): Promise<AudioInput> {
  const existing = audioInputs.get(deviceId);
  if (existing) return existing;
  const { ctx, dest } = audio();
  await ctx.resume();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: deviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const srcNode = ctx.createMediaStreamSource(stream);
  const gain = ctx.createGain(), analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  srcNode.connect(gain); gain.connect(analyser); gain.connect(dest); // não liga nas caixas (evita microfonia)
  const inp = { id: deviceId, label, gain, analyser, stream };
  audioInputs.set(deviceId, inp);
  return inp;
}
export function removeAudioInput(id: string) {
  const a = audioInputs.get(id);
  a?.stream.getTracks().forEach((t) => t.stop());
  a?.gain.disconnect();
  audioInputs.delete(id);
}
const meterBuf = new Float32Array(512);
/** Nível de pico 0..1 de uma entrada. */
export function level(a: AudioInput): number {
  a.analyser.getFloatTimeDomainData(meterBuf);
  let peak = 0;
  for (const v of meterBuf) peak = Math.max(peak, Math.abs(v));
  return Math.min(1, peak);
}

// ---------- gravação ----------
export function startRecording(canvas: HTMLCanvasElement, onChunk: (b: Blob) => void, onStop: () => void, o: { mime?: string; slice?: number; bps?: number } = {}): MediaRecorder {
  const { ctx, dest } = audio();
  // sem nenhuma entrada de áudio o AudioContext nasce suspenso e o gravador fica esperando som:
  // acordar aqui (o clique em Gravar/Iniciar live libera o áudio)
  void ctx.resume();
  const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const rec = new MediaRecorder(stream, { mimeType: (o.mime ?? recordingMime()) || undefined, videoBitsPerSecond: o.bps ?? 4_500_000, audioBitsPerSecond: 192_000 });
  rec.ondataavailable = (e) => { if (e.data.size) onChunk(e.data); };
  rec.onstop = onStop;
  rec.start(o.slice ?? 2000);
  return rec;
}
/** Para a live: WebM (fácil de ler aos pedaços pelo ffmpeg). H.264 dentro do WebM pesa menos para converter. */
export const liveMime = () => ['video/webm;codecs=h264,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
export const recordingMime = () => ['video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
