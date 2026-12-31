// Duração real das músicas pelo Deezer (API pública; a duração é a da gravação de estúdio/ao vivo publicada).
// Referência: Deezer, porque o YouTube exige chave de API e os vídeos têm introduções/falas que mudam o tempo.
import { sameSong, songDurationSec, songItemDuration, withSongDuration, DEFAULT_SONG_SEC, type Song } from '@ibm/core';
import { jsonp, type Jsonp } from './musicSearch';
import { studioStore } from './react';

interface DzTrack { id: number; title: string; title_short?: string; duration?: number; artist?: { name: string } }

/** Procura a duração (segundos) de uma música. null = não achou com segurança. */
export async function lookupDuration(song: Song, transport: Jsonp = jsonp): Promise<{ sec: number; deezerId: string } | null> {
  if (song.deezer_id) {
    const t = (await transport(`https://api.deezer.com/track/${encodeURIComponent(song.deezer_id)}`)) as DzTrack & { error?: unknown };
    if (!t.error && t.duration && t.duration > 30) return { sec: t.duration, deezerId: String(t.id) };
  }
  const q = `track:"${song.title.replace(/"/g, '')}"${song.artist ? ` artist:"${song.artist.replace(/"/g, '')}"` : ''}`;
  let res = (await transport(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=10`)) as { data?: DzTrack[]; error?: { message?: string; code?: number } };
  if (res.error) throw new Error(res.error.message ?? 'Deezer recusou');
  if (!res.data?.length) res = (await transport(`https://api.deezer.com/search?q=${encodeURIComponent(`${song.title} ${song.artist}`.trim())}&limit=10`)) as typeof res;
  const hits = (res.data ?? []).filter((t) => (t.duration ?? 0) > 30 && sameSong(song.title, song.artist, t.title_short || t.title, t.artist?.name ?? ''));
  if (!hits.length) return null;
  // Sem artista, o mesmo título pode ser de músicas diferentes (ex.: "Deus do Impossível" tem várias, de 3 a 9 min):
  // só aceita se as gravações encontradas tiverem tempos parecidos (até 45 s de diferença).
  if (!song.artist.trim()) {
    const ds = hits.map((t) => t.duration!);
    if (Math.max(...ds) - Math.min(...ds) > 45) return null;
  }
  return { sec: hits[0].duration!, deezerId: String(hits[0].id) };
}

export interface DurationProgress { done: number; total: number; found: number; notFound: string[] }

/**
 * Preenche a duração de todas as músicas que ainda não têm. Devagar de propósito (o Deezer limita
 * o número de consultas por segundo). Salva aos poucos; pode cancelar no meio sem perder o que já achou.
 */
export async function fillSongDurations(onProgress: (p: DurationProgress) => void, signal?: AbortSignal, transport: Jsonp = jsonp, gapMs = 250): Promise<DurationProgress> {
  const todo = studioStore.getState().songs.filter((s) => !songDurationSec(s));
  const p: DurationProgress = { done: 0, total: todo.length, found: 0, notFound: [] };
  let batch: Song[] = [];
  const flush = () => { if (batch.length) { studioStore.getState().upsertMany('songs', batch); batch = []; } };
  for (const song of todo) {
    if (signal?.aborted) break;
    try {
      const r = await lookupDuration(song, transport);
      const cur = studioStore.getState().songs.find((x) => x.id === song.id);
      if (r && cur && !songDurationSec(cur)) { batch.push({ ...withSongDuration(cur, r.sec), deezer_id: cur.deezer_id || r.deezerId }); p.found++; }
      else if (!r) p.notFound.push(song.title);
    } catch { p.notFound.push(song.title); await new Promise((ok) => setTimeout(ok, 2000)); /* limite do Deezer: espera um pouco */ }
    p.done++;
    if (batch.length >= 20) flush();
    onProgress({ ...p });
    await new Promise((ok) => setTimeout(ok, gapMs));
  }
  flush();
  const updated = applySongDurationsToServices();
  onProgress({ ...p });
  return Object.assign(p, { updatedItems: updated });
}

/**
 * Atualiza o tempo das músicas nos roteiros dos próximos cultos que ainda estão com o tempo padrão (5:00),
 * para o Bloco de Louvor somar os tempos reais. Tempos mudados à mão (≠ 5:00) não são tocados.
 */
export function applySongDurationsToServices(today = new Date().toISOString().slice(0, 10)): number {
  const st = studioStore.getState();
  const future = new Set(st.events.filter((e) => e.date_time.slice(0, 10) >= today).map((e) => e.id));
  let n = 0;
  for (const it of st.serviceItems) {
    if (it.type !== 'song' || !it.song_id || !future.has(it.event_id) || it.duration_sec !== DEFAULT_SONG_SEC) continue;
    const sec = songItemDuration(st.songs.find((x) => x.id === it.song_id), it.version_id);
    if (sec !== it.duration_sec) { st.updateServiceItem(it.id, { duration_sec: sec }); n++; }
  }
  return n;
}

/** Quantas músicas ainda estão sem duração. */
export const songsWithoutDuration = (songs: Song[]) => songs.filter((s) => !songDurationSec(s)).length;
