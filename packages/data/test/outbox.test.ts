import { describe, expect, it } from 'vitest';
import { createStudioStore } from '../src/store';
import type { Remote, TableName } from '../src/remote';

const tick = () => new Promise((r) => setTimeout(r, 0));
const base = { remove: async () => {}, pullAll: async () => ({}), subscribe: () => () => {} };

describe('fila de sincronização (outbox)', () => {
  it('não perde alterações feitas enquanto a fila está sendo enviada', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    let n = 0;
    const remote: Remote = { kind: 'fake', ...base, upsert: async () => { n++; if (n === 1) { await gate; return; } throw new Error('offline'); } };
    const s = createStudioStore();
    s.getState().assign('evt_dom20', 'pos_bateria', 'usr_gabriel');
    const p = s.getState().attachRemote(remote);
    await Promise.resolve();
    s.getState().assign('evt_dom20', 'pos_baixo', 'usr_gabriel');
    await tick();
    release();
    await p;
    expect(s.getState().outbox).toHaveLength(1);
    expect(s.getState().outbox[0].row?.position_id).toBe('pos_baixo');
    await s.getState().attachRemote(null);
  });

  it('não reenvia uma versão antiga por cima da nova', async () => {
    const server = new Map<string, unknown>();
    let fail = true;
    const remote: Remote = { kind: 'fake', ...base, upsert: async (_t: TableName, row) => { if (fail) { fail = false; throw new Error('timeout'); } server.set(row.id as string, row.title); } };
    const s = createStudioStore();
    await s.getState().attachRemote(remote);
    s.getState().updateEvent('evt_dom20', { title: 'v1' });
    await tick();
    s.getState().updateEvent('evt_dom20', { title: 'v2' });
    await tick();
    expect(s.getState().outbox).toHaveLength(1);
    await s.getState().flushOutbox();
    expect(server.get('evt_dom20')).toBe('v2');
    expect(s.getState().outbox).toHaveLength(0);
    await s.getState().attachRemote(null);
  });

  it('erro permanente (chave duplicada) não trava a fila', async () => {
    const remote: Remote = { kind: 'fake', ...base, upsert: async () => { throw Object.assign(new Error('duplicate key'), { code: '23505' }); } };
    const s = createStudioStore();
    s.getState().updateEvent('evt_dom20', { title: 'x' });
    await s.getState().attachRemote(remote);
    expect(s.getState().outbox).toHaveLength(0);
    expect(s.getState().online).toBe(true);
    expect(s.getState().notifications[0].title).toMatch(/recusada/);
    await s.getState().attachRemote(null);
  });
});
