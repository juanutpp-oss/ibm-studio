import { useEffect, useState } from 'react';
import { ChevronRight, Radio } from 'lucide-react';
import { formatDuration } from '@ibm/core';
import { itemsOfEvent, useStudio } from '@ibm/data';
import { logServiceEnd } from '../features/projecao/serviceLog';

/** Hora atual, atualizada a cada `intervalMs`. Com 0, não fica atualizando (evita redesenhar a tela à toa). */
export function useNow(intervalMs = 500): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!intervalMs) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

/** Estado ao vivo da liturgia (compartilhado entre projeção, luz, som e retorno de palco). */
export function useLiturgyLive() {
  const s = useStudio((x) => x);
  // Só conta o tempo com um culto ao vivo; parado, a aba não é redesenhada 2× por segundo.
  const now = useNow(s.live.eventId && s.live.itemStartedAt ? 500 : 0);
  const items = itemsOfEvent(s, s.live.eventId);
  const item = items[s.live.itemIndex];
  const elapsed = s.live.itemStartedAt ? (now - s.live.itemStartedAt) / 1000 : 0;
  const remaining = item ? item.duration_sec - elapsed : 0;
  const next = items[s.live.itemIndex + 1];
  const go = (index: number) => s.setLive({ itemIndex: Math.max(0, Math.min(items.length - 1, index)), itemStartedAt: Date.now() });
  const start = (eventId: string) => s.setLive({ eventId, itemIndex: 0, itemStartedAt: Date.now(), serviceStartedAt: Date.now() });
  const stop = () => {
    const ended = s.live.eventId;
    if (ended) {
      // Encerrou: o culto vai para o Histórico (status "realizado", em todos os aparelhos) e sai da lista.
      logServiceEnd(ended, s.live.serviceStartedAt);
      s.updateEvent(ended, { status: 'done' });
      if (s.activeEventId === ended) s.setActiveEvent(null);
    }
    s.setLive({ eventId: null, itemStartedAt: null, serviceStartedAt: null, itemIndex: 0 });
  };
  return { live: s.live, items, item, next, elapsed, remaining, go, start, stop, isLive: !!s.live.eventId && !!item };
}

export function LiveClock() {
  const now = useNow(1000);
  const { isLive, item, remaining, go, live } = useLiturgyLive();
  return (
    <div className="flex items-center gap-2">
      {isLive && (
        <div className="flex items-center gap-2 rounded-lg border border-ok/40 bg-ok/10 py-1 pr-1 pl-2.5 text-xs">
          <Radio size={13} className="animate-pulse text-ok" />
          <span className="max-w-40 truncate font-medium">{item!.title}</span>
          <span className={remaining < 0 ? 'font-bold text-danger tabular-nums' : 'text-muted tabular-nums'}>{formatDuration(remaining)}</span>
          <button className="rounded p-0.5 hover:bg-surface-3" onClick={() => go(live.itemIndex + 1)} title="Próximo bloco"><ChevronRight size={14} /></button>
        </div>
      )}
      <span className="text-sm font-semibold tabular-nums">{new Date(now).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
    </div>
  );
}
