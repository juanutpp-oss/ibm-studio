// Estado do estúdio (salvo neste computador) e o "motor" que continua rodando
// mesmo quando o operador troca de menu (a gravação não para).
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { defaultScenes, type BroadcastScene, type BroadcastSource } from '@ibm/core';
import { useProjection } from '../projecao/state';
import { liveStart, liveStop, liveWrite, onLiveStatus, recOpen, recWrite, saveBlob } from '../../lib/platform';
import { drawScene, liveMime, OUT_H, OUT_W, recordingMime, startRecording } from './engine';

interface BroadcastStore {
  scenes: BroadcastScene[];
  previewId: string;
  programId: string;
  fadeMs: number;
  obsUrl: string;
  obsPassword: string;
  /** Trocar a cena do OBS junto quando trocar a cena aqui (pelo mesmo nome). */
  obsFollow: boolean;
  recording: boolean;
  recStartedAt: number | null;
  live: 'off' | 'starting' | 'on' | 'stopping';
  liveStartedAt: number | null;
  /** Última linha de estatística do ffmpeg / aviso. */
  liveStats: string;
  liveError: string | null;
  /** Bytes esperando para subir (internet lenta quando cresce). */
  liveBacklog: number;
  liveEncoder: string;
  liveServer: string;
  liveKey: string;
  liveKbps: number;
  /** Onde a última gravação foi salva / mensagem de erro. */
  recInfo: string | null;
  transition: { from: string; to: string; start: number; ms: number } | null;
  set(p: Partial<BroadcastStore>): void;
  updateScene(id: string, fn: (s: BroadcastScene) => BroadcastScene): void;
  updateSource(sceneId: string, srcId: string, p: Partial<BroadcastSource>): void;
}

const first = defaultScenes();
export const useBroadcast = create<BroadcastStore>()(persist((set, get) => ({
  scenes: first, previewId: first[1].id, programId: first[0].id, fadeMs: 600,
  obsUrl: 'ws://127.0.0.1:4455', obsPassword: '', obsFollow: false,
  recording: false, recStartedAt: null, recInfo: null, transition: null,
  live: 'off', liveStartedAt: null, liveStats: '', liveError: null, liveBacklog: 0, liveEncoder: '',
  liveServer: 'rtmp://a.rtmp.youtube.com/live2', liveKey: '', liveKbps: 4500,
  set: (p) => set(p),
  updateScene: (id, fn) => set({ scenes: get().scenes.map((s) => (s.id === id ? fn(s) : s)) }),
  updateSource: (sceneId, srcId, p) => get().updateScene(sceneId, (sc) => ({ ...sc, sources: sc.sources.map((x) => (x.id === srcId ? { ...x, ...p } : x)) })),
}), {
  name: 'ibm-broadcast',
  // a chave da live fica só neste computador (localStorage), nunca vai para a nuvem
  partialize: ({ scenes, previewId, programId, fadeMs, obsUrl, obsFollow, liveServer, liveKey, liveKbps }) => ({ scenes, previewId, programId, fadeMs, obsUrl, obsFollow, liveServer, liveKey, liveKbps }),
}));

// ---------- motor ----------
const mk = (w = OUT_W, h = OUT_H) => Object.assign(document.createElement('canvas'), { width: w, height: h });
export const programCanvas = mk();
export const previewCanvas = mk(640, 360);
const scratch = mk();
let timer: number | null = null;
let recorder: MediaRecorder | null = null;
export let previewVisible = false;
export const setPreviewVisible = (v: boolean) => { previewVisible = v; };

function tick() {
  const b = useBroadcast.getState(), proj = useProjection.getState();
  const scene = (id: string) => b.scenes.find((s) => s.id === id);
  const pctx = programCanvas.getContext('2d')!;
  const tr = b.transition;
  if (tr) {
    const t = Math.min(1, (performance.now() - tr.start) / tr.ms);
    drawScene(pctx, scene(tr.from), proj);
    drawScene(scratch.getContext('2d')!, scene(tr.to), proj);
    pctx.globalAlpha = t; pctx.drawImage(scratch, 0, 0); pctx.globalAlpha = 1;
    if (t >= 1) b.set({ transition: null, programId: tr.to });
  } else drawScene(pctx, scene(b.programId), proj);
  if (previewVisible) drawScene(previewCanvas.getContext('2d')!, scene(b.previewId), proj);
}
/** Liga o motor uma vez (30 quadros/s). */
export function startStudio() { if (timer == null) timer = window.setInterval(tick, 1000 / 30); }

/** Corte (ms = 0) ou esmaecer da prévia para o programa. */
export function take(ms = useBroadcast.getState().fadeMs) {
  const b = useBroadcast.getState();
  if (b.transition || b.previewId === b.programId) return;
  const old = b.programId;
  if (ms <= 0) b.set({ programId: b.previewId, previewId: old });
  else b.set({ transition: { from: old, to: b.previewId, start: performance.now(), ms }, previewId: old });
  return b.scenes.find((s) => s.id === b.previewId)?.name;
}

export async function toggleRecording() {
  const b = useBroadcast.getState();
  if (recorder) { recorder.stop(); recorder = null; b.set({ recording: false, recStartedAt: null }); return; }
  startStudio();
  const d = new Date(), p = (n: number) => String(n).padStart(2, '0');
  const name = `Culto ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}h${p(d.getMinutes())}.${recordingMime().includes('mp4') ? 'mp4' : 'webm'}`;
  const path = await recOpen(name).catch((e) => { b.set({ recInfo: `Não consegui criar o arquivo: ${e}` }); return undefined; });
  if (path === undefined) return;
  // no app: grava aos pedaços no disco; no navegador: junta na memória e baixa no fim
  const mem: Blob[] = [];
  let chain = Promise.resolve();
  recorder = startRecording(programCanvas, (chunk) => {
    if (!path) { mem.push(chunk); return; }
    chain = chain.then(async () => recWrite(path, new Uint8Array(await chunk.arrayBuffer()))).catch((e) => b.set({ recInfo: `Erro ao gravar no disco: ${e}` }));
  }, () => {
    if (path) void chain.then(() => b.set({ recInfo: `Gravação salva em ${path}` }));
    else { void saveBlob(new Blob(mem, { type: recordingMime() }), name); b.set({ recInfo: `Gravação baixada: ${name}` }); }
  });
  b.set({ recording: true, recStartedAt: Date.now(), recInfo: null });
}

// ---------- live direta ----------
let liveRec: MediaRecorder | null = null;
let liveUnsub: (() => void) | null = null;
const errorLine = (t: string) => /error|failed|refused|denied|invalid|unauthori|timed out|could not|cannot/i.test(t);

export async function startLive() {
  const b = useBroadcast.getState();
  if (b.live !== 'off') return;
  if (!b.liveKey.trim()) { b.set({ liveError: 'Cole a chave de transmissão (stream key) do YouTube ou do Facebook.' }); return; }
  startStudio();
  b.set({ live: 'starting', liveError: null, liveStats: 'Preparando o codificador de vídeo...', liveBacklog: 0 });
  try {
    liveUnsub?.();
    liveUnsub = await onLiveStatus((e) => {
      const s = useBroadcast.getState();
      if (e.kind === 'stats') s.set({ liveStats: e.text });
      else if (e.kind === 'log' && errorLine(e.text)) s.set({ liveError: e.text });
      else if (e.kind === 'ended' && s.live !== 'off') {
        liveRec?.state === 'recording' && liveRec.stop(); liveRec = null;
        const ok = s.live === 'stopping';
        s.set({ live: 'off', liveStartedAt: null, liveError: ok ? s.liveError : (s.liveError ?? `A live caiu (código ${e.text || '?'}). Confira a internet e a chave.`) });
      }
    });
    const enc = await liveStart(b.liveServer, b.liveKey, b.liveKbps, 30);
    let chain = Promise.resolve();
    liveRec = startRecording(programCanvas, (chunk) => {
      chain = chain.then(async () => {
        const backlog = await liveWrite(new Uint8Array(await chunk.arrayBuffer()));
        useBroadcast.getState().set({ liveBacklog: backlog });
      }).catch((e) => useBroadcast.getState().set({ liveError: String(e) }));
    }, () => {}, { mime: liveMime(), slice: 500, bps: Math.round(b.liveKbps * 1000 * 1.4) });
    useBroadcast.getState().set({ live: 'on', liveStartedAt: Date.now(), liveEncoder: enc });
  } catch (e) {
    liveRec?.stop(); liveRec = null;
    useBroadcast.getState().set({ live: 'off', liveError: e instanceof Error ? e.message : String(e) });
  }
}

export async function stopLive() {
  const b = useBroadcast.getState();
  if (b.live === 'off') return;
  b.set({ live: 'stopping' });
  if (liveRec?.state === 'recording') liveRec.stop();
  liveRec = null;
  await new Promise((r) => setTimeout(r, 700)); // último pedaço
  await liveStop().catch(() => {});
  useBroadcast.getState().set({ live: 'off', liveStartedAt: null, liveBacklog: 0 });
}
