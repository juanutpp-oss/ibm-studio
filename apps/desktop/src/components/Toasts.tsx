import { useEffect, useState } from 'react';
import { BellRing, CheckCircle2, XCircle } from 'lucide-react';
import { onNotification } from '@ibm/data';
import type { AppNotification } from '@ibm/core';

export function Toasts() {
  const [items, setItems] = useState<AppNotification[]>([]);
  useEffect(() => onNotification((n) => {
    setItems((x) => [...x, n].slice(-4));
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== n.id)), 4500);
  }), []);
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-96 flex-col gap-2">
      {items.map((n) => {
        const Icon = /confirm/i.test(n.title) ? CheckCircle2 : /recus/i.test(n.title) ? XCircle : BellRing;
        const c = Icon === CheckCircle2 ? 'var(--ok)' : Icon === XCircle ? 'var(--danger)' : 'var(--accent)';
        return (
        <div key={n.id} className="anim-enter-x pointer-events-auto flex gap-3 rounded-xl border border-line bg-surface-2 p-3 shadow-[0_12px_32px_-8px_rgba(0,0,0,.5)]" style={{ '--from-x': '24px' } as React.CSSProperties}>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ background: `color-mix(in oklab, ${c} 16%, transparent)`, color: c }}><Icon size={16} /></span>
          <div>
            <div className="text-sm font-semibold">{n.title}</div>
            <div className="text-xs text-muted">{n.body}</div>
          </div>
        </div>
        );
      })}
    </div>
  );
}
