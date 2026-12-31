import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Moon, Sun, CalendarDays, Camera, Headphones, Lightbulb, Radio, MonitorPlay, Settings, SlidersVertical, Tv } from 'lucide-react';
import { canBroadcastInternal, canRead, canStudy, type TabKey } from '@ibm/core';
import { currentUser, resumeVideoSender, useAuth, useStudio } from '@ibm/data';
import { EmptyState, Estudos, LoginScreen, useStudyNav, blockNativeContextMenu, LogoMark, PendingApproval, Segmented, cn, tint, useAccess } from '@ibm/ui';
import { isTauri, outputWindowsOpen } from './lib/platform';
import { useHardware } from './lib/status';
import { StatusBar } from './components/StatusBar';
import { NotificationBell } from './components/NotificationBell';
import { ChatButton } from './components/ChatButton';
import { UserMenu } from './components/UserMenu';
import { Toasts } from './components/Toasts';
import { LiveClock } from './components/LiveClock';
import { EscalaTab } from './features/escala/EscalaTab';
import { ProjecaoTab } from './features/projecao/ProjecaoTab';
import { FotografiaTab } from './features/fotografia/FotografiaTab';
import { TransmissaoTab } from './features/transmissao/TransmissaoTab';
import { CultoAoVivo, useLivePublisher } from './features/aovivo/CultoAoVivo';
import { useBroadcast } from './features/transmissao/studio';
import { useProjection } from './features/projecao/state';
import { IluminacaoTab } from './features/iluminacao/IluminacaoTab';
import { SomTab } from './features/som/SomTab';
import { ConfigTab } from './features/config/ConfigTab';
import { SongImportDropZone } from './components/SongImport';
import { startDmxRuntime } from './features/iluminacao/runtime';

type MainTab = 'escala' | 'aovivo' | 'estudos' | 'midia' | 'transmissao' | 'iluminacao' | 'som' | 'admin';
type MediaSub = 'projecao' | 'fotografia';

export function App() {
  useEffect(() => blockNativeContextMenu(), []);
  const user = useStudio(currentUser);
  const [tab, setTab] = useState<MainTab>('escala');
  const studyNonce = useStudyNav((s) => s.nonce);
  useEffect(() => { if (studyNonce) setTab('estudos'); }, [studyNonce]);
  const [mediaSub, setMediaSub] = useState<MediaSub>('projecao');

  const authStatus = useAuth((a) => a.status);
  // Todos os hooks ficam ANTES do return da tela de login (senão o React quebra com o erro #310 ao entrar).
  const recording = useBroadcast((x) => x.recording);
  const access = useAccess();
  useLivePublisher();
  // Vídeo interno: se estava ligado quando o app fechou/recarregou, religa sozinho (com a câmera salva).
  const canVideo = (authStatus === 'signed_in' || authStatus === 'demo') && canBroadcastInternal(access);
  useEffect(() => { if (canVideo) resumeVideoSender(); }, [canVideo]);
  const visibleRef = useRef<MainTab[]>([]);
  // Proteção do culto: F5 / Ctrl+R / fechar a janela pedem confirmação enquanto algo está no ar ou gravando.
  useEffect(() => {
    const busy = (): string | null => {
      const b = useBroadcast.getState();
      if (b.recording) return 'a gravação está rodando';
      if (b.live !== 'off') return 'a transmissão ao vivo está rodando';
      const p = useProjection.getState();
      if (useHardware.getState().outputsOpen.main && (p.text || p.media) && !p.blackout) return 'há algo no telão';
      return null;
    };
    const key = (e: KeyboardEvent) => {
      const reload = e.key === 'F5' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r');
      if (!reload) return;
      const why = busy();
      if (why && !confirm(`Recarregar agora? Atenção: ${why}.`)) e.preventDefault();
    };
    const unload = (e: BeforeUnloadEvent) => { if (busy()) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('keydown', key, true);
    window.addEventListener('beforeunload', unload);
    let off: (() => void) | undefined;
    if (isTauri()) {
      void import('@tauri-apps/api/window').then(({ getCurrentWindow }) => getCurrentWindow().onCloseRequested((ev) => {
        const why = busy();
        if (why && !confirm(`Fechar o IBM Studio? Atenção: ${why}.`)) ev.preventDefault();
      })).then((u) => { off = u; }).catch(() => {});
    }
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('beforeunload', unload); off?.(); };
  }, []);
  // Confere a cada 1,5 s se as janelas do telão/retorno/OBS continuam abertas.
  useEffect(() => {
    const t = setInterval(() => {
      void outputWindowsOpen().then((now) => {
        const cur = useHardware.getState().outputsOpen;
        if ((['main', 'stage', 'lower'] as const).some((k) => !!cur[k] !== now[k])) useHardware.getState().set({ outputsOpen: now });
      }).catch(() => {});
    }, 1500);
    return () => clearInterval(t);
  }, []);
  useEffect(() => startDmxRuntime(), []);
  // Ctrl+1…4 troca de módulo (registrado antes dos atalhos das abas, que não recebem esse evento).
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const order = visibleRef.current, i = Number(e.key) - 1;
      if (i >= 0 && i < order.length) { e.preventDefault(); e.stopImmediatePropagation(); setTab(order[i]); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  if (authStatus !== 'demo' && authStatus !== 'signed_in') {
    // Google no app nativo exige abrir o navegador do sistema + deep link (pendente); na web funciona.
    return <div className="h-full overflow-y-auto"><LoginScreen showGoogle={!isTauri() && import.meta.env.VITE_AUTH_GOOGLE === '1'} /></div>;
  }

  if (authStatus === 'signed_in' && user.status === 'pending') return <PendingApproval name={user.name} />;
  if (authStatus === 'signed_in' && user.status === 'inactive') {
    return <div className="flex h-full items-center justify-center p-6"><EmptyState title="Sem acesso no momento" icon={<Settings size={32} />}>Seu acesso ao IBM Studio está desligado. Fale com o líder da sua área ou com o Pastor.</EmptyState></div>;
  }

  const allowed = (t: TabKey) => canRead(access, t);
  const mediaSubs = (['projecao', 'fotografia'] as MediaSub[]).filter((m) => allowed(m));
  const sub: MediaSub = mediaSubs.includes(mediaSub) ? mediaSub : mediaSubs[0] ?? 'projecao';
  const mediaAllowed = mediaSubs.length > 0;

  const tabs = ([
    { key: 'escala', label: 'Escala', title: 'Escala e Cultos', icon: CalendarDays, ok: allowed('escala'), color: '#4f8cff' },
    { key: 'midia', label: 'Mídia', title: mediaSubs.length === 1 ? { projecao: 'Projeção', fotografia: 'Fotografia' }[sub] : 'Mídia', icon: MonitorPlay, ok: mediaAllowed, color: '#8b5cf6' },
    { key: 'som', label: 'Som', title: 'Som', icon: SlidersVertical, ok: allowed('som'), color: '#14b8a6' },
    { key: 'iluminacao', label: 'Iluminação', title: 'Iluminação', icon: Lightbulb, ok: allowed('iluminacao'), color: '#f59e0b' },
    { key: 'transmissao', label: 'Transmissão', title: 'Transmissão', icon: Radio, ok: allowed('transmissao'), color: '#e11d48' },
    { key: 'aovivo', label: 'Ao vivo', title: 'Acompanhar o culto', icon: Tv, ok: allowed('escala'), color: '#ef4444' },
    { key: 'estudos', label: 'Estudos', title: 'Estudos (músicos)', icon: Headphones, ok: canStudy(access), color: '#22c55e' },
  ] as ModTab[]).filter((t) => t.ok); // cada pessoa vê só os módulos da sua área
  const adminTab = { key: 'admin' as const, label: 'Ajustes', title: 'Configurações', icon: Settings, ok: allowed('admin'), color: '#94a3b8' };
  visibleRef.current = tabs.map((t) => t.key);
  const shown: MainTab = tab === 'admin' ? (adminTab.ok ? 'admin' : tabs[0]?.key ?? 'escala') : tabs.some((t) => t.key === tab) ? tab : tabs[0]?.key ?? 'escala';
  // Sem nenhum módulo (ex.: pessoa aguardando aprovação no modo demonstração): cabeçalho neutro, conteúdo "sem permissão".
  const current = (shown === 'admin' ? adminTab : tabs.find((t) => t.key === shown) ?? tabs[0]) ?? { ...adminTab, title: user.status === 'pending' ? 'Aguardando aprovação' : 'Sem acesso' };

  const denied = (
    <EmptyState title="Sem permissão" icon={<Settings size={32} />}>
      O perfil <b>{user.name}</b> não tem acesso a esta aba. Peça a um Administrador para ajustar suas permissões.
    </EmptyState>
  );

  return (
    <div className="flex h-full flex-col" style={{ '--tab': current.color } as CSSProperties}>
      <header className="relative flex h-14 shrink-0 items-center gap-3 border-b px-3 transition-colors duration-300" style={{ background: tint(9), borderColor: tint(26, 'var(--line)') }}>
        <div className="flex items-center gap-2 pr-1" title="IBM Studio · Igreja Batista Memorial · Nova Friburgo">
          <LogoMark size={30} />
          <div className="hidden leading-tight 2xl:block"><div className="text-sm font-bold">IBM Studio</div><div className="text-[10px] text-muted">Igreja Batista Memorial</div></div>
        </div>
        <ModuleNav tabs={tabs} value={shown} onChange={setTab} />
        {shown === 'midia' && mediaSubs.length > 1 && (
          <Segmented size="sm" className="anim-enter" value={sub} onChange={setMediaSub} options={[
            { value: 'projecao' as MediaSub, label: <span className="flex items-center gap-1.5"><MonitorPlay size={13} />Projeção</span> },
            { value: 'fotografia' as MediaSub, label: <span className="flex items-center gap-1.5"><Camera size={13} />Fotografia</span> },
          ].filter((o) => mediaSubs.includes(o.value))} />
        )}
        <div className="ml-auto flex items-center gap-2.5">
          <LiveClock />
          <StatusBar />
          <ThemeToggle />
          <ChatButton />
          <NotificationBell />
          {adminTab.ok && (
            <button onClick={() => setTab('admin')} title="Configurações" aria-current={shown === 'admin' ? 'page' : undefined}
              className={cn('pressable rounded-lg p-2 hover:bg-surface-2', shown === 'admin' ? 'text-fg' : 'text-muted hover:text-fg')} style={shown === 'admin' ? { background: tint(22, 'transparent') } : undefined}>
              <Settings size={18} className={cn('transition-transform duration-500', shown === 'admin' && 'rotate-90')} />
            </button>
          )}
          <UserMenu />
        </div>
        <span aria-hidden className="absolute inset-x-0 -bottom-px h-0.5 transition-colors duration-300" style={{ background: 'linear-gradient(90deg, transparent, var(--tab) 20%, var(--tab) 80%, transparent)', opacity: 0.55 }} />
      </header>
      <main key={shown === 'midia' ? sub : shown} className="anim-enter min-h-0 flex-1">
        {shown === 'escala' && (allowed('escala') ? <EscalaTab /> : denied)}
        {shown === 'midia' && sub === 'projecao' && (allowed('projecao') ? <ProjecaoTab /> : denied)}
        {shown === 'transmissao' && (allowed('transmissao') ? <TransmissaoTab /> : denied)}
        {shown === 'aovivo' && <CultoAoVivo />}
        {shown === 'estudos' && <Estudos />}
        {shown === 'midia' && sub === 'fotografia' && (allowed('fotografia') ? <FotografiaTab /> : denied)}
        {shown === 'iluminacao' && (allowed('iluminacao') ? <IluminacaoTab /> : denied)}
        {shown === 'som' && (allowed('som') ? <SomTab /> : denied)}
        {shown === 'admin' && (allowed('admin') ? <ConfigTab /> : denied)}
      </main>
      <SongImportDropZone />
      <Toasts />
    </div>
  );
}

type ModTab = { key: MainTab; label: string; title: string; icon: typeof CalendarDays; ok: boolean; color: string };
/** Módulos no topo: a pílula colorida desliza até o módulo ativo. */
function ModuleNav({ tabs, value, onChange }: { tabs: ModTab[]; value: MainTab; onChange: (t: MainTab) => void }) {
  const box = useRef<HTMLElement>(null);
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);
  const idx = tabs.findIndex((t) => t.key === value);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => { const b = el.children[idx + 1] as HTMLElement | undefined; setPill(b ? { left: b.offsetLeft, width: b.offsetWidth } : null); };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
  }, [idx]);
  const active = tabs[idx];
  return (
    <nav ref={box} aria-label="Módulos" className="relative flex items-center gap-0.5 rounded-xl border border-line bg-bg/60 p-1">
      <span aria-hidden className="pointer-events-none absolute top-1 bottom-1 rounded-lg transition-[left,width,background-color] duration-300 ease-[cubic-bezier(.16,1,.3,1)]"
        style={pill && active ? { left: pill.left, width: pill.width, background: `color-mix(in oklab, ${active.color} 22%, var(--surface))`, boxShadow: `0 4px 14px -6px ${active.color}` } : { opacity: 0 }} />
      {tabs.map((t, i) => {
        const on = t.key === value;
        return (
          <button key={t.key} onClick={() => onChange(t.key)} aria-current={on ? 'page' : undefined} title={`${t.title} · Ctrl+${i + 1}${t.ok ? '' : ' (sem permissão)'}`}
            className={cn('pressable relative flex h-8 items-center gap-2 rounded-lg px-3 text-sm font-semibold whitespace-nowrap transition-colors', !t.ok && 'opacity-40', !on && 'text-muted hover:text-fg')}
            style={on ? { color: t.color } : undefined}>
            <t.icon size={16} strokeWidth={on ? 2.4 : 2} /><span className={on ? '' : 'max-xl:hidden'}>{t.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** Tema claro/escuro (também no PC; fica salvo neste computador). */
function ThemeToggle() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => (localStorage.getItem('ibm-theme') as 'dark' | 'light') ?? 'dark');
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('ibm-theme', theme); }, [theme]);
  return (
    <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} title={theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'} aria-label={theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}
      className="pressable rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-fg">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
  );
}
