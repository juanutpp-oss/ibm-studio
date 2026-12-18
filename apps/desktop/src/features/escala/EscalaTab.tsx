import { useState } from 'react';
import { CalendarPlus, CalendarRange, FileUp, ListOrdered, MapPin, MessageCircle, Music, Play, Repeat, Square, Trash2, Users } from 'lucide-react';
import { availabilitySummary, canWrite, classifyVolunteers, formatDateBR, formatDateLong, pollTitle } from '@ibm/core';
import { currentUser, upcomingEvents, useStudio } from '@ibm/data';
import { Badge, Button, Card, EmptyState, NewEventDialog, ScheduleBuilder, Segmented, ServiceOrder, cn } from '@ibm/ui';
import { WhatsAppSimulator } from './WhatsAppSimulator';
import { SongLibrary } from './SongLibrary';
import { ScheduleMatrix } from './ScheduleMatrix';
import { useLiturgyLive } from '../../components/LiveClock';
import { openSongImport } from '../../components/SongImport';

type View = 'escala' | 'ordem' | 'repertorio' | 'matriz';

export function EscalaTab() {
  const s = useStudio((x) => x);
  const user = currentUser(s);
  const writable = canWrite(user.role, 'escala');
  const [view, setView] = useState<View>('escala');
  const [creating, setCreating] = useState(false);
  const [showWa, setShowWa] = useState(true);
  const events = upcomingEvents(s, '2026-12-01');
  const event = s.events.find((e) => e.id === s.activeEventId) ?? events[0];
  const live = useLiturgyLive();

  return (
    <div className="flex h-full">
      {/* Lista de eventos */}
      <aside className="flex w-72 shrink-0 flex-col border-r border-line bg-surface/50">
        <div className="flex items-center justify-between p-3">
          <span className="text-sm font-semibold">Cultos e Eventos</span>
          {writable && <Button size="sm" variant="primary" onClick={() => setCreating(true)}><CalendarPlus size={14} /> Novo</Button>}
        </div>
        <button onClick={openSongImport} className="mx-2 mb-2 flex items-center gap-2 rounded-xl border border-dashed border-line px-3 py-2 text-left text-xs text-muted hover:border-accent hover:text-fg">
          <FileUp size={14} className="shrink-0" /><span><b className="text-fg">Importar músicas</b><br />Arraste aqui os arquivos do Holyrics (.txt / .zip)</span>
        </button>
        <div className="flex-1 space-y-1.5 overflow-y-auto px-2 pb-3">
          {events.map((e) => {
            const sum = availabilitySummary(classifyVolunteers(s.users, s.availabilities, e.id));
            const scheduled = s.schedules.filter((x) => x.event_id === e.id).length;
            return (
              <button key={e.id} onClick={() => s.setActiveEvent(e.id)}
                className={cn('w-full rounded-xl border p-3 text-left transition', event?.id === e.id ? 'border-accent bg-accent/10' : 'border-transparent hover:bg-surface-2')}>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold">{e.title}</span>
                  {e.status === 'draft' && <Badge>Rascunho</Badge>}
                </div>
                <div className="mt-0.5 text-xs text-muted">{formatDateBR(e.date_time, { weekday: true, time: true })}</div>
                <div className="mt-2 flex items-center gap-1.5">
                  <Badge tone="ok">{sum.available} ✓</Badge>
                  <Badge tone="warn">{sum.uncertain} ?</Badge>
                  <Badge>{sum.unavailable} ✕</Badge>
                  <span className="ml-auto text-[11px] text-muted"><Users size={11} className="mr-0.5 inline" />{scheduled}/{e.required_position_ids.length}</span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Detalhe */}
      <section className="flex min-w-0 flex-1 flex-col">
        {!event ? (
          <EmptyState title="Nenhum evento" action={writable && <Button variant="primary" onClick={() => setCreating(true)}>Criar culto</Button>} />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
              <div className="min-w-0">
                <h1 className="truncate text-lg font-bold">{event.title}</h1>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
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
                <input type="checkbox" checked={showWa} onChange={(e) => setShowWa(e.target.checked)} /> Painel do grupo WhatsApp
              </label>
            </div>
            <div className="flex min-h-0 flex-1 gap-4 p-5">
              <div className="min-w-0 flex-1 overflow-y-auto pr-1">
                {view === 'escala' && <ScheduleBuilder eventId={event.id} readOnly={!writable} />}
                {view === 'ordem' && <ServiceOrder eventId={event.id} readOnly={!writable} liveIndex={live.live.eventId === event.id ? live.live.itemIndex : null} />}
                {view === 'repertorio' && <SongLibrary writable={writable} />}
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
