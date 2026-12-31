/// <reference lib="webworker" />
/// <reference path="./assets.d.ts" />
/**
 * Separação de faixas fora da tela (não trava o app): SCNet (pesos MIT, arquivo conferido por SHA-256)
 * no onnxruntime-web, depois cada faixa vira Opus (WebCodecs) num .ogg pequeno.
 */
import separate from '@audio/neural-separate';
import resampleSinc from '@audio/resample-sinc';
import { muxOggOpus } from '@ibm/core';
// O .wasm do onnxruntime vai junto do app (não baixa de CDN de terceiros).
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
// Versão para a placa de vídeo (WebGPU): ~2× mais rápida nas medições dos autores do pacote.
import ortWasmGpu from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';

export type StemWorkerIn = { channels: Float32Array[]; sampleRate: number };
export type StemWorkerOut =
  | { type: 'progress'; phase: 'model' | 'separate' | 'encode'; done: number; total: number; device?: 'webgpu' | 'wasm' }
  | { type: 'done'; stems: Record<string, Uint8Array>; durationSec: number }
  | { type: 'error'; message: string };

const post = (m: StemWorkerOut, transfer: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, transfer);

async function encodeOpus(ch: Float32Array[], rate: number): Promise<Uint8Array> {
  const OUT = 48000;
  const data = rate === OUT ? ch : ch.map((c) => resampleSinc(c, { from: rate, to: OUT }));
  const packets: Uint8Array[] = [];
  let preSkip = 312;
  let failed: unknown = null;
  const enc = new AudioEncoder({
    output: (chunk, meta) => {
      const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b); packets.push(b);
      const desc = meta?.decoderConfig?.description;
      if (desc && desc.byteLength >= 12) preSkip = new DataView(desc instanceof ArrayBuffer ? desc : (desc as ArrayBufferView).buffer).getUint16(10, true);
    },
    error: (e) => { failed = e; },
  });
  enc.configure({ codec: 'opus', sampleRate: OUT, numberOfChannels: data.length, bitrate: 96000 });
  const n = data[0].length, block = OUT; // 1 s por vez
  for (let s = 0; s < n; s += block) {
    const len = Math.min(block, n - s);
    const planar = new Float32Array(len * data.length);
    data.forEach((c, i) => planar.set(c.subarray(s, s + len), i * len));
    const ad = new AudioData({ format: 'f32-planar', sampleRate: OUT, numberOfFrames: len, numberOfChannels: data.length, timestamp: Math.round((s / OUT) * 1e6), data: planar });
    enc.encode(ad); ad.close();
  }
  await enc.flush(); enc.close();
  if (failed) throw failed;
  return muxOggOpus(packets, { channels: data.length, preSkip, inputRate: rate });
}

async function gpuOk(): Promise<boolean> {
  try {
    const gpu = (self.navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    return !!(gpu && (await gpu.requestAdapter()));
  } catch { return false; }
}

self.onmessage = async (ev: MessageEvent<StemWorkerIn>) => {
  try {
    if (typeof AudioEncoder === 'undefined') throw new Error('Este navegador não tem o codificador de áudio (WebCodecs). Use o app do computador ou o Chrome/Edge atualizado.');
    const { channels, sampleRate } = ev.data;
    let device: 'webgpu' | 'wasm' = (await gpuOk()) ? 'webgpu' : 'wasm';
    const run = (d: 'webgpu' | 'wasm') => {
      post({ type: 'progress', phase: 'model', done: 0, total: 1, device: d });
      return separate(channels, {
        sampleRate, model: 'scnet', device: d, wasmPaths: { wasm: d === 'webgpu' ? ortWasmGpu : ortWasm },
        step: 0.5, // metade do tempo, ~0,1 dB a menos (medido pelos autores do pacote)
        progress: (p: { chunk: number; totalChunks: number }) => post({ type: 'progress', phase: 'separate', done: p.chunk, total: p.totalChunks, device: d }),
      } as Parameters<typeof separate>[1]);
    };
    let res: Awaited<ReturnType<typeof run>>;
    try { res = await run(device); } catch (e) {
      if (device !== 'webgpu') throw e;
      device = 'wasm'; res = await run('wasm'); // placa de vídeo falhou: segue pelo processador
    }
    const { stems, sampleRate: outRate } = res;
    const keys = Object.keys(stems);
    const out: Record<string, Uint8Array> = {};
    for (let i = 0; i < keys.length; i++) {
      post({ type: 'progress', phase: 'encode', done: i, total: keys.length });
      out[keys[i]] = await encodeOpus(stems[keys[i]] as Float32Array[], outRate ?? sampleRate);
    }
    post({ type: 'done', stems: out, durationSec: channels[0].length / sampleRate }, Object.values(out).map((b) => b.buffer));
  } catch (e) {
    post({ type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
