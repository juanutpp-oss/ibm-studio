// "Recados para você": as notas por área do roteiro (Mídia, Luz, Som, Banda) para quem é daquela área.
// Funciona em qualquer aparelho: durante o culto lê o andamento publicado na nuvem (live_status) e,
// fora do culto, mostra os recados do roteiro do próximo culto.
import { useState } from 'react';
import { ChevronDown, MessageSquareText } from 'lucide-react';
import { MIN_LOUVOR, MIN_LUZ, MIN_MIDIA, MIN_SOM, playsInstrument, type AccessProfile, type ID } from '@ibm/core';
import { itemsOfEvent, useLiveStatus, useStudio } from '@ibm/data';
import { DEPT, type Department } from './ServiceOrder';
import { cn } from './cn';

/** Quais recados cada pessoa recebe, pelas áreas em que serve. Pastor/Admin: todos. */
export function noteAreas(a: AccessProfile, me?: { position_ids: ID[] }, positions?: { id: ID; ministry_id: ID }[]): Department[] {
  if (a.supreme) return ['projection', 'lighting', 'audio', 'band'];
  const out: Department[] = [];
  if (a.areas.includes(MIN_MIDIA)) out.push('projection');
  if (a.areas.includes(MIN_LUZ) || a.leads.includes(MIN_MIDIA)) out.push('lighting');
  if (a.areas.includes(MIN_SOM)) out.push('audio');
  // Banda: quem toca instrumento (ou lidera o Louvor). Quem só canta não recebe "começa só bateria".
  if (a.areas.includes(MIN_LOUVOR) && (!me || !positions || a.leads.includes(MIN_LOUVOR) || playsInstrument(me.position_ids, positions))) out.push('band');
  return out;
}

type NoteItem = { title: string; notes_projection?: string | null; notes_lighting?: string | null; notes_audio?: string | null; notes_band?: string | null };
const notesOf = (it: NoteItem | undefined, areas: Department[]) =>
  it ? areas.filter((d) => (it as Record<string, unknown>)[DEPT[d].key]).map((d) => ({ d, text: String((it as Record<string, unknown>)[DEPT[d].key]) })) : [];

function Lines({ it, areas, dim }: { it: NoteItem; areas: Department[]; dim?: boolean }) {
  return (
    <>{notesOf(it, areas).map(({ d, text }) => {
      const D = DEPT[d];
      return <div key={d} className={cn('flex items-start gap-1.5 text-xs', dim && 'text-muted')}><D.icon size={12} className={cn('mt-0.5 shrink-0', D.tone)} /><span><b className={D.tone}>{D.label}:</b> {text}</span></div>;
    })}</>
  );
}

/**
 * Painel de recados. `eventId`: culto a mostrar fora do ao vivo (padrão: o que está ao vivo, senão o selecionado).
 * Não mostra nada quando não há recado para essas áreas (não ocupa espaço à toa).
 */
export function AreaNotes({ areas, eventId, className }: { areas: Department[]; eventId?: ID | null; className?: string }) {
  const remote = useLiveStatus((x) => x.status);
  const s = useStudio((x) => x);
  const [openPref, setOpen] = useState<boolean | null>(null);
  if (!areas.length) return null;
  // Ao vivo: preferir o andamento deste PC; senão o da nuvem (outro PC está rodando o culto).
  const localItems = s.live.eventId ? itemsOfEvent(s, s.live.eventId) : [];
  const liveItems: NoteItem[] = localItems.length ? localItems : remote.event_id ? (remote.items as NoteItem[]) : [];
  const liveIdx = localItems.length ? s.live.itemIndex : remote.item_index;
  const cur = liveItems[liveIdx], next = liveItems[liveIdx + 1];
  const curN = notesOf(cur, areas), nextN = notesOf(next, areas);
  const evId = eventId ?? s.live.eventId ?? remote.event_id ?? s.activeEventId;
  const all = evId ? itemsOfEvent(s, evId).filter((i) => notesOf(i, areas).length) : [];
  const open = openPref ?? all.length <= 4; // poucos recados: já aparecem abertos
  const labels = areas.map((d) => DEPT[d].label).join(', ');
  if (!curN.length && !nextN.length && !all.length) return null;
  return (
    <div className={cn('rounded-xl border border-warn/40 bg-warn/5 p-2.5', className)}>
      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-warn"><MessageSquareText size={13} />Recados para {labels}</div>
      {cur && curN.length > 0 && <div className="mb-1.5"><div className="text-[11px] font-semibold text-ok">AGORA · {cur.title}</div><Lines it={cur} areas={areas} /></div>}
      {next && nextN.length > 0 && <div className="mb-1.5"><div className="text-[11px] font-semibold text-muted">PRÓXIMO · {next.title}</div><Lines it={next} areas={areas} dim /></div>}
      {all.length > 0 && (
        <>
          <button type="button" className="flex items-center gap-1 text-[11px] font-semibold text-muted hover:text-fg" onClick={() => setOpen(!open)}>
            <ChevronDown size={12} className={cn('transition-transform', open && 'rotate-180')} />Todos os recados do roteiro ({all.length})
          </button>
          {open && <div className="mt-1 space-y-1.5">{all.map((i) => <div key={i.id}><div className="text-[11px] font-semibold">{i.title}</div><Lines it={i} areas={areas} /></div>)}</div>}
        </>
      )}
    </div>
  );
}
