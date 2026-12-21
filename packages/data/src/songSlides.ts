import type { ID, Song } from '@ibm/core';
import { cloudDb } from './auth';
import { studioStore } from './react';

/**
 * Corrige só a letra (slides e ordem) de uma música. Usado pelo operador da Projeção, que não
 * edita o resto da música: na nuvem passa pela função `edit_song_slides` (SQL 0012).
 */
export async function editSongSlides(songId: ID, patch: Pick<Song, 'lyrics_slides' | 'arrangement'>): Promise<void> {
  const before = studioStore.getState().songs.find((x) => x.id === songId);
  if (!before) return;
  studioStore.setState((s) => ({ songs: s.songs.map((x) => (x.id === songId ? { ...x, ...patch } : x)) }));
  const db = cloudDb();
  if (!db) return; // demonstração: fica só neste aparelho
  const { error } = await db.rpc('edit_song_slides', { p_song_id: songId, p_slides: patch.lyrics_slides, p_arrangement: patch.arrangement ?? null });
  if (error) {
    studioStore.setState((s) => ({ songs: s.songs.map((x) => (x.id === songId ? before : x)) }));
    const msg = /edit_song_slides/.test(error.message) ? 'Rode o SQL 0012 no Supabase.' : error.message;
    studioStore.getState().notify('Letra não salva', msg);
  }
}
