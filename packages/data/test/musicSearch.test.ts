import { describe, expect, it } from 'vitest';
import fixture from './deezer-search.fixture.json';
import { searchTracks, songFromHit, trackBpm } from '../src/musicSearch';
import { songVersions } from '@ibm/core';

// Resposta real da API pública do Deezer (capturada em 18/12/2026, reduzida aos campos usados).
const fake = (body: unknown) => async () => body;

describe('busca de músicas (Deezer)', () => {
  it('converte a resposta da busca', async () => {
    const hits = await searchTracks('bondade de deus', 15, fake(fixture));
    expect(hits[0]).toMatchObject({ titleShort: 'Bondade de Deus', artist: 'Isaías Saad', duration: 375, link: 'https://www.deezer.com/track/4304017522' });
    expect(hits[0].coverBig).toMatch(/^https:\/\/cdn-images\.dzcdn\.net\/.*500x500/);
  });
  it('BPM 0 do Deezer = sem dado', async () => {
    expect(await trackBpm('1', fake({ bpm: 0 }))).toBeNull();
    expect(await trackBpm('1', fake({ bpm: 146.09 }))).toBe(146);
  });
  it('monta a música com versão Original e links sugeridos', async () => {
    const [hit] = await searchTracks('x', 15, fake(fixture));
    const song = songFromHit(hit, null);
    const [v] = songVersions(song);
    expect(song.title).toBe('Bondade de Deus');
    expect(v.duration_sec).toBe(375);
    expect(v.refs.lyrics).toBe('https://www.letras.mus.br/isaias-saad/bondade-de-deus/');
    expect(v.refs.audio).toBe('https://www.deezer.com/track/4304017522');
    expect(song.cover_url).toContain('500x500');
  });
  it('erro da API vira mensagem', async () => {
    await expect(searchTracks('x', 15, fake({ error: { message: 'Quota limit exceeded' } }))).rejects.toThrow('Quota');
  });
});
