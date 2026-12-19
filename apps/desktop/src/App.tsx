import { useEffect, useState, type CSSProperties } from 'react';
import { CalendarDays, Camera, Lightbulb, MonitorPlay, Settings, SlidersVertical } from 'lucide-react';
import { canRead, type TabKey } from '@ibm/core';
import { currentUser, useAuth, useStudio } from '@ibm/data';
import { EmptyState, LoginScreen, LogoMark, Segmented, cn, tint } from '@ibm/ui';
import { isTauri } from './lib/platform';
import { StatusBar } from './components/StatusBar';
import { NotificationBell } from './components/NotificationBell';
import { UserMenu } from './components/UserMenu';
import { Toasts } from './components/Toasts';
import { LiveClock } from './components/LiveClock';
import { EscalaTab } from './features/escala/EscalaTab';
import { ProjecaoTab } from './features/projecao/ProjecaoTab';
import { FotografiaTab } from './features/fotografia/FotografiaTab';
import { IluminacaoTab } from './features/iluminacao/IluminacaoTab';
import { SomTab } from './features/som/SomTab';
import { ConfigTab } from './features/config/ConfigTab';
import { SongImportDropZone } from './components/SongImport';
import { startDmxRuntime } from './features/iluminacao/runtime';

type MainTab = 'escala' | 'midia' | 'iluminacao' | 'som' | 'admin';
type MediaSub = 'projecao' | 'fotografia';

export function App() {
  const user = useStudio(currentUser);
  const [tab, setTab] = useState<MainTab>('escala');
  const [mediaSub, setMediaSub] = useState<MediaSub>('projecao');

  const authStatus = useAuth((a) => a.status);
  useEffect(() => startDmxRuntime(), []);
  // Ctrl+1…4 troca de módulo (registrado antes dos atalhos das abas, que não recebem esse evento).
  useEffect(() => {
    const order: MainTab[] = ['escala', 'midia', 'iluminacao', 'som'];
    const h = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const i = Number(e.key) - 1;
      if (i >= 0 && i < order.length) { e.preventDefault(); e.stopImmediatePropagation(); setTab(order[i]); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  if (authStatus !== 'demo' && authStatus !== 'signed_in') {
    // Google no app nativo exige abrir o navegador do sistema + deep link (pendente); na web funciona.
    return <div className="h-full overflow-y-auto"><LoginScreen showGoogle={!isTauri() && import.meta.env.VITE_AUTH_GOOGLE === '1'} /></div>;
  }

  const allowed = (t: TabKey) => canRead(user.role, t);
  const mediaAllowed = allowed('projecao') || allowed('fotografia');

  const tabs: { key: MainTab; label: string; title: string; icon: typeof CalendarDays; ok: boolean; color: string }[] = [
    { key: 'escala', label: 'Escala', title: 'Escala e Cultos', icon: CalendarDays, ok: allowed('escala'), color: '#4f8cff' },
    { key: 'midia', label: 'Mídia', title: mediaSub === 'projecao' ? 'Projeção' : 'Fotografia', icon: MonitorPlay, ok: mediaAllowed, color: '#8b5cf6' },
    { key: 'iluminacao', label: 'Luz', title: 'Iluminação', icon: Lightbulb, ok: allowed('iluminacao'), color: '#f59e0b' },
    { key: 'som', label: 'Som', title: 'Som', icon: SlidersVertical, ok: allowed('som'), color: '#14b8a6' },
  ];
  const adminTab = { key: 'admin' as const, label: 'Ajustes', title: 'Configurações', icon: Settings, ok: allowed('admin'), color: '#94a3b8' };
  const current = tab === 'admin' ? adminTab : tabs.find((t) => t.key === tab)!;

  const denied = (
    <EmptyState title="Sem permissão" icon={<Settings size={32} />}>
      O perfil <b>{user.name}</b> não tem acesso a esta aba. Peça a um Administrador para ajustar suas permissões.
    </EmptyState>
  );

  const railButton = (t: typeof adminTab | (typeof tabs)[number], shortcut?: number) => {
    const active = tab === t.key;
    return (
      <button key={t.key} onClick={() => setTab(t.key)} aria-current={active ? 'page' : undefined} title={`${t.title}${shortcut ? ` · Ctrl+${shortcut}` : ''}${t.ok ? '' : ' (sem permissão)'}`}
        className={cn('pressable group flex w-full flex-col items-center gap-1 py-1.5 text-[11px] font-semibold', !t.ok && 'opacity-40')} style={{ color: active ? t.color : 'var(--muted)' }}>
        <span className="flex h-9 w-12 items-center justify-center rounded-xl transition-[background-color,transform] duration-300 group-hover:bg-surface-2"
          style={active ? { background: `color-mix(in oklab, ${t.color} 20%, transparent)` } : undefined}>
          <t.icon size={20} strokeWidth={active ? 2.4 : 2} />
        </span>
        <span className={cn('transition-colors', !active && 'group-hover:text-fg')}>{t.label}</span>
      </button>
    );
  };

  return (
    <div className="flex h-full" style={{ '--tab': current.color } as CSSProperties}>
      <nav aria-label="Módulos" className="flex w-[76px] shrink-0 flex-col items-center gap-1 border-r border-line bg-surface py-3">
        <div className="mb-3" title="IBM Studio · Igreja Batista Memorial"><LogoMark size={34} /></div>
        {tabs.map((t, i) => railButton(t, i + 1))}
        <div className="mt-auto w-full">{adminTab.ok && railButton(adminTab)}</div>
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-4 border-b px-4 transition-colors duration-300" style={{ background: tint(10), borderColor: tint(24, 'var(--line)') }}>
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg text-white" style={{ background: 'var(--tab)' }}><current.icon size={17} /></span>
          <div className="min-w-0 leading-tight">
            <h1 key={current.title} className="anim-enter truncate text-[15px] font-bold">{current.title}</h1>
            <div className="truncate text-[11px] text-muted">IBM Studio · Igreja Batista Memorial · Nova Friburgo</div>
          </div>
        </div>
        {tab === 'midia' && (
          <Segmented size="sm" className="ml-2" value={mediaSub} onChange={setMediaSub} options={[
            { value: 'projecao', label: <span className="flex items-center gap-1.5"><MonitorPlay size={13} />Projeção</span>, disabled: !allowed('projecao') },
            { value: 'fotografia', label: <span className="flex items-center gap-1.5"><Camera size={13} />Fotografia</span>, disabled: !allowed('fotografia') },
          ]} />
        )}
        <div className="ml-auto flex items-center gap-3">
          <LiveClock />
          <StatusBar />
          <NotificationBell />
          <UserMenu />
        </div>
      </header>
      <main key={tab === 'midia' ? mediaSub : tab} className="anim-enter min-h-0 flex-1">
        {tab === 'escala' && (allowed('escala') ? <EscalaTab /> : denied)}
        {tab === 'midia' && mediaSub === 'projecao' && (allowed('projecao') ? <ProjecaoTab /> : denied)}
        {tab === 'midia' && mediaSub === 'fotografia' && (allowed('fotografia') ? <FotografiaTab /> : denied)}
        {tab === 'iluminacao' && (allowed('iluminacao') ? <IluminacaoTab /> : denied)}
        {tab === 'som' && (allowed('som') ? <SomTab /> : denied)}
        {tab === 'admin' && (allowed('admin') ? <ConfigTab /> : denied)}
      </main>
      </div>
      <SongImportDropZone />
      <Toasts />
    </div>
  );
}
