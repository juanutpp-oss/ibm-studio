import type { ID } from '@ibm/core';
import type { StudioData } from './store';

export const currentUser = (s: StudioData) => s.users.find((u) => u.id === s.currentUserId) ?? s.users[0];
export const eventById = (s: StudioData, id: ID | null | undefined) => s.events.find((e) => e.id === id);
export const itemsOfEvent = (s: StudioData, id: ID | null | undefined) =>
  s.serviceItems.filter((i) => i.event_id === id).sort((a, b) => a.order_index - b.order_index);
export const schedulesOfEvent = (s: StudioData, id: ID | null | undefined) => s.schedules.filter((x) => x.event_id === id);
export const positionName = (s: StudioData, id: ID) => s.positions.find((p) => p.id === id)?.name ?? id;
export const userName = (s: StudioData, id: ID) => s.users.find((u) => u.id === id)?.name ?? '—';
export const upcomingEvents = (s: StudioData, fromISO = new Date().toISOString().slice(0, 10)) =>
  [...s.events].filter((e) => e.date_time.slice(0, 10) >= fromISO && e.status !== 'cancelled').sort((a, b) => a.date_time.localeCompare(b.date_time));
