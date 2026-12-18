import { useEffect, useState } from 'react';
import { CalendarDays, Camera, Lightbulb, MonitorPlay, Settings, SlidersVertical } from 'lucide-react';
import { canRead, type TabKey } from '@ibm/core';
import { currentUser, useAuth, useStudio } from '@ibm/data';
import { EmptyState, LoginScreen, Logo, cn } from '@ibm/ui';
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

  if (authStatus !== 'demo' && authStatus !== 'signed_in') {
    // Google no app nativo exige abrir o navegador do sistema + deep link (pendente); na web funciona.
    return <div className="h-full overflow-y-auto"><LoginScreen showGoogle={!isTauri() && import.meta.env.VITE_AUTH_GOOGLE === '1'} /></div>;
  }

  const allowed = (t: TabKey) => canRead(user.role, t);
  const mediaAllowed = allowed('projecao') || allowed('fotografia');

  const tabs: { key: MainTab; label: string; icon: typeof CalendarDays; ok: boolean }[] = [
    { key: 'escala', label: 'Escala', icon: CalendarDays, ok: allowed('escala') },
    { key: 'midia', label: 'Mídia', icon: MonitorPlay, ok: mediaAllowed },
    { key: 'iluminacao', label: 'Iluminação', icon: Lightbulb, ok: allowed('iluminacao') },
    { key: 'som', label: 'Som', icon: SlidersVertical, ok: allowed('som') },
  ];

  const denied = (
    <EmptyState title="Sem permissão" icon={<Settings size={32} />}>
      O perfil <b>{user.name}</b> não tem acesso a esta aba. Peça a um Administrador para ajustar suas permissões.
    </EmptyState>
  );

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center gap-4 border-b border-line bg-surface px-4">
        <Logo />
        <nav className="ml-4 flex items-center gap-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                'relative flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium transition',
                tab === t.key ? 'bg-surface-3 text-fg' : 'text-muted hover:bg-surface-2 hover:text-fg',
                !t.ok && 'opacity-40',
              )}
            >
              <t.icon size={16} /> {t.label}
            </button>
          ))}
          {tab === 'midia' && (
            <div className="ml-2 flex items-center gap-1 rounded-lg border border-line p-0.5">
              {([['projecao', 'Projeção', MonitorPlay], ['fotografia', 'Fotografia', Camera]] as const).map(([k, label, Icon]) => (
                <button key={k} onClick={() => setMediaSub(k)} disabled={!allowed(k)}
                  className={cn('flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium disabled:opacity-30', mediaSub === k ? 'bg-accent text-white' : 'text-muted hover:text-fg')}>
                  <Icon size={13} /> {label}
                </button>
              ))}
            </div>
          )}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <LiveClock />
          <StatusBar />
          <NotificationBell />
          {allowed('admin') && (
            <button onClick={() => setTab('admin')} className={cn('rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-fg', tab === 'admin' && 'bg-surface-3 text-fg')} title="Configurações">
              <Settings size={18} />
            </button>
          )}
          <UserMenu />
        </div>
      </header>
      <main className="min-h-0 flex-1">
        {tab === 'escala' && (allowed('escala') ? <EscalaTab /> : denied)}
        {tab === 'midia' && mediaSub === 'projecao' && (allowed('projecao') ? <ProjecaoTab /> : denied)}
        {tab === 'midia' && mediaSub === 'fotografia' && (allowed('fotografia') ? <FotografiaTab /> : denied)}
        {tab === 'iluminacao' && (allowed('iluminacao') ? <IluminacaoTab /> : denied)}
        {tab === 'som' && (allowed('som') ? <SomTab /> : denied)}
        {tab === 'admin' && (allowed('admin') ? <ConfigTab /> : denied)}
      </main>
      <SongImportDropZone />
      <Toasts />
    </div>
  );
}
