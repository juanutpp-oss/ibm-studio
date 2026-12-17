import type { ChurchEvent, EventSchedule, ID } from './types';
import { parseLocal } from './util';

export interface ScheduleConflict {
  kind: 'same_event_multiple_positions' | 'overlapping_event';
  user_id: ID;
  event_id: ID;
  other_event_id?: ID;
  position_ids: ID[];
  message: string;
}

function range(e: ChurchEvent): [number, number] {
  const start = parseLocal(e.date_time).getTime();
  return [start, start + (e.duration_min || 120) * 60_000];
}

export function eventsOverlap(a: ChurchEvent, b: ChurchEvent): boolean {
  const [as, ae] = range(a);
  const [bs, be] = range(b);
  return as < be && bs < ae;
}

/** Detecta conflitos para todas as escalas de um evento. */
export function detectConflicts(
  eventId: ID,
  schedules: EventSchedule[],
  events: ChurchEvent[],
  positionName: (id: ID) => string = (id) => id,
): ScheduleConflict[] {
  const event = events.find((e) => e.id === eventId);
  if (!event) return [];
  const conflicts: ScheduleConflict[] = [];
  const mine = schedules.filter((s) => s.event_id === eventId && s.status !== 'declined');

  const byUser = new Map<ID, EventSchedule[]>();
  for (const s of mine) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);

  for (const [userId, list] of byUser) {
    if (list.length > 1) {
      conflicts.push({
        kind: 'same_event_multiple_positions',
        user_id: userId,
        event_id: eventId,
        position_ids: list.map((s) => s.position_id),
        message: `Escalado(a) em ${list.length} funções no mesmo culto: ${list.map((s) => positionName(s.position_id)).join(', ')}`,
      });
    }
    for (const other of events) {
      if (other.id === eventId || other.status === 'cancelled' || !eventsOverlap(event, other)) continue;
      const otherSched = schedules.filter((s) => s.event_id === other.id && s.user_id === userId && s.status !== 'declined');
      if (otherSched.length) {
        conflicts.push({
          kind: 'overlapping_event',
          user_id: userId,
          event_id: eventId,
          other_event_id: other.id,
          position_ids: otherSched.map((s) => s.position_id),
          message: `Também escalado(a) em "${other.title}" no mesmo horário`,
        });
      }
    }
  }
  return conflicts;
}

/** Verifica se escalar userId em positionId geraria conflito (antes de confirmar). */
export function wouldConflict(
  eventId: ID,
  userId: ID,
  positionId: ID,
  schedules: EventSchedule[],
  events: ChurchEvent[],
  positionName?: (id: ID) => string,
): ScheduleConflict[] {
  const hypothetical: EventSchedule = { id: '__new', event_id: eventId, user_id: userId, position_id: positionId, status: 'pending' };
  return detectConflicts(eventId, [...schedules, hypothetical], events, positionName).filter((c) => c.user_id === userId);
}
