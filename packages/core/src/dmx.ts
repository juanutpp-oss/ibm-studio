import type { ChannelFunction, DmxFixture, DmxScene, FixtureType, ID, SceneValues } from './types';
import { clamp } from './util';

// ---------------------------------------------------------------------------
// Biblioteca de fixtures (perfis genéricos — ajuste ao manual de cada aparelho)
// ---------------------------------------------------------------------------
export const FIXTURE_LIBRARY: Record<FixtureType, { label: string; channels: ChannelFunction[] }> = {
  par_rgb: { label: 'Par LED RGB (4ch)', channels: ['dimmer', 'red', 'green', 'blue'] },
  par_rgbw: { label: 'Par LED RGBW (5ch)', channels: ['dimmer', 'red', 'green', 'blue', 'white'] },
  par_rgbwauv: { label: 'Par LED RGBWAUV (7ch)', channels: ['dimmer', 'red', 'green', 'blue', 'white', 'amber', 'uv'] },
  moving_head: {
    label: 'Moving Head Spot (9ch)',
    channels: ['pan', 'pan_fine', 'tilt', 'tilt_fine', 'speed', 'dimmer', 'strobe', 'color_wheel', 'gobo'],
  },
  ribalta: { label: 'Ribalta LED RGB (4ch)', channels: ['dimmer', 'red', 'green', 'blue'] },
  strobo: { label: 'Strobo (2ch)', channels: ['dimmer', 'strobe'] },
  dimmer: { label: 'Canal de Dimmer (1ch)', channels: ['dimmer'] },
};

export const INTENSITY_FUNCS: ChannelFunction[] = ['dimmer'];
const COLOR_FUNCS: ChannelFunction[] = ['red', 'green', 'blue', 'white', 'amber', 'uv'];

export function fixtureFootprint(f: DmxFixture): number {
  return f.channel_map.length;
}

/** Retorna sobreposições de endereçamento DMX no patch. */
export function findPatchOverlaps(fixtures: DmxFixture[]): [ID, ID][] {
  const out: [ID, ID][] = [];
  for (let i = 0; i < fixtures.length; i++) {
    for (let j = i + 1; j < fixtures.length; j++) {
      const a = fixtures[i], b = fixtures[j];
      if (a.universe !== b.universe) continue;
      const aEnd = a.start_channel + fixtureFootprint(a) - 1;
      const bEnd = b.start_channel + fixtureFootprint(b) - 1;
      if (a.start_channel <= bEnd && b.start_channel <= aEnd) out.push([a.id, b.id]);
    }
  }
  return out;
}

export function nextFreeAddress(fixtures: DmxFixture[], universe: number, footprint: number): number {
  const used = new Uint8Array(513);
  for (const f of fixtures) if (f.universe === universe) for (let c = 0; c < fixtureFootprint(f); c++) used[f.start_channel + c] = 1;
  for (let start = 1; start + footprint - 1 <= 512; start++) {
    let ok = true;
    for (let c = 0; c < footprint; c++) if (used[start + c]) { ok = false; break; }
    if (ok) return start;
  }
  return -1;
}

// ---------------------------------------------------------------------------
// Art-Net (ArtDmx, OpCode 0x5000, Protocol 14) — UDP porta 6454
// ---------------------------------------------------------------------------
export const ARTNET_PORT = 6454;

export function buildArtDmxPacket(universe: number, data: Uint8Array, sequence = 0, physical = 0): Uint8Array {
  const length = Math.max(2, Math.min(512, data.length + (data.length % 2))); // deve ser par, 2..512
  const pkt = new Uint8Array(18 + length);
  const id = 'Art-Net\0';
  for (let i = 0; i < 8; i++) pkt[i] = id.charCodeAt(i);
  pkt[8] = 0x00; // OpCode low  (0x5000 little-endian)
  pkt[9] = 0x50; // OpCode high
  pkt[10] = 0; // ProtVerHi
  pkt[11] = 14; // ProtVerLo
  pkt[12] = sequence & 0xff;
  pkt[13] = physical & 0xff;
  pkt[14] = universe & 0xff; // SubUni (Sub-Net + Universe)
  pkt[15] = (universe >> 8) & 0x7f; // Net
  pkt[16] = (length >> 8) & 0xff; // LengthHi
  pkt[17] = length & 0xff;
  pkt.set(data.subarray(0, length), 18);
  return pkt;
}

// ---------------------------------------------------------------------------
// Renderização: valores lógicos (por fixture/função) -> frames DMX por universo
// ---------------------------------------------------------------------------
export interface RenderOptions {
  master: number; // 0..1
  groupMasters?: Record<string, number>; // 0..1
  blackout?: boolean;
}

export function renderUniverses(fixtures: DmxFixture[], values: SceneValues, opts: RenderOptions): Map<number, Uint8Array> {
  const out = new Map<number, Uint8Array>();
  for (const f of fixtures) {
    if (!out.has(f.universe)) out.set(f.universe, new Uint8Array(512));
    const frame = out.get(f.universe)!;
    const v = values[f.id] ?? {};
    const hasDimmer = f.channel_map.includes('dimmer');
    const group = f.group ? opts.groupMasters?.[f.group] ?? 1 : 1;
    const scale = opts.blackout ? 0 : clamp(opts.master, 0, 1) * clamp(group, 0, 1);
    f.channel_map.forEach((fn, i) => {
      const addr = f.start_channel - 1 + i;
      if (addr < 0 || addr > 511) return;
      let val = v[fn] ?? defaultValue(fn);
      if (INTENSITY_FUNCS.includes(fn)) val *= scale;
      else if (!hasDimmer && COLOR_FUNCS.includes(fn)) val *= scale;
      frame[addr] = clamp(Math.round(val), 0, 255);
    });
  }
  return out;
}

function defaultValue(fn: ChannelFunction): number {
  if (fn === 'pan' || fn === 'tilt') return 128;
  return 0;
}

export function lerpValues(from: SceneValues, to: SceneValues, t: number): SceneValues {
  const k = clamp(t, 0, 1);
  const out: SceneValues = {};
  const ids = new Set([...Object.keys(from), ...Object.keys(to)]);
  for (const id of ids) {
    const a = from[id] ?? {}, b = to[id] ?? {};
    const fns = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<ChannelFunction>;
    const o: Partial<Record<ChannelFunction, number>> = {};
    for (const fn of fns) {
      const va = a[fn] ?? defaultValue(fn);
      const vb = b[fn] ?? defaultValue(fn);
      o[fn] = va + (vb - va) * k;
    }
    out[id] = o;
  }
  return out;
}

/** Mescla camadas (programador/sobreposições) com prioridade HTP para intensidade e LTP para o resto. */
export function mergeValues(base: SceneValues, top: SceneValues): SceneValues {
  const out: SceneValues = structuredCloneSafe(base);
  for (const [id, fns] of Object.entries(top)) {
    out[id] = { ...(out[id] ?? {}) };
    for (const [fn, val] of Object.entries(fns) as [ChannelFunction, number][]) {
      if (fn === 'dimmer') out[id]![fn] = Math.max(out[id]![fn] ?? 0, val);
      else out[id]![fn] = val;
    }
  }
  return out;
}

function structuredCloneSafe<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

// ---------------------------------------------------------------------------
// Engine de cena (tempo injetado -> 100% testável). Rode a ~44 Hz.
// ---------------------------------------------------------------------------
export interface EngineState {
  current: SceneValues;
  fadeFrom: SceneValues;
  target: SceneValues;
  fadeStart: number;
  fadeMs: number;
  activeSceneId: ID | null;
  frozen: boolean;
  frozenValues: SceneValues | null;
  chase: { scene: DmxScene; bpm: number; startedAt: number } | null;
  programmer: SceneValues;
}

export function createEngine(): EngineState {
  return {
    current: {}, fadeFrom: {}, target: {}, fadeStart: 0, fadeMs: 0,
    activeSceneId: null, frozen: false, frozenValues: null, chase: null, programmer: {},
  };
}

export function goScene(e: EngineState, scene: DmxScene, now: number, fadeOverrideMs?: number): void {
  if (scene.category === 'chase' && scene.steps?.length) {
    e.chase = { scene, bpm: e.chase?.bpm ?? 120, startedAt: now };
    e.activeSceneId = scene.id;
    return;
  }
  e.chase = null;
  e.fadeFrom = e.current;
  e.target = scene.channel_values;
  e.fadeStart = now;
  e.fadeMs = fadeOverrideMs ?? scene.fade_in_ms;
  e.activeSceneId = scene.id;
}

export function releaseAll(e: EngineState, now: number, fadeMs = 1000): void {
  e.chase = null;
  e.fadeFrom = e.current;
  e.target = {};
  e.fadeStart = now;
  e.fadeMs = fadeMs;
  e.activeSceneId = null;
}

export function setFreeze(e: EngineState, on: boolean): void {
  e.frozen = on;
  e.frozenValues = on ? structuredCloneSafe(e.current) : null;
}

export function tickEngine(e: EngineState, now: number): SceneValues {
  if (e.frozen && e.frozenValues) return e.frozenValues;
  let base: SceneValues;
  if (e.chase) {
    const steps = e.chase.scene.steps!;
    const beatMs = 60000 / Math.max(1, e.chase.bpm);
    const idx = Math.floor((now - e.chase.startedAt) / beatMs) % steps.length;
    base = steps[idx];
  } else {
    const t = e.fadeMs > 0 ? (now - e.fadeStart) / e.fadeMs : 1;
    base = t >= 1 ? e.target : lerpValues(e.fadeFrom, e.target, easeInOut(clamp(t, 0, 1)));
  }
  e.current = mergeValues(base, e.programmer);
  return e.current;
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

/** Tap tempo: recebe timestamps dos toques e devolve BPM médio (ou null). */
export function tapTempo(taps: number[]): number | null {
  const recent = taps.slice(-6);
  if (recent.length < 2) return null;
  const intervals: number[] = [];
  for (let i = 1; i < recent.length; i++) intervals.push(recent[i] - recent[i - 1]);
  const avg = intervals.reduce((a, b) => a + b, 0) / intervals.length;
  if (avg <= 0 || avg > 3000) return null;
  return Math.round(60000 / avg);
}

/** Cor aproximada de exibição de um fixture (para o preview do palco). */
export function previewColor(f: DmxFixture, v: Partial<Record<ChannelFunction, number>> | undefined, scale = 1): { r: number; g: number; b: number; a: number } {
  const val = v ?? {};
  const dim = f.channel_map.includes('dimmer') ? (val.dimmer ?? 0) / 255 : 1;
  const w = (val.white ?? 0) + (val.amber ?? 0) * 0.6;
  let r = (val.red ?? 0) + w + (val.amber ?? 0) * 0.4 + (val.uv ?? 0) * 0.3;
  let g = (val.green ?? 0) + w * 0.9;
  let b = (val.blue ?? 0) + w * 0.8 + (val.uv ?? 0) * 0.6;
  if (f.type === 'moving_head' || f.type === 'strobo' || f.type === 'dimmer') { r = g = b = 255; }
  const k = dim * scale;
  return { r: clamp(r * k, 0, 255), g: clamp(g * k, 0, 255), b: clamp(b * k, 0, 255), a: clamp(dim * scale, 0, 1) };
}
