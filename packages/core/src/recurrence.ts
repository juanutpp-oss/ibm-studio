import { parseLocal, toLocalISO } from './util';

const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

/** Expande uma RRULE simplificada (FREQ=WEEKLY|MONTHLY;INTERVAL=n;COUNT=n). */
export function expandRecurrence(startISO: string, rule: string | undefined, count = 8): string[] {
  if (!rule) return [startISO];
  const parts = Object.fromEntries(rule.split(';').map((p) => p.split('=') as [string, string]));
  const interval = parseInt(parts.INTERVAL ?? '1', 10) || 1;
  const n = Math.min(parseInt(parts.COUNT ?? String(count), 10) || count, 104);
  const start = parseLocal(startISO);
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(start);
    if (parts.FREQ === 'WEEKLY') d.setDate(d.getDate() + 7 * interval * i);
    else if (parts.FREQ === 'MONTHLY') d.setMonth(d.getMonth() + interval * i);
    else if (parts.FREQ === 'DAILY') d.setDate(d.getDate() + interval * i);
    else return [startISO];
    out.push(toLocalISO(d));
  }
  return out;
}

export function weeklyRule(startISO: string, count = 8): string {
  return `FREQ=WEEKLY;BYDAY=${DAY_CODES[parseLocal(startISO).getDay()]};COUNT=${count}`;
}
