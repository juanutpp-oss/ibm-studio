import { describe, expect, it } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { bibleFromCanonical, openBibleFile } from '../src/bibles';

const book = (id: number) => ({ id, code: 'X', name: 'L', abbrev: 'l', chapters: [{ number: 1, verses: [{ number: 1, text: 'a' }, { number: 3, text: 'c' }] }] });

describe('importação de Bíblias', () => {
  it('lista as versões do zip do pacote e converte o formato canônico', async () => {
    const files: Record<string, Uint8Array> = {
      'biblias-1.0.0/data/canonical/ARA/meta.json': strToU8(JSON.stringify({ code: 'ARA', name: 'Almeida Revista e Atualizada', license: 'copyright', year: 1993 })),
      'biblias-1.0.0/data/canonical/TB/meta.json': strToU8(JSON.stringify({ code: 'TB', name: 'Tradução Brasileira', license: 'public-domain' })),
      'biblias-1.0.0/data/canonical/ARA/JHN.json': strToU8(JSON.stringify(book(43))),
      'biblias-1.0.0/README.md': strToU8('x'),
    };
    const opened = await openBibleFile(new File([zipSync(files)], 'biblias-1.0.0.zip'));
    expect(opened.kind).toBe('zip');
    expect(opened.choices.map((c) => c.id)).toEqual(['ARA', 'TB']);
    expect(opened.choices[0].license).toBe('copyright');

    const all = Array.from({ length: 66 }, (_, i) => book(i + 1));
    const t = bibleFromCanonical(all, opened.choices[0]);
    expect(t.books[42].chapters[0]).toEqual(['a', '', 'c']); // versículo ausente vira vazio, numeração preservada
    expect(() => bibleFromCanonical(all.slice(1), opened.choices[0])).toThrow(/faltam 1/);
  });

  it('reconhece arquivo de referências cruzadas', async () => {
    const o = await openBibleFile(new File(['From Verse\tTo Verse\tVotes'], 'cross_references.txt'));
    expect(o.kind).toBe('xrefs');
  });
});
