import type { AvailabilityStatus, ChurchEvent } from './types';
import { parseLocal, pad2 } from './util';

export const POLL_OPTION_YES = 'Vou estar';
export const POLL_OPTION_NO = 'Não posso ir';
export const POLL_OPTIONS = [POLL_OPTION_YES, POLL_OPTION_NO] as const;

/** Título da enquete: "Culto Domingo (20/12)" — usa o título e a data exatos cadastrados. */
export function pollTitle(event: Pick<ChurchEvent, 'title' | 'date_time'>): string {
  const d = parseLocal(event.date_time);
  const suffix = `(${pad2(d.getDate())}/${pad2(d.getMonth() + 1)})`;
  return event.title.includes(suffix) ? event.title : `${event.title} ${suffix}`;
}

/** Converte as opções selecionadas pelo voluntário em status. Voto removido => incerto. */
export function voteToStatus(selected: string[]): AvailabilityStatus {
  const norm = selected.map((s) => s.trim().toLowerCase());
  if (norm.includes(POLL_OPTION_NO.toLowerCase())) return 'unavailable';
  if (norm.includes(POLL_OPTION_YES.toLowerCase())) return 'available';
  return 'uncertain';
}

/** Normaliza telefone para dígitos com DDI (padrão Brasil 55). */
export function normalizePhone(input: string, defaultCountry = '55'): string {
  let d = input.replace(/@.*$/, '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 10 || d.length === 11) d = defaultCountry + d; // DDD + número
  return d;
}

/**
 * Compara dois números brasileiros tolerando o "9º dígito": alguns JIDs do WhatsApp
 * de celulares antigos não trazem o 9 adicional (ex: 55 22 8888-7777 vs 55 22 98888-7777).
 * Verifique esse comportamento com números reais da igreja.
 */
export function phonesMatch(a: string, b: string): boolean {
  const x = normalizePhone(a), y = normalizePhone(b);
  if (x === y) return true;
  const strip9 = (p: string) => (p.startsWith('55') && p.length === 13 && p[4] === '9' ? p.slice(0, 4) + p.slice(5) : p);
  return strip9(x) === strip9(y);
}

export function phoneToJid(phone: string): string {
  return `${normalizePhone(phone)}@s.whatsapp.net`;
}

export function formatPhoneBR(phone: string): string {
  const d = normalizePhone(phone);
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(d);
  return m ? `+55 (${m[1]}) ${m[2]}-${m[3]}` : `+${d}`;
}
