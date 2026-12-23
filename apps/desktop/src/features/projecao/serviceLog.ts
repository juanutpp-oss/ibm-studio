// O que foi projetado neste computador: a lista solta (desde o último culto encerrado) e, de cada culto
// encerrado, o que passou no telão. Fica guardado neste PC (localStorage) — o roteiro em si vem da nuvem.
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { HistoryEntry } from './Presenter';

export interface ServiceLog { startedAt: number | null; endedAt: number; played: HistoryEntry[] }
interface LogState {
  played: HistoryEntry[];
  byEvent: Record<string, ServiceLog>;
  setPlayed: (fn: HistoryEntry[] | ((p: HistoryEntry[]) => HistoryEntry[])) => void;
  forget: (eventId: string) => void;
}

export const useServiceLog = create<LogState>()(persist((set) => ({
  played: [],
  byEvent: {},
  setPlayed: (fn) => set((s) => ({ played: typeof fn === 'function' ? fn(s.played) : fn })),
  forget: (eventId) => set((s) => { const byEvent = { ...s.byEvent }; delete byEvent[eventId]; return { byEvent }; }),
}), { name: 'ibm.serviceLog', version: 1 }));

/** Culto encerrado: o que foi projetado desde o início dele vai para a pasta do culto. */
export function logServiceEnd(eventId: string, startedAt: number | null): void {
  const st = useServiceLog.getState();
  const since = startedAt ?? 0;
  const mine = st.played.filter((h) => h.at >= since);
  const byEvent = { ...st.byEvent, [eventId]: { startedAt, endedAt: Date.now(), played: [...(st.byEvent[eventId]?.played ?? []), ...mine] } };
  // guarda só os 40 cultos mais recentes
  const keep = Object.entries(byEvent).sort((a, b) => b[1].endedAt - a[1].endedAt).slice(0, 40);
  useServiceLog.setState({ played: st.played.filter((h) => h.at < since), byEvent: Object.fromEntries(keep) });
}
