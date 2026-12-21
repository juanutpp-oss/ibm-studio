// Chat da equipe: mensagens (uma conversa só, separada por dia) e sugestões de música para o roteiro.
// Nuvem: tabelas chat_messages / song_suggestions (SQL 0010) com tempo real.
// Demonstração: fica neste aparelho (localStorage) e sincroniza entre abas/janelas.
import { create } from 'zustand';
import { canAddToService, computeAccess, uid, type ID } from '@ibm/core';
import { cloudDb } from './auth';
import { studioStore } from './react';
import { currentUser } from './selectors';

export interface ChatMessage {
  id: ID;
  user_id: ID;
  body: string;
  song_id?: ID | null;
  song_key?: string | null;
  event_id?: ID | null;
  created_at: string;
}

export type SuggestionStatus = 'pending' | 'approved' | 'rejected';
export interface SongSuggestion {
  id: ID;
  event_id: ID;
  song_id: ID;
  song_key?: string | null;
  suggested_by: ID;
  message_id?: ID | null;
  status: SuggestionStatus;
  decided_by?: ID | null;
  created_at: string;
}

interface ChatState {
  messages: ChatMessage[];
  suggestions: SongSuggestion[];
  /** idle = não iniciado; ready = ok; error = falhou (ex.: SQL 0010 não rodado). */
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  /** Última mensagem que a pessoa viu (para o contador de não lidas). */
  seenAt: string;
}

const SEEN_KEY = 'ibm-chat-seen';
export const useChat = create<ChatState>(() => ({
  messages: [], suggestions: [], status: 'idle', error: null,
  seenAt: (typeof localStorage !== 'undefined' && localStorage.getItem(SEEN_KEY)) || '',
}));

const MAX = 300;
const DEMO_KEY = 'ibm-chat-demo';
let stop: (() => void) | null = null;
let bc: BroadcastChannel | null = null;

const byTime = (a: { created_at: string }, b: { created_at: string }) => a.created_at.localeCompare(b.created_at);
function upsert<T extends { id: ID; created_at: string }>(list: T[], row: T): T[] {
  const i = list.findIndex((x) => x.id === row.id);
  const next = i >= 0 ? list.map((x, j) => (j === i ? row : x)) : [...list, row];
  return next.sort(byTime).slice(-MAX);
}

function demoSave() {
  const { messages, suggestions } = useChat.getState();
  localStorage.setItem(DEMO_KEY, JSON.stringify({ messages, suggestions }));
  bc?.postMessage('changed');
}
function demoLoad() {
  try {
    const raw = localStorage.getItem(DEMO_KEY);
    if (raw) { const d = JSON.parse(raw) as Pick<ChatState, 'messages' | 'suggestions'>; useChat.setState({ messages: d.messages ?? [], suggestions: d.suggestions ?? [] }); return; }
  } catch { /* dado velho: recomeça */ }
  const t = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
  useChat.setState({
    messages: [
      { id: 'cm1', user_id: 'usr_ana', body: 'Paz, equipe! Ensaio sábado às 16h.', created_at: t(26) },
      { id: 'cm2', user_id: 'usr_thiago', body: 'Confirmado, levo os cabos novos.', created_at: t(25) },
      { id: 'cm3', user_id: 'usr_felipe', body: 'Alguém sabe se vai ter Santa Ceia domingo?', created_at: t(2) },
    ],
    suggestions: [],
  });
}

/** Começa a ouvir o chat (chame uma vez quando a pessoa entra). Seguro chamar de novo. */
export async function startChat(): Promise<void> {
  stop?.(); stop = null;
  const db = cloudDb();
  useChat.setState({ status: 'loading', error: null });
  if (!db) {
    demoLoad();
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel('ibm-chat');
      bc.onmessage = () => demoLoad();
      stop = () => { bc?.close(); bc = null; };
    }
    useChat.setState({ status: 'ready' });
    return;
  }
  const [m, sg] = await Promise.all([
    db.from('chat_messages').select('*').order('created_at', { ascending: false }).limit(MAX),
    db.from('song_suggestions').select('*').order('created_at', { ascending: false }).limit(100),
  ]);
  if (m.error) {
    useChat.setState({ status: 'error', error: /chat_messages/.test(m.error.message) ? 'O chat ainda não foi ativado na nuvem: rode o SQL 0010 no Supabase.' : m.error.message });
    return;
  }
  useChat.setState({
    messages: ((m.data ?? []) as ChatMessage[]).sort(byTime),
    suggestions: ((sg.data ?? []) as SongSuggestion[]).sort(byTime),
    status: 'ready',
  });
  const ch = db.channel(`ibm-chat-${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_messages' }, (p) => {
      if (p.eventType === 'DELETE') useChat.setState((s) => ({ messages: s.messages.filter((x) => x.id !== (p.old as { id: ID }).id) }));
      else useChat.setState((s) => ({ messages: upsert(s.messages, p.new as ChatMessage) }));
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'song_suggestions' }, (p) => {
      if (p.eventType === 'DELETE') useChat.setState((s) => ({ suggestions: s.suggestions.filter((x) => x.id !== (p.old as { id: ID }).id) }));
      else useChat.setState((s) => ({ suggestions: upsert(s.suggestions, p.new as SongSuggestion) }));
    })
    .subscribe();
  stop = () => { void db.removeChannel(ch); };
}

export function stopChat(): void { stop?.(); stop = null; useChat.setState({ status: 'idle' }); }

export function markChatSeen(): void {
  const last = useChat.getState().messages.at(-1)?.created_at ?? new Date().toISOString();
  localStorage.setItem(SEEN_KEY, last);
  useChat.setState({ seenAt: last });
}

/** Mensagens que chegaram depois da última vista (sem contar as minhas). */
export function unreadCount(s: ChatState, myId: ID): number {
  return s.messages.filter((m) => m.created_at > s.seenAt && m.user_id !== myId).length;
}

async function insert<T extends { id: ID; created_at: string }>(table: 'chat_messages' | 'song_suggestions', row: T, key: 'messages' | 'suggestions'): Promise<void> {
  const db = cloudDb();
  useChat.setState((s) => ({ [key]: upsert(s[key] as unknown as T[], row) } as Partial<ChatState>)); // aparece na hora
  if (!db) { demoSave(); return; }
  const { error } = await db.from(table).insert(row);
  if (error) {
    useChat.setState((s) => ({ [key]: (s[key] as unknown as T[]).filter((x) => x.id !== row.id) } as Partial<ChatState>));
    throw new Error(error.message);
  }
}

export async function sendChatMessage(body: string, song?: { id: ID; key?: string; eventId?: ID }): Promise<ChatMessage> {
  const me = currentUser(studioStore.getState());
  const msg: ChatMessage = {
    id: crypto.randomUUID?.() ?? uid('msg'), user_id: me.id, body: body.trim().slice(0, 2000),
    song_id: song?.id ?? null, song_key: song?.key ?? null, event_id: song?.eventId ?? null, created_at: new Date().toISOString(),
  };
  await insert('chat_messages', msg, 'messages');
  markChatSeen();
  return msg;
}

export async function deleteChatMessage(id: ID): Promise<void> {
  const db = cloudDb();
  const before = useChat.getState().messages;
  useChat.setState({ messages: before.filter((m) => m.id !== id) });
  if (!db) { demoSave(); return; }
  const { error } = await db.from('chat_messages').delete().eq('id', id);
  if (error) { useChat.setState({ messages: before }); throw new Error(error.message); }
}

/**
 * "Adicionar ao roteiro deste culto": líder/Pastor/Admin adiciona direto;
 * membro vira sugestão para o líder do louvor aprovar. Devolve o que aconteceu.
 */
export async function addSongFromChat(eventId: ID, songId: ID, songKey: string | undefined, messageId?: ID): Promise<'added' | 'suggested'> {
  const st = studioStore.getState();
  const me = currentUser(st);
  const song = st.songs.find((s) => s.id === songId);
  if (!song) throw new Error('Música não encontrada no repertório.');
  if (canAddToService(computeAccess(me, st.positions))) {
    st.addServiceItem(eventId, { type: 'song', title: song.title, song_id: song.id, song_key: songKey, duration_sec: 300 });
    return 'added';
  }
  const sug: SongSuggestion = {
    id: crypto.randomUUID?.() ?? uid('sug'), event_id: eventId, song_id: songId, song_key: songKey ?? null,
    suggested_by: me.id, message_id: messageId ?? null, status: 'pending', created_at: new Date().toISOString(),
  };
  await insert('song_suggestions', sug, 'suggestions');
  return 'suggested';
}

/** Líder do louvor (ou Pastor/Admin) aprova/recusa a sugestão; aprovada entra no roteiro. */
export async function decideSuggestion(id: ID, approve: boolean): Promise<void> {
  const st = studioStore.getState();
  const me = currentUser(st);
  const sug = useChat.getState().suggestions.find((x) => x.id === id);
  if (!sug || sug.status !== 'pending') return;
  const song = st.songs.find((s) => s.id === sug.song_id);
  const next: SongSuggestion = { ...sug, status: approve ? 'approved' : 'rejected', decided_by: me.id };
  const db = cloudDb();
  if (db) {
    const { data, error } = await db.from('song_suggestions').update({ status: next.status, decided_by: me.id }).eq('id', id).eq('status', 'pending').select('id');
    if (error) throw new Error(error.message);
    if (!data?.length) return; // outro líder já decidiu esta sugestão
  }
  if (approve && song) st.addServiceItem(sug.event_id, { type: 'song', title: song.title, song_id: song.id, song_key: sug.song_key ?? undefined, duration_sec: 300 });
  useChat.setState((s) => ({ suggestions: upsert(s.suggestions, next) }));
  if (!db) demoSave();
}
