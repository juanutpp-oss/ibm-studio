import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, BookOpen, ChevronDown, Clock, Film, GripVertical, Image as ImageIcon, Lightbulb, MonitorPlay, Music, Pencil, Plus, StickyNote, Trash2, Upload, Volume2, Guitar, X } from 'lucide-react';
import { ALL_KEYS, MIN_LOUVOR, songItemDuration, SERVICE_BLOCK_PRESETS, buildTimeline, formatDuration, groupServiceItems, songVersions, totalDuration, type ID, type ServiceGroup, type ServiceItem, type Song } from '@ibm/core';
import { itemsOfEvent, useStudio } from '@ibm/data';
import { Badge, Button, Card, Dialog, Field, Input, Select, Textarea } from './primitives';
import { cn } from './cn';

export const ITEM_ICON: Record<ServiceItem['type'], typeof Music> = { song: Music, media: Film, bible: BookOpen, note: StickyNote };

export type Department = 'projection' | 'lighting' | 'audio' | 'band';
export const DEPT: Record<Department, { label: string; key: keyof ServiceItem; icon: typeof Music; tone: string }> = {
  projection: { label: 'Mídia', key: 'notes_projection', icon: MonitorPlay, tone: 'text-sky-400' },
  lighting: { label: 'Luz', key: 'notes_lighting', icon: Lightbulb, tone: 'text-amber-400' },
  audio: { label: 'Som', key: 'notes_audio', icon: Volume2, tone: 'text-emerald-400' },
  band: { label: 'Banda', key: 'notes_band', icon: Guitar, tone: 'text-fuchsia-400' },
};

/** Arquivo de imagem/vídeo para o roteiro (o desktop guarda na biblioteca do computador). Sem isso, só nome/link. */
type MediaPicker = () => Promise<{ title: string; url: string } | null>;
let mediaPicker: MediaPicker | null = null;
export function setRoteiroMediaPicker(fn: MediaPicker | null) { mediaPicker = fn; }

const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const hhmm = (d: Date) => `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
type AddKind = 'song' | 'bible' | 'media' | 'note';
const ADD_KINDS: { kind: AddKind; label: string; icon: typeof Music }[] = [
  { kind: 'song', label: 'Louvor', icon: Music },
  { kind: 'bible', label: 'Versículo', icon: BookOpen },
  { kind: 'media', label: 'Imagem / vídeo', icon: ImageIcon },
  { kind: 'note', label: 'Anotação', icon: StickyNote },
];

/**
 * Ordem de Culto em grupos: primeiro os blocos (Abertura, Oração, Louvor...), depois, dentro de cada um,
 * o que vai acontecer nele (louvor, versículo, imagem/vídeo, anotação). Arrasta blocos para reordenar.
 */
export function ServiceOrder({ eventId, readOnly = false, highlight, liveIndex, compact = false }: {
  eventId: ID; readOnly?: boolean; highlight?: Department | Department[]; liveIndex?: number | null; compact?: boolean;
}) {
  const s = useStudio((x) => x);
  const event = s.events.find((e) => e.id === eventId);
  const items = itemsOfEvent(s, eventId);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Set<ID>>(() => new Set());
  if (!event) return null;
  const timeline = buildTimeline(items, event.date_time);
  const clock = new Map(timeline.map((t) => [t.item.id, t.clockStart]));
  const liveId = liveIndex != null ? timeline[liveIndex]?.item.id : undefined;
  const groups = groupServiceItems(items);
  const toggle = (id: ID) => setOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const isOpen = (g: ServiceGroup) => readOnly || open.has(g.block.id) || g.children.some((c) => c.id === liveId);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between px-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1"><Clock size={12} /> Duração total: <b className="text-fg">{formatDuration(totalDuration(items))}</b></span>
        {!readOnly && <Button size="sm" variant="ghost" onClick={() => setAdding(true)}><Plus size={14} /> Adicionar bloco</Button>}
      </div>
      {groups.map((g, gi) => {
        const Icon = ITEM_ICON[g.block.type];
        const expanded = isOpen(g);
        const live = liveId === g.block.id || g.children.some((c) => c.id === liveId);
        return (
          <div key={g.block.id}
            draggable={!readOnly}
            onDragStart={() => setDrag(gi)}
            onDragOver={(e) => { e.preventDefault(); setOver(gi); }}
            onDragEnd={() => { setDrag(null); setOver(null); }}
            onDrop={() => { if (drag !== null && drag !== gi) s.moveServiceBlock(eventId, drag, gi); setDrag(null); setOver(null); }}
          >
            <Card className={cn('overflow-hidden transition', over === gi && drag !== gi && 'border-accent', drag === gi && 'opacity-40', live && 'border-ok ring-1 ring-ok')}>
              <div className="flex cursor-pointer items-center gap-2.5 p-2.5 hover:bg-surface-2" onClick={() => !readOnly && toggle(g.block.id)}>
                {!readOnly && <GripVertical size={16} className="shrink-0 cursor-grab text-muted" />}
                <div className="w-11 shrink-0 text-[11px] text-muted tabular-nums">{hhmm(clock.get(g.block.id) ?? new Date())}</div>
                <Icon size={16} className="shrink-0 text-muted" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold">{g.block.title}</span>
                    {liveId === g.block.id && <Badge tone="ok">AO VIVO</Badge>}
                    {g.children.length > 0 && <span className="text-[11px] text-muted">{g.children.length} {g.children.length === 1 ? 'item' : 'itens'}</span>}
                  </div>
                  {g.block.type === 'song' && <SongMeta item={g.block} />}
                  {!compact && <DeptNotes item={g.block} highlight={highlight} />}
                </div>
                <span className="shrink-0 text-xs text-muted tabular-nums">{formatDuration(g.duration)}</span>
                {!readOnly && (
                  <>
                    <button className="rounded p-1 text-muted hover:bg-surface-3 hover:text-fg" title="Editar bloco" aria-label={`Editar ${g.block.title}`} onClick={(e) => { e.stopPropagation(); setEditing(g.block); }}><Pencil size={13} /></button>
                    <ChevronDown size={16} className={cn('shrink-0 text-muted transition', expanded && 'rotate-180')} />
                  </>
                )}
              </div>
              {expanded && (g.children.length > 0 || !readOnly) && (
                <div className="flex flex-col gap-1 border-t border-line bg-surface-2/40 px-2.5 py-2 pl-8">
                  {g.children.map((c, ci) => {
                    const CI = ITEM_ICON[c.type];
                    return (
                      <div key={c.id} className={cn('group flex items-start gap-2 rounded-lg px-2 py-1.5', !readOnly && 'cursor-pointer hover:bg-surface-3', liveId === c.id && 'bg-ok/10 ring-1 ring-ok')}
                        onClick={() => !readOnly && setEditing(c)}>
                        <span className="w-10 shrink-0 pt-0.5 text-[10px] text-muted tabular-nums">{hhmm(clock.get(c.id) ?? new Date())}</span>
                        <CI size={14} className="mt-0.5 shrink-0 text-muted" />
                        <div className="min-w-0 flex-1">
                          <div className={cn('text-sm', c.type === 'note' ? 'whitespace-pre-line text-muted italic' : 'truncate font-medium')}>{c.title}</div>
                          {c.type === 'song' && <SongMeta item={c} />}
                          {c.type === 'bible' && c.bible_ref && c.bible_ref !== c.title && <div className="text-[11px] text-muted">{c.bible_ref}</div>}
                          {!compact && <DeptNotes item={c} highlight={highlight} />}
                        </div>
                        {liveId === c.id && <Badge tone="ok">AO VIVO</Badge>}
                        {c.duration_sec > 0 && <span className="shrink-0 pt-0.5 text-[11px] text-muted tabular-nums">{formatDuration(c.duration_sec)}</span>}
                        {!readOnly && (
                          <span className="flex shrink-0 opacity-0 transition group-hover:opacity-100">
                            <button className="rounded p-0.5 text-muted hover:text-fg disabled:opacity-30" disabled={ci === 0} aria-label="Subir" onClick={(e) => { e.stopPropagation(); moveChild(c, -1); }}><ArrowUp size={13} /></button>
                            <button className="rounded p-0.5 text-muted hover:text-fg disabled:opacity-30" disabled={ci === g.children.length - 1} aria-label="Descer" onClick={(e) => { e.stopPropagation(); moveChild(c, 1); }}><ArrowDown size={13} /></button>
                            <button className="rounded p-0.5 text-muted hover:text-danger" aria-label={`Tirar ${c.title}`} onClick={(e) => { e.stopPropagation(); s.removeServiceItem(c.id); }}><X size={13} /></button>
                          </span>
                        )}
                      </div>
                    );
                  })}
                  {!readOnly && <AddToBlock eventId={eventId} block={g.block} />}
                </div>
              )}
            </Card>
          </div>
        );
      })}
      {items.length === 0 && (
        <div className="flex flex-col items-center gap-2 p-6 text-center text-sm text-muted">
          Nenhum bloco na ordem de culto.
          {!readOnly && <Button size="sm" variant="primary" onClick={() => setAdding(true)}><Plus size={14} /> Escolher os blocos</Button>}
        </div>
      )}

      {editing && <ItemEditor item={editing} onClose={() => setEditing(null)} />}
      <AddBlocksDialog open={adding} onClose={() => setAdding(false)} onAdd={(titles) => {
        for (const t of titles) {
          const p = SERVICE_BLOCK_PRESETS.find((x) => x.title === t) ?? { title: t, type: 'note' as const, duration_sec: 300 };
          const id = s.addServiceItem(eventId, { ...p, type: p.type === 'bible' || p.type === 'media' ? 'note' : p.type });
          setOpen((o) => new Set(o).add(id));
        }
        setAdding(false);
      }} />
    </div>
  );

  function moveChild(c: ServiceItem, dir: -1 | 1) {
    const flat = items.map((x) => x.id);
    const from = flat.indexOf(c.id);
    const siblings = items.filter((x) => x.parent_id === c.parent_id);
    const k = siblings.findIndex((x) => x.id === c.id) + dir;
    if (k < 0 || k >= siblings.length) return;
    s.moveServiceItem(eventId, from, flat.indexOf(siblings[k].id));
  }
}

function DeptNotes({ item, highlight }: { item: ServiceItem; highlight?: Department | Department[] }) {
  const notes = (Object.keys(DEPT) as Department[]).filter((d) => item[DEPT[d].key]);
  const mine = highlight === undefined ? null : Array.isArray(highlight) ? highlight : [highlight];
  const shown = mine ? notes.filter((d) => mine.includes(d)) : notes;
  if (!shown.length) return null;
  return (
    <div className="mt-1 flex flex-col gap-0.5">
      {shown.map((d) => {
        const D = DEPT[d];
        return (
          <div key={d} className={cn('flex items-start gap-1.5 text-[11px]', mine?.includes(d) ? 'text-fg' : 'text-muted')}>
            <D.icon size={11} className={cn('mt-0.5 shrink-0', D.tone)} /> <span><b className={D.tone}>{D.label}:</b> {String(item[D.key])}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Escolher vários blocos de uma vez (e criar um com outro nome). */
function AddBlocksDialog({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (titles: string[]) => void }) {
  const [sel, setSel] = useState<string[]>([]);
  const [custom, setCustom] = useState('');
  const toggle = (t: string) => setSel((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]));
  const all = [...sel, ...(custom.trim() ? [custom.trim()] : [])];
  const close = () => { setSel([]); setCustom(''); onClose(); };
  return (
    <Dialog open={open} onClose={close} title="Blocos do culto"
      footer={<><Button onClick={close}>Cancelar</Button><Button variant="primary" disabled={!all.length} onClick={() => { onAdd(all); setSel([]); setCustom(''); }}>Adicionar{all.length ? ` (${all.length})` : ''}</Button></>}>
      <div className="flex flex-col gap-3">
        <p className="text-xs text-muted">Marque os momentos do culto, na ordem em que acontecem. Depois, clique em cada bloco para colocar o que vai nele (louvor, versículo, imagem/vídeo ou anotação).</p>
        <div className="flex flex-wrap gap-2">
          {SERVICE_BLOCK_PRESETS.map((p) => {
            const n = sel.indexOf(p.title);
            return (
              <button key={p.title} onClick={() => toggle(p.title)}
                className={cn('flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition', n >= 0 ? 'border-accent bg-accent/15 font-semibold text-fg' : 'border-line hover:border-accent/60')}>
                {n >= 0 ? <span className="grid h-4 w-4 place-items-center rounded-full bg-accent text-[10px] text-white">{n + 1}</span> : <Plus size={13} className="text-muted" />}
                {p.title}
              </button>
            );
          })}
        </div>
        <Field label="Outro bloco (opcional)"><Input value={custom} placeholder="Ex.: Apresentação de crianças" onChange={(e) => setCustom(e.target.value)} /></Field>
      </div>
    </Dialog>
  );
}

/** Barra para pôr coisas dentro de um bloco: louvor (busca por nome), versículo, imagem/vídeo, anotação. */
function AddToBlock({ eventId, block }: { eventId: ID; block: ServiceItem }) {
  const s = useStudio((x) => x);
  const [kind, setKind] = useState<AddKind | null>(null);
  const [text, setText] = useState('');
  const [pick, setPick] = useState(0);
  const [busy, setBusy] = useState(false);
  const q = norm(text.trim());
  const results = useMemo(() => (kind !== 'song' ? [] : s.songs.filter((x) => !q || norm(`${x.title} ${x.artist}`).includes(q)).slice(0, 6)), [kind, q, s.songs]);
  const add = (item: Partial<ServiceItem> & Pick<ServiceItem, 'title' | 'type'>) => { s.addServiceItem(eventId, { ...item, parent_id: block.id }); setText(''); setPick(0); };
  const addSong = (song: Song) => add({ type: 'song', title: song.title, song_id: song.id, duration_sec: songItemDuration(song) });
  const submit = () => {
    const t = text.trim();
    if (kind === 'song') { if (results[pick]) addSong(results[pick]); return; }
    if (!t) return;
    if (kind === 'bible') add({ type: 'bible', title: t, bible_ref: t, duration_sec: 120 });
    if (kind === 'media') add({ type: 'media', title: t, media_url: /^https:\/\//i.test(t) ? t : undefined, duration_sec: 60 });
    if (kind === 'note') add({ type: 'note', title: t, duration_sec: 0 });
  };
  const pickFile = async () => {
    if (!mediaPicker) return;
    setBusy(true);
    try { const m = await mediaPicker(); if (m) add({ type: 'media', title: m.title, media_url: m.url, duration_sec: 60 }); } finally { setBusy(false); }
  };
  const placeholder = { song: 'Nome da música ou artista…', bible: 'Ex.: Salmos 23 ou Jo 3:16', media: mediaPicker ? 'Nome (ou escolha o arquivo ao lado)' : 'Nome do vídeo/imagem ou link https://…', note: 'Ex.: Começa com a equipe do louvor lá em cima' }[kind ?? 'note'];

  return (
    <div className="mt-1 flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-1.5">
        {ADD_KINDS.map((k) => (
          <button key={k.kind} onClick={() => { setKind(kind === k.kind ? null : k.kind); setText(''); setPick(0); }}
            className={cn('flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition', kind === k.kind ? 'border-accent bg-accent/15 text-fg' : 'border-dashed border-line text-muted hover:border-accent/60 hover:text-fg')}>
            <Plus size={11} /><k.icon size={12} /> {k.label}
          </button>
        ))}
      </div>
      {kind && (
        <div className="relative">
          <div className="flex gap-1.5">
            {kind === 'note'
              ? <Textarea autoFocus rows={2} value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } if (e.key === 'Escape') setKind(null); }} />
              : <Input autoFocus value={text} placeholder={placeholder} onChange={(e) => { setText(e.target.value); setPick(0); }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { e.preventDefault(); submit(); }
                    if (e.key === 'Escape') setKind(null);
                    if (kind === 'song' && e.key === 'ArrowDown') { e.preventDefault(); setPick((p) => Math.min(results.length - 1, p + 1)); }
                    if (kind === 'song' && e.key === 'ArrowUp') { e.preventDefault(); setPick((p) => Math.max(0, p - 1)); }
                  }} />}
            {kind === 'media' && mediaPicker && <Button size="sm" disabled={busy} onClick={() => void pickFile()}><Upload size={13} /> Arquivo</Button>}
            {kind !== 'song' && <Button size="sm" variant="primary" disabled={!text.trim()} onClick={submit}>Pôr</Button>}
          </div>
          {kind === 'song' && (
            <div className="mt-1 overflow-hidden rounded-lg border border-line bg-surface">
              {results.map((song, i) => (
                <button key={song.id} onMouseEnter={() => setPick(i)} onClick={() => addSong(song)}
                  className={cn('flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs', i === pick ? 'bg-accent/15' : 'hover:bg-surface-2')}>
                  {song.cover_url ? <img src={song.cover_url} alt="" className="h-7 w-7 shrink-0 rounded object-cover" /> : <Music size={14} className="shrink-0 text-muted" />}
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{song.title}</span><span className="block truncate text-muted">{song.artist || '—'}</span></span>
                  <Badge tone="accent">{songVersions(song)[0]?.key || song.ibm_key}</Badge>
                </button>
              ))}
              {!results.length && <p className="px-2.5 py-2 text-xs text-muted">Nenhuma música com esse nome no repertório.</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ItemEditor({ item, onClose }: { item: ServiceItem; onClose: () => void }) {
  const s = useStudio((x) => x);
  const [draft, setDraft] = useState<ServiceItem>(item);
  const set = (p: Partial<ServiceItem>) => setDraft((d) => ({ ...d, ...p }));
  const siblings = itemsOfEvent(s, item.event_id);
  const hasChildren = siblings.some((x) => x.parent_id === item.id);
  const blocks = siblings.filter((x) => !x.parent_id && x.id !== item.id);
  const save = () => {
    const moved = (draft.parent_id ?? null) !== (item.parent_id ?? null);
    if (!moved) { s.updateServiceItem(item.id, draft); return; }
    // Mudou de bloco: vai para o fim do bloco escolhido.
    s.updateServiceItem(item.id, { ...draft, order_index: 1e6 });
    s.normalizeService(item.event_id);
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={item.parent_id ? 'Editar item' : 'Editar bloco'}
      footer={<>
        <Button variant="danger" className="mr-auto" onClick={() => { s.removeServiceItem(item.id); onClose(); }}><Trash2 size={14} /> Excluir</Button>
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="primary" onClick={() => { save(); onClose(); }}>Salvar</Button>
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
        {!hasChildren && (
          <Field label="Dentro do bloco" className="col-span-2" hint="Ex.: pôr esta música dentro do “Bloco de Louvor”.">
            <Select value={draft.parent_id ?? ''} onChange={(e) => set({ parent_id: e.target.value || null })}>
              <option value="">— Nenhum (é um bloco) —</option>
              {blocks.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
            </Select>
          </Field>
        )}
        {draft.type === 'song' && (
          <Field label="Música" className="col-span-2">
            <Select value={draft.song_id ?? ''} onChange={(e) => { const ns = s.songs.find((x) => x.id === e.target.value); set({ song_id: e.target.value, title: ns?.title ?? draft.title, song_key: undefined, version_id: undefined, duration_sec: songItemDuration(ns) }); }}>
              <option value="">—</option>{s.songs.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
            </Select>
          </Field>
        )}
        {draft.type === 'song' && draft.song_id && <SongItemFields draft={draft} set={set} />}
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

/** Tom/versão/quem puxa daquela música NESTE culto (L2). */
function SongMeta({ item }: { item: ServiceItem }) {
  const song = useStudio((x) => x.songs.find((y) => y.id === item.song_id));
  const lead = useStudio((x) => x.users.find((u) => u.id === item.lead_user_id));
  if (!song) return <div className="mt-0.5 text-[11px] text-warn">Música apagada do repertório</div>;
  const versions = songVersions(song);
  const v = versions.find((x) => x.id === item.version_id) ?? versions[0];
  const key = item.song_key || v.key || song.ibm_key;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px]">
      <Badge tone="accent">Tom {key}</Badge>
      {versions.length > 1 && <Badge>{v.name}</Badge>}
      {lead && <span className="text-muted">puxa: <b className="text-fg">{lead.name.split(' ')[0]}</b></span>}
    </div>
  );
}

function SongItemFields({ draft, set }: { draft: ServiceItem; set: (p: Partial<ServiceItem>) => void }) {
  const s = useStudio((x) => x);
  const song = s.songs.find((x) => x.id === draft.song_id);
  if (!song) return null;
  const versions = songVersions(song);
  const v = versions.find((x) => x.id === draft.version_id) ?? versions[0];
  const louvorPos = new Set(s.positions.filter((p) => p.ministry_id === MIN_LOUVOR).map((p) => p.id));
  const scheduled = new Set(s.schedules.filter((x) => x.event_id === draft.event_id && louvorPos.has(x.position_id) && x.status !== 'declined').map((x) => x.user_id));
  const people = s.users.filter((u) => u.status !== 'pending' && u.status !== 'inactive' && (scheduled.has(u.id) || (!scheduled.size && u.position_ids.some((p) => louvorPos.has(p)))));
  return (
    <>
      {versions.length > 1 && (
        <Field label="Versão">
          <Select value={v.id} onChange={(e) => set({ version_id: e.target.value,
            // tempo ainda é o da versão anterior (não foi mudado à mão): acompanha a nova versão
            ...(draft.duration_sec === songItemDuration(song, v.id) ? { duration_sec: songItemDuration(song, e.target.value) } : {}) })}>{versions.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.key})</option>)}</Select>
        </Field>
      )}
      <Field label="Tom neste culto">
        <Select value={draft.song_key ?? ''} onChange={(e) => set({ song_key: e.target.value || undefined })}>
          <option value="">{`Tom da versão (${v.key || song.ibm_key})`}</option>{ALL_KEYS.map((k) => <option key={k}>{k}</option>)}
        </Select>
      </Field>
      <Field label="Quem puxa" className={versions.length > 1 ? 'col-span-2' : ''}>
        <Select value={draft.lead_user_id ?? ''} onChange={(e) => set({ lead_user_id: e.target.value || undefined })}>
          <option value="">—</option>{people.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </Select>
      </Field>
    </>
  );
}
