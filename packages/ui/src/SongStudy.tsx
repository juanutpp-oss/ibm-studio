import { useMemo, useState } from 'react';
import { ExternalLink, Minus, Music2, Plus } from 'lucide-react';
import { harmonicField, isChord, semitonesBetween, transposeChordSheet, transposeKey, type Song } from '@ibm/core';
import { Badge, Button, Card, SectionTitle, Segmented } from './primitives';
import { Metronome } from './Metronome';
import { cn } from './cn';

export function ChordSheet({ text, className }: { text: string; className?: string }) {
  return (
    <pre className={cn('overflow-x-auto font-mono text-[13px] leading-relaxed whitespace-pre', className)}>
      {text.split('\n').map((line, i) => {
        const tokens = line.trim().split(/\s+/).filter(Boolean);
        const chordLine = tokens.length > 0 && tokens.every((t) => isChord(t));
        if (/^\[.*\]$/.test(line.trim())) return <div key={i} className="mt-2 font-sans text-xs font-bold text-muted uppercase">{line.trim().slice(1, -1)}</div>;
        return <div key={i} className={chordLine ? 'font-bold text-accent' : ''}>{line || ' '}</div>;
      })}
    </pre>
  );
}

export function SongStudy({ song }: { song: Song }) {
  const [key, setKey] = useState(song.ibm_key || song.original_key);
  const [view, setView] = useState<'cifra' | 'letra'>('cifra');
  const st = semitonesBetween(song.original_key, key);
  const sheet = useMemo(() => transposeChordSheet(song.chords_text, st, key), [song.chords_text, st, key]);
  const field = harmonicField(key);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{song.title}</h2>
          <p className="text-sm text-muted">{song.artist}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge>Tom original: {song.original_key}</Badge>
            <Badge tone="accent">Tom IBM: {song.ibm_key}</Badge>
            <Badge>{song.bpm} BPM</Badge>
            <Badge>{song.time_signature}</Badge>
          </div>
        </div>
        <div className="flex gap-2">
          {song.youtube_url && <a href={song.youtube_url} target="_blank" rel="noreferrer"><Button size="sm"><ExternalLink size={13} /> YouTube</Button></a>}
          {song.spotify_url && <a href={song.spotify_url} target="_blank" rel="noreferrer"><Button size="sm"><ExternalLink size={13} /> Spotify</Button></a>}
        </div>
      </div>

      <Card className="flex flex-wrap items-center gap-4 p-3">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted">Transpor</span>
          <Button size="icon" variant="ghost" onClick={() => setKey(transposeKey(key, -1))} aria-label="Meio tom abaixo"><Minus size={14} /></Button>
          <span className="w-10 text-center text-lg font-bold">{key}</span>
          <Button size="icon" variant="ghost" onClick={() => setKey(transposeKey(key, 1))} aria-label="Meio tom acima"><Plus size={14} /></Button>
          {key !== song.ibm_key && <Button size="sm" variant="ghost" onClick={() => setKey(song.ibm_key)}>Voltar ao tom IBM</Button>}
        </div>
        <div className="h-6 w-px bg-line" />
        <Metronome bpm={song.bpm} timeSignature={song.time_signature} />
      </Card>

      <div>
        <SectionTitle>Campo harmônico de {key}</SectionTitle>
        <div className="grid grid-cols-7 gap-1.5">
          {field.map((d) => (
            <div key={d.degree} className={cn('rounded-lg border border-line p-2 text-center', d.fn === 'Tônica' && 'bg-accent/10', d.fn === 'Dominante' && 'bg-warn/10', d.fn === 'Subdominante' && 'bg-ok/10')}>
              <div className="text-[10px] text-muted">{d.degree}</div>
              <div className="text-sm font-bold">{d.chord}</div>
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex gap-3 px-1 text-[10px] text-muted">
          <span>■ <span className="text-accent">Tônica</span></span><span>■ <span className="text-ok">Subdominante</span></span><span>■ <span className="text-warn">Dominante</span></span>
        </div>
      </div>

      <div>
        <SectionTitle right={<Segmented size="sm" value={view} onChange={setView} options={[{ value: 'cifra', label: 'Cifra' }, { value: 'letra', label: 'Letra' }]} />}>
          <span className="inline-flex items-center gap-1"><Music2 size={12} /> {view === 'cifra' ? `Cifra em ${key}` : 'Letra (slides)'}</span>
        </SectionTitle>
        <Card className="p-4">
          {view === 'cifra' ? <ChordSheet text={sheet} /> : (
            <div className="flex flex-col gap-3">
              {song.lyrics_slides.map((sl, i) => (
                <div key={i}>
                  <div className="text-[10px] font-bold text-muted uppercase">{sl.label}</div>
                  <div className="text-sm whitespace-pre-line">{sl.text}</div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
