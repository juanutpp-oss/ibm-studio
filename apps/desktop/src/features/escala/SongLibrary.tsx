import { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { useStudio } from '@ibm/data';
import { Badge, Button, Card, Input, SongEditor, SongStudy, cn } from '@ibm/ui';
import type { Song } from '@ibm/core';

export function SongLibrary({ writable }: { writable: boolean }) {
  const songs = useStudio((s) => s.songs);
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<string | null>(songs[0]?.id ?? null);
  const [editing, setEditing] = useState<Song | 'new' | null>(null);
  const filtered = songs.filter((s) => (s.title + s.artist).toLowerCase().includes(q.toLowerCase()));
  const song = songs.find((s) => s.id === selected);
  return (
    <div className="flex gap-4">
      <div className="w-64 shrink-0 space-y-2">
        <div className="relative"><Search size={14} className="absolute top-2.5 left-2.5 text-muted" /><Input className="pl-8" placeholder="Buscar música..." value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {writable && <Button size="sm" className="w-full justify-center" onClick={() => setEditing('new')}><Plus size={14} /> Nova música</Button>}
        {filtered.map((s) => (
          <button key={s.id} onClick={() => setSelected(s.id)} className={cn('w-full rounded-lg border px-3 py-2 text-left', selected === s.id ? 'border-accent bg-accent/10' : 'border-line hover:bg-surface-2')}>
            <div className="truncate text-sm font-medium">{s.title}</div>
            <div className="flex items-center gap-1.5 text-[11px] text-muted"><Badge tone="accent">{s.ibm_key}</Badge>{s.bpm} BPM · {s.artist}</div>
          </button>
        ))}
      </div>
      <Card className="min-w-0 flex-1 p-5">
        {song ? (
          <>
            {writable && <div className="mb-2 flex justify-end"><Button size="sm" variant="ghost" onClick={() => setEditing(song)}>Editar</Button></div>}
            <SongStudy key={song.id} song={song} />
          </>
        ) : <p className="text-sm text-muted">Selecione uma música.</p>}
      </Card>
      {editing && <SongEditor song={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
