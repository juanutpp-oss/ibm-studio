import { describe, expect, it } from 'vitest';
import { lyricsFromChords, lyricsTextToSlides, projectionSlides } from '@ibm/core';
import { lyricsHitsFromLrclib, searchLyrics } from '../src/musicSearch';
import fixture from './lrclib-search.fixture.json';

describe('letras', () => {
  it('converte a resposta real do LRCLIB e quebra em slides de 4 linhas', async () => {
    const hits = lyricsHitsFromLrclib(fixture as never);
    expect(hits[0].title).toBe('Bondade de Deus');
    const slides = lyricsTextToSlides(hits[0].lyrics);
    expect(slides.length).toBeGreaterThan(3);
    expect(slides[0].text.split('\n')).toHaveLength(4);
    expect(slides[0].text.startsWith('Te amo, Deus')).toBe(true);
    const fake = (async () => ({ ok: true, json: async () => fixture })) as unknown as typeof fetch;
    expect((await searchLyrics('Bondade de Deus', 'Isaias Saad', fake))[0].artist).toBe('Isaias Saad');
  });

  it('usa estrofes e rótulos quando existem', () => {
    const s = lyricsTextToSlides('[Refrão]\nA\nB\n\nC\nD');
    expect(s).toEqual([{ label: 'Refrão', text: 'A\nB' }, { label: 'Parte 2', text: 'C\nD' }]);
  });

  it('tira a letra da cifra própria para projetar música sem letra', () => {
    const chords = 'Tom: G\n\nG        D\nTe amo, Deus\nEm       C\nTua graça nunca falha\n\n[Refrão]\nEu [G]cantarei da bondade de [D]Deus';
    expect(lyricsFromChords(chords)).toBe('Te amo, Deus\nTua graça nunca falha\n\n[Refrão]\nEu cantarei da bondade de Deus');
    const song = { lyrics_slides: [], chords_text: chords, versions: undefined } as never;
    expect(projectionSlides(song).map((x) => x.label)).toEqual(['Parte 1', 'Refrão']);
  });
});
