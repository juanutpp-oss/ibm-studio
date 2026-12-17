import type { ID, User } from '@ibm/core';
import type { StudioData } from './store';

/** Usado enquanto o cadastro ainda não carregou (nunca tem permissão de escrita). */
export const GUEST_USER: User = { id: '', name: 'Convidado', email: '', whatsapp_phone: '', role: 'volunteer', ministry_ids: [], position_ids: [], created_at: '' };
export const currentUser = (s: StudioData): User =>
  s.users.find((u) => u.id === s.currentUserId) ?? (s.mode === 'cloud' ? GUEST_USER : s.users[0] ?? GUEST_USER);
export const eventById = (s: StudioData, id: ID | null | undefined) => s.events.find((e) => e.id === id);
export const itemsOfEvent = (s: StudioData, id: ID | null | undefined) =>
  s.serviceItems.filter((i) => i.event_id === id).sort((a, b) => a.order_index - b.order_index);
export const schedulesOfEvent = (s: StudioData, id: ID | null | undefined) => s.schedules.filter((x) => x.event_id === id);
export const positionName = (s: StudioData, id: ID) => s.positions.find((p) => p.id === id)?.name ?? id;
export const userName = (s: StudioData, id: ID) => s.users.find((u) => u.id === id)?.name ?? '—';
export const upcomingEvents = (s: StudioData, fromISO = new Date().toISOString().slice(0, 10)) =>
  [...s.events].filter((e) => e.date_time.slice(0, 10) >= fromISO && e.status !== 'cancelled').sort((a, b) => a.date_time.localeCompare(b.date_time));
