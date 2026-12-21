// Relatórios do Painel do Pastor e histórico de músicas (funções puras, sem rede).
import type { ChurchEvent, EventAvailability, EventSchedule, ID, Position, ServiceItem, Song, User } from './types';

export interface Period { from?: string; to?: string }

const inPeriod = (date: string, p: Period) => (!p.from || date >= p.from) && (!p.to || date <= p.to);
const realEvents = (events: ChurchEvent[]) => events.filter((e) => e.status !== 'cancelled');

/** Período "últimos N dias" até `now` (datas ISO locais, comparáveis como texto). */
export function lastDays(days: number | null, now = new Date()): Period {
  const pad = (n: number) => String(n).padStart(2, '0');
  const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (days === null) return { to: iso(now) };
  return { from: iso(new Date(now.getTime() - days * 86400000)), to: iso(now) };
}

export interface SongStat { song_id: ID; title: string; artist: string; count: number; last: string | null; events: { id: ID; title: string; date: string }[] }

/** Quantas vezes cada música foi tocada no período (pelos roteiros dos cultos). Ordenado do mais tocado. */
export function songReport(events: ChurchEvent[], items: ServiceItem[], songs: Song[], period: Period): SongStat[] {
  const ev = new Map(realEvents(events).filter((e) => inPeriod(e.date_time, period)).map((e) => [e.id, e]));
  const by = new Map<ID, SongStat>();
  for (const it of items) {
    if (it.type !== 'song' || !it.song_id) continue;
    const e = ev.get(it.event_id);
    if (!e) continue;
    const song = songs.find((s) => s.id === it.song_id);
    const st = by.get(it.song_id) ?? { song_id: it.song_id, title: song?.title ?? it.title, artist: song?.artist ?? '', count: 0, last: null, events: [] };
    if (!st.events.some((x) => x.id === e.id)) {
      st.count++;
      st.events.push({ id: e.id, title: e.title, date: e.date_time });
      if (!st.last || e.date_time > st.last) st.last = e.date_time;
    }
    by.set(it.song_id, st);
  }
  return [...by.values()].sort((a, b) => b.count - a.count || (b.last ?? '').localeCompare(a.last ?? '') || a.title.localeCompare(b.title));
}

/** Histórico de uma música: última vez tocada (antes de `now`) e quantas vezes no período. */
export function songHistory(songId: ID, events: ChurchEvent[], items: ServiceItem[], now = new Date(), days = 90): { last: string | null; count: number; next: string | null } {
  const p = lastDays(days, now);
  const nowIso = p.to!;
  const evIds = new Set(items.filter((i) => i.song_id === songId).map((i) => i.event_id));
  const evs = realEvents(events).filter((e) => evIds.has(e.id));
  const past = evs.filter((e) => e.date_time <= nowIso).map((e) => e.date_time).sort();
  const future = evs.filter((e) => e.date_time > nowIso).map((e) => e.date_time).sort();
  return { last: past.at(-1) ?? null, count: past.filter((d) => inPeriod(d, p)).length, next: future[0] ?? null };
}

export interface PersonStat { user_id: ID; name: string; scheduled: number; confirmed: number; declined: number; pending: number; unavailable: number }

/** Participação por pessoa no período: escalas, confirmações, recusas e indisponibilidades. */
export function participationReport(events: ChurchEvent[], schedules: EventSchedule[], availabilities: EventAvailability[], users: User[], period: Period): PersonStat[] {
  const ev = new Set(realEvents(events).filter((e) => inPeriod(e.date_time, period)).map((e) => e.id));
  const out = new Map<ID, PersonStat>();
  const get = (id: ID) => {
    let st = out.get(id);
    if (!st) { st = { user_id: id, name: users.find((u) => u.id === id)?.name ?? '—', scheduled: 0, confirmed: 0, declined: 0, pending: 0, unavailable: 0 }; out.set(id, st); }
    return st;
  };
  for (const s of schedules) {
    if (!ev.has(s.event_id)) continue;
    const st = get(s.user_id);
    st.scheduled++;
    st[s.status === 'confirmed' ? 'confirmed' : s.status === 'declined' ? 'declined' : 'pending']++;
  }
  for (const a of availabilities) if (ev.has(a.event_id) && a.status === 'unavailable') get(a.user_id).unavailable++;
  return [...out.values()].sort((a, b) => b.scheduled - a.scheduled || a.name.localeCompare(b.name));
}

export interface EventPanorama {
  event: ChurchEvent;
  required: number;
  filled: number;
  missing: Position[];
  confirmed: number;
  pending: number;
  declined: number;
  unavailable: number;
}

/** Panorama dos próximos cultos: funções preenchidas, faltando e respostas. */
export function schedulePanorama(events: ChurchEvent[], schedules: EventSchedule[], availabilities: EventAvailability[], positions: Position[], from: string, limit = 8): EventPanorama[] {
  return realEvents(events)
    .filter((e) => e.date_time >= from)
    .sort((a, b) => a.date_time.localeCompare(b.date_time))
    .slice(0, limit)
    .map((event) => {
      const sch = schedules.filter((s) => s.event_id === event.id);
      const live = sch.filter((s) => s.status !== 'declined');
      const missing = event.required_position_ids.filter((p) => !live.some((s) => s.position_id === p)).map((p) => positions.find((x) => x.id === p)).filter((x): x is Position => !!x);
      return {
        event,
        required: event.required_position_ids.length,
        filled: event.required_position_ids.length - missing.length,
        missing,
        confirmed: sch.filter((s) => s.status === 'confirmed').length,
        pending: sch.filter((s) => s.status === 'pending').length,
        declined: sch.filter((s) => s.status === 'declined').length,
        unavailable: availabilities.filter((a) => a.event_id === event.id && a.status === 'unavailable').length,
      };
    });
}
