import { useEffect, useState } from 'react';
import { MessagesSquare, Phone, X } from 'lucide-react';
import { currentUser, startChat, unreadCount, useAuth, useChat, useStudio, useVoice, watchVoice } from '@ibm/data';
import { TeamChat, cn } from '@ibm/ui';

/** Botão do chat da equipe no topo + painel lateral. A chamada de voz continua com o painel fechado. */
export function ChatButton() {
  const [open, setOpen] = useState(false);
  const me = useStudio(currentUser);
  const status = useAuth((a) => a.status);
  const unread = useChat((c) => unreadCount(c, me.id));
  const inCall = useVoice((v) => v.joined);
  const callers = useVoice((v) => v.peers.length);
  // Começa a ouvir o chat e a chamada logo ao entrar (contador de não lidas e "x na chamada").
  useEffect(() => { void startChat(); void watchVoice(); }, [status, me.id]);
  useEffect(() => {
    // Captura: roda antes dos atalhos do telão e marca a tecla como usada (o Esc só fecha o chat).
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && open && !document.querySelector('[role="dialog"]')) { e.preventDefault(); setOpen(false); } };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [open]);
  return (
    <>
      <button onClick={() => setOpen((o) => !o)} title="Chat da equipe" aria-label={`Chat da equipe${unread ? `, ${unread} novas` : ''}`} aria-expanded={open}
        className={cn('pressable relative rounded-lg p-2 hover:bg-surface-2', open ? 'text-fg' : 'text-muted hover:text-fg')}>
        <MessagesSquare size={18} />
        {unread > 0 && <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger-solid px-1 text-[10px] font-bold text-white">{unread > 9 ? '9+' : unread}</span>}
        {(inCall || callers > 0) && <span className={cn('absolute -bottom-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full', inCall ? 'bg-ok-solid' : 'bg-surface-3')}><Phone size={8} className="text-white" /></span>}
      </button>
      {open && (
        <aside data-overlay className="anim-enter fixed top-14 right-0 bottom-7 z-40 flex w-[420px] max-w-[100vw] flex-col border-l border-line bg-surface shadow-2xl" aria-label="Chat da equipe">
          <div className="flex items-center justify-between border-b border-line px-3 py-2">
            <span className="flex items-center gap-2 text-sm font-bold"><MessagesSquare size={16} /> Chat da equipe</span>
            <button className="rounded p-1 text-muted hover:bg-surface-2 hover:text-fg" onClick={() => setOpen(false)} aria-label="Fechar chat"><X size={16} /></button>
          </div>
          <TeamChat className="min-h-0 flex-1" />
        </aside>
      )}
    </>
  );
}
