import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { useStudio } from '@ibm/data';
import { Button, CifraImporter, Card, AddToServiceButton, RepertoireList, Segmented, SongForm, SongStudy } from '@ibm/ui';

export function SongLibrary({ writable }: { writable: boolean }) {
  const songs = useStudio((s) => s.songs);
  const [selected, setSelected] = useState<string | null>(songs[0]?.id ?? null);
  const [editing, setEditing] = useState(false);
  const song = songs.find((s) => s.id === selected);
  const [view, setView] = useState<'rep' | 'importar'>('rep');
  const toggle = <Segmented size="sm" value={view} onChange={setView} options={[{ value: 'rep', label: `Repertório (${songs.length})` }, ...(writable ? [{ value: 'importar' as const, label: 'Importar cifras (PDF)' }] : [])]} />;
  if (view === 'importar') return <div className="flex h-[calc(100vh-190px)] min-h-[480px] flex-col gap-3">{toggle}<CifraImporter className="min-h-0 flex-1" onDone={(id) => { if (id) setSelected(id); setView('rep'); }} /></div>;
  return (
    <div className="flex h-[calc(100vh-190px)] min-h-[480px] flex-col gap-3">{toggle}
    <div className="flex min-h-0 flex-1 gap-4">
      <RepertoireList writable={writable} selectedId={selected} onOpen={setSelected} className="w-96 shrink-0" />
      <Card className="min-w-0 flex-1 overflow-y-auto p-5">
        {song ? (
          <>
            {writable && <div className="mb-2 flex justify-end gap-2"><AddToServiceButton song={song} /><Button size="sm" onClick={() => setEditing(true)}><Pencil size={13} /> Editar</Button></div>}
            <SongStudy key={song.id + (song.versions?.length ?? 0)} song={song} />
          </>
        ) : <p className="text-sm text-muted">Selecione uma música.</p>}
      </Card>
      {editing && song && <SongForm song={song} onClose={() => setEditing(false)} />}
    </div>
    </div>
  );
}
