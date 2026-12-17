// Runtime DMX: engine de cenas (core) rodando a ~44 Hz, com saída Art-Net via backend Rust (Tauri).
import { create } from 'zustand';
import {
  createEngine, goScene, releaseAll, renderUniverses, setFreeze, tickEngine,
  type ChannelFunction, type ID, type SceneValues,
} from '@ibm/core';
import { studioStore } from '@ibm/data';
import { artnetSend, isTauri } from '../../lib/platform';
import { useHardware } from '../../lib/status';

export interface DmxUiState {
  activeSceneId: ID | null;
  master: number;
  groupMasters: Record<string, number>;
  blackout: boolean;
  frozen: boolean;
  stageDim: number; // 1 = normal; 0.3 = reduzido em 70%
  bpm: number;
  values: SceneValues; // valores lógicos do último frame
  universes: Record<number, number[]>; // snapshot para o monitor de canais
  programmer: SceneValues;
}

export const useDmx = create<DmxUiState>(() => ({
  activeSceneId: null, master: 1, groupMasters: {}, blackout: false, frozen: false, stageDim: 1, bpm: 120,
  values: {}, universes: {}, programmer: {},
}));

const engine = createEngine();
let dimAnim: { from: number; to: number; start: number; ms: number } | null = null;
let seq = 0;

export function triggerScene(id: ID, fadeMs?: number) {
  const scene = studioStore.getState().scenes.find((s) => s.id === id);
  if (!scene) return;
  if (engine.chase) engine.chase.bpm = useDmx.getState().bpm;
  goScene(engine, scene, performance.now(), fadeMs);
  if (engine.chase) engine.chase.bpm = useDmx.getState().bpm;
  useDmx.setState({ activeSceneId: id });
}
export function releaseScene(fadeMs = 1500) {
  releaseAll(engine, performance.now(), fadeMs);
  useDmx.setState({ activeSceneId: null });
}
export function setStageDim(to: number, ms = 1500) {
  dimAnim = { from: useDmx.getState().stageDim, to, start: performance.now(), ms };
}
export function toggleBlackout(force?: boolean) {
  useDmx.setState((s) => ({ blackout: force ?? !s.blackout }));
}
export function toggleFreeze() {
  const on = !useDmx.getState().frozen;
  setFreeze(engine, on);
  useDmx.setState({ frozen: on });
}
export function setMaster(v: number) { useDmx.setState({ master: v }); }
export function setGroupMaster(g: string, v: number) { useDmx.setState((s) => ({ groupMasters: { ...s.groupMasters, [g]: v } })); }
export function setBpm(bpm: number) {
  useDmx.setState({ bpm });
  if (engine.chase) engine.chase.bpm = bpm;
}
export function setProgrammer(fixtureIds: ID[], fn: ChannelFunction, value: number) {
  const p = { ...engine.programmer };
  for (const id of fixtureIds) p[id] = { ...(p[id] ?? {}), [fn]: value };
  engine.programmer = p;
  useDmx.setState({ programmer: p });
}
export function clearProgrammer() {
  engine.programmer = {};
  useDmx.setState({ programmer: {} });
}
/** Valores atuais (para "Gravar cena"). */
export function snapshotValues(): SceneValues {
  return JSON.parse(JSON.stringify(engine.current));
}

let started = false;
export function startDmxRuntime(): () => void {
  if (started) return () => {};
  started = true;
  let frames = 0;
  let lastUi = 0;
  let lastFpsAt = performance.now();
  const fps = studioStore.getState().settings.dmx.fps || 44;
  const timer = setInterval(() => {
    const now = performance.now();
    const ui = useDmx.getState();
    if (dimAnim) {
      const t = Math.min(1, (now - dimAnim.start) / dimAnim.ms);
      useDmx.setState({ stageDim: dimAnim.from + (dimAnim.to - dimAnim.from) * t });
      if (t >= 1) dimAnim = null;
    }
    const values = tickEngine(engine, now);
    const { fixtures, settings } = studioStore.getState();
    const universes = renderUniverses(fixtures, values, { master: ui.master * ui.stageDim, groupMasters: ui.groupMasters, blackout: ui.blackout });
    let sending = false;
    if (settings.dmx.output === 'artnet' && isTauri()) {
      for (const [u, data] of universes) void artnetSend(settings.dmx.target_ip, u + settings.dmx.universe, data).catch(() => {});
      sending = true;
      seq = (seq + 1) % 256;
    }
    frames++;
    if (now - lastUi > 66) {
      lastUi = now;
      const snap: Record<number, number[]> = {};
      for (const [u, d] of universes) snap[u] = Array.from(d);
      useDmx.setState({ values, universes: snap });
    }
    if (now - lastFpsAt > 1000) {
      useHardware.getState().set({ dmxFps: frames, dmxSending: sending });
      frames = 0;
      lastFpsAt = now;
    }
  }, 1000 / fps);
  return () => { clearInterval(timer); started = false; };
}
