import { beforeEach, describe, expect, it } from 'vitest';
import { authActions, clearOfflineSession, initAuth, translateAuthError, useAuth, type AuthClient } from '../src/auth';
import { studioStore } from '../src/react';

type Rows = Record<string, Record<string, unknown>[]>;

/** Cliente falso com a mesma forma usada pelo app (auth, rpc, from, channel). */
function fakeClient(opts: { session?: { user: { email: string } } | null; profileId?: string | null; rows?: Rows; signInError?: string; fireSignedIn?: boolean; fireRecovery?: boolean }) {
  const upserts: string[] = [];
  const calls = { claim: 0, channels: 0 };
  const c = {
    auth: {
      getSession: async () => ({ data: { session: opts.session ?? null } }),
      onAuthStateChange: (cb: (e: string, s: unknown) => void) => {
        // Como o supabase-js ao recarregar: emite SIGNED_IN logo após registrar.
        if (opts.fireSignedIn && opts.session) queueMicrotask(() => cb('SIGNED_IN', opts.session));
        // Link de "esqueci minha senha": o supabase-js abre a sessão e emite PASSWORD_RECOVERY.
        if (opts.fireRecovery && opts.session) queueMicrotask(() => cb('PASSWORD_RECOVERY', opts.session));
        return { data: { subscription: { unsubscribe() {} } } };
      },
      signInWithPassword: async () => ({ error: opts.signInError ? { message: opts.signInError } : null }),
      signOut: async () => ({ error: null }),
    },
    rpc: async (fn: string) => (fn === 'claim_profile' && ++calls.claim, await new Promise((r) => setTimeout(r, 5)), fn === 'claim_profile' ? { data: opts.profileId ?? null, error: null } : { data: null, error: { message: 'rpc?' } }),
    from: (table: string) => ({
      select: () => {
        const res = { data: opts.rows?.[table] ?? [], error: null };
        return Object.assign(Promise.resolve(res), { range: async () => res });
      },
      upsert: async () => { upserts.push(table); return { error: null }; },
      delete: () => ({ eq: async () => ({ error: null }) }),
    }),
    channel: () => { calls.channels++; const ch = { on: () => ch, subscribe: () => ch }; return ch; },
    removeChannel: async () => {},
  };
  return { client: c as unknown as AuthClient, upserts, calls };
}

const opts = { url: 'https://exemplo.supabase.co', anonKey: 'anon' };

describe('autenticação Supabase', () => {
  beforeEach(() => { studioStore.getState().resetDemo(); useAuth.setState({ status: 'demo', email: null, error: null, info: null }); });

  it('sem configuração continua em modo demonstração', async () => {
    await initAuth(null, opts);
    expect(useAuth.getState().status).toBe('demo');
    expect(studioStore.getState().mode).toBe('demo');
  });

  it('sem sessão mostra a tela de login', async () => {
    await initAuth(fakeClient({ session: null }).client, opts);
    expect(useAuth.getState().status).toBe('signed_out');
  });

  it('e-mail não cadastrado pelo Administrador = sem acesso', async () => {
    await initAuth(fakeClient({ session: { user: { email: 'x@y.com' } }, profileId: null }).client, opts);
    expect(useAuth.getState().status).toBe('no_profile');
    expect(studioStore.getState().mode).toBe('demo');
  });

  it('login vinculado: troca para a nuvem sem enviar dados de demonstração', async () => {
    studioStore.getState().assign('evt_dom20', 'pos_bateria', 'usr_gabriel'); // gera item na fila (demo)
    expect(studioStore.getState().outbox.length).toBeGreaterThan(0);
    const { client, upserts } = fakeClient({
      session: { user: { email: 'pastor@igreja.org' } },
      profileId: 'u_real',
      rows: { users: [{ id: 'u_real', name: 'Pastor Real', email: 'pastor@igreja.org', whatsapp_phone: '5522999990000', role: 'admin', ministry_ids: [], position_ids: [] }] },
    });
    await initAuth(client, opts);
    const s = studioStore.getState();
    expect(useAuth.getState().status).toBe('signed_in');
    expect(s.mode).toBe('cloud');
    expect(s.currentUserId).toBe('u_real');
    expect(s.users.map((u) => u.id)).toEqual(['u_real']);
    expect(s.events).toEqual([]); // eventos de demonstração descartados
    expect(s.outbox).toEqual([]);
    expect(upserts).toEqual([]); // nada de demonstração foi enviado ao banco
    await s.attachRemote(null);
  });

  it('ao recarregar, getSession + SIGNED_IN entram uma vez só', async () => {
    const { client, calls } = fakeClient({ session: { user: { email: 'pastor@igreja.org' } }, profileId: 'u_real', fireSignedIn: true });
    await initAuth(client, opts);
    await new Promise((r) => setTimeout(r, 30)); // deixa o callback agendado rodar
    expect(useAuth.getState().status).toBe('signed_in');
    expect(calls.claim).toBe(1);
    expect(calls.channels).toBe(1);
    await studioStore.getState().attachRemote(null);
  });

  it('link de nova senha mostra a tela de nova senha (não entra direto)', async () => {
    const { client } = fakeClient({ session: { user: { email: 'pastor@igreja.org' } }, profileId: 'u_real', fireRecovery: true });
    await initAuth(client, opts);
    await new Promise((r) => setTimeout(r, 30));
    expect(useAuth.getState().status).toBe('password_recovery');
    expect(useAuth.getState().email).toBe('pastor@igreja.org');
  });

  it('link de nova senha detectado pela URL, mesmo antes do evento', async () => {
    const { client } = fakeClient({ session: { user: { email: 'pastor@igreja.org' } }, profileId: 'u_real' });
    await initAuth(client, opts, { recovery: true });
    expect(useAuth.getState().status).toBe('password_recovery');
  });

  it('link expirado aparece como mensagem na tela de login', async () => {
    const { authErrorFromUrl } = await import('../src/auth');
    const urlError = authErrorFromUrl({ hash: '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired', search: '' });
    await initAuth(fakeClient({ session: null }).client, opts, { urlError });
    expect(useAuth.getState().status).toBe('signed_out');
    expect(useAuth.getState().error).toMatch(/expirou ou já foi usado/);
  });

  it('traduz erro de senha incorreta', async () => {
    await initAuth(fakeClient({ session: null, signInError: 'Invalid login credentials' }).client, opts);
    expect(await authActions.signIn('a@b.com', 'errada')).toBe(false);
    expect(useAuth.getState().error).toBe('E-mail ou senha incorretos.');
    expect(translateAuthError('Email not confirmed')).toMatch(/Confirme seu e-mail/);
  });

  it('sem internet: entra só quem já entrou neste aparelho, e sai se a conta foi desligada', async () => {
    if (typeof globalThis.localStorage?.setItem !== 'function') {
      const m = new Map<string, string>();
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } });
    }
    clearOfflineSession();
    const session = { user: { email: 'eu@igreja.org' } };
    const users = [{ id: 'usr_eu', name: 'Eu', role: 'volunteer', status: 'active', position_ids: [], email: 'eu@igreja.org' }];
    // nunca entrou neste aparelho + sem rede = tela de login
    const noNet = (err: string) => { const f = fakeClient({ session }); (f.client as unknown as { rpc: unknown }).rpc = async () => ({ data: null, error: { message: err } }); return f.client; };
    await initAuth(noNet('TypeError: Failed to fetch'), opts);
    expect(useAuth.getState().status).toBe('signed_out');
    // entrou com internet uma vez
    await initAuth(fakeClient({ session, profileId: 'usr_eu', rows: { users } }).client, opts);
    expect(useAuth.getState().status).toBe('signed_in');
    // abriu sem internet: entra com os dados guardados
    useAuth.setState({ status: 'loading', offline: false });
    await initAuth(noNet('TypeError: Failed to fetch'), opts);
    expect(useAuth.getState()).toMatchObject({ status: 'signed_in', offline: true });
    expect(studioStore.getState().currentUserId).toBe('usr_eu');
    // erro que não é de rede (ex.: conta bloqueada) não usa a sessão offline
    useAuth.setState({ status: 'loading', offline: false });
    await initAuth(noNet('JWT expired'), opts);
    expect(useAuth.getState().status).toBe('signed_out');
    clearOfflineSession();
  });
});
