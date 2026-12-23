import type { ServiceItem } from './types';
import { parseLocal } from './util';

export interface TimelineEntry {
  item: ServiceItem;
  startOffsetSec: number;
  endOffsetSec: number;
  clockStart: Date;
}

export function buildTimeline(items: ServiceItem[], startISO: string): TimelineEntry[] {
  const start = parseLocal(startISO).getTime();
  let acc = 0;
  return [...items]
    .sort((a, b) => a.order_index - b.order_index)
    .map((item) => {
      const e: TimelineEntry = {
        item,
        startOffsetSec: acc,
        endOffsetSec: acc + effectiveDuration(item, items),
        clockStart: new Date(start + acc * 1000),
      };
      acc = e.endOffsetSec;
      return e;
    });
}

export function totalDuration(items: ServiceItem[]): number {
  return items.reduce((s, i) => s + effectiveDuration(i, items), 0);
}

/** Bloco com itens dentro: o tempo é o dos itens (a duração do próprio bloco não conta duas vezes). */
export function effectiveDuration(item: ServiceItem, items: ServiceItem[]): number {
  if (!item.parent_id && items.some((x) => x.parent_id === item.id)) return 0;
  return item.duration_sec || 0;
}

export interface ServiceGroup { block: ServiceItem; children: ServiceItem[]; duration: number }
/** Roteiro em grupos: cada bloco com os itens dele (na ordem). Item órfão (bloco apagado) vira bloco. */
export function groupServiceItems(items: ServiceItem[]): ServiceGroup[] {
  const sorted = [...items].sort((a, b) => a.order_index - b.order_index);
  const ids = new Set(sorted.map((i) => i.id));
  const top = sorted.filter((i) => !i.parent_id || !ids.has(i.parent_id));
  return top.map((block) => {
    const children = sorted.filter((i) => i.parent_id === block.id);
    return { block, children, duration: children.length ? children.reduce((a, c) => a + (c.duration_sec || 0), 0) : block.duration_sec || 0 };
  });
}

/** Ordem plana coerente com os grupos (bloco, seus itens, próximo bloco...), com order_index 0..n-1. */
export function normalizeServiceOrder(items: ServiceItem[]): ServiceItem[] {
  const out: ServiceItem[] = [];
  for (const g of groupServiceItems(items)) out.push(g.block, ...g.children);
  return out.map((x, i) => (x.order_index === i ? x : { ...x, order_index: i }));
}

/** Reordena (drag-and-drop) e reindexa order_index. */
export function reorder<T extends { order_index: number }>(list: T[], from: number, to: number): T[] {
  const arr = [...list].sort((a, b) => a.order_index - b.order_index);
  const [moved] = arr.splice(from, 1);
  arr.splice(to, 0, moved);
  return arr.map((x, i) => ({ ...x, order_index: i }));
}

export const SERVICE_BLOCK_PRESETS: { title: string; type: ServiceItem['type']; duration_sec: number }[] = [
  { title: 'Abertura', type: 'note', duration_sec: 300 },
  { title: 'Oração', type: 'note', duration_sec: 180 },
  { title: 'Bloco de Louvor', type: 'note', duration_sec: 1200 },
  { title: 'Avisos', type: 'media', duration_sec: 300 },
  { title: 'Oferta', type: 'note', duration_sec: 300 },
  { title: 'Leitura Bíblica', type: 'bible', duration_sec: 180 },
  { title: 'Mensagem', type: 'note', duration_sec: 2400 },
  { title: 'Ceia', type: 'note', duration_sec: 900 },
  { title: 'Encerramento', type: 'note', duration_sec: 180 },
];
