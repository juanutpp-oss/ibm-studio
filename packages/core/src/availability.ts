import type { AvailabilityStatus, EventAvailability, ID, User } from './types';

export interface ClassifiedVolunteer {
  user: User;
  status: AvailabilityStatus;
  updated_at?: string;
  source?: EventAvailability['source'];
}

export interface AvailabilityGroups {
  available: ClassifiedVolunteer[];
  uncertain: ClassifiedVolunteer[];
  unavailable: ClassifiedVolunteer[];
}

/**
 * Classifica os voluntários de um evento conforme a enquete:
 *  - "Vou estar"   -> available (topo, verde)
 *  - sem resposta  -> uncertain (badge "(Incerto)")
 *  - "Não posso ir"-> unavailable (seção "Indisponíveis", opacidade reduzida)
 */
export function classifyVolunteers(
  users: User[],
  availabilities: EventAvailability[],
  eventId: ID,
  filter?: (u: User) => boolean,
): AvailabilityGroups {
  const byUser = new Map<ID, EventAvailability>();
  for (const a of availabilities) if (a.event_id === eventId) byUser.set(a.user_id, a);

  const groups: AvailabilityGroups = { available: [], uncertain: [], unavailable: [] };
  for (const user of users) {
    if (filter && !filter(user)) continue;
    const a = byUser.get(user.id);
    const status: AvailabilityStatus = a?.status ?? 'uncertain';
    groups[status].push({ user, status, updated_at: a?.updated_at, source: a?.source });
  }
  const byName = (x: ClassifiedVolunteer, y: ClassifiedVolunteer) => x.user.name.localeCompare(y.user.name, 'pt-BR');
  groups.available.sort(byName);
  groups.uncertain.sort(byName);
  groups.unavailable.sort(byName);
  return groups;
}

export function availabilityOf(availabilities: EventAvailability[], eventId: ID, userId: ID): AvailabilityStatus {
  return availabilities.find((a) => a.event_id === eventId && a.user_id === userId)?.status ?? 'uncertain';
}

export function availabilitySummary(groups: AvailabilityGroups) {
  return {
    available: groups.available.length,
    uncertain: groups.uncertain.length,
    unavailable: groups.unavailable.length,
    total: groups.available.length + groups.uncertain.length + groups.unavailable.length,
  };
}
