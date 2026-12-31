// "Culto ao vivo": andamento da liturgia para quem acompanha de fora da sala (ex.: Ministério Infantil).
// Nuvem: tabela live_status (SQL 0013, uma linha só) + tempo real. Demonstração: BroadcastChannel (abas do mesmo PC).
import { create } from 'zustand';
import type { ID } from '@ibm/core';
import { cloudDb, useAuth } from './auth';
import { studioStore } from './react';

export interface LiveItem { title: string; type: string; duration_sec: number; notes_projection?: string | null; notes_lighting?: string | null; notes_audio?: string | null; notes_band?: string | null }
export interface LiveStatus {
  event_id: ID | null;
  event_title: string;
  item_index: number;
  item_started_at: number | null;
  service_started_at: number | null;
  items: LiveItem[];
  video_peer: string | null;
  video_user: ID | null;
  ending_at: number | null;
  updated_at: string;
}

export const EMPTY_LIVE: LiveStatus = {
  event_id: null, event_title: '', item_index: 0, item_started_at: null, service_started_at: null, items: [],
  video_peer: null, video_user: null, ending_at: null, updated_at: new Date(0).toISOString(),
};

/** Sem notícia do PC do culto há mais que isso, mostra "sem sinal". */
export const LIVE_STALE_MS = 70_000;

interface LiveWatchState {
  status: LiveStatus;
  /** Conexão com o tempo real: conectado, conectando ou sem conexão. */
  link: 'connected' | 'connecting' | 'offline';
  error: string | null;
}
export const useLiveStatus = create<LiveWatchState>(() => ({ status: EMPTY_LIVE, link: 'connecting', error: null }));

const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('ibm-live') : null;
bc?.addEventListener('message', (e: MessageEvent<{ t: string; s?: Partial<LiveStatus> }>) => {
  if (cloudDb()) return;
  if (e.data.t === 'patch' && e.data.s) useLiveStatus.setState((st) => ({ status: { ...st.status, ...e.data.s }, link: 'connected' }));
  if (e.data.t === 'who') bc.postMessage({ t: 'patch', s: useLiveStatus.getState().status });
});

/**
 * Grava o andamento (quem opera o culto). Manda SÓ os campos que mudaram: assim o PC da Projeção
 * (liturgia) e o PC da Transmissão (vídeo interno) não apagam o que o outro gravou.
 * Falhas (sem internet, sem permissão) não atrapalham o culto.
 */
export async function publishLive(patch: Partial<LiveStatus>): Promise<void> {
  const change: Partial<LiveStatus> = { ...patch, updated_at: new Date().toISOString() };
  useLiveStatus.setState((st) => ({ status: { ...st.status, ...change } })); // quem publica também vê na hora
  const db = cloudDb();
  if (!db) { bc?.postMessage({ t: 'patch', s: change }); return; }
  const me = studioStore.getState().currentUserId;
  const { error } = await db.from('live_status').upsert({ id: 'igreja', ...change, updated_by: me });
  if (error) {
    const msg = /live_status/.test(error.message) ? 'O "Culto ao vivo" ainda não foi ativado na nuvem: rode o SQL 0013.' : error.message;
    useLiveStatus.setState({ error: msg });
  } else if (useLiveStatus.getState().error) useLiveStatus.setState({ error: null });
}

let watchers = 0;
let stopWatch: (() => void) | null = null;

/** Começa a acompanhar (pode chamar de vários lugares; para quando o último sair). */
export function watchLive(): () => void {
  watchers++;
  if (watchers === 1) { stopWatch = startWatch(); watchingCloud = !!cloudDb(); }
  return () => { watchers--; if (watchers === 0) { stopWatch?.(); stopWatch = null; } };
}

// Quem começou a acompanhar ANTES de terminar o login ficava preso no modo demonstração (sem nuvem) para
// sempre — era o "Sem culto ao vivo" no celular. Mudou o login: recomeça com o cliente certo.
let watchingCloud = false;
useAuth.subscribe(() => {
  if (!watchers || !!cloudDb() === watchingCloud) return;
  stopWatch?.();
  stopWatch = startWatch();
  watchingCloud = !!cloudDb();
});

function startWatch(): () => void {
  const db = cloudDb();
  if (!db) {
    useLiveStatus.setState({ link: 'connected' });
    bc?.postMessage({ t: 'who' });
    return () => {};
  }
  useLiveStatus.setState({ link: 'connecting' });
  let alive = true;
  const load = async () => {
    const { data, error } = await db.from('live_status').select('*').eq('id', 'igreja').maybeSingle();
    if (!alive) return;
    if (error) useLiveStatus.setState({ error: /live_status/.test(error.message) ? 'O "Culto ao vivo" ainda não foi ativado na nuvem: rode o SQL 0013.' : error.message });
    else useLiveStatus.setState({ status: data ? { ...EMPTY_LIVE, ...(data as LiveStatus) } : EMPTY_LIVE, error: null });
  };
  const ch = db.channel(`ibm-live-${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'live_status' }, (p) => {
      if (p.eventType !== 'DELETE') useLiveStatus.setState({ status: { ...EMPTY_LIVE, ...(p.new as LiveStatus) }, link: 'connected' });
    })
    .subscribe((st) => {
      if (!alive) return;
      if (st === 'SUBSCRIBED') { useLiveStatus.setState({ link: 'connected' }); void load(); }
      else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') useLiveStatus.setState({ link: 'offline' });
    });
  void load();
  // Rede caiu e voltou: recarrega o estado atual.
  const online = () => void load();
  const offline = () => useLiveStatus.setState({ link: 'offline' });
  const w = typeof window !== 'undefined' ? window : null;
  w?.addEventListener('online', online);
  w?.addEventListener('offline', offline);
  const poll = setInterval(() => void load(), 30_000); // rede de segurança se o tempo real cair calado
  return () => {
    alive = false;
    clearInterval(poll);
    w?.removeEventListener('online', online);
    w?.removeEventListener('offline', offline);
    void db.removeChannel(ch);
  };
}

/** Aviso de encerramento: dado à mão, ou automático ao entrar no penúltimo item do roteiro. */
export function endingSoon(s: LiveStatus): boolean {
  if (!s.event_id) return false;
  if (s.ending_at) return true;
  return s.items.length >= 3 && s.item_index >= s.items.length - 2;
}

/** O PC do culto parou de mandar notícias? */
export function liveIsStale(s: LiveStatus, now = Date.now()): boolean {
  return !!s.event_id && now - new Date(s.updated_at).getTime() > LIVE_STALE_MS;
}
