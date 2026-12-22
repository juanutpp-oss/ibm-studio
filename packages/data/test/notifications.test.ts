import { describe, expect, it } from 'vitest';
import { createStudioStore } from '../src/store';
import type { Remote } from '../src/remote';

describe('notificações', () => {
  it('lidas e apagadas não voltam na próxima sincronização', async () => {
    const server = new Map<string, Record<string, unknown>>([
      ['a', { id: 'a', user_id: 'u1', title: 'A', body: '', read: false, created_at: '2026-12-22T10:00:00Z' }],
      ['b', { id: 'b', user_id: 'u1', title: 'B', body: '', read: false, created_at: '2026-12-22T11:00:00Z' }],
    ]);
    const remote: Remote = {
      kind: 'fake', subscribe: () => () => {},
      pullAll: async () => ({ notifications: [...server.values()].map((r) => ({ ...r })) }),
      upsert: async (_t, row) => { server.set(row.id as string, { ...row }); },
      remove: async (_t, id) => { server.delete(id); },
    };
    const s = createStudioStore();
    s.getState().enterCloudMode();
    await s.getState().attachRemote(remote);
    s.getState().notify('Local', 'só neste aparelho');
    expect(s.getState().notifications.filter((n) => !n.read)).toHaveLength(3);
    s.getState().markAllRead();
    s.getState().removeNotification('b');
    await new Promise((r) => setTimeout(r, 0));
    expect(server.get('a')?.read).toBe(true);
    expect(server.has('b')).toBe(false);
    server.set('b', { id: 'b', user_id: 'u1', title: 'B', body: '', read: false, created_at: '2026-12-22T11:00:00Z' }); // apagar falhou na nuvem
    server.set('a', { ...server.get('a')!, read: false }); // marcar lida falhou na nuvem
    await s.getState().attachRemote(remote); // reconectou
    const ns = s.getState().notifications;
    expect(ns.map((n) => n.id)).not.toContain('b');
    expect(ns.filter((n) => !n.read)).toHaveLength(0);
    expect(ns.some((n) => n.title === 'Local')).toBe(true);
    await s.getState().attachRemote(null);
  });
});
