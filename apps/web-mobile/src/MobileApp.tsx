import { useEffect, useState } from 'react';
import { Bell, CalendarCheck, CalendarDays, Cake, Check, ChevronLeft, Moon, Music, Pencil, Plus, Sun, X } from 'lucide-react';
import { ROLE_LABELS, canWrite, formatDateBR, formatDateLong, parseLocal, pollTitle, type ChurchEvent, type ID } from '@ibm/core';
import { authActions, currentUser, positionName, upcomingEvents, useAuth, useStudio } from '@ibm/data';
import {
  AccountDialog, AvailabilityBadge, DriveCifras, Avatar, Badge, Button, Card, Dialog, Input, LoginScreen, LogoMark, NewEventDialog, ScheduleBuilder, SectionTitle, Segmented,
  RepertoireList, ServiceOrder, SongForm, SongStudy, cn,
} from '@ibm/ui';

type Tab = 'minhas' | 'eventos' | 'repertorio' | 'notificacoes';
const TODAY = '2026-12-01';

export function MobileApp() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => (localStorage.getItem('ibm-theme') as 'dark' | 'light') ?? 'dark');
  const [logged, setLogged] = useState(() => localStorage.getItem('ibm-mobile-logged') === '1');
  const [tab, setTab] = useState<Tab>('minhas');
  const [eventId, setEventId] = useState<ID | null>(null);
  const [songId, setSongId] = useState<ID | null>(null);
  const user = useStudio(currentUser);
  const unread = useStudio((s) => s.notifications.filter((n) => !n.read).length);
  const authStatus = useAuth((a) => a.status);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('ibm-theme', theme);
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#0b0e14' : '#f5f6fa');
  }, [theme]);

  const [accountOpen, setAccountOpen] = useState(false);
  const cloud = authStatus !== 'demo';
  if (cloud && authStatus !== 'signed_in') return <div className="h-full overflow-y-auto"><LoginScreen showGoogle={import.meta.env.VITE_AUTH_GOOGLE === '1'} subtitle={<>Escalas do Ministério de Louvor, Mídia e Som<br />Igreja Batista Memorial · Nova Friburgo</>} /></div>;
  if (!cloud && !logged) return <Login onDone={() => { localStorage.setItem('ibm-mobile-logged', '1'); setLogged(true); }} />;

  const back = eventId || songId;
  const title = songId ? 'Música' : eventId ? 'Evento' : { minhas: 'Minhas Escalas', eventos: 'Eventos', repertorio: 'Repertório', notificacoes: 'Notificações' }[tab];

  return (
    <div className="mx-auto flex h-full max-w-xl flex-col">
      <header className="flex items-center gap-2 border-b border-line bg-surface px-3 py-2.5">
        {back ? <button className="p-1" onClick={() => (songId ? setSongId(null) : setEventId(null))}><ChevronLeft size={22} /></button> : <LogoMark size={26} />}
        <h1 className="flex-1 text-base font-bold">{title}</h1>
        <button className="rounded-lg p-2 text-muted" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Tema">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
        <button className="rounded-full" onClick={() => { if (cloud) { setAccountOpen(true); return; } if (!confirm('Sair?')) return; localStorage.removeItem('ibm-mobile-logged'); setLogged(false); }} aria-label="Minha conta"><Avatar name={user.name} /></button>
      </header>
      <AccountDialog open={accountOpen} onClose={() => setAccountOpen(false)} name={user.name} />
      <main className="flex-1 overflow-y-auto p-3">
        {songId ? <SongView id={songId} /> : eventId ? <EventDetail id={eventId} onSong={setSongId} /> : (
          <>
            {tab === 'minhas' && <MySchedules onOpen={setEventId} />}
            {tab === 'eventos' && <EventsList onOpen={setEventId} />}
            {tab === 'repertorio' && <SongsList onOpen={setSongId} />}
            {tab === 'notificacoes' && <Notifications />}
          </>
        )}
      </main>
      <nav className="safe-bottom grid grid-cols-4 border-t border-line bg-surface">
        {([['minhas', 'Minhas Escalas', CalendarCheck], ['eventos', 'Eventos', CalendarDays], ['repertorio', 'Repertório', Music], ['notificacoes', 'Notificações', Bell]] as const).map(([k, label, Icon]) => (
          <button key={k} onClick={() => { setTab(k); setEventId(null); setSongId(null); }} className={cn('relative flex flex-col items-center gap-0.5 py-2 text-[10px] font-medium', tab === k && !back ? 'text-accent' : 'text-muted')}>
            <Icon size={20} />{label}
            {k === 'notificacoes' && unread > 0 && <span className="absolute top-1 right-[30%] min-w-4 rounded-full bg-danger px-1 text-[9px] text-white">{unread}</span>}
          </button>
        ))}
      </nav>
    </div>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const users = useStudio((s) => s.users);
  const setCurrentUser = useStudio((s) => s.setCurrentUser);
  return (
    <div className="mx-auto flex h-full max-w-sm flex-col justify-center gap-5 p-6">
      <div className="flex flex-col items-center gap-2 text-center">
        <LogoMark size={56} />
        <h1 className="text-2xl font-bold">IBM Studio</h1>
        <p className="text-sm text-muted">Escalas do Ministério de Louvor, Mídia e Som<br />Igreja Batista Memorial · Nova Friburgo</p>
      </div>
      <Card className="p-3 text-xs text-muted">
        <b className="text-fg">Modo demonstração.</b> O login com e-mail/senha e Google aparece quando o app é publicado com a nuvem (Supabase) configurada.
      </Card>
      <div>
        <SectionTitle>Demonstração · entrar como</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          {users.filter((u) => ['usr_ana', 'usr_juliana', 'usr_pedro', 'usr_marcos'].includes(u.id)).map((u) => (
            <button key={u.id} onClick={() => { setCurrentUser(u.id); onDone(); }} className="flex items-center gap-2 rounded-xl border border-line p-2 text-left">
              <Avatar name={u.name} /><div className="min-w-0"><div className="truncate text-xs font-semibold">{u.name}</div><div className="truncate text-[10px] text-muted">{ROLE_LABELS[u.role]}</div></div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function MySchedules({ onOpen }: { onOpen: (id: ID) => void }) {
  const s = useStudio((x) => x);
  const user = currentUser(s);
  const [declining, setDeclining] = useState<ID | null>(null);
  const [reason, setReason] = useState('');
  const mine = s.schedules.filter((x) => x.user_id === user.id).map((x) => ({ sch: x, ev: s.events.find((e) => e.id === x.event_id)! })).filter((x) => x.ev).sort((a, b) => a.ev.date_time.localeCompare(b.ev.date_time));
  const pendingPolls = upcomingEvents(s, TODAY).filter((e) => e.status === 'published' && !s.availabilities.some((a) => a.event_id === e.id && a.user_id === user.id));
  const month = parseLocal('2026-12-17T00:00').getMonth();
  const birthdays = s.users.filter((u) => u.birthday && parseInt(u.birthday.slice(5, 7), 10) - 1 === month);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3"><Avatar name={user.name} className="h-11 w-11" /><div><div className="font-semibold">Olá, {user.name.split(' ')[0]}!</div><div className="text-xs text-muted">{ROLE_LABELS[user.role]}</div></div></div>

      {pendingPolls.length > 0 && (
        <div>
          <SectionTitle>Responda sua disponibilidade</SectionTitle>
          <div className="space-y-2">
            {pendingPolls.map((e) => (
              <Card key={e.id} className="p-3">
                <div className="text-sm font-semibold">{pollTitle(e)}</div>
                <div className="mb-2 text-xs text-muted">{formatDateLong(e.date_time)}</div>
                <div className="grid grid-cols-2 gap-2">
                  <Button size="sm" variant="success" className="justify-center" onClick={() => s.setAvailability(e.id, user.id, 'available')}>Vou estar</Button>
                  <Button size="sm" className="justify-center" onClick={() => s.setAvailability(e.id, user.id, 'unavailable')}>Não posso ir</Button>
                </div>
              </Card>
            ))}
          </div>
          <p className="mt-1 px-1 text-[11px] text-muted">Você também pode responder pela enquete no grupo “Escala IBM” do WhatsApp.</p>
        </div>
      )}

      <div>
        <SectionTitle>Minhas escalas</SectionTitle>
        <div className="space-y-2">
          {mine.map(({ sch, ev }) => (
            <Card key={sch.id} className="p-3">
              <button className="w-full text-left" onClick={() => onOpen(ev.id)}>
                <div className="flex items-center justify-between"><span className="text-sm font-semibold">{ev.title}</span><Badge tone={sch.status === 'confirmed' ? 'ok' : sch.status === 'declined' ? 'danger' : 'warn'}>{sch.status === 'confirmed' ? 'Confirmado' : sch.status === 'declined' ? 'Recusado' : 'Aguardando'}</Badge></div>
                <div className="text-xs text-muted">{formatDateBR(ev.date_time, { weekday: true, time: true })} · <b className="text-fg">{positionName(s, sch.position_id)}</b></div>
              </button>
              {sch.status === 'pending' && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Button size="sm" variant="success" className="justify-center" onClick={() => s.respondSchedule(sch.id, 'confirmed')}><Check size={14} /> Confirmar</Button>
                  <Button size="sm" className="justify-center" onClick={() => setDeclining(sch.id)}><X size={14} /> Não posso</Button>
                </div>
              )}
            </Card>
          ))}
          {mine.length === 0 && <Card className="p-4 text-center text-sm text-muted">Você ainda não foi escalado(a).</Card>}
        </div>
      </div>

      {birthdays.length > 0 && (
        <div>
          <SectionTitle>Aniversariantes de dezembro</SectionTitle>
          <Card className="divide-y divide-line">
            {birthdays.map((u) => <div key={u.id} className="flex items-center gap-2 p-2.5 text-sm"><Cake size={16} className="text-pink-400" />{u.name}<span className="ml-auto text-xs text-muted">{u.birthday!.slice(8, 10)}/{u.birthday!.slice(5, 7)}</span></div>)}
          </Card>
        </div>
      )}

      <Dialog open={!!declining} onClose={() => setDeclining(null)} title="Não poderei servir"
        footer={<><Button onClick={() => setDeclining(null)}>Voltar</Button><Button variant="danger" onClick={() => { s.respondSchedule(declining!, 'declined', reason || undefined); setDeclining(null); setReason(''); }}>Recusar escala</Button></>}>
        <Input placeholder="Motivo (opcional) — o líder será avisado" value={reason} onChange={(e) => setReason(e.target.value)} />
      </Dialog>
    </div>
  );
}

function EventsList({ onOpen }: { onOpen: (id: ID) => void }) {
  const s = useStudio((x) => x);
  const user = currentUser(s);
  const [creating, setCreating] = useState(false);
  const events = upcomingEvents(s, TODAY);
  return (
    <div className="space-y-2">
      {events.map((e: ChurchEvent) => {
        const my = s.availabilities.find((a) => a.event_id === e.id && a.user_id === user.id)?.status ?? 'uncertain';
        return (
          <button key={e.id} onClick={() => onOpen(e.id)} className="w-full text-left">
            <Card className="flex items-center gap-3 p-3">
              <div className="flex w-12 flex-col items-center rounded-lg bg-surface-2 py-1.5">
                <span className="text-lg leading-none font-bold">{e.date_time.slice(8, 10)}</span>
                <span className="text-[10px] text-muted uppercase">{['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][+e.date_time.slice(5, 7) - 1]}</span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">{e.title}</div>
                <div className="text-xs text-muted">{formatDateBR(e.date_time, { weekday: true, time: true })}</div>
              </div>
              <AvailabilityBadge status={my} />
            </Card>
          </button>
        );
      })}
      {canWrite(user.role, 'escala') && (
        <button onClick={() => setCreating(true)} className="fixed right-5 bottom-20 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-white shadow-xl" aria-label="Novo evento"><Plus size={26} /></button>
      )}
      <NewEventDialog open={creating} onClose={() => setCreating(false)} onCreated={(e) => onOpen(e.id)} />
    </div>
  );
}

function EventDetail({ id, onSong }: { id: ID; onSong: (id: ID) => void }) {
  const s = useStudio((x) => x);
  const user = currentUser(s);
  const ev = s.events.find((e) => e.id === id);
  const [view, setView] = useState<'escala' | 'ordem' | 'musicas'>('escala');
  if (!ev) return null;
  const writable = canWrite(user.role, 'escala');
  const songs = s.serviceItems.filter((i) => i.event_id === id && i.song_id).sort((a, b) => a.order_index - b.order_index);
  const my = s.availabilities.find((a) => a.event_id === id && a.user_id === user.id)?.status ?? 'uncertain';
  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-lg font-bold">{ev.title}</h2>
        <div className="text-xs text-muted">{formatDateLong(ev.date_time)}{ev.location ? ` · ${ev.location}` : ''}</div>
      </div>
      <Card className="flex items-center gap-2 p-2.5">
        <span className="text-xs text-muted">Sua resposta:</span><AvailabilityBadge status={my} />
        <div className="ml-auto flex gap-1.5">
          <Button size="sm" variant={my === 'available' ? 'success' : 'secondary'} onClick={() => s.setAvailability(id, user.id, 'available')}>Vou estar</Button>
          <Button size="sm" variant={my === 'unavailable' ? 'danger' : 'secondary'} onClick={() => s.setAvailability(id, user.id, 'unavailable')}>Não posso</Button>
        </div>
      </Card>
      <Segmented className="w-full" value={view} onChange={setView} options={[{ value: 'escala', label: 'Escala' }, { value: 'ordem', label: 'Roteiro' }, { value: 'musicas', label: `Músicas (${songs.length})` }]} />
      {view === 'escala' && <ScheduleBuilder eventId={id} readOnly={!writable} compact />}
      {view === 'ordem' && <ServiceOrder eventId={id} readOnly={!writable} highlight={user.role === 'volunteer' ? 'band' : undefined} />}
      {view === 'musicas' && (
        <div className="space-y-2">
          {songs.map((it, i) => {
            const song = s.songs.find((x) => x.id === it.song_id)!;
            return (
              <button key={it.id} onClick={() => onSong(song.id)} className="w-full text-left">
                <Card className="flex items-center gap-3 p-3">
                  <span className="w-5 text-center text-sm font-bold text-muted">{i + 1}</span>
                  <div className="flex-1"><div className="text-sm font-semibold">{song.title}</div><div className="text-xs text-muted">{song.artist}</div></div>
                  <Badge tone="accent">{song.ibm_key}</Badge><Badge>{song.bpm}</Badge>
                </Card>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function SongsList({ onOpen }: { onOpen: (id: ID) => void }) {
  const user = useStudio(currentUser);
  const [view, setView] = useState<'rep' | 'drive'>('rep');
  return (
    <div className="space-y-3">
      <Segmented size="sm" className="w-full" value={view} onChange={setView} options={[{ value: 'rep', label: 'Repertório' }, { value: 'drive', label: 'Drive de Cifras' }]} />
      {view === 'rep' ? <RepertoireList writable={canWrite(user.role, 'escala')} onOpen={onOpen} /> : <DriveCifras className="h-[70vh]" />}
    </div>
  );
}

function SongView({ id }: { id: ID }) {
  const song = useStudio((s) => s.songs.find((x) => x.id === id));
  const user = useStudio(currentUser);
  const [editing, setEditing] = useState(false);
  if (!song) return <p className="text-sm text-muted">Música não encontrada.</p>;
  return (
    <div className="space-y-3">
      {canWrite(user.role, 'escala') && <div className="flex justify-end"><Button size="sm" onClick={() => setEditing(true)}><Pencil size={13} /> Editar</Button></div>}
      <SongStudy key={song.id + (song.versions?.length ?? 0)} song={song} />
      {editing && <SongForm song={song} onClose={() => setEditing(false)} />}
    </div>
  );
}

function Notifications() {
  const notifications = useStudio((s) => s.notifications);
  const markAllRead = useStudio((s) => s.markAllRead);
  useEffect(() => { const t = setTimeout(markAllRead, 1500); return () => clearTimeout(t); }, [markAllRead]);
  return (
    <div className="space-y-2">
      {notifications.map((n) => (
        <Card key={n.id} className={cn('p-3', !n.read && 'border-accent/40')}>
          <div className="text-sm font-semibold">{n.title}</div>
          <div className="text-xs text-muted">{n.body}</div>
          <div className="mt-1 text-[10px] text-muted/70">{new Date(n.created_at).toLocaleString('pt-BR')}</div>
        </Card>
      ))}
    </div>
  );
}

