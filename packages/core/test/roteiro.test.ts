import { describe, expect, it } from 'vitest';
import { groupServiceItems, normalizeServiceOrder, totalDuration, type ServiceItem } from '../src';

const it0 = (id: string, order: number, parent?: string, dur = 300): ServiceItem => ({ id, event_id: 'e', order_index: order, type: parent ? 'song' : 'note', title: id, duration_sec: dur, parent_id: parent });

describe('roteiro em grupos', () => {
  it('agrupa itens sob o bloco e conta só o tempo dos itens', () => {
    const items = [it0('abertura', 0), it0('louvor', 1, undefined, 1200), it0('m1', 2, 'louvor'), it0('m2', 3, 'louvor'), it0('msg', 4, undefined, 2400)];
    const g = groupServiceItems(items);
    expect(g.map((x) => x.block.id)).toEqual(['abertura', 'louvor', 'msg']);
    expect(g[1].children.map((c) => c.id)).toEqual(['m1', 'm2']);
    expect(g[1].duration).toBe(600);
    expect(totalDuration(items)).toBe(300 + 600 + 2400);
  });
  it('normaliza: filho fora do lugar volta para baixo do bloco; órfão vira bloco', () => {
    const items = [it0('m1', 0, 'louvor'), it0('louvor', 1), it0('x', 2, 'apagado')];
    expect(normalizeServiceOrder(items).map((x) => `${x.id}:${x.order_index}`)).toEqual(['louvor:0', 'm1:1', 'x:2']);
  });
});
