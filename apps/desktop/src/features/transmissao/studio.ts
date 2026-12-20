// Estado do estúdio (salvo neste computador) e o "motor" que continua rodando
// mesmo quando o operador troca de menu (a gravação não para).
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { defaultScenes, type BroadcastScene, type BroadcastSource } from '@ibm/core';
import { useProjection } from '../projecao/state';
import { recOpen, recWrite, saveBlob } from '../../lib/platform';
import { drawScene, OUT_H, OUT_W, recordingMime, startRecording } from './engine';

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
  set: (p) => set(p),
  updateScene: (id, fn) => set({ scenes: get().scenes.map((s) => (s.id === id ? fn(s) : s)) }),
  updateSource: (sceneId, srcId, p) => get().updateScene(sceneId, (sc) => ({ ...sc, sources: sc.sources.map((x) => (x.id === srcId ? { ...x, ...p } : x)) })),
}), {
  name: 'ibm-broadcast',
  partialize: ({ scenes, previewId, programId, fadeMs, obsUrl, obsFollow }) => ({ scenes, previewId, programId, fadeMs, obsUrl, obsFollow }),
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
