import { parseLocal } from '@ibm/core';
import { cn } from './cn';

/** Peças de data compartilhadas entre o site mobile e o desktop. `--tab` é a cor da aba/módulo atual. */
export const MONTHS_FULL = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** Data de hoje (YYYY-MM-DD) no fuso do aparelho. */
export function todayISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
export function daysUntil(iso: string) {
  return Math.round((parseLocal(iso.slice(0, 10)).getTime() - parseLocal(todayISO()).getTime()) / 864e5);
}
export function relDay(iso: string) {
  const n = daysUntil(iso);
  return n === 0 ? 'Hoje' : n === 1 ? 'Amanhã' : n > 1 ? `em ${n} dias` : n === -1 ? 'Ontem' : `há ${-n} dias`;
}
/** Mistura a cor do módulo atual (--tab) com uma superfície. */
export const tint = (pct: number, base = 'var(--surface)') => `color-mix(in oklab, var(--tab) ${pct}%, ${base})`;

export function DateTile({ iso, big, accent, className }: { iso: string; big?: boolean; accent?: boolean; className?: string }) {
  const d = parseLocal(iso);
  return (
    <div className={cn('tabular flex shrink-0 flex-col items-center justify-center rounded-xl', big ? 'h-16 w-16' : 'h-12 w-12', className)}
      style={{ background: accent ? 'var(--tab)' : tint(16, 'var(--surface-2)'), color: accent ? '#fff' : undefined }}>
      <span className={cn('leading-none font-bold', big ? 'text-2xl' : 'text-lg')}>{String(d.getDate()).padStart(2, '0')}</span>
      <span className={cn('mt-0.5 text-[10px] font-semibold uppercase', accent ? 'text-white/85' : 'text-muted')}>{MONTHS_SHORT[d.getMonth()]}</span>
    </div>
  );
}
