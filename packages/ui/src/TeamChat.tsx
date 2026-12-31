import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Check, Mic, MicOff, Music, Phone, PhoneOff, Plus, Send, Trash2, X } from 'lucide-react';
import { canEditSongs, formatDateBR, songVersions, type ID, type Song } from '@ibm/core';
import {
  addSongFromChat, currentUser, decideSuggestion, deleteChatMessage, joinVoice, leaveVoice, markChatSeen, sendChatMessage, startChat,
  toggleMute, upcomingEvents, useChat, useStudio, useVoice, voicePeerId, watchVoice, VOICE_MAX, type ChatMessage,
} from '@ibm/data';
import { Avatar, Badge, Button, Dialog, Select } from './primitives';
import { SongCover } from './songBits';
import { SongStudy } from './SongStudy';
import { useAccess } from './access';
import { cn } from './cn';

const pad = (n: number) => String(n).padStart(2, '0');
const localDay = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const hhmm = (iso: string) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
function dayLabel(day: string): string {
  const today = localDay(new Date().toISOString());
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (day === today) return 'Hoje';
  if (day === localDay(y.toISOString())) return 'Ontem';
  return formatDateBR(`${day}T12:00`, { weekday: true });
}
/** Primeiro nome; com título (Pr., Pra., Dc., Ir.) mostra o título + nome. */
const shortName = (n: string) => { const w = n.split(' '); return /\.$/.test(w[0]) && w[1] ? `${w[0]} ${w[1]}` : w[0]; };
const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Chamada de voz: quem está nela + entrar / microfone / sair. */
function VoiceBar() {
  const v = useVoice((x) => x);
  const users = useStudio((s) => s.users);
  const inCall = v.peers;
  const name = (uid: ID) => users.find((u) => u.id === uid)?.name ?? '—';
  return (
    <div className={cn('flex flex-wrap items-center gap-2 border-b border-line px-3 py-2', v.joined && 'bg-[color-mix(in_oklab,var(--ok)_10%,transparent)]')}>
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <Phone size={14} className={v.joined ? 'text-ok' : 'text-muted'} />
        {inCall.length === 0 ? <span className="text-xs text-muted">Ninguém na chamada de voz ainda</span> : (
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            {inCall.map((p) => {
              const me = p.peer_id === voicePeerId;
              const talking = v.speaking[me ? 'me' : p.peer_id] && !p.muted;
              const link = me ? 'connected' : v.links[p.peer_id];
              return (
                <span key={p.peer_id} title={`${name(p.user_id)}${me ? ' (você)' : ''}${p.muted ? ' · microfone desligado' : ''}${!me && v.joined && link !== 'connected' ? ` · ${link ?? 'conectando'}` : ''}`}
                  className={cn('inline-flex items-center gap-1 rounded-full bg-surface-2 py-0.5 pr-2 pl-0.5 text-[11px] transition-shadow', talking && 'ring-2 ring-ok')}>
                  <Avatar name={name(p.user_id)} className="h-5 w-5 text-[10px]" />
                  {shortName(name(p.user_id))}{me && ' (você)'}
                  {p.muted && <MicOff size={10} className="text-muted" />}
                  {!me && v.joined && link && link !== 'connected' && <span className="h-1.5 w-1.5 rounded-full bg-warn" />}
                </span>
              );
            })}
          </div>
        )}
      </div>
      {v.joined ? (
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant={v.muted ? 'danger' : 'secondary'} onClick={toggleMute} aria-pressed={v.muted} title={v.muted ? 'Ligar microfone' : 'Desligar microfone'}>
            {v.muted ? <MicOff size={14} /> : <Mic size={14} />} {v.muted ? 'Mudo' : 'Mic'}
          </Button>
          <Button size="sm" variant="danger" onClick={leaveVoice} title="Sair da chamada"><PhoneOff size={14} /> Sair</Button>
        </div>
      ) : (
        <Button size="sm" variant="success" onClick={() => void joinVoice()} disabled={v.joining || inCall.length >= VOICE_MAX}>
          <Phone size={14} /> {v.joining ? 'Abrindo microfone…' : 'Entrar na chamada'}
        </Button>
      )}
      {v.error && <p className="w-full text-[11px] text-danger">{v.error}</p>}
    </div>
  );
}

/** Cartão de música dentro da conversa. "Adicionar ao roteiro" só aparece para quem mandou. */
function SongCard({ msg, song, mine }: { msg: ChatMessage; song: Song; mine: boolean }) {
  const s = useStudio((x) => x);
  const suggestion = useChat((c) => c.suggestions.find((x) => x.message_id === msg.id));
  const events = useMemo(() => upcomingEvents(s).slice(0, 6), [s]);
  const [eventId, setEventId] = useState<ID>(msg.event_id ?? events[0]?.id ?? '');
  const [state, setState] = useState<string | null>(null);
  const [study, setStudy] = useState(false);
  const v = songVersions(song)[0];
  const key = msg.song_key || v.key || song.ibm_key;
  const already = eventId && s.serviceItems.some((i) => i.event_id === eventId && i.song_id === song.id);
  const add = async () => {
    try {
      const r = await addSongFromChat(eventId, song.id, key, msg.id);
      setState(r === 'added' ? 'Adicionada ao roteiro.' : 'Sugestão enviada ao líder do louvor.');
    } catch (e) { setState(`Não deu: ${(e as Error).message}`); }
  };
  return (
    <div className="mt-1 max-w-sm rounded-xl border border-line bg-surface-2 p-2">
      <div className="flex items-center gap-2">
        <SongCover url={song.cover_url} size={40} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{song.title}</div>
          <div className="truncate text-[11px] text-muted">{song.artist}</div>
        </div>
        <Badge tone="accent">Tom {key}</Badge>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Button size="sm" variant="ghost" onClick={() => setStudy(true)}><Music size={13} /> Ver cifra</Button>
        {mine && events.length > 0 && !suggestion && !state && (
          <>
            {events.length > 1 && (
              <Select className="h-8 max-w-[11rem] text-xs" value={eventId} onChange={(e) => setEventId(e.target.value)} aria-label="Culto">
                {events.map((e) => <option key={e.id} value={e.id}>{e.title} · {formatDateBR(e.date_time)}</option>)}
              </Select>
            )}
            <Button size="sm" variant="primary" disabled={!eventId || !!already} onClick={() => void add()} title={already ? 'Essa música já está nesse roteiro' : undefined}>
              <Plus size={13} /> {already ? 'Já está no roteiro' : 'Adicionar ao roteiro deste culto'}
            </Button>
          </>
        )}
      </div>
      {state && !suggestion && <p className="mt-1 text-[11px] text-muted">{state}</p>}
      {suggestion && (
        <p className="mt-1 text-[11px]">
          {suggestion.status === 'pending' && <span className="text-warn">Sugestão aguardando o líder do louvor</span>}
          {suggestion.status === 'approved' && <span className="text-ok">Aprovada: está no roteiro</span>}
          {suggestion.status === 'rejected' && <span className="text-muted">Sugestão não aprovada</span>}
        </p>
      )}
      <Dialog open={study} onClose={() => setStudy(false)} title={song.title} className="max-w-3xl">
        <SongStudy song={song} serviceKey={key} />
      </Dialog>
    </div>
  );
}

/** Sugestões pendentes (só para o líder do louvor, Pastor e Admin). */
function PendingSuggestions() {
  const access = useAccess();
  const all = useChat((c) => c.suggestions);
  const pending = useMemo(() => all.filter((x) => x.status === 'pending'), [all]);
  const s = useStudio((x) => x);
  const [err, setErr] = useState<string | null>(null);
  if (!canEditSongs(access) || pending.length === 0) return null;
  return (
    <div className="border-b border-line bg-[color-mix(in_oklab,var(--warn)_8%,transparent)] px-3 py-2">
      <div className="mb-1 text-[11px] font-semibold text-warn">Sugestões de música para o roteiro ({pending.length})</div>
      {pending.map((p) => {
        const song = s.songs.find((x) => x.id === p.song_id), ev = s.events.find((e) => e.id === p.event_id), who = s.users.find((u) => u.id === p.suggested_by);
        return (
          <div key={p.id} className="flex items-center gap-2 py-1 text-xs">
            <span className="min-w-0 flex-1 truncate"><b>{who ? shortName(who.name) : '—'}</b> sugeriu <b>{song?.title ?? 'música apagada'}</b>{p.song_key ? ` (${p.song_key})` : ''} para {ev ? `${ev.title} · ${formatDateBR(ev.date_time)}` : 'um culto'}</span>
            <Button size="sm" variant="success" disabled={!song || !ev} onClick={() => void decideSuggestion(p.id, true).catch((e) => setErr((e as Error).message))}><Check size={13} /> Aprovar</Button>
            <Button size="sm" variant="ghost" onClick={() => void decideSuggestion(p.id, false).catch((e) => setErr((e as Error).message))}><X size={13} /> Recusar</Button>
          </div>
        );
      })}
      {err && <p className="text-[11px] text-danger">{err}</p>}
    </div>
  );
}

/** Chat da equipe: uma conversa só, separada por dia, chamada de voz e /música. */
export function TeamChat({ className }: { className?: string }) {
  const chat = useChat((c) => c);
  const s = useStudio((x) => x);
  const me = currentUser(s);
  const access = useAccess();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pick, setPick] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (chat.status === 'idle') void startChat(); void watchVoice(); }, [chat.status]);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
    markChatSeen();
  }, [chat.messages.length]);

  // "/" no começo abre a busca de música do repertório.
  const slash = text.startsWith('/') ? norm(text.slice(1).trim()) : null;
  const results = useMemo(() => slash === null ? [] : s.songs.filter((x) => !slash || norm(`${x.title} ${x.artist}`).includes(slash)).slice(0, 6), [slash, s.songs]);
  useEffect(() => setPick(0), [slash]);

  const groups = useMemo(() => {
    const out: { day: string; msgs: ChatMessage[] }[] = [];
    for (const m of chat.messages) {
      const d = localDay(m.created_at);
      if (out.at(-1)?.day !== d) out.push({ day: d, msgs: [] });
      out.at(-1)!.msgs.push(m);
    }
    return out;
  }, [chat.messages]);

  const send = async (song?: Song) => {
    const body = song ? '' : text.trim();
    if (!song && !body) return;
    setSending(true); setErr(null);
    try {
      await sendChatMessage(body, song ? { id: song.id, key: songVersions(song)[0].key || song.ibm_key } : undefined);
      setText('');
    } catch (e) { setErr((e as Error).message); }
    setSending(false);
    inputRef.current?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (results.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setPick((p) => (p + 1) % results.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setPick((p) => (p - 1 + results.length) % results.length); return; }
      if (e.key === 'Enter') { e.preventDefault(); void send(results[pick]); return; }
      if (e.key === 'Escape') { setText(''); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); }
  };
  const userOf = (id: ID) => s.users.find((u) => u.id === id);

  return (
    <div className={cn('flex h-full min-h-0 flex-col', className)}>
      <VoiceBar />
      <PendingSuggestions />
      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-2" aria-live="polite">
        {chat.status === 'loading' && <p className="py-8 text-center text-sm text-muted">Carregando conversa…</p>}
        {chat.status === 'error' && <p className="py-8 text-center text-sm text-danger">{chat.error}</p>}
        {chat.status === 'ready' && chat.messages.length === 0 && <p className="py-8 text-center text-sm text-muted">Nenhuma mensagem ainda. Diga um oi para a equipe!</p>}
        {groups.map((g) => (
          <section key={g.day}>
            <div className="sticky top-0 z-10 my-2 flex justify-center"><span className="rounded-full bg-surface-2 px-3 py-0.5 text-[11px] font-semibold text-muted shadow-sm">{dayLabel(g.day)}</span></div>
            {g.msgs.map((m, i) => {
              const u = userOf(m.user_id), prev = g.msgs[i - 1];
              const compact = prev && prev.user_id === m.user_id && new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() < 5 * 60_000;
              const song = m.song_id ? s.songs.find((x) => x.id === m.song_id) : undefined;
              const mine = m.user_id === me.id;
              return (
                <div key={m.id} className={cn('group flex gap-2 rounded-md px-1 hover:bg-surface-2/50', compact ? 'py-0.5' : 'mt-2 py-1')}>
                  <div className="w-8 shrink-0">{!compact && <Avatar name={u?.name ?? '?'} className="h-8 w-8 text-xs" />}</div>
                  <div className="min-w-0 flex-1">
                    {!compact && <div className="flex items-baseline gap-2"><span className="text-sm font-semibold">{u?.name ?? 'Alguém que saiu'}</span><span className="text-[10px] text-muted">{hhmm(m.created_at)}</span></div>}
                    {m.body && <p className="text-sm break-words whitespace-pre-wrap">{m.body}</p>}
                    {m.song_id && (song ? <SongCard msg={m} song={song} mine={mine} /> : <p className="text-xs text-muted italic">Música apagada do repertório</p>)}
                  </div>
                  {(mine || access.supreme) && (
                    <button className="self-start rounded p-1 text-muted opacity-0 group-hover:opacity-100 hover:text-danger focus:opacity-100" title="Apagar mensagem" aria-label="Apagar mensagem"
                      onClick={() => { if (confirm('Apagar esta mensagem?')) void deleteChatMessage(m.id).catch((e) => setErr((e as Error).message)); }}><Trash2 size={13} /></button>
                  )}
                </div>
              );
            })}
          </section>
        ))}
      </div>
      <div className="relative border-t border-line p-2">
        {results.length > 0 && (
          <div className="absolute inset-x-2 bottom-full mb-1 overflow-hidden rounded-xl border border-line bg-surface shadow-xl" role="listbox" aria-label="Músicas do repertório">
            <div className="px-3 py-1.5 text-[10px] font-semibold text-muted uppercase">Músicas · Enter para mandar</div>
            {results.map((x, i) => (
              <button key={x.id} role="option" aria-selected={i === pick} onMouseEnter={() => setPick(i)} onClick={() => void send(x)}
                className={cn('flex w-full items-center gap-2 px-3 py-1.5 text-left', i === pick && 'bg-surface-2')}>
                <SongCover url={x.cover_url} size={28} />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm">{x.title}</span><span className="block truncate text-[11px] text-muted">{x.artist}</span></span>
                <Badge tone="accent">{songVersions(x)[0].key || x.ibm_key}</Badge>
              </button>
            ))}
          </div>
        )}
        {slash !== null && results.length === 0 && <div className="absolute inset-x-2 bottom-full mb-1 rounded-xl border border-line bg-surface px-3 py-2 text-xs text-muted">Nenhuma música com “{text.slice(1)}” no repertório.</div>}
        <div className="flex items-end gap-2">
          <textarea ref={inputRef} rows={1} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} maxLength={2000}
            placeholder="Mensagem… (/ para mandar música)" aria-label="Mensagem"
            className="max-h-32 min-h-9 flex-1 resize-none rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm outline-none focus:border-accent" />
          <Button variant="primary" size="icon" onClick={() => void send()} disabled={sending || !text.trim() || slash !== null} aria-label="Enviar"><Send size={15} /></Button>
        </div>
        {err && <p className="mt-1 text-[11px] text-danger">{err}</p>}
      </div>
    </div>
  );
}
