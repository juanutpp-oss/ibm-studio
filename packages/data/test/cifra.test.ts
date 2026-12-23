import { describe, expect, it } from 'vitest';
import { findImportedHash, saveCifra, type CifraFields } from '../src/cifraFiles';
import { studioStore } from '../src/react';

const f: CifraFields = { title: 'Nova Canção', artist: 'Ministério', writtenKey: 'G', versionKey: 'A', bpm: 80, timeSignature: '4/4', chords: 'G D\nLetra', slides: [{ label: 'Verso', text: 'Letra' }], arrangement: [0, 0], versionName: 'Cifra IBM', hash: 'h1' };

describe('importar cifra no repertório', () => {
  it('cria música, adiciona versão e atualiza a cifra de uma versão', () => {
    studioStore.getState().resetDemo();
    const id = saveCifra({ mode: 'new' }, f);
    let song = studioStore.getState().songs.find((s) => s.id === id)!;
    expect(song).toMatchObject({ title: 'Nova Canção', ibm_key: 'A', lyrics_slides: f.slides, arrangement: [0, 0] });
    expect(song.versions![0]).toMatchObject({ name: 'Cifra IBM', key: 'A', chords_key: 'G', chords_text: 'G D\nLetra', source_hash: 'h1' });
    expect(findImportedHash(studioStore.getState().songs, 'h1')?.song.id).toBe(id);

    saveCifra({ mode: 'version', songId: id }, { ...f, versionName: 'Acústico', versionKey: 'G', hash: 'h2', slides: [] });
    song = studioStore.getState().songs.find((s) => s.id === id)!;
    expect(song.versions!.map((v) => v.name)).toEqual(['Cifra IBM', 'Acústico']);
    expect(song.lyrics_slides).toEqual(f.slides); // a letra existente fica

    const vid = song.versions![1].id;
    saveCifra({ mode: 'update', songId: id, versionId: vid }, { ...f, chords: 'C G\nNova', writtenKey: 'C', versionKey: 'D', hash: 'h3' });
    song = studioStore.getState().songs.find((s) => s.id === id)!;
    expect(song.versions![1]).toMatchObject({ name: 'Acústico', chords_text: 'C G\nNova', chords_key: 'C', key: 'D', source_hash: 'h3' });
  });
});

import { createSupabaseRemote } from '../src/supabase';
describe('envio ao Supabase', () => {
  it('nulo em coluna obrigatória vira padrão e item ruim não derruba o lote', async () => {
    const sent: Record<string, unknown>[][] = [];
    const client = { from: () => ({ upsert: async (rows: any) => {
      const list = Array.isArray(rows) ? rows : [rows]; sent.push(list);
      if (list.some((r) => r.title === 'RUIM')) return { error: { code: '22001', message: 'valor grande demais' } };
      return { error: null };
    } }) } as any;
    const remote = createSupabaseRemote(client, { url: 'x', anonKey: 'y' } as any);
    await expect(remote.upsertMany!('songs', [{ id: '1', title: 'A', notes: null }, { id: '2', title: 'RUIM' }, { id: '3', title: 'C' }])).rejects.toThrow(/“RUIM”/);
    expect(sent[0][0].notes).toBe('');
    expect(sent.slice(1).map((l) => l[0].id)).toEqual(['1', '2', '3']);
  });
});
