import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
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
      {items.map((n) => (
        <div key={n.id} className="pointer-events-auto flex gap-3 rounded-xl border border-line bg-surface-2 p-3 shadow-2xl">
          <BellRing size={16} className="mt-0.5 shrink-0 text-accent" />
          <div>
            <div className="text-sm font-semibold">{n.title}</div>
            <div className="text-xs text-muted">{n.body}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
