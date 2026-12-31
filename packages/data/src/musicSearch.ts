import type { Song, SongAttachment } from '@ibm/core';
import { baseTitle, newVersion, suggestReferences, syncLegacyFields, uid } from '@ibm/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cloudClient } from './auth';

/** Resultado da busca (API pública do Deezer: https://api.deezer.com/search). */
export interface TrackHit {
  id: string;
  title: string;
  titleShort: string;
  artist: string;
  album: string;
  duration: number; // segundos
  cover: string; // 250x250
  coverBig: string; // 500x500
  link: string;
  preview?: string;
}

export type Jsonp = (url: string) => Promise<unknown>;

/**
 * A API do Deezer não envia CORS, então o navegador não deixa usar fetch; JSONP funciona
 * (no site e no app instalado). Em testes, injete outro transporte.
 */
export const jsonp: Jsonp = (url) => new Promise((resolve, reject) => {
  const cb = `__dz_${Math.random().toString(36).slice(2)}`;
  const s = document.createElement('script');
  const w = window as unknown as Record<string, unknown>;
  const done = () => { delete w[cb]; s.remove(); clearTimeout(t); };
  const t = setTimeout(() => { done(); reject(new Error('A busca demorou demais. Verifique a internet.')); }, 10000);
  w[cb] = (data: unknown) => { done(); resolve(data); };
  s.onerror = () => { done(); reject(new Error('Não foi possível falar com o Deezer.')); };
  s.src = `${url}${url.includes('?') ? '&' : '?'}output=jsonp&callback=${cb}`;
  document.head.appendChild(s);
});

interface DzTrack {
  id: number; title: string; title_short?: string; duration: number; link: string; preview?: string; bpm?: number;
  artist: { name: string }; album: { title: string; cover_medium: string; cover_big: string };
}

function toHit(t: DzTrack): TrackHit {
  return {
    id: String(t.id), title: t.title, titleShort: t.title_short || baseTitle(t.title), artist: t.artist?.name ?? '',
    album: t.album?.title ?? '', duration: t.duration ?? 0, cover: t.album?.cover_medium ?? '', coverBig: t.album?.cover_big ?? '',
    link: t.link, preview: t.preview,
  };
}

export async function searchTracks(q: string, limit = 15, transport: Jsonp = jsonp): Promise<TrackHit[]> {
  const term = q.trim();
  if (!term) return [];
  const res = (await transport(`https://api.deezer.com/search?q=${encodeURIComponent(term)}&limit=${limit}`)) as { data?: DzTrack[]; error?: { message: string } };
  if (res?.error) throw new Error(res.error.message);
  return (res?.data ?? []).map(toHit);
}

/** BPM do Deezer: muitas músicas vêm com 0 (sem dado). Devolve null nesse caso. */
export async function trackBpm(id: string, transport: Jsonp = jsonp): Promise<number | null> {
  try {
    const t = (await transport(`https://api.deezer.com/track/${encodeURIComponent(id)}`)) as DzTrack;
    return t?.bpm && t.bpm > 0 ? Math.round(t.bpm) : null;
  } catch {
    return null;
  }
}

/** Monta uma música nova a partir do resultado da busca (tom não vem do Deezer: fica para preencher). */
export function songFromHit(hit: TrackHit, bpm: number | null): Song {
  const version = newVersion({
    tags: ['Louvor'], bpm: bpm ?? 0, duration_sec: hit.duration,
    refs: suggestReferences(hit.titleShort, hit.artist, hit.link),
  });
  return syncLegacyFields({
    id: uid('song'), title: hit.titleShort, artist: hit.artist, original_key: 'C', ibm_key: 'C', bpm: bpm ?? 72,
    time_signature: '4/4', lyrics_slides: [], chords_text: '', cover_url: hit.coverBig || hit.cover, notes: '',
    deezer_id: hit.id, versions: [version],
  });
}

export function emptySong(title = '', artist = ''): Song {
  return {
    id: uid('song'), title, artist, original_key: 'C', ibm_key: 'C', bpm: 72, time_signature: '4/4', lyrics_slides: [],
    chords_text: '', notes: '', versions: [newVersion({ tags: ['Louvor'] })],
  };
}

// ---------------- Arquivos (capa e anexos) ----------------

const BUCKET = 'song-files';
const DEMO_MAX = 1.5 * 1024 * 1024;

const readAsDataUrl = (file: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(new Error('Não foi possível ler o arquivo.'));
  r.readAsDataURL(file);
});

/** Na nuvem, envia ao Storage (bucket privado). No modo demonstração, guarda no aparelho (até 1,5 MB). */
export async function uploadSongFile(file: File, songId: string): Promise<SongAttachment> {
  const c = cloudClient() as SupabaseClient | null;
  if (!c) {
    if (file.size > DEMO_MAX) throw new Error('No modo demonstração o arquivo pode ter até 1,5 MB.');
    return { name: file.name, path: await readAsDataUrl(file), size: file.size, mime: file.type };
  }
  const safe = file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_');
  const path = `${songId}/${Date.now()}_${safe}`;
  const { error } = await c.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) throw new Error(/bucket not found/i.test(error.message)
    ? 'O armazenamento de arquivos ainda não foi criado no Supabase (rode a migration 0004).'
    : /row-level security|unauthorized|403/i.test(error.message) ? 'Só Administrador e Líder podem enviar arquivos.' : error.message);
  return { name: file.name, path, size: file.size, mime: file.type };
}

/** Endereço para abrir o anexo (link temporário de 1 hora na nuvem). */
export async function songFileUrl(att: SongAttachment): Promise<string> {
  if (att.path.startsWith('data:') || /^https?:/.test(att.path)) return att.path;
  const c = cloudClient() as SupabaseClient | null;
  if (!c) throw new Error('Arquivo da nuvem: entre na sua conta para abrir.');
  const { data, error } = await c.storage.from(BUCKET).createSignedUrl(att.path, 3600);
  if (error || !data) throw new Error(error?.message ?? 'Não foi possível abrir o arquivo.');
  return data.signedUrl;
}

export async function removeSongFile(att: SongAttachment): Promise<void> {
  const c = cloudClient() as SupabaseClient | null;
  if (!c || att.path.startsWith('data:') || /^https?:/.test(att.path)) return;
  await c.storage.from(BUCKET).remove([att.path]);
}

/** Capa: reduz a imagem para 300px (JPEG, ~30 KB) e guarda junto da música (funciona offline). */
export async function coverFromFile(file: File): Promise<string> {
  const url = await readAsDataUrl(file);
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Imagem inválida.')); i.src = url; });
  const scale = Math.min(1, 300 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82);
}

// ---------------------------------------------------------------------------
// Letras: LRCLIB (lrclib.net) — base aberta e gratuita, com CORS liberado.
// O Deezer não fornece letras.
// ---------------------------------------------------------------------------

export interface LyricsHit {
  id: number;
  title: string;
  artist: string;
  album: string;
  duration: number;
  lyrics: string;
}

interface LrclibRow { id: number; trackName: string; artistName: string; albumName: string; duration: number; instrumental: boolean; plainLyrics: string | null }

export function lyricsHitsFromLrclib(rows: LrclibRow[]): LyricsHit[] {
  const seen = new Set<string>();
  const out: LyricsHit[] = [];
  for (const r of rows) {
    if (r.instrumental || !r.plainLyrics?.trim()) continue;
    const key = `${r.trackName}|${r.artistName}|${r.plainLyrics.slice(0, 60)}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: r.id, title: r.trackName, artist: r.artistName, album: r.albumName, duration: r.duration, lyrics: r.plainLyrics.trim() });
  }
  return out;
}

/** Busca a letra por título + artista (e, se nada vier, pelo texto livre). */
export async function searchLyrics(title: string, artist = '', fetcher: typeof fetch = fetch): Promise<LyricsHit[]> {
  const base = 'https://lrclib.net/api/search?';
  const get = async (qs: URLSearchParams) => {
    const res = await fetcher(base + qs.toString());
    if (!res.ok) throw new Error(`Busca de letras indisponível (${res.status}).`);
    return lyricsHitsFromLrclib((await res.json()) as LrclibRow[]);
  };
  let hits = title && artist ? await get(new URLSearchParams({ track_name: title, artist_name: artist })) : [];
  if (!hits.length) hits = await get(new URLSearchParams({ q: `${title} ${artist}`.trim() }));
  return hits.slice(0, 8);
}
