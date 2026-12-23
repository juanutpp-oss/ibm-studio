/// <reference path="./signalsmith.d.ts" />
/**
 * Motor do player de estudo: N faixas mono tocando juntas, com tom e velocidade independentes
 * (Signalsmith Stretch, MIT, num AudioWorklet), volume/mudo/solo por faixa e repetição de trecho.
 */
import SignalsmithStretch from 'signalsmith-stretch';

type StretchNode = AudioWorkletNode & {
  inputTime: number;
  schedule: (o: Record<string, number | boolean>) => void;
  start: (when?: number) => void;
  stop: (when?: number) => void;
  addBuffers: (b: Float32Array[]) => Promise<number>;
  dropBuffers: () => Promise<unknown>;
  setUpdateInterval: (s: number, cb?: (t: number) => void) => void;
};

function toMono(b: AudioBuffer): Float32Array {
  if (b.numberOfChannels === 1) return b.getChannelData(0).slice();
  const l = b.getChannelData(0), r = b.getChannelData(1), m = new Float32Array(b.length);
  for (let i = 0; i < m.length; i++) m[i] = (l[i] + r[i]) * 0.5;
  return m;
}

async function atRate(b: AudioBuffer, rate: number): Promise<AudioBuffer> {
  if (b.sampleRate === rate) return b;
  const off = new OfflineAudioContext(b.numberOfChannels, Math.ceil((b.length * rate) / b.sampleRate), rate);
  const src = off.createBufferSource(); src.buffer = b; src.connect(off.destination); src.start();
  return off.startRendering();
}

export class StudyEngine {
  readonly ctx: AudioContext;
  private node: StretchNode | null = null;
  private gains: GainNode[] = [];
  private master: GainNode;
  private vols: number[] = [];
  private muted: boolean[] = [];
  private solo: boolean[] = [];
  duration = 0;
  playing = false;
  private pos = 0;
  rate = 1;
  semitones = 0;
  loop: [number, number] | null = null;
  onTime: ((t: number) => void) | null = null;

  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'playback' });
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
  }

  async load(buffers: AudioBuffer[]): Promise<void> {
    this.stop();
    this.node?.disconnect(); this.gains.forEach((g) => g.disconnect());
    const n = buffers.length;
    const mono = await Promise.all(buffers.map(async (b) => toMono(await atRate(b, this.ctx.sampleRate))));
    const len = Math.max(...mono.map((m) => m.length));
    const same = mono.map((m) => { if (m.length === len) return m; const x = new Float32Array(len); x.set(m); return x; });
    // numberOfInputs 1 (sem nada ligado): com 0 entradas o Chrome não chama o processador.
    this.node = (await SignalsmithStretch(this.ctx, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [n] })) as StretchNode;
    await this.node.addBuffers(same);
    const split = this.ctx.createChannelSplitter(n);
    this.node.connect(split);
    this.gains = same.map((_, i) => { const g = this.ctx.createGain(); split.connect(g, i); g.connect(this.master); return g; });
    this.vols = same.map(() => 1); this.muted = same.map(() => false); this.solo = same.map(() => false);
    this.duration = len / this.ctx.sampleRate;
    this.pos = 0;
    this.node.setUpdateInterval(0.1, (t) => {
      this.pos = t;
      if (this.loop && this.playing && t >= this.loop[1]) this.seek(this.loop[0]);
      else if (!this.loop && this.playing && t >= this.duration) { this.pause(); this.pos = 0; }
      this.onTime?.(this.pos);
    });
  }

  get time(): number { return this.pos; }

  play(): void {
    if (!this.node) return;
    void this.ctx.resume();
    this.node.schedule({ active: true, input: this.pos, rate: this.rate, semitones: this.semitones, output: this.ctx.currentTime });
    this.playing = true;
  }
  pause(): void {
    if (!this.node) return;
    this.node.schedule({ active: false, output: this.ctx.currentTime });
    this.playing = false;
  }
  stop(): void { if (this.playing) this.pause(); this.pos = 0; }
  seek(t: number): void {
    this.pos = Math.max(0, Math.min(this.duration, t));
    this.node?.schedule({ input: this.pos, output: this.ctx.currentTime });
    this.onTime?.(this.pos);
  }
  setRate(r: number): void { this.rate = r; this.node?.schedule({ rate: r, output: this.ctx.currentTime }); }
  setSemitones(s: number): void { this.semitones = s; this.node?.schedule({ semitones: s, output: this.ctx.currentTime }); }
  setLoop(l: [number, number] | null): void { this.loop = l && l[1] - l[0] >= 0.5 ? l : null; }

  setVolume(i: number, v: number): void { this.vols[i] = v; this.applyGains(); }
  setMuted(i: number, m: boolean): void { this.muted[i] = m; this.applyGains(); }
  setSolo(i: number, s: boolean): void { this.solo[i] = s; this.applyGains(); }
  private applyGains(): void {
    const anySolo = this.solo.some(Boolean);
    this.gains.forEach((g, i) => {
      const on = anySolo ? this.solo[i] : !this.muted[i];
      g.gain.setTargetAtTime(on ? this.vols[i] : 0, this.ctx.currentTime, 0.02);
    });
  }

  async dispose(): Promise<void> {
    this.pause();
    this.node?.disconnect();
    await this.ctx.close().catch(() => undefined);
  }
}
