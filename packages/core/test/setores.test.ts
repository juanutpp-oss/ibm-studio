import { describe, expect, it } from 'vitest';
import { SEED_POSITIONS, canAssignPosition, computeAccess, positionsBySector, type User } from '../src';

const user = (leader_of: string[]): User => ({ id: 'u', name: 'L', role: 'volunteer', whatsapp_phone: '', ministry_ids: [], position_ids: [], leader_of, status: 'active' } as User);

describe('escala por setor', () => {
  it('líder da Mídia escala Projeção, Transmissão e Iluminação, mas não músicos nem som', () => {
    const a = computeAccess(user(['min_midia']), SEED_POSITIONS);
    for (const p of ['pos_projecao', 'pos_transmissao', 'pos_luz']) expect(canAssignPosition(a, p, SEED_POSITIONS)).toBe(true);
    for (const p of ['pos_violao', 'pos_som', 'pos_inf_professor']) expect(canAssignPosition(a, p, SEED_POSITIONS)).toBe(false);
  });
  it('líder do Infantil só vê Professor(a) e Auxiliar', () => {
    const a = computeAccess(user(['min_infantil']), SEED_POSITIONS);
    expect(SEED_POSITIONS.filter((p) => canAssignPosition(a, p.id, SEED_POSITIONS)).map((p) => p.name)).toEqual(['Professor(a)', 'Auxiliar']);
  });
  it('agrupa: Música, Mídia (com Iluminação), Som, Infantil', () => {
    const g = positionsBySector(SEED_POSITIONS);
    expect(g.map((x) => x.label)).toEqual(['Música', 'Mídia', 'Som', 'Ministério Infantil']);
    expect(g[1].positions.map((p) => p.id)).toContain('pos_luz');
  });
});

describe('aba Estudos', () => {
  it('só músicos (área Música) e Pastor/Admin', async () => {
    const { canStudy } = await import('../src');
    const musico = { ...user([]), position_ids: ['pos_violao'] } as User;
    const midia = { ...user([]), position_ids: ['pos_projecao'] } as User;
    expect(canStudy(computeAccess(musico, SEED_POSITIONS))).toBe(true);
    expect(canStudy(computeAccess(midia, SEED_POSITIONS))).toBe(false);
    expect(canStudy(computeAccess({ ...user([]), role: 'pastor' } as User, SEED_POSITIONS))).toBe(true);
  });
});
