import { afterEach, describe, expect, it } from 'vitest';
import { initAuth, useAuth, type AuthClient } from '../src/auth';
import { useLiveStatus, watchLive } from '../src/liveService';

/** Cliente falso mínimo: responde a live_status com um culto ao vivo. */
function fake() {
  const tables: string[] = [];
  const row = { id: 'igreja', event_id: 'evt1', event_title: 'Culto Domingo', items: [], item_index: 0, updated_at: new Date().toISOString() };
  const q = (t: string) => {
    tables.push(t);
    const b: Record<string, unknown> = {};
    for (const k of ['select', 'eq', 'gt', 'order', 'limit']) b[k] = () => b;
    b.maybeSingle = async () => ({ data: row, error: null });
    return b;
  };
  const c = {
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    rpc: async () => ({ data: null, error: null }),
    from: q,
    channel: () => { const ch = { on: () => ch, subscribe: () => ch }; return ch; },
    removeChannel: async () => {},
  };
  return { client: c as unknown as AuthClient, tables };
}

describe('culto ao vivo: começou a acompanhar antes do login', () => {
  let stop: (() => void) | null = null;
  afterEach(() => { stop?.(); stop = null; useAuth.setState({ status: 'demo' }); });

  it('passa para a nuvem quando o login termina (antes ficava preso no modo demonstração)', async () => {
    const f = fake();
    await initAuth(f.client, { url: 'https://x.supabase.co', anonKey: 'a' }); // sem sessão: ainda não logado
    stop = watchLive();
    expect(f.tables).not.toContain('live_status');
    useAuth.setState({ status: 'signed_in' }); // terminou de entrar
    await new Promise((r) => setTimeout(r, 10));
    expect(f.tables).toContain('live_status');
    expect(useLiveStatus.getState().status.event_id).toBe('evt1');
  });
});
