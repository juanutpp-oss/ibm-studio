import { describe, expect, it } from 'vitest';
import { lookupDuration } from '../src/songDurations';
import type { Song } from '@ibm/core';

const song = (p: Partial<Song> = {}): Song => ({ id: 's1', title: 'Deus do Impossível', artist: 'Toque no Altar', original_key: 'C', ibm_key: 'C', bpm: 0, time_signature: '4/4', lyrics_slides: [], chords_text: '', ...p });

describe('lookupDuration (Deezer)', () => {
  it('usa o deezer_id quando existe', async () => {
    const urls: string[] = [];
    const r = await lookupDuration(song({ deezer_id: '42' }), async (u) => { urls.push(u); return { id: 42, title: 'x', duration: 301 }; });
    expect(r).toEqual({ sec: 301, deezerId: '42' });
    expect(urls[0]).toContain('/track/42');
  });
  it('busca e só aceita a mesma música', async () => {
    const data = [{ id: 1, title: 'Deus do Impossível (Playback)', title_short: 'Deus do Impossível', duration: 15, artist: { name: 'Toque no Altar' } },
      { id: 2, title: 'Outra', duration: 250, artist: { name: 'Toque no Altar' } },
      { id: 3, title: 'Deus do Impossível (Ao Vivo)', duration: 312, artist: { name: 'Toque No Altar' } }];
    expect(await lookupDuration(song(), async () => ({ data }))).toEqual({ sec: 312, deezerId: '3' });
    expect(await lookupDuration(song(), async () => ({ data: [data[1]] }))).toBeNull();
  });
  it('sem artista e títulos iguais com tempos muito diferentes: não chuta', async () => {
    const data = [{ id: 1, title: 'Deus do Impossível', duration: 526, artist: { name: 'A' } }, { id: 2, title: 'Deus do Impossível', duration: 207, artist: { name: 'B' } }];
    expect(await lookupDuration(song({ artist: '' }), async () => ({ data }))).toBeNull();
    expect(await lookupDuration(song({ artist: '' }), async () => ({ data: [data[0], { ...data[0], id: 3, duration: 540 }] }))).toEqual({ sec: 526, deezerId: '1' });
  });
});
