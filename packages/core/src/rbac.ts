import type { ID, Position, Role, User } from './types';

/**
 * Acesso "afunilado" por área (v0.13):
 *  - Pastor e Administrador geral têm acesso total (os únicos "supremos").
 *  - Todo o resto vê só as áreas das funções que marcou: Louvor, Mídia (Projeção / Transmissão / Fotografia — por função),
 *    Sonoplastia (Som) e Iluminação.
 *  - Líder é por área (`leader_of`): monta a escala só das funções da área dele e aprova a entrada de quem é da área.
 *  - A escala (cultos e quem está escalado) todos os membros ativos podem VER.
 */
export type TabKey = 'escala' | 'projecao' | 'transmissao' | 'fotografia' | 'iluminacao' | 'som' | 'admin';
export type Access = 'none' | 'read' | 'write';

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrador Geral',
  pastor: 'Pastor',
  leader: 'Líder de Louvor',
  media: 'Operador de Mídia',
  lighting: 'Operador de Iluminação',
  audio: 'Operador de Som',
  volunteer: 'Membro',
};

export const MIN_LOUVOR = 'min_louvor';
export const MIN_MIDIA = 'min_midia';
export const MIN_SOM = 'min_som';
export const MIN_LUZ = 'min_luz';
export const MIN_INFANTIL = 'min_infantil';

/** Nome das áreas como a igreja chama. */
export const AREA_LABELS: Record<string, string> = {
  [MIN_LOUVOR]: 'Louvor', [MIN_MIDIA]: 'Mídia', [MIN_SOM]: 'Sonoplastia', [MIN_LUZ]: 'Iluminação', [MIN_INFANTIL]: 'Infantil',
};

/**
 * Setores da escala: cada líder monta só a escala do seu setor.
 * Mídia = Projeção, Transmissão, Fotografia e Iluminação (o líder da Mídia escala também a Iluminação).
 */
export const SECTORS: { id: string; label: string; ministries: ID[] }[] = [
  { id: 'louvor', label: 'Música', ministries: [MIN_LOUVOR] },
  { id: 'midia', label: 'Mídia', ministries: [MIN_MIDIA, MIN_LUZ] },
  { id: 'som', label: 'Som', ministries: [MIN_SOM] },
  { id: 'infantil', label: 'Ministério Infantil', ministries: [MIN_INFANTIL] },
];
/** Funções agrupadas por setor (na ordem acima; funções de ministérios novos ficam em "Outras"). */
export function positionsBySector(positions: Position[]): { id: string; label: string; positions: Position[] }[] {
  const known = new Set(SECTORS.flatMap((x) => x.ministries));
  const out = SECTORS.map((x) => ({ id: x.id, label: x.label, positions: positions.filter((p) => x.ministries.includes(p.ministry_id)) }));
  const other = positions.filter((p) => !known.has(p.ministry_id));
  if (other.length) out.push({ id: 'outras', label: 'Outras', positions: other });
  return out.filter((x) => x.positions.length);
}

/** Na Mídia cada função abre só o seu módulo. */
const MEDIA_POSITION_TAB: Record<string, TabKey> = { pos_projecao: 'projecao', pos_transmissao: 'transmissao', pos_foto: 'fotografia' };
const MEDIA_TABS: TabKey[] = ['projecao', 'transmissao', 'fotografia'];

/** Papéis antigos (até a v0.12) continuam valendo como antes. */
const LEGACY: Partial<Record<Role, { tabs: TabKey[]; leads: ID[] }>> = {
  leader: { tabs: [], leads: [MIN_LOUVOR] },
  media: { tabs: MEDIA_TABS, leads: [] },
  lighting: { tabs: ['iluminacao'], leads: [] },
  audio: { tabs: ['som'], leads: [] },
};

export function isSupreme(user: Pick<User, 'role'>): boolean {
  return user.role === 'admin' || user.role === 'pastor';
}

export interface AccessProfile {
  supreme: boolean;
  /** Áreas (ministérios) da pessoa: das funções + das que lidera. */
  areas: ID[];
  /** Áreas que a pessoa lidera. */
  leads: ID[];
  tabs: Record<TabKey, Access>;
}

const NONE: Record<TabKey, Access> = { escala: 'none', projecao: 'none', transmissao: 'none', fotografia: 'none', iluminacao: 'none', som: 'none', admin: 'none' };

export function computeAccess(user: User, positions: Position[]): AccessProfile {
  if (isSupreme(user)) {
    const all = Object.fromEntries(Object.keys(NONE).map((k) => [k, 'write'])) as Record<TabKey, Access>;
    const every = [MIN_LOUVOR, MIN_MIDIA, MIN_SOM, MIN_LUZ, MIN_INFANTIL];
    return { supreme: true, areas: every, leads: every, tabs: all };
  }
  if ((user.status ?? 'active') !== 'active') return { supreme: false, areas: [], leads: [], tabs: { ...NONE } };
  const tabs = { ...NONE };
  const legacy = LEGACY[user.role];
  const leads0 = [...(user.leader_of ?? []), ...(legacy?.leads ?? [])];
  // Líder da Mídia cuida também da Iluminação (mesmo setor). Espelha my_leads no SQL 0015.
  const leads = [...new Set([...leads0, ...(leads0.includes(MIN_MIDIA) ? [MIN_LUZ] : [])])];
  const ministryOf = new Map(positions.map((p) => [p.id, p.ministry_id]));
  const areas = new Set<ID>(leads);
  const give = (t: TabKey, a: Access) => { if (tabs[t] !== 'write') tabs[t] = a; };

  for (const pid of user.position_ids) {
    const min = ministryOf.get(pid);
    if (min) areas.add(min);
    const mediaTab = MEDIA_POSITION_TAB[pid];
    if (mediaTab) give(mediaTab, 'write');
    if (min === MIN_SOM) give('som', 'write');
    if (min === MIN_LUZ) give('iluminacao', 'write');
  }
  for (const t of legacy?.tabs ?? []) give(t, 'write');
  for (const min of leads) {
    if (min === MIN_MIDIA) MEDIA_TABS.forEach((t) => give(t, 'write'));
    if (min === MIN_SOM) give('som', 'write');
    if (min === MIN_LUZ) give('iluminacao', 'write');
  }
  give('escala', leads.length ? 'write' : 'read');
  if (leads.length) give('admin', 'read'); // líder: só a parte "Equipe" (aprovar quem é da área dele)
  return { supreme: false, areas: [...areas], leads, tabs };
}

export function canRead(a: AccessProfile, tab: TabKey): boolean { return a.tabs[tab] !== 'none'; }
export function canWrite(a: AccessProfile, tab: TabKey): boolean { return a.tabs[tab] === 'write'; }

/** Pode escalar alguém nesta função? (líder só nas funções da área dele) */
export function canAssignPosition(a: AccessProfile, positionId: ID, positions: Position[]): boolean {
  if (a.supreme) return true;
  const min = positions.find((p) => p.id === positionId)?.ministry_id;
  return !!min && a.leads.includes(min);
}

/** Pode editar o repertório (músicas, versões, cifras)? */
/** Aba Estudos (faixas separadas, tom, velocidade): só músicos (área Música) e Pastor/Admin. */
export function canStudy(a: AccessProfile): boolean { return a.supreme || a.areas.includes(MIN_LOUVOR); }

export function canEditSongs(a: AccessProfile): boolean { return a.supreme || a.leads.includes(MIN_LOUVOR); }

/** Pode corrigir a LETRA (slides) de uma música: quem edita o repertório ou quem opera a Projeção. */
export function canEditSlides(a: AccessProfile): boolean { return canEditSongs(a) || a.tabs.projecao === 'write'; }

/** Pode aprovar / recusar a entrada desta pessoa? Pastor e Admin: qualquer um. Líder: só quem é da área dele. */
export function canApprove(a: AccessProfile, target: User, positions: Position[]): boolean {
  if (a.supreme) return true;
  if (!a.leads.length) return false;
  const ministryOf = new Map(positions.map((p) => [p.id, p.ministry_id]));
  const targetAreas = new Set([...target.position_ids.map((p) => ministryOf.get(p)), ...(target.requested_leader_of ?? [])]);
  return a.leads.some((m) => targetAreas.has(m));
}

/** Só Pastor e Admin: definir/remover líderes, mudar papel, remover pessoas, escalar todos os departamentos. */
export function canManagePeople(a: AccessProfile): boolean { return a.supreme; }

/** Texto curto do acesso da pessoa (ex.: "Pastor", "Líder · Louvor", "Louvor · Sonoplastia"). */
export function accessLabel(user: Pick<User, 'role' | 'status'>, a: AccessProfile): string {
  if (a.supreme) return ROLE_LABELS[user.role];
  if (user.status === 'pending') return 'Aguardando aprovação';
  if (a.leads.length) return `Líder · ${a.leads.map((m) => AREA_LABELS[m] ?? m).join(', ')}`;
  return a.areas.map((m) => AREA_LABELS[m] ?? m).join(' · ') || 'Membro';
}

/** Pode excluir um culto inteiro (com escala e roteiro): Pastor/Admin ou líder do Louvor — espelha a RLS events_delete (0012). */
export function canDeleteEvent(a: AccessProfile): boolean {
  return a.supreme || a.leads.includes('min_louvor');
}

/** Pode publicar o andamento do culto (liturgia ao vivo) para quem acompanha de fora — espelha a RLS live_status (0013). */
export function canPublishLive(a: AccessProfile): boolean {
  return a.supreme || a.tabs.projecao === 'write' || a.tabs.transmissao === 'write' || a.leads.includes(MIN_LOUVOR);
}

/** Pode ligar o vídeo interno (câmera do culto para o Infantil): equipe de Transmissão. */
export function canBroadcastInternal(a: AccessProfile): boolean { return a.supreme || a.tabs.transmissao === 'write'; }

/** Pode colocar música direto no roteiro do culto (Pastor/Admin ou qualquer líder — espelha a RLS items_write). */
export function canAddToService(a: AccessProfile): boolean {
  return a.supreme || a.leads.length > 0;
}

/** Funções do Louvor que são de voz (não tocam instrumento). */
export const VOCAL_POSITIONS = ['pos_vocal', 'pos_ministro'];
/** A pessoa toca algum instrumento no Louvor? (decide se a música abre na cifra ou na letra, e se recebe recados da banda) */
export function playsInstrument(positionIds: ID[], positions: { id: ID; ministry_id: ID }[]): boolean {
  return positionIds.some((p) => !VOCAL_POSITIONS.includes(p) && positions.find((x) => x.id === p)?.ministry_id === MIN_LOUVOR);
}
