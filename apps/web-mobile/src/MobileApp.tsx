import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  Bell, Headphones, MessagesSquare, Tv, CalendarCheck, CalendarDays, Cake, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Clock, FolderOpen, Inbox, ListOrdered, MapPin, Moon, Music, Pencil, Plus, Sun, Users, X, XCircle,
} from 'lucide-react';
import { schedulePanorama, accessLabel, canStudy, computeAccess, canEditSongs, canWrite, MIN_LOUVOR, MIN_INFANTIL, formatDateBR, formatDateLong, pollTitle, songVersions, type AvailabilityStatus, type ChurchEvent, type ID } from '@ibm/core';
import { currentUser, positionName, startChat, unreadCount, upcomingEvents, useAuth, useChat, useStudio, watchVoice, useLiveStatus, watchLive } from '@ibm/data';
import { consumeDialogPop,
  AccountDialog, AvailabilityBadge, CifraImporter, Avatar, Badge, Button, Card, Dialog, Input, LoginScreen, LogoMark, NewEventDialog, ScheduleBuilder, SectionTitle, Segmented,
  AddToServiceButton, AreaNotes, noteAreas, RepertoireList, ServiceOrder, SongForm, SongStudy, cn, DateTile, MONTHS_FULL, daysUntil, relDay, tint, todayISO, PendingApproval, PastorPanel, CultoAoVivo, Estudos, useStudyNav, TeamChat, TeamPanel, TelegramPollButton, useAccess,
} from '@ibm/ui';

type Tab = 'minhas' | 'aovivo' | 'eventos' | 'repertorio' | 'estudos' | 'chat' | 'notificacoes';

/** Cada aba tem sua cor: o cabeçalho, o indicador da barra inferior e os destaques mudam junto. */
const TABS: { key: Tab; label: string; title: string; Icon: typeof Bell; color: string }[] = [
  { key: 'minhas', label: 'Início', title: 'Minhas Escalas', Icon: CalendarCheck, color: '#4f8cff' },
  { key: 'aovivo', label: 'Ao vivo', title: 'Acompanhar o culto', Icon: Tv, color: '#ef4444' },
  { key: 'eventos', label: 'Eventos', title: 'Eventos', Icon: CalendarDays, color: '#8b5cf6' },
  { key: 'repertorio', label: 'Repertório', title: 'Repertório', Icon: Music, color: '#f59e0b' },
  { key: 'estudos', label: 'Estudos', title: 'Estudos', Icon: Headphones, color: '#22c55e' },
  { key: 'chat', label: 'Chat', title: 'Chat da equipe', Icon: MessagesSquare, color: '#10b981' },
  { key: 'notificacoes', label: 'Avisos', title: 'Notificações', Icon: Bell, color: '#f43f5e' },
];

function relTime(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  if (min < 1440) return `há ${Math.round(min / 60)} h`;
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}
const haptic = () => navigator.vibrate?.(8);

/* ---------- Aviso rápido (toast) ---------- */
type ToastAction = { label: string; run: () => void };
type Toast = { id: number; text: string; tone: 'ok' | 'danger' | 'neutral'; action?: ToastAction };
const ToastCtx = createContext<(text: string, tone?: Toast['tone'], action?: ToastAction) => void>(() => {});
const useToast = () => useContext(ToastCtx);

function ToastHost({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = (text: string, tone: Toast['tone'] = 'ok', action?: ToastAction) => {
    clearTimeout(timer.current);
    setToast({ id: Date.now(), text, tone, action });
    haptic();
    timer.current = setTimeout(() => setToast(null), action ? 6000 : 2600);
  };
  const Icon = toast?.tone === 'danger' ? XCircle : CheckCircle2;
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {toast && (
        <div key={toast.id} role="status" className="fixed bottom-24 left-1/2 z-50 flex w-max max-w-[calc(100vw-2rem)] items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-2.5 text-sm font-medium shadow-[0_8px_30px_rgba(0,0,0,.35)]" style={{ animation: 'ibm-toast .3s cubic-bezier(.16,1,.3,1) both' }}>
          <Icon size={17} className={toast.tone === 'danger' ? 'text-danger' : toast.tone === 'ok' ? 'text-ok' : 'text-muted'} />{toast.text}
          {toast.action && <button className="ml-1 rounded-full px-2 py-0.5 font-semibold text-[var(--accent)] underline-offset-2 hover:underline" onClick={() => { const a = toast.action!; setToast(null); a.run(); }}>{toast.action.label}</button>}
        </div>
      )}
    </ToastCtx.Provider>
  );
}

/* ---------- Casca do app ---------- */
export function MobileApp() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => (localStorage.getItem('ibm-theme') as 'dark' | 'light') ?? 'dark');
  // Tamanho da letra (A, A+, A++): para quem enxerga pouco. Fica salvo no aparelho.
  const [textSize, setTextSize] = useState(() => +(localStorage.getItem('ibm-text-size') ?? '1') || 1);
  useEffect(() => { localStorage.setItem('ibm-text-size', String(textSize)); (document.documentElement.style as CSSStyleDeclaration & { zoom: string }).zoom = textSize === 1 ? '' : String(textSize); }, [textSize]);
  const [logged, setLogged] = useState(() => localStorage.getItem('ibm-mobile-logged') === '1');
  const [tab, setTab] = useState<Tab>('minhas');
  const [dir, setDir] = useState(0);
  const [eventId, setEventId] = useState<ID | null>(null);
  const [songId, setSongId] = useState<ID | null>(null);
  const [songItem, setSongItem] = useState<ID | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const user = useStudio(currentUser);
  const access = useAccess();
  const liveOn = useLiveStatus((l) => !!l.status.event_id);
  useEffect(() => watchLive(), []);
  // "Estudar" numa música abre a aba Estudos (hook antes de qualquer return).
  const studyNonce = useStudyNav((s) => s.nonce);
  useEffect(() => { if (studyNonce) { setTab('estudos'); setEventId(null); setSongId(null); } }, [studyNonce]);
  // "Ao vivo": sempre para o Ministério Infantil (e Pastor/Admin); para os outros, só enquanto há culto ao vivo.
  // Quem não é líder (nem Pastor/Admin) vê o app simples: "Culto" (como vai ser o culto e as músicas), sem escalas
  // nem confirmações, e sem a aba Eventos (que repetia o Início). Líderes continuam com tudo.
  const simple = !access.supreme && access.leads.length === 0;
  const tabsVisible = TABS.filter((t) => ((t.key !== 'repertorio' && t.key !== 'estudos') || canStudy(access))
    && (!simple || t.key !== 'eventos')
    && (t.key !== 'aovivo' || access.supreme || access.areas.includes(MIN_INFANTIL) || liveOn || tab === 'aovivo'));
  const unread = useStudio((s) => s.notifications.filter((n) => !n.read).length);
  const authStatus = useAuth((a) => a.status);
  const chatUnread = useChat((c) => unreadCount(c, user.id));
  useEffect(() => { void startChat(); void watchVoice(); }, [authStatus, user.id]);
  const touch = useRef<{ x: number; y: number; ok: boolean } | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  // Botão Voltar do Android / do navegador: fecha a música, depois o evento, em vez de sair do app.
  const pushed = useRef(0), skipPop = useRef(false), songRef = useRef<ID | null>(null);
  songRef.current = songId;
  useEffect(() => {
    const onPop = () => {
      if (consumeDialogPop()) return; // o Voltar fechou um diálogo
      if (skipPop.current) { skipPop.current = false; return; }
      if (pushed.current <= 0) return;
      pushed.current--;
      if (songRef.current) setSongId(null); else setEventId(null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const openEvent = (id: ID) => { history.pushState({ ibm: 'event' }, ''); pushed.current++; setEventId(id); };
  const openSong = (id: ID, itemId?: ID) => { history.pushState({ ibm: 'song' }, ''); pushed.current++; setSongItem(itemId ?? null); setSongId(id); };
  const goBack = () => { if (pushed.current > 0) history.back(); else if (songId) setSongId(null); else setEventId(null); };

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('ibm-theme', theme);
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme === 'dark' ? '#0b0e14' : '#f5f6fa');
  }, [theme]);

  const cloud = authStatus !== 'demo';
  if (cloud && authStatus !== 'signed_in') return <div className="h-full overflow-y-auto"><LoginScreen showGoogle={import.meta.env.VITE_AUTH_GOOGLE === '1'} subtitle={<>Escalas do Ministério de Louvor, Mídia e Som<br />Igreja Batista Memorial · Nova Friburgo</>} /></div>;
  if (!cloud && !logged) return <Login onDone={() => { localStorage.setItem('ibm-mobile-logged', '1'); setLogged(true); }} />;

  const back = eventId || songId;
  const current = TABS.find((t) => t.key === tab)!;
  const tabLabel = (k: Tab, label: string) => (simple && k === 'minhas' ? 'Culto' : label);
  const color = songId ? TABS[2].color : eventId ? TABS[1].color : current.color;
  const title = songId ? 'Música' : eventId ? 'Evento' : simple && tab === 'minhas' ? 'Próximo culto' : current.title;

  const go = (k: Tab) => {
    const from = TABS.findIndex((t) => t.key === tab), to = TABS.findIndex((t) => t.key === k);
    if (k === tab && !back) { mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    setDir(Math.sign(to - from));
    if (pushed.current > 0) { skipPop.current = true; history.go(-pushed.current); pushed.current = 0; }
    setTab(k); setEventId(null); setSongId(null); haptic();
    mainRef.current?.scrollTo({ top: 0 });
  };
  // Deslizar o dedo para o lado troca de aba (fora das telas de detalhe e de áreas com rolagem lateral).
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    touch.current = { x: t.clientX, y: t.clientY, ok: !back && !(e.target as HTMLElement).closest('[data-noswipe], input, textarea, iframe, [role=dialog]') };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const s = touch.current; touch.current = null;
    if (!s?.ok) return;
    const t = e.changedTouches[0], dx = t.clientX - s.x, dy = t.clientY - s.y;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2) return;
    const i = tabsVisible.findIndex((x) => x.key === tab) + (dx < 0 ? 1 : -1);
    if (i >= 0 && i < tabsVisible.length) go(tabsVisible[i].key);
  };

  if (cloud && user.status === 'pending') return <PendingApproval name={user.name} />;
  if (cloud && user.status === 'inactive') return <div className="flex h-full items-center justify-center p-6 text-center text-sm text-muted">Seu acesso ao IBM Studio está desligado. Fale com o líder da sua área ou com o Pastor.</div>;

  return (
    <ToastHost>
      <div className="mx-auto flex h-full max-w-xl flex-col" style={{ '--tab': color } as CSSProperties}>
        <header className="z-10 flex items-center gap-2 border-b px-3 py-2.5 transition-colors duration-300" style={{ background: tint(14), borderColor: tint(28, 'var(--line)') }}>
          {back
            ? <button className="pressable -ml-1 rounded-full p-1.5 hover:bg-surface-2" onClick={goBack} aria-label="Voltar"><ChevronLeft size={22} /></button>
            : <LogoMark size={28} />}
          <div className="min-w-0 flex-1">
            <h1 key={title} className="anim-enter truncate text-[17px] leading-tight font-bold">{title}</h1>
            {!back && <div className="truncate text-[11px] text-muted">Igreja Batista Memorial · Nova Friburgo</div>}
          </div>
          <button className="pressable flex h-11 min-w-11 items-center justify-center rounded-full px-1 text-sm font-bold text-muted hover:bg-surface-2 hover:text-fg" onClick={() => { const n = textSize >= 1.3 ? 1 : +(textSize + 0.15).toFixed(2); setTextSize(n); haptic(); }} aria-label="Tamanho da letra" title="Tamanho da letra">A{textSize > 1 ? '+' : ''}{textSize > 1.15 ? '+' : ''}</button>
          <button className="pressable flex h-11 min-w-11 items-center justify-center gap-1 rounded-full px-1 text-muted hover:bg-surface-2 hover:text-fg" onClick={() => { setTheme(theme === 'dark' ? 'light' : 'dark'); haptic(); }} aria-label={theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}>
            <span key={theme} className="anim-pop block">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</span><span className="text-[11px] font-semibold">{theme === 'dark' ? 'Claro' : 'Escuro'}</span>
          </button>
          <button className="pressable rounded-full ring-2 ring-transparent hover:ring-[var(--tab)]" onClick={() => { if (cloud) { setAccountOpen(true); return; } if (!confirm('Sair?')) return; localStorage.removeItem('ibm-mobile-logged'); setLogged(false); }} aria-label="Minha conta"><Avatar name={user.name} /></button>
        </header>
        <AccountDialog open={accountOpen} onClose={() => setAccountOpen(false)} name={user.name} />

        <main ref={mainRef} className={cn('flex-1 overflow-x-hidden', tab === 'chat' && !back ? 'overflow-hidden pb-[76px]' : 'overflow-y-auto p-3 pb-24')} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          <div key={songId ?? eventId ?? tab} className={cn(back ? 'anim-enter-x' : dir ? 'anim-enter-x' : 'anim-enter', tab === 'chat' && !back && 'h-full')} style={{ '--from-x': back ? '24px' : `${dir * 20}px` } as CSSProperties}>
            {songId ? <SongView id={songId} itemId={songItem} /> : eventId ? <EventDetail id={eventId} onSong={openSong} /> : (
              <>
                {tab === 'minhas' && (simple ? <SimpleCulto onSong={openSong} /> : <MySchedules onOpen={openEvent} onTab={go} />)}
                {tab === 'aovivo' && <CultoAoVivo compact />}
                {tab === 'eventos' && <EventsList onOpen={openEvent} />}
                {tab === 'repertorio' && <SongsList onOpen={openSong} />}
                {tab === 'estudos' && <Estudos />}
                {tab === 'chat' && <TeamChat className="h-full" />}
                {tab === 'notificacoes' && <AvisosTab onOpen={openEvent} />}
              </>
            )}
          </div>
        </main>

        <nav className="safe-bottom fixed inset-x-0 bottom-0 z-20 mx-auto grid max-w-xl border-t border-line bg-surface/95 backdrop-blur" style={{ gridTemplateColumns: `repeat(${tabsVisible.length}, minmax(0, 1fr))` }} aria-label="Abas">
          {tabsVisible.map(({ key, label, Icon, color: c }) => {
            const active = tab === key && !back;
            return (
              <button key={key} onClick={() => go(key)} aria-current={active ? 'page' : undefined} data-small className="pressable relative flex min-w-0 flex-col items-center gap-1 px-0.5 pt-2 pb-1.5 text-[11px] font-semibold" style={{ color: active ? c : 'var(--muted)' }}>
                <span className="relative flex h-8 w-14 items-center justify-center rounded-full transition-[background-color,transform] duration-300" style={{ background: active ? `color-mix(in oklab, ${c} 20%, transparent)` : 'transparent', transform: active ? 'scale(1)' : 'scale(.92)' }}>
                  <Icon size={20} strokeWidth={active ? 2.4 : 2} />
                  {key === 'chat' && chatUnread > 0 && tab !== 'chat' && <span className="absolute -top-0.5 right-2 min-w-[18px] rounded-full border-2 border-surface bg-danger px-1 text-center text-[10px] leading-[14px] text-white">{chatUnread > 9 ? '9+' : chatUnread}</span>}
                  {key === 'aovivo' && liveOn && <span aria-label="ao vivo agora" className="absolute top-0.5 right-3 h-2.5 w-2.5 animate-pulse rounded-full border-2 border-surface bg-danger" />}
                  {key === 'notificacoes' && unread > 0 && <span key={unread} className="anim-pop absolute -top-0.5 right-2 min-w-[18px] rounded-full border-2 border-surface bg-danger px-1 text-center text-[10px] leading-[14px] text-white">{unread}</span>}
                </span>
                <span className="nav-label block w-full truncate text-center">{tabLabel(key, label)}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </ToastHost>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const users = useStudio((s) => s.users);
  const positions = useStudio((s) => s.positions);
  const setCurrentUser = useStudio((s) => s.setCurrentUser);
  return (
    <div className="mx-auto flex h-full max-w-sm flex-col justify-center gap-5 p-6">
      <div className="anim-enter flex flex-col items-center gap-2 text-center">
        <LogoMark size={60} />
        <h1 className="text-2xl font-bold">IBM Studio</h1>
        <p className="text-sm text-muted">Escalas do Ministério de Louvor, Mídia e Som<br />Igreja Batista Memorial · Nova Friburgo</p>
      </div>
      <Card className="p-3 text-xs text-muted">
        <b className="text-fg">Modo demonstração.</b> O login com e-mail/senha e Google aparece quando o app é publicado com a nuvem (Supabase) configurada.
      </Card>
      <div>
        <SectionTitle>Demonstração · entrar como</SectionTitle>
        <div className="stagger grid grid-cols-2 gap-2">
          {users.filter((u) => ['usr_marcos', 'usr_ana', 'usr_felipe', 'usr_juliana', 'usr_thiago'].includes(u.id)).map((u) => (
            <button key={u.id} onClick={() => { setCurrentUser(u.id); onDone(); }} className="pressable flex items-center gap-2 rounded-xl border border-line bg-surface p-2.5 text-left hover:border-accent/50">
              <Avatar name={u.name} /><div className="min-w-0"><div className="truncate text-xs font-semibold">{u.name}</div><div className="truncate text-[10px] text-muted">{accessLabel(u, computeAccess(u, positions))}</div></div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- Peças visuais compartilhadas ---------- */
function StatusChip({ status }: { status: 'pending' | 'confirmed' | 'declined' }) {
  if (status === 'confirmed') return <Badge tone="ok"><CheckCircle2 size={11} /> Confirmado</Badge>;
  if (status === 'declined') return <Badge tone="danger"><XCircle size={11} /> Recusado</Badge>;
  return <Badge tone="warn"><Clock size={11} /> Aguardando</Badge>;
}

function Section({ title, count, children, right }: { title: string; count?: number; children: ReactNode; right?: ReactNode }) {
  return (
    <section>
      <div className="flex items-center gap-2 px-1 pt-1 pb-2">
        <h2 className="text-sm font-bold">{title}</h2>
        {count !== undefined && <span className="rounded-full px-1.5 text-[11px] font-semibold tabular" style={{ background: tint(18, 'var(--surface-2)'), color: 'var(--tab)' }}>{count}</span>}
        <div className="ml-auto">{right}</div>
      </div>
      {children}
    </section>
  );
}

function Empty({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
      <span className="rounded-full p-3" style={{ background: tint(14, 'var(--surface-2)'), color: 'var(--tab)' }}>{icon}</span>{text}
    </div>
  );
}

/* ---------- Início ---------- */
function MySchedules({ onOpen, onTab }: { onOpen: (id: ID) => void; onTab?: (t: Tab) => void }) {
  const access = useAccess();
  const s = useStudio((x) => x);
  const user = currentUser(s);
  const toast = useToast();
  const [declining, setDeclining] = useState<ID | null>(null);
  const [reason, setReason] = useState('');
  const [showPast, setShowPast] = useState(false);
  const today = todayISO();
  const mine = s.schedules.filter((x) => x.user_id === user.id).map((x) => ({ sch: x, ev: s.events.find((e) => e.id === x.event_id) })).filter((x): x is { sch: typeof x.sch; ev: NonNullable<typeof x.ev> } => !!x.ev).sort((a, b) => a.ev.date_time.localeCompare(b.ev.date_time));
  const upcoming = mine.filter((x) => x.ev.date_time.slice(0, 10) >= today);
  const past = mine.filter((x) => x.ev.date_time.slice(0, 10) < today).reverse();
  const next = upcoming.find((x) => x.sch.status !== 'declined');
  const rest = upcoming.filter((x) => x !== next);
  const pendingPolls = upcomingEvents(s, today).filter((e) => e.status === 'published' && !s.availabilities.some((a) => a.event_id === e.id && a.user_id === user.id));
  const month = new Date().getMonth();
  const birthdays = s.users.filter((u) => u.birthday && parseInt(u.birthday.slice(5, 7), 10) - 1 === month).sort((a, b) => a.birthday!.slice(8).localeCompare(b.birthday!.slice(8)));
  const h = new Date().getHours();
  const greet = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';

  const undo = (id: ID): { label: string; run: () => void } => ({ label: 'Desfazer', run: () => { s.respondSchedule(id, 'pending'); toast('Resposta desfeita', 'neutral'); } });
  const confirm = (id: ID) => { s.respondSchedule(id, 'confirmed'); toast('Presença confirmada', 'ok', undo(id)); };
  const answer = (e: ChurchEvent, st: AvailabilityStatus) => { s.setAvailability(e.id, user.id, st); toast(st === 'available' ? 'Disponibilidade enviada' : 'Resposta enviada', st === 'available' ? 'ok' : 'neutral'); };

  return (
    <div className="stagger space-y-5">
      <div className="flex items-center gap-3 px-1">
        <Avatar name={user.name} className="h-12 w-12 text-sm" />
        <div className="min-w-0">
          <div className="text-lg leading-tight font-bold">{greet}, {user.name.split(' ')[0]}!</div>
          <div className="text-xs text-muted">{accessLabel(user, access)}{upcoming.length ? ` · ${upcoming.length} escala${upcoming.length > 1 ? 's' : ''} pela frente` : ''}</div>
        </div>
      </div>

      {(access.supreme || access.leads.length > 0) && <ChurchOverview onOpen={onOpen} onTab={onTab} />}

      {next ? (
        <div className="overflow-hidden rounded-2xl border shadow-[0_6px_24px_-12px_var(--tab)]" style={{ background: `linear-gradient(135deg, ${tint(26)}, ${tint(8)})`, borderColor: tint(40, 'var(--line)') }}>
          <button onClick={() => onOpen(next.ev.id)} className="pressable block w-full text-left">
          <div className="flex items-center justify-between px-4 pt-3 text-[11px] font-semibold" style={{ color: 'var(--tab)' }}>
            <span>Sua próxima escala</span><span className="rounded-full px-2 py-0.5" style={{ background: tint(22, 'transparent') }}>{relDay(next.ev.date_time)}</span>
          </div>
          <div className="flex items-center gap-3 px-4 pt-2 pb-3">
            <DateTile iso={next.ev.date_time} big accent />
            <div className="min-w-0 flex-1">
              <div className="truncate text-base font-bold">{next.ev.title}</div>
              <div className="mt-0.5 flex items-center gap-1 text-xs text-muted"><Clock size={12} />{formatDateBR(next.ev.date_time, { weekday: true, time: true })}</div>
              {next.ev.location && <div className="flex items-center gap-1 truncate text-xs text-muted"><MapPin size={12} />{next.ev.location}</div>}
            </div>
            <ChevronRight size={18} className="text-muted" />
          </div>
          <div className="flex items-center gap-2 border-t px-4 py-2.5" style={{ borderColor: tint(30, 'var(--line)') }}>
            <span className="text-xs text-muted">Você serve como</span><b className="text-sm">{positionName(s, next.sch.position_id)}</b>
            <span className="ml-auto"><StatusChip status={next.sch.status} /></span>
          </div>
          </button>
          {next.sch.status === 'pending' && (
            <div className="grid grid-cols-2 gap-2 px-4 pb-3">
              <Button variant="success" className="justify-center" onClick={() => confirm(next.sch.id)}><Check size={15} /> Confirmar</Button>
              <Button className="justify-center" onClick={() => setDeclining(next.sch.id)}><X size={15} /> Não posso</Button>
            </div>
          )}
        </div>
      ) : (
        <Empty icon={<CalendarCheck size={22} />} text="Você não tem escalas marcadas. Quando o líder te escalar, ela aparece aqui." />
      )}

      {pendingPolls.length > 0 && (
        <Section title="Responda sua disponibilidade" count={pendingPolls.length}>
          <div className="space-y-2">
            {pendingPolls.map((e) => (
              <Card key={e.id} className="flex items-center gap-3 p-3">
                <DateTile iso={e.date_time} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{pollTitle(e)}</div>
                  <div className="text-xs text-muted">{relDay(e.date_time)} · {formatDateBR(e.date_time, { time: true })}</div>
                </div>
                <div className="flex gap-1.5">
                  <Button size="icon" variant="success" className="rounded-full" aria-label="Vou estar" onClick={() => answer(e, 'available')}><Check size={17} /></Button>
                  <Button size="icon" className="rounded-full" aria-label="Não posso ir" onClick={() => answer(e, 'unavailable')}><X size={17} /></Button>
                </div>
              </Card>
            ))}
          </div>
          <p className="mt-1.5 px-1 text-[11px] text-muted">Também dá para responder pela enquete do bot no grupo do Telegram.</p>
        </Section>
      )}

      {rest.length > 0 && (
        <Section title="Próximas escalas" count={rest.length}>
          <div className="space-y-2">
            {rest.map(({ sch, ev }) => (
              <Card key={sch.id} className={cn('overflow-hidden', sch.status === 'declined' && 'opacity-70')}>
                <button className="pressable flex w-full items-center gap-3 p-3 text-left" onClick={() => onOpen(ev.id)}>
                  <DateTile iso={ev.date_time} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{ev.title}</div>
                    <div className="truncate text-xs text-muted">{formatDateBR(ev.date_time, { weekday: true, time: true })} · <b className="text-fg">{positionName(s, sch.position_id)}</b></div>
                  </div>
                  <StatusChip status={sch.status} />
                </button>
                {sch.status === 'pending' && (
                  <div className="grid grid-cols-2 gap-2 px-3 pb-3">
                    <Button size="sm" variant="success" className="justify-center" onClick={() => confirm(sch.id)}><Check size={14} /> Confirmar</Button>
                    <Button size="sm" className="justify-center" onClick={() => setDeclining(sch.id)}><X size={14} /> Não posso</Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        </Section>
      )}

      {birthdays.length > 0 && (
        <Section title={`Aniversariantes de ${MONTHS_FULL[month].toLowerCase()}`} count={birthdays.length}>
          <div data-noswipe className="-mx-3 flex snap-x gap-2 overflow-x-auto px-3 pb-1">
            {birthdays.map((u) => {
              const isToday = u.birthday!.slice(5) === today.slice(5);
              return (
                <div key={u.id} className={cn('flex w-24 shrink-0 snap-start flex-col items-center gap-1.5 rounded-xl border p-2.5 text-center', isToday ? 'border-pink-400/60 bg-pink-400/10' : 'border-line bg-surface')}>
                  <div className="relative"><Avatar name={u.name} className="h-10 w-10" /><Cake size={14} className="absolute -right-1 -bottom-1 rounded-full bg-surface p-0.5 text-pink-400" /></div>
                  <div className="w-full truncate text-xs font-semibold">{u.name.split(' ')[0]}</div>
                  <div className={cn('text-[10px] tabular', isToday ? 'font-bold text-pink-400' : 'text-muted')}>{isToday ? 'Hoje!' : `${u.birthday!.slice(8, 10)}/${u.birthday!.slice(5, 7)}`}</div>
                </div>
              );
            })}
          </div>
        </Section>
      )}

      {past.length > 0 && (
        <div>
          <button className="pressable flex w-full items-center gap-1 px-1 py-1 text-xs font-semibold text-muted" onClick={() => setShowPast(!showPast)}>
            <ChevronDown size={14} className={cn('transition-transform', showPast && 'rotate-180')} /> Escalas anteriores ({past.length})
          </button>
          {showPast && (
            <Card className="anim-enter mt-1 divide-y divide-line">
              {past.map(({ sch, ev }) => (
                <button key={sch.id} onClick={() => onOpen(ev.id)} className="pressable flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm">
                  <span className="w-12 text-xs text-muted tabular">{formatDateBR(ev.date_time)}</span>
                  <span className="min-w-0 flex-1 truncate">{ev.title}</span>
                  <span className="text-xs text-muted">{positionName(s, sch.position_id)}</span>
                </button>
              ))}
            </Card>
          )}
        </div>
      )}

      <Dialog open={!!declining} onClose={() => setDeclining(null)} title="Não poderei servir"
        footer={<><Button onClick={() => setDeclining(null)}>Voltar</Button><Button variant="danger" onClick={() => { s.respondSchedule(declining!, 'declined', reason || undefined); setDeclining(null); setReason(''); toast('Escala recusada. O líder foi avisado.', 'danger', undo(declining!)); }}>Recusar escala</Button></>}>
        <Input autoFocus placeholder="Motivo (opcional) — o líder será avisado" value={reason} onChange={(e) => setReason(e.target.value)} />
      </Dialog>
    </div>
  );
}

/** Pastor/Admin e líderes: resumo da igreja no Início (vagas do próximo culto e pessoas esperando aprovação). */
function ChurchOverview({ onOpen, onTab }: { onOpen: (id: ID) => void; onTab?: (t: Tab) => void }) {
  const s = useStudio((x) => x);
  const access = useAccess();
  const pano = schedulePanorama(s.events, s.schedules, s.availabilities, s.positions, todayISO(), 3);
  const pending = access.supreme ? s.users.filter((u) => u.status === 'pending').length : 0;
  const next = pano[0];
  if (!next && !pending) return null;
  return (
    <Section title="Visão da igreja">
      <div className="space-y-2">
        {next && (
          <button onClick={() => onOpen(next.event.id)} className="pressable flex min-h-11 w-full items-center gap-3 rounded-xl border border-line bg-surface p-3 text-left">
            <DateTile iso={next.event.date_time} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{next.event.title}</div>
              <div className={cn('text-xs', next.missing.length ? 'text-warn' : 'text-ok')}>{next.missing.length ? `${next.missing.length} função(ões) sem ninguém: ${next.missing.slice(0, 3).map((p) => p.name).join(', ')}${next.missing.length > 3 ? '…' : ''}` : 'Escala completa'}{next.pending ? ` · ${next.pending} sem resposta` : ''}</div>
            </div>
            <ChevronRight size={18} className="text-muted" />
          </button>
        )}
        {pending > 0 && (
          <button onClick={() => onTab?.('notificacoes')} className="pressable flex min-h-11 w-full items-center gap-3 rounded-xl border border-warn/50 bg-warn/10 p-3 text-left">
            <Users size={18} className="text-warn" />
            <span className="flex-1 text-sm font-semibold">{pending} pessoa(s) esperando aprovação</span>
            <span className="text-xs text-warn">Aprovar</span>
          </button>
        )}
      </div>
    </Section>
  );
}

/* ---------- Eventos ---------- */
function EventsList({ onOpen }: { onOpen: (id: ID) => void }) {
  const access = useAccess();
  const s = useStudio((x) => x);
  const user = currentUser(s);
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState<'todos' | 'falta' | 'respondidos'>('todos');
  const all = upcomingEvents(s, todayISO());
  const answered = (e: ChurchEvent) => s.availabilities.some((a) => a.event_id === e.id && a.user_id === user.id && a.status !== 'uncertain');
  const events = all.filter((e) => filter === 'todos' || (filter === 'falta' ? !answered(e) : answered(e)));
  const missing = all.filter((e) => !answered(e)).length;
  const groups = new Map<string, ChurchEvent[]>();
  for (const e of events) { const k = e.date_time.slice(0, 7); groups.set(k, [...(groups.get(k) ?? []), e]); }

  return (
    <div className="space-y-4">
      <Segmented size="sm" className="w-full [&>button]:flex-1" value={filter} onChange={(v) => { setFilter(v); haptic(); }} options={[
        { value: 'todos', label: `Todos (${all.length})` },
        { value: 'falta', label: `Falta responder (${missing})` },
        { value: 'respondidos', label: 'Respondidos' },
      ]} />
      {events.length === 0 && <Empty icon={<CalendarDays size={22} />} text={filter === 'falta' ? 'Tudo respondido. Obrigado!' : 'Nenhum evento por aqui.'} />}
      {[...groups].map(([k, list]) => (
        <Section key={k} title={`${MONTHS_FULL[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}`} count={list.length}>
          <div className="stagger relative space-y-2 pl-4">
            <span aria-hidden className="absolute top-2 bottom-2 left-1 w-px" style={{ background: tint(40, 'var(--line)') }} />
            {list.map((e) => {
              const my = s.availabilities.find((a) => a.event_id === e.id && a.user_id === user.id)?.status ?? 'uncertain';
              return (
                <button key={e.id} onClick={() => onOpen(e.id)} className="pressable relative block w-full text-left">
                  <span aria-hidden className="absolute top-1/2 -left-[15px] h-2.5 w-2.5 -translate-y-1/2 rounded-full border-2 border-bg" style={{ background: daysUntil(e.date_time) <= 7 ? 'var(--tab)' : 'var(--surface-3)' }} />
                  <Card className="flex items-center gap-3 p-3 hover:border-[color-mix(in_oklab,var(--tab)_45%,var(--line))]">
                    <DateTile iso={e.date_time} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{e.title}</div>
                      <div className="text-xs text-muted">{formatDateBR(e.date_time, { weekday: true, time: true })} · {relDay(e.date_time)}</div>
                    </div>
                    <AvailabilityBadge status={my} />
                  </Card>
                </button>
              );
            })}
          </div>
        </Section>
      ))}
      {canWrite(access, 'escala') && (
        <button onClick={() => setCreating(true)} className="pressable fixed right-4 bottom-24 z-10 flex h-12 items-center gap-2 rounded-full px-5 text-sm font-semibold text-white shadow-[0_8px_24px_-6px_var(--tab)]" style={{ background: 'var(--tab)' }} aria-label="Novo evento">
          <Plus size={20} /> Novo evento
        </button>
      )}
      <NewEventDialog open={creating} onClose={() => setCreating(false)} onCreated={(e) => onOpen(e.id)} />
    </div>
  );
}

function EventDetail({ id, onSong }: { id: ID; onSong: (id: ID, itemId?: ID) => void }) {
  const access = useAccess();
  const s = useStudio((x) => x);
  const user = currentUser(s);
  const toast = useToast();
  const ev = s.events.find((e) => e.id === id);
  const [view, setView] = useState<'escala' | 'ordem' | 'musicas'>('escala');
  if (!ev) return null;
  const writable = canWrite(access, 'escala');
  const songs = s.serviceItems.filter((i) => i.event_id === id && i.song_id).sort((a, b) => a.order_index - b.order_index);
  const my = s.availabilities.find((a) => a.event_id === id && a.user_id === user.id)?.status ?? 'uncertain';
  const answer = (st: AvailabilityStatus) => { s.setAvailability(id, user.id, st); toast(st === 'available' ? 'Você marcou: vou estar' : 'Você marcou: não posso', st === 'available' ? 'ok' : 'neutral'); };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 rounded-2xl border p-3" style={{ background: tint(14), borderColor: tint(30, 'var(--line)') }}>
        <DateTile iso={ev.date_time} big accent />
        <div className="min-w-0">
          <h2 className="text-lg leading-tight font-bold">{ev.title}</h2>
          <div className="mt-0.5 text-xs text-muted">{formatDateLong(ev.date_time)} · {relDay(ev.date_time)}</div>
          {ev.location && <div className="flex items-center gap-1 text-xs text-muted"><MapPin size={12} />{ev.location}</div>}
        </div>
      </div>

      <div className="rounded-xl border border-line bg-surface p-2.5">
        <div className="mb-2 px-0.5 text-xs font-semibold text-muted">Você vai estar neste culto?</div>
        <div className="grid grid-cols-2 gap-2">
          {([['available', 'Vou estar', CheckCircle2, 'var(--ok)'], ['unavailable', 'Não posso', XCircle, 'var(--danger)']] as const).map(([st, label, Icon, c]) => {
            const on = my === st;
            return (
              <button key={st} onClick={() => answer(st)} aria-pressed={on} className="pressable flex h-11 items-center justify-center gap-2 rounded-lg border text-sm font-semibold"
                style={on ? { background: `color-mix(in oklab, ${c} 18%, var(--surface))`, borderColor: c, color: c } : { borderColor: 'var(--line)', color: 'var(--muted)' }}>
                <Icon size={17} key={String(on)} className={on ? 'anim-pop' : ''} />{label}
              </button>
            );
          })}
        </div>
        {writable && <div className="mt-2 flex justify-end"><TelegramPollButton eventId={id} sent={!!ev.telegram_poll_id} /></div>}
      </div>

      <Segmented className="w-full [&>button]:flex-1" value={view} onChange={(v) => { setView(v); haptic(); }} options={[
        { value: 'escala', label: <span className="inline-flex items-center gap-1.5"><Users size={14} />Escala</span> },
        { value: 'ordem', label: <span className="inline-flex items-center gap-1.5"><ListOrdered size={14} />Roteiro</span> },
        { value: 'musicas', label: <span className="inline-flex items-center gap-1.5"><Music size={14} />Músicas <span className="tabular text-muted">{songs.length}</span></span> },
      ]} />
      <div key={view} className="anim-enter">
        {view === 'escala' && <ScheduleBuilder eventId={id} readOnly={!writable} compact />}
        {view === 'ordem' && <ServiceOrder eventId={id} readOnly={!writable} highlight={access.supreme ? undefined : noteAreas(access, user, s.positions)} />}
        {view === 'musicas' && <EventSongs eventId={id} onSong={onSong} />}
      </div>
    </div>
  );
}


/** Músicas do roteiro de um culto (com tom, quem puxa e bpm). */
function EventSongs({ eventId, onSong }: { eventId: ID; onSong: (id: ID, itemId?: ID) => void }) {
  const s = useStudio((x) => x);
  const songs = s.serviceItems.filter((i) => i.event_id === eventId && i.song_id).sort((a, b) => a.order_index - b.order_index);
  return (
    songs.length === 0 ? <Empty icon={<Music size={22} />} text="Nenhuma música no roteiro ainda." /> : (
          <div className="stagger space-y-2">
            {songs.map((it, i) => {
              const song = s.songs.find((x) => x.id === it.song_id);
              if (!song) return (
                <Card key={it.id} className="flex items-center gap-3 p-3 opacity-70">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular" style={{ background: 'var(--surface-2)' }}>{i + 1}</span>
                  <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{it.title || 'Música'}</div><div className="truncate text-xs text-muted">Esta música foi apagada do repertório</div></div>
                </Card>
              );
              const vers = songVersions(song), ver = vers.find((x) => x.id === it.version_id) ?? vers[0];
              const lead = s.users.find((u) => u.id === it.lead_user_id);
              return (
                <button key={it.id} onClick={() => onSong(song.id, it.id)} className="pressable block w-full text-left">
                  <Card className="flex items-center gap-3 p-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular" style={{ background: tint(16, 'var(--surface-2)'), color: 'var(--tab)' }}>{i + 1}</span>
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{song.title}</div><div className="truncate text-xs text-muted">{[song.artist, ver.name !== 'Original' ? ver.name : '', lead ? `puxa: ${lead.name.split(' ')[0]}` : ''].filter(Boolean).join(' · ')}</div></div>
                    <Badge tone="accent">{it.song_key || ver.key || song.ibm_key}</Badge>{ver.bpm > 0 && <Badge>{ver.bpm} bpm</Badge>}
                  </Card>
                </button>
              );
            })}
          </div>
    )
  );
}

/* ---------- Culto (app simples, para quem não é líder) ---------- */
/** Só o essencial: qual culto, como vai ser (roteiro), as músicas e os recados para a sua área. Sem confirmar nada. */
function SimpleCulto({ onSong }: { onSong: (id: ID, itemId?: ID) => void }) {
  const access = useAccess();
  const s = useStudio((x) => x);
  const user = currentUser(s);
  const events = upcomingEvents(s, todayISO()).filter((e) => e.status !== 'draft').slice(0, 6);
  const [picked, setPicked] = useState<ID | null>(null);
  const ev = events.find((e) => e.id === picked) ?? events[0];
  const [view, setView] = useState<'musicas' | 'roteiro'>('musicas');
  const h = new Date().getHours();
  const greet = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const nSongs = ev ? s.serviceItems.filter((i) => i.event_id === ev.id && i.song_id).length : 0;
  return (
    <div className="space-y-3">
      <div className="px-1 text-lg leading-tight font-bold">{greet}, {user.name.split(' ')[0]}!</div>
      {!ev ? <Empty icon={<CalendarDays size={22} />} text="Nenhum culto marcado por enquanto." /> : (
        <>
          {events.length > 1 && (
            <div data-noswipe className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 [mask-image:linear-gradient(to_right,black_85%,transparent)]" aria-label="Próximos cultos (deslize para o lado)">
              {events.map((e) => (
                <button key={e.id} onClick={() => { setPicked(e.id); haptic(); }} aria-pressed={e.id === ev.id}
                  className={cn('pressable shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold', e.id === ev.id ? 'border-[var(--tab)] text-[var(--tab)]' : 'border-line text-muted')}
                  style={e.id === ev.id ? { background: tint(16, 'transparent') } : undefined}>
                  {formatDateBR(e.date_time, { weekday: true })} · {e.title}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-3 rounded-2xl border p-3" style={{ background: tint(14), borderColor: tint(30, 'var(--line)') }}>
            <DateTile iso={ev.date_time} big accent />
            <div className="min-w-0">
              <h2 className="text-lg leading-tight font-bold">{ev.title}</h2>
              <div className="mt-0.5 text-xs text-muted">{formatDateLong(ev.date_time)} · {relDay(ev.date_time)}</div>
              {ev.location && <div className="flex items-center gap-1 text-xs text-muted"><MapPin size={12} />{ev.location}</div>}
            </div>
          </div>
          {(() => {
            const mine = s.schedules.filter((x) => x.event_id === ev.id && x.user_id === user.id && x.status !== 'declined');
            return mine.length > 0 && <div className="rounded-xl border border-ok/40 bg-ok/10 px-3 py-2.5 text-sm">Você está na escala como <b>{mine.map((x) => positionName(s, x.position_id)).join(' e ')}</b>.</div>;
          })()}
          <AreaNotes areas={noteAreas(access, user, s.positions)} eventId={ev.id} />
          <Segmented className="w-full [&>button]:flex-1" value={view} onChange={(v) => { setView(v); haptic(); }} options={[
            { value: 'musicas', label: <span className="inline-flex items-center gap-1.5"><Music size={14} />Músicas <span className="tabular text-muted">{nSongs}</span></span> },
            { value: 'roteiro', label: <span className="inline-flex items-center gap-1.5"><ListOrdered size={14} />Como vai ser</span> },
          ]} />
          <div key={view + ev.id} className="anim-enter">
            {view === 'musicas' ? <EventSongs eventId={ev.id} onSong={onSong} /> : <ServiceOrder eventId={ev.id} readOnly highlight={noteAreas(access, user, s.positions)} />}
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- Repertório ---------- */
function SongsList({ onOpen }: { onOpen: (id: ID) => void }) {
  const access = useAccess();
  const [view, setView] = useState<'rep' | 'importar'>('rep');
  const canImport = canEditSongs(access);
  return (
    <div className="space-y-3">
      {canImport && (
        <Segmented className="w-full [&>button]:flex-1" value={view} onChange={(v) => { setView(v); haptic(); }} options={[
          { value: 'rep', label: <span className="inline-flex items-center gap-1.5"><Music size={14} />Repertório</span> },
          { value: 'importar', label: <span className="inline-flex items-center gap-1.5"><FolderOpen size={14} />Importar cifras</span> },
        ]} />
      )}
      <div key={view} className="anim-enter">
        {view === 'rep' || !canImport ? <RepertoireList writable={canImport} onOpen={onOpen} /> : <CifraImporter className="min-h-[70vh]" onDone={(id) => { setView('rep'); if (id) onOpen(id); }} />}
      </div>
    </div>
  );
}

function SongView({ id, itemId }: { id: ID; itemId?: ID | null }) {
  const access = useAccess();
  const song = useStudio((s) => s.songs.find((x) => x.id === id));
  const item = useStudio((s) => (itemId ? s.serviceItems.find((x) => x.id === itemId) : undefined));
  const user = useStudio(currentUser);
  const [editing, setEditing] = useState(false);
  if (!song) return <p className="text-sm text-muted">Música não encontrada.</p>;
  return (
    <div className="space-y-3">
      {canEditSongs(access) && <div className="flex justify-end gap-2"><AddToServiceButton song={song} /><Button size="sm" onClick={() => setEditing(true)}><Pencil size={13} /> Editar</Button></div>}
      <SongStudy key={song.id + (song.versions?.length ?? 0) + (item?.song_key ?? '') + (item?.version_id ?? '')} song={song} serviceKey={item?.song_key || undefined} versionId={item?.version_id} />
      {editing && <SongForm song={song} onClose={() => setEditing(false)} />}
    </div>
  );
}

/* ---------- Avisos ---------- */
/** Avisos; para Pastor/Admin/líderes também a Equipe (aprovar quem entrou); Pastor/Admin: Painel. */
function AvisosTab({ onOpen }: { onOpen: (id: ID) => void }) {
  const access = useAccess();
  const pending = useStudio((s) => s.users.filter((u) => u.status === 'pending').length);
  const [view, setView] = useState<'avisos' | 'equipe' | 'painel'>(() => (pending ? 'equipe' : 'avisos'));
  if (!access.supreme && !access.leads.length) return <Notifications onOpen={onOpen} />;
  return (
    <div className="space-y-3">
      <Segmented value={view} onChange={setView} options={[
        { value: 'avisos', label: 'Avisos' },
        { value: 'equipe', label: <span className="inline-flex items-center gap-1.5">Equipe {pending > 0 && <Badge tone="warn">{pending}</Badge>}</span> },
        ...(access.supreme ? [{ value: 'painel' as const, label: 'Painel' }] : []),
      ]} />
      {view === 'avisos' ? <Notifications onOpen={onOpen} /> : view === 'painel' ? <PastorPanel compact /> : <TeamPanel compact />}
    </div>
  );
}

function Notifications({ onOpen }: { onOpen: (id: ID) => void }) {
  const notifications = useStudio((s) => s.notifications);
  const markAllRead = useStudio((s) => s.markAllRead);
  const removeNotification = useStudio((s) => s.removeNotification);
  const clearNotifications = useStudio((s) => s.clearNotifications);
  const [seen] = useState(() => new Set(notifications.filter((n) => !n.read).map((n) => n.id)));
  useEffect(() => { const t = setTimeout(markAllRead, 1500); return () => clearTimeout(t); }, [markAllRead]);
  const sorted = [...notifications].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const fresh = sorted.filter((n) => seen.has(n.id));
  const old = sorted.filter((n) => !seen.has(n.id));
  if (!sorted.length) return <Empty icon={<Inbox size={22} />} text="Nenhum aviso por enquanto." />;

  const Item = ({ n, isNew }: { n: (typeof sorted)[number]; isNew: boolean }) => {
    const ok = /confirm/i.test(n.title), bad = /recus/i.test(n.title);
    const Icon = ok ? CheckCircle2 : bad ? XCircle : Bell;
    const c = ok ? 'var(--ok)' : bad ? 'var(--danger)' : 'var(--tab)';
    const body = (
      <Card className="flex gap-3 p-3" style={isNew ? { borderColor: tint(45, 'var(--line)'), background: tint(6) } : undefined}>
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ background: `color-mix(in oklab, ${c} 16%, transparent)`, color: c }}><Icon size={17} /></span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2"><span className="flex-1 text-sm font-semibold">{n.title}</span><span className="shrink-0 text-[10px] text-muted">{relTime(n.created_at)}</span></div>
          <div className="text-xs text-muted">{n.body}</div>
        </div>
        {isNew && <span aria-label="novo" className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: 'var(--tab)' }} />}
      </Card>
    );
    return (
      <div className="relative">
        {n.event_id ? <button onClick={() => onOpen(n.event_id!)} className="pressable block w-full pr-8 text-left">{body}</button> : <div className="pr-8">{body}</div>}
        <button aria-label={`Apagar aviso ${n.title}`} onClick={() => removeNotification(n.id)} className="absolute top-1/2 right-0 -translate-y-1/2 rounded-full p-2 text-muted active:text-danger"><X size={16} /></button>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {fresh.length > 0 && <Section title="Novos" count={fresh.length}><div className="stagger space-y-2">{fresh.map((n) => <Item key={n.id} n={n} isNew />)}</div></Section>}
      <div className="flex justify-end"><button onClick={() => { if (confirm('Apagar todos os avisos?')) clearNotifications(); }} className="text-xs text-muted underline">Apagar todos</button></div>
      {old.length > 0 && <Section title={fresh.length ? 'Anteriores' : 'Avisos'}><div className="stagger space-y-2">{old.map((n) => <Item key={n.id} n={n} isNew={false} />)}</div></Section>}
    </div>
  );
}

