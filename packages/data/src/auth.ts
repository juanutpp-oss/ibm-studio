// Autenticação real (Supabase Auth) compartilhada entre Desktop e PWA.
import type { SupabaseClient } from '@supabase/supabase-js';
import { create } from 'zustand';
import type { ID } from '@ibm/core';
import { studioStore } from './react';
import { createSupabaseRemote, type SupabaseRemoteOptions } from './supabase';

export type AuthStatus = 'demo' | 'loading' | 'signed_out' | 'no_profile' | 'password_recovery' | 'signed_in';

export interface AuthState {
  status: AuthStatus;
  email: string | null;
  error: string | null;
  info: string | null;
}

export const useAuth = create<AuthState>(() => ({ status: 'demo', email: null, error: null, info: null }));

/** Interface mínima do cliente usada aqui (facilita testes com um cliente falso). */
export type AuthClient = Pick<SupabaseClient, 'auth' | 'rpc'>;

let client: AuthClient | null = null;
let lastOpts: SupabaseRemoteOptions = { url: '', anonKey: '' };

/** Traduz as mensagens de erro mais comuns do Supabase Auth. */
export function translateAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'E-mail ou senha incorretos.';
  if (m.includes('email not confirmed')) return 'Confirme seu e-mail pelo link que enviamos antes de entrar.';
  if (m.includes('user already registered')) return 'Este e-mail já tem conta. Use "Entrar" ou "Esqueci minha senha".';
  if (m.includes('password should be at least')) return 'A senha precisa ter pelo menos 6 caracteres.';
  if (m.includes('rate limit')) return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';
  if (m.includes('failed to fetch') || m.includes('network')) return 'Sem conexão com a nuvem. Verifique a internet.';
  return message;
}

/**
 * Após o login: vincula a conta ao cadastro da igreja (claim_profile) e define o usuário atual.
 * Retorna o id do cadastro ou null (e-mail não cadastrado pelo Administrador).
 */
export async function resolveProfile(c: AuthClient): Promise<ID | null> {
  const { data, error } = await c.rpc('claim_profile');
  if (error) throw new Error(error.message);
  return (data as string | null) ?? null;
}

let inFlight: Promise<void> | null = null;

/** Ao recarregar, getSession e o evento SIGNED_IN chegam quase juntos: roda uma vez só. */
function afterSignIn(c: AuthClient, email: string | null, remoteOpts: SupabaseRemoteOptions): Promise<void> {
  if (!inFlight) inFlight = doAfterSignIn(c, email, remoteOpts).finally(() => { inFlight = null; });
  return inFlight;
}

async function doAfterSignIn(c: AuthClient, email: string | null, remoteOpts: SupabaseRemoteOptions) {
  useAuth.setState({ status: 'loading', email, error: null });
  try {
    const profileId = await resolveProfile(c);
    if (!profileId) {
      useAuth.setState({ status: 'no_profile' });
      return;
    }
    const store = studioStore.getState();
    store.enterCloudMode();
    await store.attachRemote(createSupabaseRemote(c as SupabaseClient, remoteOpts));
    studioStore.getState().setCurrentUser(profileId);
    useAuth.setState({ status: 'signed_in' });
  } catch (e) {
    useAuth.setState({ status: 'signed_out', error: translateAuthError((e as Error).message) });
  }
}

/** Liga a autenticação. Sem URL/chave, o app fica em modo demonstração. */
export async function initAuth(c: AuthClient | null, remoteOpts: SupabaseRemoteOptions): Promise<void> {
  client = c;
  lastOpts = remoteOpts;
  if (!c) { useAuth.setState({ status: 'demo' }); return; }
  useAuth.setState({ status: 'loading' });
  c.auth.onAuthStateChange((event, session) => {
    // Evita chamar o Supabase de dentro do callback (recomendação da biblioteca): agenda.
    setTimeout(() => {
      if (event === 'PASSWORD_RECOVERY') { useAuth.setState({ status: 'password_recovery', email: session?.user.email ?? null }); return; }
      if (event === 'SIGNED_OUT') { void studioStore.getState().attachRemote(null); useAuth.setState({ status: 'signed_out', email: null }); return; }
      if (event === 'SIGNED_IN' && session && useAuth.getState().status !== 'signed_in') void afterSignIn(c, session.user.email ?? null, remoteOpts);
    }, 0);
  });
  const { data } = await c.auth.getSession();
  if (data.session) await afterSignIn(c, data.session.user.email ?? null, remoteOpts);
  else useAuth.setState({ status: 'signed_out' });
}

function need(): AuthClient {
  if (!client) throw new Error('Nuvem não configurada.');
  return client;
}

async function run(fn: () => Promise<{ error: { message: string } | null }>, info?: string): Promise<boolean> {
  useAuth.setState({ error: null, info: null });
  try {
    const { error } = await fn();
    if (error) { useAuth.setState({ error: translateAuthError(error.message) }); return false; }
    if (info) useAuth.setState({ info });
    return true;
  } catch (e) {
    useAuth.setState({ error: translateAuthError((e as Error).message) });
    return false;
  }
}

export const authActions = {
  signIn: (email: string, password: string) => run(() => need().auth.signInWithPassword({ email: email.trim(), password })),
  signUp: (email: string, password: string) =>
    run(() => need().auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: location.origin + location.pathname } }),
      'Conta criada. Se a confirmação por e-mail estiver ativa, abra o link enviado e depois entre.'),
  signInWithGoogle: () =>
    run(() => need().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } })),
  resetPassword: (email: string) =>
    run(() => need().auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin + location.pathname }),
      'Se o e-mail estiver cadastrado, você receberá um link para criar uma nova senha.'),
  updatePassword: async (password: string) => {
    const ok = await run(() => need().auth.updateUser({ password }), 'Senha alterada.');
    if (ok) {
      const { data } = await need().auth.getSession();
      useAuth.setState({ status: 'loading' });
      if (data.session) await afterSignIn(need(), data.session.user.email ?? null, lastOpts);
    }
    return ok;
  },
  signOut: async () => { await need().auth.signOut(); },
  retryProfile: async () => {
    const { data } = await need().auth.getSession();
    if (data.session) await afterSignIn(need(), data.session.user.email ?? null, lastOpts);
  },
};

