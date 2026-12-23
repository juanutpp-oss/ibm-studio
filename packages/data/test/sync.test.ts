import { describe, expect, it } from 'vitest';
import { createStudioStore, songsCursorOf, withRetry, type Remote } from '../src';

const song = (id: string, title: string, updated_at: string) => ({ id, title, artist: '', original_key: 'C', ibm_key: 'C', bpm: 72, time_signature: '4/4', lyrics_slides: [], chords_text: '', versions: [], updated_at });

describe('abrir o app: só as músicas que mudaram', () => {
  it('1ª vez baixa tudo; depois pede só as mudadas e tira as apagadas', async () => {
    const calls: string[] = [];
    let server = [song('a', 'A', '2026-12-01T10:00:00Z'), song('b', 'B', '2026-12-02T10:00:00Z'), song('c', 'C', '2026-12-03T10:00:00Z')];
    const remote: Remote = {
      kind: 'fake', upsert: async () => {}, remove: async () => {}, subscribe: () => () => {},
      pullAll: async (o) => { calls.push(o?.skip?.includes('songs') ? 'pullAll-sem-musicas' : 'pullAll-tudo'); return o?.skip?.includes('songs') ? {} : { songs: server.map((x) => ({ ...x })) }; },
      pullChangedSongs: async (since) => { calls.push(`delta>${since}`); return { ids: server.map((x) => x.id), changed: server.filter((x) => x.updated_at > since).map((x) => ({ ...x })) }; },
    };
    const s = createStudioStore({ persistKey: 'sync-test' });
    await s.getState().attachRemote(remote);
    expect(s.getState().songs.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(s.getState().songsCursor).toBe('2026-12-03T09:58:00.000Z'); // 2 min de folga
    // no servidor: B mudou, C foi apagada, D é nova
    server = [server[0], song('b', 'B nova', '2026-12-10T10:00:00Z'), song('d', 'D', '2026-12-10T11:00:00Z')];
    await s.getState().attachRemote(remote);
    expect(calls).toEqual(['pullAll-tudo', 'delta>2026-12-03T09:58:00.000Z', 'pullAll-sem-musicas']);
    expect(s.getState().songs.map((x) => `${x.id}:${x.title}`).sort()).toEqual(['a:A', 'b:B nova', 'd:D']);
    expect(s.getState().songsCursor).toBe('2026-12-10T10:58:00.000Z');
  });

  it('sem a coluna updated_at (SQL 0017 não rodou) baixa tudo como antes', async () => {
    expect(songsCursorOf([{ id: 'x' }])).toBeNull();
  });

  it('servidor ocupado (503 / fila cheia): tenta de novo; erro de verdade não insiste', async () => {
    let n = 0;
    const ok = await withRetry(async () => (++n < 2 ? { data: null, error: { code: 'PGRST003' }, status: 504 } : { data: [{ id: 1 }], error: null, status: 200 }), 3);
    expect(ok).toEqual([{ id: 1 }]);
    let m = 0;
    const denied = await withRetry(async () => { m++; return { data: null, error: { code: '42501' }, status: 403 }; }, 3);
    expect(denied).toBeNull();
    expect(m).toBe(1);
  }, 10000);
});
