/**
 * Aba Estudos: faixas separadas (voz, bateria, baixo, harmonia) de uma música.
 * - Separar: no computador (Web Worker + onnxruntime-web, modelo SCNet de licença MIT).
 * - Guardar: Storage privado `song-files/stems/<música>/...ogg` + tabela `song_stems` (SQL 0016).
 * - Ouvir: baixa uma vez e guarda no aparelho (Cache API), para não gastar internet de novo.
 */
import { demuxOggOpus } from '@ibm/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import { create } from 'zustand';
import { cloudDb, useAuth } from './auth';
import type { StemWorkerIn, StemWorkerOut } from './stemWorker';

export const STEM_KEYS = ['vocals', 'drums', 'bass', 'other'] as const;
export type StemKey = (typeof STEM_KEYS)[number];
export const STEM_LABELS: Record<StemKey, string> = { vocals: 'Voz', drums: 'Bateria', bass: 'Baixo', other: 'Harmonia' };
export const STEM_HINTS: Record<StemKey, string> = { vocals: 'vozes', drums: 'bateria e percussão', bass: 'baixo', other: 'guitarra, violão, teclado e o resto' };

export interface StemSet {
  song_id: string;
  model: string;
  duration_sec: number;
  /** caminho no Storage (nuvem) ou blob: URL (modo demonstração) de cada faixa */
  files: Record<StemKey, string>;
  created_at?: string;
}

const BUCKET = 'song-files';

interface StemsState { sets: Record<string, StemSet>; loaded: boolean; error: string | null }
export const useStems = create<StemsState>(() => ({ sets: {}, loaded: false, error: null }));

export async function loadStemSets(): Promise<void> {
  const c = cloudDb();
  if (!c) { useStems.setState({ loaded: true }); return; }
  const { data, error } = await c.from('song_stems').select('song_id, model, duration_sec, files, created_at');
  if (error) {
    useStems.setState({ loaded: true, error: /relation .*song_stems|does not exist|schema cache/i.test(error.message) ? 'Falta rodar o SQL 0016 no Supabase.' : error.message });
    return;
  }
  useStems.setState({ loaded: true, error: null, sets: Object.fromEntries((data as StemSet[]).map((s) => [s.song_id, s])) });
}
useAuth.subscribe((s, prev) => { if (s.status !== prev.status) void loadStemSets(); });

export type SeparateProgress = { phase: 'decode' | 'model' | 'separate' | 'encode' | 'upload'; pct: number; label: string };

/** Decodifica um arquivo de áudio (MP3, WAV, M4A, OGG...) em canais a 44,1 kHz. */
export async function decodeAudioFile(data: ArrayBuffer): Promise<{ channels: Float32Array[]; sampleRate: number }> {
  const ctx = new OfflineAudioContext(2, 1, 44100);
  const buf = await ctx.decodeAudioData(data.slice(0));
  const channels = Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, i) => buf.getChannelData(i).slice());
  return { channels, sampleRate: buf.sampleRate };
}

/** O computador aguenta separar? (celular: memória pouca e lento demais) */
export function canSeparateHere(): boolean {
  if (typeof Worker === 'undefined' || typeof AudioEncoder === 'undefined') return false;
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  return !coarse;
}

/** Separa no computador. Devolve as faixas em .ogg (Opus). Pode demorar alguns minutos por música. */
export function separateStems(file: ArrayBuffer, onProgress: (p: SeparateProgress) => void, signal?: AbortSignal): Promise<{ stems: Record<StemKey, Uint8Array>; durationSec: number }> {
  return new Promise((resolve, reject) => {
    onProgress({ phase: 'decode', pct: 1, label: 'Lendo o áudio…' });
    decodeAudioFile(file).then(({ channels, sampleRate }) => {
      if (channels[0].length / sampleRate > 15 * 60) throw new Error('Áudio muito longo (máximo 15 minutos).');
      const w = new Worker(new URL('./stemWorker.ts', import.meta.url), { type: 'module' });
      const stop = () => { w.terminate(); reject(new DOMException('Cancelado', 'AbortError')); };
      signal?.addEventListener('abort', stop, { once: true });
      w.onmessage = (ev: MessageEvent<StemWorkerOut>) => {
        const m = ev.data;
        if (m.type === 'progress') {
          const via = m.device === 'webgpu' ? ' (placa de vídeo)' : m.device === 'wasm' ? ' (processador)' : '';
          if (m.phase === 'model') onProgress({ phase: 'model', pct: 3, label: `Preparando o modelo${via} (na 1ª vez baixa ~13 MB)…` });
          else if (m.phase === 'separate') onProgress({ phase: 'separate', pct: 5 + Math.round((85 * m.done) / m.total), label: `Separando as faixas${via}… parte ${m.done} de ${m.total}` });
          else onProgress({ phase: 'encode', pct: 90 + Math.round((8 * m.done) / m.total), label: 'Compactando as faixas…' });
        } else {
          w.terminate(); signal?.removeEventListener('abort', stop);
          if (m.type === 'error') reject(new Error(m.message));
          else resolve({ stems: m.stems as Record<StemKey, Uint8Array>, durationSec: m.durationSec });
        }
      };
      w.onerror = (e) => { w.terminate(); reject(new Error(e.message || 'Falha na separação.')); };
      const msg: StemWorkerIn = { channels, sampleRate };
      w.postMessage(msg, channels.map((c) => c.buffer));
    }).catch(reject);
  });
}

/** Guarda as faixas para a equipe (nuvem) ou só neste aparelho (modo demonstração). Troca as antigas. */
export async function saveStemSet(songId: string, stems: Record<StemKey, Uint8Array>, durationSec: number): Promise<StemSet> {
  const c = cloudDb() as SupabaseClient | null;
  const old = useStems.getState().sets[songId];
  const files = {} as Record<StemKey, string>;
  if (!c) {
    for (const k of STEM_KEYS) files[k] = URL.createObjectURL(new Blob([stems[k] as BlobPart], { type: 'audio/ogg' }));
  } else {
    const stamp = Date.now();
    for (const k of STEM_KEYS) {
      const path = `stems/${songId}/${stamp}-${k}.ogg`;
      const { error } = await c.storage.from(BUCKET).upload(path, new Blob([stems[k] as BlobPart], { type: 'audio/ogg' }), { contentType: 'audio/ogg', upsert: false });
      if (error) throw new Error(/row-level security|unauthorized|403/i.test(error.message) ? 'Só o Líder do louvor, o Pastor ou o Admin podem guardar faixas para a equipe.' : error.message);
      files[k] = path;
    }
  }
  const set: StemSet = { song_id: songId, model: 'scnet', duration_sec: Math.round(durationSec), files, created_at: new Date().toISOString() };
  if (c) {
    const { error } = await c.from('song_stems').upsert(set);
    if (error) throw new Error(/relation .*song_stems|does not exist|schema cache/i.test(error.message) ? 'Falta rodar o SQL 0016 no Supabase.' : error.message);
    if (old) await c.storage.from(BUCKET).remove(Object.values(old.files)).catch(() => undefined);
  }
  useStems.setState((s) => ({ sets: { ...s.sets, [songId]: set } }));
  return set;
}

export async function deleteStemSet(songId: string): Promise<void> {
  const c = cloudDb() as SupabaseClient | null;
  const old = useStems.getState().sets[songId];
  if (!old) return;
  if (c) {
    const { error } = await c.from('song_stems').delete().eq('song_id', songId);
    if (error) throw new Error(error.message);
    await c.storage.from(BUCKET).remove(Object.values(old.files)).catch(() => undefined);
  }
  useStems.setState((s) => { const sets = { ...s.sets }; delete sets[songId]; return { sets }; });
}

const CACHE = 'ibm-stems-v1';

/** Bytes de uma faixa: do aparelho se já baixou antes; senão da nuvem (link temporário) e guarda. */
export async function fetchStem(path: string): Promise<ArrayBuffer> {
  if (/^(blob:|data:|https?:)/.test(path)) return (await fetch(path)).arrayBuffer();
  const key = `https://stems.local/${path}`;
  const cache = typeof caches !== 'undefined' ? await caches.open(CACHE).catch(() => null) : null;
  const hit = await cache?.match(key);
  if (hit) return hit.arrayBuffer();
  const c = cloudDb() as SupabaseClient | null;
  if (!c) throw new Error('Entre na sua conta para ouvir as faixas da equipe.');
  const { data, error } = await c.storage.from(BUCKET).createSignedUrl(path, 600);
  if (error || !data) throw new Error(error?.message ?? 'Não foi possível baixar a faixa.');
  const res = await fetch(data.signedUrl);
  if (!res.ok) throw new Error(`Falha ao baixar a faixa (${res.status}).`);
  const bytes = await res.arrayBuffer();
  await cache?.put(key, new Response(bytes.slice(0), { headers: { 'content-type': 'audio/ogg' } })).catch(() => undefined);
  return bytes;
}

/** Decodifica Ogg Opus. Onde o navegador não toca .ogg direto (iPhone antigo), usa o AudioDecoder. */
export async function decodeStem(ctx: BaseAudioContext, bytes: ArrayBuffer): Promise<AudioBuffer> {
  try {
    return await ctx.decodeAudioData(bytes.slice(0));
  } catch (first) {
    if (typeof AudioDecoder === 'undefined') throw first;
    const { channels, preSkip, packets } = demuxOggOpus(new Uint8Array(bytes));
    const parts: Float32Array[][] = Array.from({ length: channels }, () => []);
    let err: unknown = null;
    const dec = new AudioDecoder({
      output: (ad) => {
        for (let ch = 0; ch < channels; ch++) {
          const a = new Float32Array(ad.numberOfFrames);
          ad.copyTo(a, { planeIndex: ch, format: 'f32-planar' });
          parts[ch].push(a);
        }
        ad.close();
      },
      error: (e) => { err = e; },
    });
    dec.configure({ codec: 'opus', sampleRate: 48000, numberOfChannels: channels });
    packets.forEach((p, i) => dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: i * 20000, data: p })));
    await dec.flush(); dec.close();
    if (err) throw err;
    const total = parts[0].reduce((s, a) => s + a.length, 0) - preSkip;
    const out = ctx.createBuffer(channels, Math.max(1, total), 48000);
    for (let ch = 0; ch < channels; ch++) {
      const joined = new Float32Array(total + preSkip);
      let o = 0;
      for (const a of parts[ch]) { joined.set(a, o); o += a.length; }
      out.copyToChannel(joined.subarray(preSkip), ch);
    }
    return out;
  }
}

/* ---------- Faixas guardadas só neste aparelho (separação "só para mim", ou se o envio à equipe falhar) ---------- */
const LOCAL = 'ibm-stems-local-v1';
const localKey = (songId: string, k: string) => `https://stems.local/mine/${encodeURIComponent(songId)}/${k}.ogg`;

/** Guarda as faixas no aparelho (não se perdem ao sair da tela ou fechar o app). */
export async function saveLocalStems(songId: string, stems: Record<StemKey, Uint8Array>, durationSec: number): Promise<void> {
  if (typeof caches === 'undefined') return;
  const cache = await caches.open(LOCAL);
  for (const k of STEM_KEYS) await cache.put(localKey(songId, k), new Response(stems[k].slice().buffer, { headers: { 'content-type': 'audio/ogg' } }));
  await cache.put(localKey(songId, 'meta'), new Response(JSON.stringify({ durationSec, at: new Date().toISOString() })));
}

/** Faixas deste aparelho para a música (ou null). */
export async function loadLocalStems(songId: string): Promise<{ stems: Record<StemKey, Uint8Array>; durationSec: number; at: string } | null> {
  if (typeof caches === 'undefined') return null;
  const cache = await caches.open(LOCAL).catch(() => null);
  const meta = await cache?.match(localKey(songId, 'meta'));
  if (!cache || !meta) return null;
  const stems = {} as Record<StemKey, Uint8Array>;
  for (const k of STEM_KEYS) { const r = await cache.match(localKey(songId, k)); if (!r) return null; stems[k] = new Uint8Array(await r.arrayBuffer()); }
  const m = await meta.json() as { durationSec: number; at: string };
  return { stems, ...m };
}

export async function deleteLocalStems(songId: string): Promise<void> {
  if (typeof caches === 'undefined') return;
  const cache = await caches.open(LOCAL).catch(() => null);
  for (const k of [...STEM_KEYS, 'meta']) await cache?.delete(localKey(songId, k));
}

/* ---------- Áudio da música para estudo (MP3 aberto ou baixado do YouTube) — SQL 0018 ---------- */
export interface SongAudio {
  song_id: string;
  /** caminho no Storage `song-files/audio/<música>/...` ou blob: URL (demonstração) */
  path: string;
  mime: string;
  source: 'file' | 'youtube';
  source_url?: string | null;
  duration_sec: number;
  created_at?: string;
}
interface AudioState { sets: Record<string, SongAudio>; error: string | null }
export const useSongAudio = create<AudioState>(() => ({ sets: {}, error: null }));

export async function loadSongAudio(): Promise<void> {
  const c = cloudDb();
  if (!c) return;
  const { data, error } = await c.from('song_audio').select('song_id, path, mime, source, source_url, duration_sec, created_at');
  if (error) {
    useSongAudio.setState({ error: /relation .*song_audio|does not exist|schema cache/i.test(error.message) ? 'Falta rodar o SQL 0018 no Supabase (áudio para estudo).' : error.message });
    return;
  }
  useSongAudio.setState({ error: null, sets: Object.fromEntries((data as SongAudio[]).map((s) => [s.song_id, s])) });
}
useAuth.subscribe((s, prev) => { if (s.status !== prev.status) void loadSongAudio(); });

const audioExt = (mime: string) => (/mp4|m4a|aac/.test(mime) ? 'm4a' : /webm/.test(mime) ? 'webm' : /ogg|opus/.test(mime) ? 'ogg' : /wav/.test(mime) ? 'wav' : /flac/.test(mime) ? 'flac' : 'mp3');

/** Guarda o áudio original da música para toda a equipe (Pastor/Admin/Líder do louvor). */
export async function saveSongAudio(songId: string, bytes: Uint8Array, mime: string, durationSec: number, source: SongAudio['source'], sourceUrl?: string): Promise<SongAudio> {
  if (bytes.byteLength > 50 * 1024 * 1024) throw new Error('Áudio grande demais para guardar (máximo 50 MB).');
  const c = cloudDb() as SupabaseClient | null;
  const old = useSongAudio.getState().sets[songId];
  const type = mime || 'audio/mpeg';
  let path: string;
  if (!c) path = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  else {
    path = `audio/${songId}/${Date.now()}.${audioExt(type)}`;
    const { error } = await c.storage.from(BUCKET).upload(path, new Blob([bytes as BlobPart], { type }), { contentType: type, upsert: false });
    if (error) throw new Error(/row-level security|unauthorized|403/i.test(error.message) ? 'Só o Líder do louvor, o Pastor ou o Admin podem guardar áudio para a equipe.' : error.message);
  }
  const row: SongAudio = { song_id: songId, path, mime: type, source, source_url: sourceUrl ?? null, duration_sec: Math.round(durationSec), created_at: new Date().toISOString() };
  if (c) {
    const { error } = await c.from('song_audio').upsert(row);
    if (error) {
      await c.storage.from(BUCKET).remove([path]).catch(() => undefined);
      throw new Error(/relation .*song_audio|does not exist|schema cache/i.test(error.message) ? 'Falta rodar o SQL 0018 no Supabase.' : error.message);
    }
    if (old && old.path !== path) await c.storage.from(BUCKET).remove([old.path]).catch(() => undefined);
  }
  useSongAudio.setState((s) => ({ sets: { ...s.sets, [songId]: row } }));
  return row;
}

export async function deleteSongAudio(songId: string): Promise<void> {
  const c = cloudDb() as SupabaseClient | null;
  const old = useSongAudio.getState().sets[songId];
  if (!old) return;
  if (c) {
    const { error } = await c.from('song_audio').delete().eq('song_id', songId);
    if (error) throw new Error(error.message);
    await c.storage.from(BUCKET).remove([old.path]).catch(() => undefined);
  }
  useSongAudio.setState((s) => { const sets = { ...s.sets }; delete sets[songId]; return { sets }; });
}

/** Áudio guardado só neste aparelho (quem não é líder, ou se o envio falhar). */
export async function saveLocalAudio(songId: string, bytes: Uint8Array, mime: string): Promise<void> {
  if (typeof caches === 'undefined') return;
  const cache = await caches.open(LOCAL);
  await cache.put(localKey(songId, 'audio'), new Response(bytes.slice().buffer, { headers: { 'content-type': mime || 'audio/mpeg' } }));
}
export async function loadLocalAudio(songId: string): Promise<{ bytes: ArrayBuffer; mime: string } | null> {
  if (typeof caches === 'undefined') return null;
  const r = await (await caches.open(LOCAL).catch(() => null))?.match(localKey(songId, 'audio'));
  return r ? { bytes: await r.arrayBuffer(), mime: r.headers.get('content-type') ?? 'audio/mpeg' } : null;
}
export async function deleteLocalAudio(songId: string): Promise<void> {
  if (typeof caches === 'undefined') return;
  await (await caches.open(LOCAL).catch(() => null))?.delete(localKey(songId, 'audio'));
}

/* ---------- Baixar do YouTube (só no app do computador: o Tauri registra a função) ---------- */
export type YoutubeProgress = { phase: 'install' | 'download'; pct: number };
type YoutubeDownloader = (url: string, onProgress: (p: YoutubeProgress) => void) => Promise<Uint8Array>;
let ytDownloader: YoutubeDownloader | null = null;
export function setYoutubeDownloader(fn: YoutubeDownloader | null): void { ytDownloader = fn; }
export const canDownloadYoutube = (): boolean => !!ytDownloader;
export function downloadYoutubeAudio(url: string, onProgress: (p: YoutubeProgress) => void): Promise<Uint8Array> {
  if (!ytDownloader) return Promise.reject(new Error('Baixar do YouTube só funciona no app do computador.'));
  return ytDownloader(url, onProgress);
}
/** M4A começa com "ftyp" no byte 4; WebM com 1A 45 DF A3. */
export function sniffAudioMime(b: Uint8Array): string {
  if (b.length > 8 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return 'audio/mp4';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'audio/webm';
  if (b[0] === 0x4f && b[1] === 0x67 && b[2] === 0x67 && b[3] === 0x53) return 'audio/ogg';
  return 'audio/mpeg';
}
