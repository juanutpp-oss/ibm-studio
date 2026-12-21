import { useState } from 'react';
import { CalendarPlus, CalendarRange, CheckCircle2, CircleHelp, Clock, FileUp, XCircle, ListOrdered, MapPin, MessageCircle, Music, Play, Repeat, Square, Trash2, Users } from 'lucide-react';
import { availabilitySummary, canEditSongs, canWrite, classifyVolunteers, formatDateBR, formatDateLong, pollTitle } from '@ibm/core';
import { upcomingEvents, useStudio } from '@ibm/data';
import { Badge, Button, Card, DateTile, EmptyState, MONTHS_FULL, NewEventDialog, ScheduleBuilder, Segmented, ServiceOrder, TelegramPollButton, cn, daysUntil, relDay, tint, todayISO, useAccess } from '@ibm/ui';
import type { ChurchEvent } from '@ibm/core';
import { WhatsAppSimulator } from './WhatsAppSimulator';
import { SongLibrary } from './SongLibrary';
import { ScheduleMatrix } from './ScheduleMatrix';
import { useLiturgyLive } from '../../components/LiveClock';
import { openSongImport } from '../../components/SongImport';

type View = 'escala' | 'ordem' | 'repertorio' | 'matriz';

export function EscalaTab() {
  const s = useStudio((x) => x);
  const access = useAccess();
  const writable = canWrite(access, 'escala');
  const [view, setView] = useState<View>('escala');
  const [creating, setCreating] = useState(false);
  const [showWa, setShowWa] = useState(true);
  const events = upcomingEvents(s, todayISO());
  const groups = new Map<string, ChurchEvent[]>();
  for (const e of events) { const k = e.date_time.slice(0, 7); groups.set(k, [...(groups.get(k) ?? []), e]); }
  const event = s.events.find((e) => e.id === s.activeEventId) ?? events[0];
  const live = useLiturgyLive();

  return (
    <div className="flex h-full">
      {/* Lista de eventos */}
      <aside className="flex w-80 shrink-0 flex-col border-r border-line bg-surface/50">
        <div className="flex items-center justify-between px-4 pt-4 pb-3">
          <div><div className="text-sm font-bold">Cultos e eventos</div><div className="text-[11px] text-muted">{events.length} pela frente</div></div>
          {writable && <Button size="sm" variant="primary" onClick={() => setCreating(true)}><CalendarPlus size={14} /> Novo culto</Button>}
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-3 pb-3">
          {events.length === 0 && <div className="rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">Nenhum evento futuro. Crie um culto para começar.</div>}
          {[...groups].map(([k, list]) => (
            <div key={k}>
              <div className="px-1 pb-1.5 text-[11px] font-bold text-muted">{MONTHS_FULL[+k.slice(5, 7) - 1]} {k.slice(0, 4)}</div>
              <div className="stagger space-y-1.5">
                {list.map((e) => {
                  const sum = availabilitySummary(classifyVolunteers(s.users, s.availabilities, e.id));
                  const scheduled = s.schedules.filter((x) => x.event_id === e.id).length;
                  const need = e.required_position_ids.length;
                  const on = event?.id === e.id;
                  return (
                    <button key={e.id} onClick={() => s.setActiveEvent(e.id)} aria-current={on ? 'true' : undefined}
                      className={cn('pressable flex w-full gap-3 rounded-xl border p-2.5 text-left', on ? 'shadow-[0_4px_18px_-10px_var(--tab)]' : 'border-transparent hover:bg-surface-2')}
                      style={on ? { background: tint(12), borderColor: tint(55, 'var(--line)') } : undefined}>
                      <DateTile iso={e.date_time} accent={on} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-semibold">{e.title}</span>
                          {e.status === 'draft' && <Badge className="ml-auto">Rascunho</Badge>}
                        </div>
                        <div className="text-[11px] text-muted">{formatDateBR(e.date_time, { weekday: true, time: true }).split(',')[0]} · {e.date_time.slice(11, 16)} · <span className={cn(daysUntil(e.date_time) <= 3 && 'font-semibold text-fg')}>{relDay(e.date_time)}</span></div>
                        <div className="mt-1.5 flex items-center gap-2.5 text-[11px] font-semibold tabular">
                          <span className="inline-flex items-center gap-0.5 text-ok" title="Vão estar"><CheckCircle2 size={12} />{sum.available}</span>
                          <span className="inline-flex items-center gap-0.5 text-warn" title="Sem resposta / incertos"><CircleHelp size={12} />{sum.uncertain}</span>
                          <span className="inline-flex items-center gap-0.5 text-muted" title="Não podem"><XCircle size={12} />{sum.unavailable}</span>
                          <span className="ml-auto inline-flex items-center gap-1 text-muted" title="Funções escaladas"><Users size={12} />{scheduled}/{need}</span>
                        </div>
                        {need > 0 && <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-surface-3"><div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.min(100, (scheduled / need) * 100)}%`, background: scheduled >= need ? 'var(--ok)' : 'var(--tab)' }} /></div>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <button onClick={openSongImport} className="pressable m-3 mt-0 flex items-center gap-2.5 rounded-xl border border-dashed border-line px-3 py-2.5 text-left text-xs text-muted hover:text-fg">
          <span className="rounded-lg p-1.5" style={{ background: tint(16, 'var(--surface-2)'), color: 'var(--tab)' }}><FileUp size={15} /></span>
          <span><b className="text-fg">Importar músicas</b><br />Arraste arquivos do Holyrics (.txt / .zip)</span>
        </button>
      </aside>

      {/* Detalhe */}
      <section className="flex min-w-0 flex-1 flex-col">
        {!event ? (
          <EmptyState title="Nenhum evento" action={writable && <Button variant="primary" onClick={() => setCreating(true)}>Criar culto</Button>} />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-3.5">
              <DateTile iso={event.date_time} big accent />
              <div key={event.id} className="anim-enter min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-xl font-bold">{event.title}</h1>
                  <span className="rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: tint(18, 'transparent'), color: 'var(--tab)' }}><Clock size={11} className="mr-1 inline" />{relDay(event.date_time)}</span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted">
                  <span>{formatDateLong(event.date_time)}</span>
                  {event.location && <span className="inline-flex items-center gap-1"><MapPin size={12} />{event.location}</span>}
                  {event.recurrence_rule && <span className="inline-flex items-center gap-1"><Repeat size={12} />Semanal</span>}
                  {event.whatsapp_poll_id
                    ? <Badge tone="ok"><MessageCircle size={11} /> Enquete “{pollTitle(event)}” enviada</Badge>
                    : <Badge tone="warn">Enquete não enviada</Badge>}
                </div>
              </div>
              <div className="ml-auto flex items-center gap-2">
                {live.live.eventId === event.id
                  ? <Button size="sm" variant="danger" onClick={live.stop}><Square size={13} /> Encerrar ao vivo</Button>
                  : <Button size="sm" variant="success" onClick={() => live.start(event.id)}><Play size={13} /> Iniciar culto ao vivo</Button>}
                {writable && <TelegramPollButton eventId={event.id} sent={!!event.telegram_poll_id} />}
                {writable && event.recurrence_rule && <Button size="sm" onClick={() => s.generateOccurrences(event.id, 4)}><Repeat size={13} /> Gerar próximas 4</Button>}
                {writable && <Button size="sm" variant="ghost" onClick={() => { if (confirm(`Excluir "${event.title}"?`)) s.deleteEvent(event.id); }}><Trash2 size={14} /></Button>}
              </div>
            </div>
            <div className="flex items-center gap-3 px-5 pt-3">
              <Segmented value={view} onChange={setView} options={[
                { value: 'escala', label: <span className="flex items-center gap-1.5"><Users size={14} /> Montar Escala</span> },
                { value: 'ordem', label: <span className="flex items-center gap-1.5"><ListOrdered size={14} /> Ordem de Culto</span> },
                { value: 'repertorio', label: <span className="flex items-center gap-1.5"><Music size={14} /> Repertório</span> },
                { value: 'matriz', label: <span className="flex items-center gap-1.5"><CalendarRange size={14} /> Matriz Mensal</span> },
              ]} />
              <label className="ml-auto flex items-center gap-2 text-xs text-muted">
                <input type="checkbox" className="accent-[var(--tab)]" checked={showWa} onChange={(e) => setShowWa(e.target.checked)} /> Painel do grupo WhatsApp
              </label>
            </div>
            <div className="flex min-h-0 flex-1 gap-4 p-5">
              <div key={view} className="anim-enter min-w-0 flex-1 overflow-y-auto pr-1">
                {view === 'escala' && <ScheduleBuilder eventId={event.id} readOnly={!writable} />}
                {view === 'ordem' && <ServiceOrder eventId={event.id} readOnly={!writable} liveIndex={live.live.eventId === event.id ? live.live.itemIndex : null} />}
                {view === 'repertorio' && <SongLibrary writable={canEditSongs(access)} />}
                {view === 'matriz' && <ScheduleMatrix />}
              </div>
              {showWa && (view === 'escala' || view === 'ordem') && (
                <Card className="flex w-80 shrink-0 flex-col overflow-hidden"><WhatsAppSimulator eventId={event.id} /></Card>
              )}
            </div>
          </>
        )}
      </section>
      <NewEventDialog open={creating} onClose={() => setCreating(false)} onCreated={() => setView('escala')} />
    </div>
  );
}
