// Autenticação real (Supabase Auth) compartilhada entre Desktop e PWA.
import type { SupabaseClient } from '@supabase/supabase-js';
import { create } from 'zustand';
import type { ID, MemberStatus, Role, User } from '@ibm/core';
import { studioStore } from './react';
import { createSupabaseRemote, type SupabaseRemoteOptions } from './supabase';

export type AuthStatus = 'demo' | 'loading' | 'signed_out' | 'no_profile' | 'password_recovery' | 'signed_in';

export interface AuthState {
  status: AuthStatus;
  email: string | null;
  error: string | null;
  info: string | null;
  /** Entrou sem internet com a sessão guardada deste aparelho (revalida quando a rede voltar). */
  offline?: boolean;
}

export const useAuth = create<AuthState>(() => ({ status: 'demo', email: null, error: null, info: null }));

/** Interface mínima do cliente usada aqui (facilita testes com um cliente falso). */
export type AuthClient = Pick<SupabaseClient, 'auth' | 'rpc'>;

let client: AuthClient | null = null;

/** Cliente Supabase quando o app está na nuvem e logado; null no modo demonstração. */
export function cloudClient(): AuthClient | null {
  return client && useAuth.getState().status === 'signed_in' ? client : null;
}
/** Cliente Supabase completo (tabelas e tempo real) quando logado na nuvem; null no modo demonstração. */
export function cloudDb(): SupabaseClient | null {
  return cloudClient() as unknown as SupabaseClient | null;
}
let lastOpts: SupabaseRemoteOptions = { url: '', anonKey: '' };

/** Traduz as mensagens de erro mais comuns do Supabase Auth. */
export function translateAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'E-mail ou senha incorretos.';
  if (m.includes('email not confirmed')) return 'Confirme seu e-mail pelo link que enviamos antes de entrar.';
  if (m.includes('user already registered')) return 'Este e-mail já tem conta. Use "Entrar" ou "Esqueci minha senha".';
  if (m.includes('password should be at least')) return 'A senha precisa ter pelo menos 6 caracteres.';
  if (m.includes('otp_expired') || m.includes('invalid or has expired')) return 'O link do e-mail expirou ou já foi usado. Peça um novo link e abra só o mais recente.';
  if (m.includes('same_password') || m.includes('should be different from the old')) return 'A nova senha precisa ser diferente da anterior.';
  if (m.includes('weak_password') || m.includes('password is known to be weak')) return 'Senha fraca demais para o Supabase. Escolha outra, mais longa.';
  if (m.includes('reauthentication')) return 'Por segurança, o Supabase pediu confirmação extra para trocar a senha. Use "Esqueci minha senha" e abra o link mais recente.';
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

/* ---------------------------------------------------------------- sessão offline (culto sem internet)
 * Só para quem JÁ entrou neste aparelho: guarda e-mail + cadastro do último login bom. Sem internet ao abrir,
 * entra com os dados locais (a nuvem continua protegida pela RLS; nada sobe até revalidar). Quando a rede volta,
 * revalida a conta em silêncio: se ela foi removida/desligada, sai.
 */
const OFFLINE_KEY = 'ibm-offline-session';
const OFFLINE_MAX_DAYS = 30;
interface OfflineSession { email: string | null; profileId: ID; at: number }
function saveOffline(email: string | null, profileId: ID) {
  try { localStorage.setItem(OFFLINE_KEY, JSON.stringify({ email, profileId, at: Date.now() } satisfies OfflineSession)); } catch { /* sem espaço: segue sem sessão offline */ }
}
function readOffline(email?: string | null): OfflineSession | null {
  try {
    const o = JSON.parse(localStorage.getItem(OFFLINE_KEY) ?? 'null') as OfflineSession | null;
    if (!o?.profileId || Date.now() - o.at > OFFLINE_MAX_DAYS * 86_400_000) return null;
    if (email !== undefined && email !== null && o.email !== email) return null;
    return o;
  } catch { return null; }
}
export function clearOfflineSession() { try { localStorage.removeItem(OFFLINE_KEY); } catch { /* ignora */ } }

/** Falha de rede (não de senha/permissão)? */
export function isNetworkError(msg: string): boolean {
  return msg === CLOUD_TIMEOUT_MSG || /failed to fetch|network|fetch failed|load failed|timeout|tempo|ERR_INTERNET|ENOTFOUND|ECONN/i.test(msg)
    || (typeof navigator !== 'undefined' && navigator.onLine === false);
}

let revalidateTimer: ReturnType<typeof setInterval> | null = null;
function enterOffline(o: OfflineSession, c: AuthClient, remoteOpts: SupabaseRemoteOptions) {
  const store = studioStore.getState();
  store.enterCloudMode(); // já estava em nuvem neste aparelho: mantém os dados guardados
  store.setCurrentUser(o.profileId);
  useAuth.setState({ status: 'signed_in', email: o.email, error: null, offline: true });
  const retry = async () => {
    if (!useAuth.getState().offline || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    try {
      const { data, error } = await withTimeout(c.auth.getSession(), 15_000);
      if (error) return; // nuvem ainda fora: segue offline
      if (!data.session) { clearOfflineSession(); leaveOffline(); useAuth.setState({ status: 'signed_out', error: 'Sua sessão expirou. Entre de novo.' }); return; }
      await afterSignIn(c, data.session.user.email ?? o.email, remoteOpts, true);
    } catch { /* ainda sem rede */ }
  };
  if (typeof window !== 'undefined') window.addEventListener('online', () => void retry(), { once: true });
  if (!revalidateTimer) revalidateTimer = setInterval(() => void retry(), 30_000);
}
function leaveOffline() {
  if (revalidateTimer) { clearInterval(revalidateTimer); revalidateTimer = null; }
  if (useAuth.getState().offline) useAuth.setState({ offline: false });
}

let inFlight: Promise<void> | null = null;
/** true enquanto a pessoa veio pelo link de "esqueci minha senha" e ainda não criou a nova senha. */
let recovering = false;

/** Detecta, pelo endereço, que a página foi aberta pelo link de nova senha (chame ANTES de criar o cliente). */
export function isRecoveryUrl(loc: { hash: string; search: string } = location): boolean {
  return /(^|[#&?])type=recovery(&|$)/.test(loc.hash) || /(^|[?&])type=recovery(&|$)/.test(loc.search);
}

/** Erro devolvido pelo Supabase no endereço (ex.: link expirado). Chame ANTES de criar o cliente. */
export function authErrorFromUrl(loc: { hash: string; search: string } = location): string | null {
  for (const part of [loc.hash.replace(/^#/, ''), loc.search.replace(/^\?/, '')]) {
    const q = new URLSearchParams(part);
    const err = q.get('error_code') || q.get('error');
    if (err) return `${err}: ${q.get('error_description') ?? ''}`;
  }
  return null;
}

/** Para onde os links do e-mail devem voltar. No app instalado (tauri://), usa o site publicado. */
function redirectUrl(): string | undefined {
  const here = typeof location !== 'undefined' && /^https?:$/.test(location.protocol) && !/tauri\.localhost$/.test(location.hostname)
    ? location.origin + location.pathname : undefined;
  return here ?? lastOpts.siteUrl;
}

function showRecovery(email: string | null) {
  useAuth.setState({ status: 'password_recovery', email, error: null });
}

export const CLOUD_TIMEOUT_MSG = 'Não consegui falar com a nuvem a tempo. Confira a internet deste computador, a data e a hora do Windows e se o antivírus ou o firewall não está bloqueando o IBM Studio. Depois clique em Entrar de novo.';
/** Não deixa a tela presa em "Conectando à nuvem..." se a rede travar. */
export function withTimeout<T>(p: Promise<T>, ms: number, msg = CLOUD_TIMEOUT_MSG): Promise<T> {
  return new Promise<T>((res, rej) => {
    const t = setTimeout(() => rej(new Error(msg)), ms);
    p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); });
  });
}

/** Ao recarregar, getSession e o evento SIGNED_IN chegam quase juntos: roda uma vez só. */
function afterSignIn(c: AuthClient, email: string | null, remoteOpts: SupabaseRemoteOptions, quiet = false): Promise<void> {
  if (!inFlight) inFlight = doAfterSignIn(c, email, remoteOpts, quiet).finally(() => { inFlight = null; });
  return inFlight;
}

async function doAfterSignIn(c: AuthClient, email: string | null, remoteOpts: SupabaseRemoteOptions, quiet = false) {
  if (recovering) { showRecovery(email); return; }
  // quiet: revalidando uma sessão offline no meio do uso — não troca a tela por "carregando".
  if (!quiet) useAuth.setState({ status: 'loading', email, error: null });
  try {
    const profileId = await withTimeout(resolveProfile(c), 25_000);
    if (!profileId) {
      clearOfflineSession(); leaveOffline();
      useAuth.setState({ status: 'no_profile' });
      return;
    }
    const store = studioStore.getState();
    store.enterCloudMode();
    await withTimeout(store.attachRemote(createSupabaseRemote(c as SupabaseClient, remoteOpts)), 45_000);
    studioStore.getState().setCurrentUser(profileId);
    if (recovering) { showRecovery(email); return; } // o link de nova senha chegou durante o login
    saveOffline(email, profileId);
    leaveOffline();
    useAuth.setState({ status: 'signed_in' });
  } catch (e) {
    const msg = (e as Error).message;
    const cached = isNetworkError(msg) ? readOffline(email) : null;
    if (cached) { if (!quiet) enterOffline(cached, c, remoteOpts); return; } // sem internet: entra com o que já tem
    if (quiet && isNetworkError(msg)) return; // ainda sem rede: continua offline
    leaveOffline();
    useAuth.setState({ status: 'signed_out', error: msg === CLOUD_TIMEOUT_MSG ? msg : translateAuthError(msg) });
  }
}

/** Liga a autenticação. Sem URL/chave, o app fica em modo demonstração. */
export async function initAuth(c: AuthClient | null, remoteOpts: SupabaseRemoteOptions, flags: { recovery?: boolean; urlError?: string | null } = {}): Promise<void> {
  client = c;
  lastOpts = remoteOpts;
  recovering = !!flags.recovery;
  if (!c) { useAuth.setState({ status: 'demo' }); return; }
  useAuth.setState({ status: 'loading' });
  c.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') recovering = true; // marca já, antes de qualquer login automático
    // Evita chamar o Supabase de dentro do callback (recomendação da biblioteca): agenda.
    setTimeout(() => {
      if (event === 'PASSWORD_RECOVERY') { showRecovery(session?.user.email ?? null); return; }
      if (event === 'SIGNED_OUT') { clearOfflineSession(); leaveOffline(); void studioStore.getState().attachRemote(null); useAuth.setState({ status: 'signed_out', email: null }); return; }
      if (event === 'SIGNED_IN' && session && useAuth.getState().status !== 'signed_in') void afterSignIn(c, session.user.email ?? null, remoteOpts);
    }, 0);
  });
  let data: Awaited<ReturnType<AuthClient['auth']['getSession']>>['data'];
  try {
    ({ data } = await withTimeout(c.auth.getSession(), 20_000));
  } catch (e) {
    const msg = (e as Error).message;
    const cached = isNetworkError(msg) ? readOffline() : null;
    if (cached) { enterOffline(cached, c, remoteOpts); return; }
    useAuth.setState({ status: 'signed_out', error: msg });
    return;
  }
  if (recovering) showRecovery(data.session?.user.email ?? null);
  else if (data.session) await afterSignIn(c, data.session.user.email ?? null, remoteOpts);
  else if (typeof navigator !== 'undefined' && navigator.onLine === false && readOffline()) enterOffline(readOffline()!, c, remoteOpts); // token venceu e não deu para renovar sem rede
  else useAuth.setState({ status: 'signed_out' });
  if (flags.urlError && useAuth.getState().status === 'signed_out') useAuth.setState({ error: translateAuthError(flags.urlError) });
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

export interface JoinData { name: string; phone: string; code: string; positionIds: string[]; /** Áreas em que pediu para ser líder (o Pastor/Admin confirma). */ leaderOf?: string[] }
export interface PublicPosition { id: string; name: string; ministry_id: string; ministry_name: string }

/** Funções que a pessoa pode escolher na inscrição (lidas do banco; sem nuvem, as de exemplo). */
export async function fetchPublicPositions(): Promise<PublicPosition[]> {
  const c = client; // funciona antes do login (tela de inscrição)
  if (!c) { // demonstração: as funções de exemplo
    const st = studioStore.getState();
    return st.positions.map((p) => ({ id: p.id, name: p.name, ministry_id: p.ministry_id, ministry_name: st.ministries.find((m) => m.id === p.ministry_id)?.name ?? '' }));
  }
  const { data, error } = await c.rpc('public_positions');
  if (error) throw new Error(/public_positions|function/i.test(error.message) ? 'Lista de funções indisponível: falta rodar o SQL 0006 no Supabase.' : error.message);
  return (data ?? []) as PublicPosition[];
}

/** Confere o código antes de criar a conta. */
export async function checkInviteCode(code: string): Promise<boolean> {
  const c = client;
  if (!c) return false;
  const { data, error } = await c.rpc('invite_code_valid', { p_code: code.trim().toUpperCase() });
  if (error) throw new Error(error.message);
  return data === true;
}

/** Código de convite de hoje (só Admin e Líder). */
export async function fetchInviteCode(): Promise<{ code: string; date: string }> {
  const c = cloudClient();
  if (!c) throw new Error('Disponível só com a nuvem conectada.');
  const { data, error } = await c.rpc('invite_code');
  if (error) throw new Error(error.message);
  return data as { code: string; date: string };
}

export const authActions = {
  signIn: (email: string, password: string) => run(() => need().auth.signInWithPassword({ email: email.trim(), password })),
  /** Cria a conta. Com `join`, guarda nome/WhatsApp/código/funções para o cadastro ser criado sozinho no 1º login. */
  signUp: (email: string, password: string, join?: JoinData) =>
    run(() => need().auth.signUp({
      email: email.trim(), password,
      options: { emailRedirectTo: redirectUrl(), data: join ? { name: join.name.trim(), phone: join.phone, invite_code: join.code.trim().toUpperCase(), position_ids: join.positionIds, leader_of: join.leaderOf ?? [] } : undefined },
    }), 'Conta criada! Abra o link de confirmação que enviamos para o seu e-mail e depois entre aqui.'),
  /** Quem já entrou mas ainda não tem cadastro: entra na igreja com o código de convite. */
  joinWithCode: async (join: JoinData): Promise<string | null> => {
    const { error } = await need().rpc('join_with_code', { p_code: join.code.trim().toUpperCase(), p_name: join.name.trim(), p_phone: join.phone, p_position_ids: join.positionIds, p_leader_of: join.leaderOf ?? [] });
    if (error) return error.message;
    await authActions.retryProfile();
    return null;
  },
  signInWithGoogle: () =>
    run(() => need().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirectUrl() } })),
  resetPassword: (email: string) =>
    run(() => need().auth.resetPasswordForEmail(email.trim(), { redirectTo: redirectUrl() }),
      'Se o e-mail estiver cadastrado, você receberá um link para criar uma nova senha.'),
  updatePassword: async (password: string) => {
    const ok = await run(() => need().auth.updateUser({ password }), 'Senha alterada.');
    if (ok) {
      recovering = false;
      const { data } = await need().auth.getSession();
      useAuth.setState({ status: 'loading' });
      if (data.session) await afterSignIn(need(), data.session.user.email ?? null, lastOpts);
    }
    return ok;
  },
  /** Troca a senha de quem já está logado. Devolve a mensagem de erro (PT-BR) ou null. */
  changePassword: async (password: string): Promise<string | null> => {
    try {
      const { error } = await need().auth.updateUser({ password });
      return error ? translateAuthError(error.message) : null;
    } catch (e) {
      return translateAuthError((e as Error).message);
    }
  },
  signOut: async () => {
    recovering = false; clearOfflineSession();
    const wasOffline = useAuth.getState().offline; leaveOffline();
    try { await need().auth.signOut(); } catch { /* sem rede: a sessão local some mesmo assim */ }
    if (wasOffline) useAuth.setState({ status: 'signed_out', email: null });
  },
  retryProfile: async () => {
    const { data } = await need().auth.getSession();
    if (data.session) await afterSignIn(need(), data.session.user.email ?? null, lastOpts);
  },
};


/* ---------------- Equipe: aprovação de entrada e acessos (v0.13) ---------------- */

function patchUser(id: ID, patch: Partial<User>) {
  const st = studioStore.getState();
  const u = st.users.find((x) => x.id === id);
  if (!u) return;
  if (st.mode === 'cloud') studioStore.setState({ users: st.users.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  else st.upsert('users', { ...u, ...patch }); // demonstração: grava local
}

function rpcError(msg: string): Error {
  return new Error(/function|approve_member|set_member_access/i.test(msg) && /exist|find/i.test(msg)
    ? 'Falta rodar o SQL 0008 (acesso por área) no Supabase.' : msg);
}

/** Aprova ou recusa a entrada de alguém (Pastor/Admin: qualquer um; líder: só da área dele — o banco confere). */
export async function approveMember(id: ID, approve: boolean): Promise<void> {
  if (client && studioStore.getState().mode === 'cloud') {
    const { error } = await client.rpc('approve_member', { p_user_id: id, p_approve: approve });
    if (error) throw rpcError(error.message);
  }
  patchUser(id, { status: approve ? 'active' : 'inactive' });
}

/** Só Pastor/Admin: papel, liderança por área, funções e situação. */
export async function setMemberAccess(id: ID, a: { role: Role; leader_of: ID[]; position_ids: ID[]; status: MemberStatus }): Promise<void> {
  const positions = studioStore.getState().positions;
  const ministry_ids = [...new Set([...a.position_ids.map((p) => positions.find((x) => x.id === p)?.ministry_id).filter(Boolean) as ID[], ...a.leader_of])];
  if (client && studioStore.getState().mode === 'cloud') {
    const { error } = await client.rpc('set_member_access', { p_user_id: id, p_role: a.role, p_leader_of: a.leader_of, p_position_ids: a.position_ids, p_status: a.status });
    if (error) throw rpcError(error.message);
  }
  const prev = studioStore.getState().users.find((u) => u.id === id);
  patchUser(id, { ...a, ministry_ids, requested_leader_of: (prev?.requested_leader_of ?? []).filter((m) => !a.leader_of.includes(m)) });
}
