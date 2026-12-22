import { useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { useStudio } from '@ibm/data';
import { Button, cn } from '@ibm/ui';

export function NotificationBell() {
  const notifications = useStudio((s) => s.notifications);
  const markAllRead = useStudio((s) => s.markAllRead);
  const removeNotification = useStudio((s) => s.removeNotification);
  const clearNotifications = useStudio((s) => s.clearNotifications);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); setOpen(false); } };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [open]);
  const unread = notifications.filter((n) => !n.read).length;
  return (
    <div className="relative">
      <button className="relative rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-fg" onClick={() => setOpen((o) => !o)} aria-label="Notificações">
        <Bell size={18} />
        {unread > 0 && <span className="absolute top-1 right-1 min-w-4 rounded-full bg-danger px-1 text-[10px] font-bold text-white">{unread}</span>}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div data-overlay className="absolute right-0 z-50 mt-2 w-96 rounded-xl border border-line bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
              <span className="text-sm font-semibold">Notificações</span>
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={markAllRead}>Marcar como lidas</Button>
                {notifications.length > 0 && <Button size="sm" variant="ghost" onClick={() => { if (confirm('Apagar todas as notificações?')) clearNotifications(); }}>Apagar todas</Button>}
              </div>
            </div>
            <div className="max-h-96 overflow-y-auto">
              {notifications.slice(0, 40).map((n) => (
                <div key={n.id} className={cn('group relative border-b border-line/60 px-4 py-2.5 pr-9', !n.read && 'bg-accent/5')}>
                  <button className="absolute top-2 right-2 rounded p-1 text-muted opacity-0 group-hover:opacity-100 hover:text-danger focus:opacity-100" aria-label={`Apagar notificação ${n.title}`} onClick={() => removeNotification(n.id)}><X size={13} /></button>
                  <div className="flex items-center gap-2 text-xs font-semibold">{!n.read && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}{n.title}</div>
                  <div className="text-xs text-muted">{n.body}</div>
                  <div className="mt-0.5 text-[10px] text-muted">{new Date(n.created_at).toLocaleString('pt-BR')}</div>
                </div>
              ))}
              {notifications.length === 0 && <p className="p-6 text-center text-sm text-muted">Nada por aqui.</p>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
