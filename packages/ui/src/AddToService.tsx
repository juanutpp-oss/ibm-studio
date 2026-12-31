import { useMemo, useState } from 'react';
import { CalendarPlus, Check, ListPlus } from 'lucide-react';
import { formatDateBR, groupServiceItems, songItemDuration, songVersions, type ID, type Song } from '@ibm/core';
import { itemsOfEvent, upcomingEvents, useStudio } from '@ibm/data';
import { Badge, Button, Dialog, Select } from './primitives';
import { cn } from './cn';

const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Pôr uma música do repertório na ordem de um culto: escolhe o culto e em qual bloco (ex.: Bloco de Louvor). */
export function AddToServiceDialog({ song, onClose }: { song: Song; onClose: () => void }) {
  const s = useStudio((x) => x);
  const events = useMemo(() => upcomingEvents(s, todayISO()).slice(0, 12), [s]);
  const [eventId, setEventId] = useState<ID | null>(s.activeEventId && events.some((e) => e.id === s.activeEventId) ? s.activeEventId : events[0]?.id ?? null);
  const groups = eventId ? groupServiceItems(itemsOfEvent(s, eventId)) : [];
  const guess = groups.find((g) => /louvor|adora/.test(norm(g.block.title)))?.block.id ?? '';
  const [blockId, setBlockId] = useState<string | null>(null); // null = ainda não escolheu (usa o palpite)
  const chosen = blockId ?? guess;
  const versions = songVersions(song);
  const [versionId, setVersionId] = useState(versions[0]?.id ?? '');
  const [done, setDone] = useState<string | null>(null);
  const already = eventId ? itemsOfEvent(s, eventId).some((i) => i.song_id === song.id) : false;

  const add = () => {
    if (!eventId) return;
    s.addServiceItem(eventId, { type: 'song', title: song.title, song_id: song.id, duration_sec: songItemDuration(song, versionId), parent_id: chosen || null, version_id: versions.length > 1 ? versionId : undefined });
    const ev = events.find((e) => e.id === eventId);
    const g = groups.find((x) => x.block.id === chosen);
    setDone(`“${song.title}” entrou em ${ev?.title ?? 'culto'} (${ev ? formatDateBR(ev.date_time) : ''})${g ? ` › ${g.block.title}` : ''}.`);
  };

  return (
    <Dialog open onClose={onClose} title={<span className="flex items-center gap-2"><ListPlus size={16} /> Adicionar à ordem de culto</span>}
      footer={done
        ? <Button variant="primary" onClick={onClose}>Fechar</Button>
        : <><Button onClick={onClose}>Cancelar</Button><Button variant="primary" disabled={!eventId} onClick={add}><CalendarPlus size={14} /> Adicionar</Button></>}>
      {done ? (
        <p className="flex items-start gap-2 text-sm"><Check size={16} className="mt-0.5 shrink-0 text-ok" />{done}</p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="text-sm"><b>{song.title}</b>{song.artist && <span className="text-muted"> · {song.artist}</span>}</div>
          <div>
            <div className="mb-1.5 text-xs font-semibold text-muted">Qual culto?</div>
            {!events.length && <p className="text-xs text-muted">Nenhum culto pela frente. Crie um na aba Escala.</p>}
            <div className="flex flex-col gap-1">
              {events.map((e) => (
                <button key={e.id} onClick={() => { setEventId(e.id); setBlockId(null); }}
                  className={cn('flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition', eventId === e.id ? 'border-accent bg-accent/10' : 'border-line hover:border-accent/50')}>
                  <span className="flex-1 font-medium">{e.title}</span>
                  <span className="text-xs text-muted">{formatDateBR(e.date_time, { weekday: true, time: true })}</span>
                </button>
              ))}
            </div>
          </div>
          {eventId && (
            <div>
              <div className="mb-1.5 text-xs font-semibold text-muted">Em qual momento?</div>
              <div className="flex flex-wrap gap-1.5">
                {groups.map((g) => (
                  <button key={g.block.id} onClick={() => setBlockId(g.block.id)}
                    className={cn('rounded-lg border px-2.5 py-1 text-xs transition', chosen === g.block.id ? 'border-accent bg-accent/15 font-semibold' : 'border-line hover:border-accent/50')}>
                    {g.block.title}{g.children.length > 0 && <span className="text-muted"> · {g.children.length}</span>}
                  </button>
                ))}
                <button onClick={() => setBlockId('')}
                  className={cn('rounded-lg border border-dashed px-2.5 py-1 text-xs transition', chosen === '' ? 'border-accent bg-accent/15 font-semibold' : 'border-line text-muted hover:border-accent/50')}>
                  No fim, como bloco próprio
                </button>
              </div>
              {!groups.length && <p className="mt-1 text-[11px] text-muted">Este culto ainda não tem blocos: a música entra sozinha. Dá para organizar depois em Escala › Ordem de Culto.</p>}
            </div>
          )}
          {versions.length > 1 && (
            <div>
              <div className="mb-1.5 text-xs font-semibold text-muted">Versão</div>
              <Select value={versionId} onChange={(e) => setVersionId(e.target.value)}>{versions.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.key})</option>)}</Select>
            </div>
          )}
          {already && <Badge tone="warn" className="self-start">Esta música já está na ordem deste culto</Badge>}
        </div>
      )}
    </Dialog>
  );
}

/** Botão que abre o diálogo acima. */
export function AddToServiceButton({ song, size = 'sm' }: { song: Song; size?: 'sm' | 'md' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size={size} onClick={() => setOpen(true)} title="Pôr esta música na ordem de um culto"><ListPlus size={13} /> Ordem de culto</Button>
      {open && <AddToServiceDialog song={song} onClose={() => setOpen(false)} />}
    </>
  );
}
