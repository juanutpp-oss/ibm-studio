import { useState } from 'react';
import { Film, Image as ImageIcon, ListPlus, Trash2 } from 'lucide-react';
import { Button, cn } from '@ibm/ui';
import type { MediaLayer } from './state';
import { deleteMedia, mediaRef, useMediaLibrary, useResolvedMedia, type MediaItem } from './mediaLibrary';

function Thumb({ m }: { m: MediaItem }) {
  const url = useResolvedMedia(mediaRef(m));
  if (!url) return <div className="h-full w-full bg-surface-3" />;
  return m.kind === 'video'
    ? <video src={`${url}#t=1`} muted preload="metadata" playsInline className="h-full w-full object-cover" />
    : <img src={url} alt="" className="h-full w-full object-cover" />;
}

/** Fundos guardados neste computador (ex.: importados do Holyrics). */
export function MediaLibraryGrid({ selected, onPick, allowDelete, group, empty }: { selected?: string; onPick: (m: MediaItem) => void; allowDelete?: boolean; group?: 'fundo' | 'midia'; empty?: string }) {
  const items = useMediaLibrary(group);
  if (!items.length) return <p className="px-1 text-[11px] text-muted">{empty ?? 'Nenhum fundo guardado neste computador. Importe o backup do Holyrics (.hbac) na aba Escala › “Importar músicas”.'}</p>;
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {items.map((m) => (
        <div key={m.id} className="group relative">
          <button onClick={() => onPick(m)} title={`${m.name}${m.lowRes ? ' (baixa resolução)' : ''}`}
            className={cn('pressable relative block aspect-video w-full overflow-hidden rounded-md border', selected === mediaRef(m) ? 'border-accent ring-1 ring-accent' : 'border-line')}>
            <Thumb m={m} />
            <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1 text-[10px] text-white">{m.kind === 'video' && <Film size={9} className="mr-0.5 inline" />}{m.name}</span>
            {m.lowRes && <span className="absolute top-0.5 left-0.5 rounded bg-amber-500/90 px-1 text-[9px] font-bold text-black">baixa res.</span>}
          </button>
          {allowDelete && (
            <button className="absolute top-0.5 right-0.5 hidden rounded bg-black/70 p-0.5 text-white group-hover:block focus:block" aria-label={`Apagar ${m.name}`}
              onClick={() => { if (confirm(`Apagar "${m.name}" deste computador?`)) void deleteMedia(m.id); }}><Trash2 size={11} /></button>
          )}
        </div>
      ))}
    </div>
  );
}

/** Vídeos e fotos da igreja guardados neste computador (importados do Holyrics ou enviados): Mostrar / Fundo / Roteiro. */
export function LibraryMediaList({ onShow, onBg, onRoteiro }: { onShow: (m: MediaLayer) => void; onBg: (m: MediaItem) => void; onRoteiro: (m: MediaItem) => void }) {
  const items = useMediaLibrary('midia');
  const [q, setQ] = useState('');
  if (!items.length) return <p className="px-1 text-[11px] text-muted">Nada guardado ainda. Use “Imagens / vídeos” acima ou importe o backup do Holyrics.</p>;
  const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const list = q ? items.filter((m) => norm(m.name).includes(norm(q))) : items;
  return (
    <div className="space-y-1">
      {items.length > 8 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Buscar em ${items.length} arquivos…`} className="w-full rounded-lg border border-line-strong bg-surface-2 px-2 py-1 text-xs" />}
      <div className="max-h-72 space-y-1 overflow-y-auto">
        {list.map((m) => (
          <div key={m.id} className="flex items-center gap-1.5 rounded-lg border border-line p-1.5 text-xs">
            {m.kind === 'video' ? <Film size={14} className="shrink-0" /> : <ImageIcon size={14} className="shrink-0" />}
            <span className="flex-1 truncate" title={m.name}>{m.name}</span>
            <Button size="sm" onClick={() => onShow({ kind: m.kind, url: mediaRef(m), name: m.name, withAudio: m.kind === 'video' })}>Mostrar</Button>
            <Button size="sm" variant="ghost" onClick={() => onBg(m)}>Fundo</Button>
            <Button size="sm" variant="ghost" title="Pôr no roteiro" aria-label={`Pôr ${m.name} no roteiro`} onClick={() => onRoteiro(m)}><ListPlus size={14} /></Button>
            <button className="text-muted hover:text-danger" aria-label={`Apagar ${m.name}`} onClick={() => { if (confirm(`Apagar "${m.name}" deste computador?`)) void deleteMedia(m.id); }}><Trash2 size={12} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
