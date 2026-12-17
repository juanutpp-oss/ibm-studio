import { useState } from 'react';
import { BookOpen, Clock, Film, GripVertical, Lightbulb, MonitorPlay, Music, Plus, StickyNote, Trash2, Volume2, Guitar } from 'lucide-react';
import { SERVICE_BLOCK_PRESETS, buildTimeline, formatDuration, totalDuration, type ID, type ServiceItem } from '@ibm/core';
import { itemsOfEvent, useStudio } from '@ibm/data';
import { Badge, Button, Card, Dialog, Field, Input, Select, Textarea } from './primitives';
import { cn } from './cn';

export const ITEM_ICON: Record<ServiceItem['type'], typeof Music> = { song: Music, media: Film, bible: BookOpen, note: StickyNote };

export type Department = 'projection' | 'lighting' | 'audio' | 'band';
const DEPT: Record<Department, { label: string; key: keyof ServiceItem; icon: typeof Music; tone: string }> = {
  projection: { label: 'Mídia', key: 'notes_projection', icon: MonitorPlay, tone: 'text-sky-400' },
  lighting: { label: 'Luz', key: 'notes_lighting', icon: Lightbulb, tone: 'text-amber-400' },
  audio: { label: 'Som', key: 'notes_audio', icon: Volume2, tone: 'text-emerald-400' },
  band: { label: 'Banda', key: 'notes_band', icon: Guitar, tone: 'text-fuchsia-400' },
};

/** Ordem de Culto (timeline) com drag-and-drop, durações e notas por departamento. */
export function ServiceOrder({ eventId, readOnly = false, highlight, liveIndex, compact = false }: {
  eventId: ID; readOnly?: boolean; highlight?: Department; liveIndex?: number | null; compact?: boolean;
}) {
  const s = useStudio((x) => x);
  const event = s.events.find((e) => e.id === eventId);
  const items = itemsOfEvent(s, eventId);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [adding, setAdding] = useState(false);
  if (!event) return null;
  const timeline = buildTimeline(items, event.date_time);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between px-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1"><Clock size={12} /> Duração total: <b className="text-fg">{formatDuration(totalDuration(items))}</b></span>
        {!readOnly && <Button size="sm" variant="ghost" onClick={() => setAdding(true)}><Plus size={14} /> Bloco</Button>}
      </div>
      {timeline.map(({ item, clockStart }, idx) => {
        const Icon = ITEM_ICON[item.type];
        const notes = (Object.keys(DEPT) as Department[]).filter((d) => item[DEPT[d].key]);
        const shown = highlight ? notes.filter((d) => d === highlight) : notes;
        return (
          <div
            key={item.id}
            draggable={!readOnly}
            onDragStart={() => setDrag(idx)}
            onDragOver={(e) => { e.preventDefault(); setOver(idx); }}
            onDragEnd={() => { setDrag(null); setOver(null); }}
            onDrop={() => { if (drag !== null && drag !== idx) s.moveServiceItem(eventId, drag, idx); setDrag(null); setOver(null); }}
          >
            <Card
              className={cn(
                'flex gap-2.5 p-2.5 transition',
                over === idx && drag !== idx && 'border-accent',
                drag === idx && 'opacity-40',
                liveIndex === idx && 'border-ok bg-ok/10 ring-1 ring-ok',
                !readOnly && 'cursor-pointer hover:bg-surface-2',
              )}
              onClick={() => !readOnly && setEditing(item)}
            >
              {!readOnly && <GripVertical size={16} className="mt-0.5 shrink-0 cursor-grab text-muted" />}
              <div className="w-11 shrink-0 text-[11px] text-muted tabular-nums">
                {clockStart.getHours().toString().padStart(2, '0')}:{clockStart.getMinutes().toString().padStart(2, '0')}
              </div>
              <Icon size={16} className="mt-0.5 shrink-0 text-muted" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium">{item.title}</span>
                  {liveIndex === idx && <Badge tone="ok">AO VIVO</Badge>}
                </div>
                {!compact && shown.length > 0 && (
                  <div className="mt-1 flex flex-col gap-0.5">
                    {shown.map((d) => {
                      const D = DEPT[d];
                      return (
                        <div key={d} className={cn('flex items-start gap-1.5 text-[11px]', highlight === d ? 'text-fg' : 'text-muted')}>
                          <D.icon size={11} className={cn('mt-0.5 shrink-0', D.tone)} /> <span><b className={D.tone}>{D.label}:</b> {String(item[D.key])}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              <span className="shrink-0 text-xs text-muted tabular-nums">{formatDuration(item.duration_sec)}</span>
            </Card>
          </div>
        );
      })}
      {items.length === 0 && <p className="p-4 text-center text-sm text-muted">Nenhum bloco na ordem de culto.</p>}

      {editing && <ItemEditor item={editing} onClose={() => setEditing(null)} />}
      <Dialog open={adding} onClose={() => setAdding(false)} title="Adicionar bloco">
        <div className="flex flex-col gap-3">
          <div className="text-xs font-semibold text-muted">Blocos padrão</div>
          <div className="flex flex-wrap gap-2">
            {SERVICE_BLOCK_PRESETS.map((p) => (
              <Button key={p.title} size="sm" onClick={() => { s.addServiceItem(eventId, p); setAdding(false); }}>{p.title}</Button>
            ))}
          </div>
          <div className="mt-2 text-xs font-semibold text-muted">Música do repertório</div>
          <div className="flex flex-wrap gap-2">
            {s.songs.map((song) => (
              <Button key={song.id} size="sm" variant="outline" onClick={() => { s.addServiceItem(eventId, { type: 'song', title: song.title, song_id: song.id, duration_sec: 300 }); setAdding(false); }}>
                <Music size={13} /> {song.title}
              </Button>
            ))}
          </div>
        </div>
      </Dialog>
    </div>
  );
}

function ItemEditor({ item, onClose }: { item: ServiceItem; onClose: () => void }) {
  const s = useStudio((x) => x);
  const [draft, setDraft] = useState<ServiceItem>(item);
  const set = (p: Partial<ServiceItem>) => setDraft((d) => ({ ...d, ...p }));
  return (
    <Dialog
      open
      onClose={onClose}
      title="Editar bloco"
      footer={<>
        <Button variant="danger" className="mr-auto" onClick={() => { s.removeServiceItem(item.id); onClose(); }}><Trash2 size={14} /> Excluir</Button>
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="primary" onClick={() => { s.updateServiceItem(item.id, draft); onClose(); }}>Salvar</Button>
      </>}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Título" className="col-span-2"><Input value={draft.title} onChange={(e) => set({ title: e.target.value })} /></Field>
        <Field label="Tipo">
          <Select value={draft.type} onChange={(e) => set({ type: e.target.value as ServiceItem['type'] })}>
            <option value="note">Momento / Nota</option><option value="song">Música</option><option value="bible">Leitura bíblica</option><option value="media">Mídia / Vídeo</option>
          </Select>
        </Field>
        <Field label="Duração (min)"><Input type="number" min={0} step={0.5} value={draft.duration_sec / 60} onChange={(e) => set({ duration_sec: Math.round(parseFloat(e.target.value || '0') * 60) })} /></Field>
        {draft.type === 'song' && (
          <Field label="Música" className="col-span-2">
            <Select value={draft.song_id ?? ''} onChange={(e) => set({ song_id: e.target.value, title: s.songs.find((x) => x.id === e.target.value)?.title ?? draft.title })}>
              <option value="">—</option>{s.songs.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
            </Select>
          </Field>
        )}
        {draft.type === 'bible' && <Field label="Referência (ex: jo 3 16)" className="col-span-2"><Input value={draft.bible_ref ?? ''} onChange={(e) => set({ bible_ref: e.target.value })} /></Field>}
        {(Object.keys(DEPT) as Department[]).map((d) => (
          <Field key={d} label={`Nota para ${DEPT[d].label}`} className="col-span-2">
            <Textarea rows={2} value={String(draft[DEPT[d].key] ?? '')} onChange={(e) => set({ [DEPT[d].key]: e.target.value } as Partial<ServiceItem>)} />
          </Field>
        ))}
      </div>
    </Dialog>
  );
}
