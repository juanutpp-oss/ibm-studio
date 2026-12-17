import type { Role } from './types';

export type TabKey = 'escala' | 'projecao' | 'fotografia' | 'iluminacao' | 'som' | 'admin';
export type Access = 'none' | 'read' | 'write';

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrador Geral',
  leader: 'Líder de Louvor / Escala',
  media: 'Operador de Mídia',
  lighting: 'Operador de Iluminação',
  audio: 'Operador de Som',
  volunteer: 'Voluntário / Músico',
};

const MATRIX: Record<Role, Record<TabKey, Access>> = {
  admin: { escala: 'write', projecao: 'write', fotografia: 'write', iluminacao: 'write', som: 'write', admin: 'write' },
  leader: { escala: 'write', projecao: 'read', fotografia: 'none', iluminacao: 'none', som: 'none', admin: 'none' },
  media: { escala: 'read', projecao: 'write', fotografia: 'write', iluminacao: 'none', som: 'none', admin: 'none' },
  lighting: { escala: 'read', projecao: 'none', fotografia: 'none', iluminacao: 'write', som: 'none', admin: 'none' },
  audio: { escala: 'read', projecao: 'none', fotografia: 'none', iluminacao: 'none', som: 'write', admin: 'none' },
  volunteer: { escala: 'read', projecao: 'none', fotografia: 'none', iluminacao: 'none', som: 'none', admin: 'none' },
};

export function access(role: Role, tab: TabKey): Access {
  return MATRIX[role][tab];
}
export function canRead(role: Role, tab: TabKey): boolean {
  return access(role, tab) !== 'none';
}
export function canWrite(role: Role, tab: TabKey): boolean {
  return access(role, tab) === 'write';
}
