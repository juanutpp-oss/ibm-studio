import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from './cn';

export interface MenuItem { label: string; icon?: ReactNode; danger?: boolean; disabled?: boolean; onClick: () => void }
type Open = { x: number; y: number; items: MenuItem[] } | null;

/** Menu do botão direito próprio do app (substitui o "Voltar / Atualizar / Imprimir" do navegador). */
export function useContextMenu() {
  const [m, setM] = useState<Open>(null);
  useEffect(() => {
    if (!m) return;
    const close = () => setM(null);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } };
    window.addEventListener('mousedown', close);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    window.addEventListener('wheel', close, { passive: true });
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('mousedown', close); window.removeEventListener('blur', close);
      window.removeEventListener('resize', close); window.removeEventListener('wheel', close); window.removeEventListener('keydown', key, true);
    };
  }, [m]);
  const open = (e: MouseEvent, items: MenuItem[]) => {
    e.preventDefault(); e.stopPropagation();
    const w = 220, h = items.length * 34 + 8;
    setM({ x: Math.min(e.clientX, window.innerWidth - w - 8), y: Math.min(e.clientY, window.innerHeight - h - 8), items });
  };
  const node = m && createPortal(
    <div role="menu" className="anim-enter fixed z-[1000] min-w-[200px] rounded-xl border border-line bg-surface p-1 shadow-2xl" style={{ left: m.x, top: m.y }}
      onMouseDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
      {m.items.map((it) => (
        <button key={it.label} role="menuitem" disabled={it.disabled}
          onClick={() => { setM(null); it.onClick(); }}
          className={cn('flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-surface-2 disabled:opacity-40', it.danger && 'text-danger')}>
          <span className="flex w-4 justify-center">{it.icon}</span>{it.label}
        </button>
      ))}
    </div>, document.body);
  return { open, node };
}

/** Bloqueia o menu nativo do navegador/WebView (mantém nos campos de texto, para copiar e colar). */
export function blockNativeContextMenu() {
  const h = (e: Event) => {
    const t = e.target as HTMLElement | null;
    if (t?.closest('input, textarea, [contenteditable="true"]')) return;
    if (window.getSelection()?.toString()) return;
    e.preventDefault();
  };
  window.addEventListener('contextmenu', h);
  return () => window.removeEventListener('contextmenu', h);
}
