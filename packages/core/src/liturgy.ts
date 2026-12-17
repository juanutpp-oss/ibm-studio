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
        endOffsetSec: acc + item.duration_sec,
        clockStart: new Date(start + acc * 1000),
      };
      acc += item.duration_sec;
      return e;
    });
}

export function totalDuration(items: ServiceItem[]): number {
  return items.reduce((s, i) => s + (i.duration_sec || 0), 0);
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
