import { useMemo, useState } from 'react';
import { Minus, Music2, Plus } from 'lucide-react';
import { chordsInKey, detectChordsKey, formatDateBR, songHistory, formatClock, harmonicField, isChord, songVersions, transposeKey, type Song, playsInstrument } from '@ibm/core';
import { SongCover, VersionLinks } from './songBits';
import { useStudio } from '@ibm/data';
import { Badge, Button, Card, SectionTitle, Segmented } from './primitives';
import { Metronome } from './Metronome';
import { StudyButton } from './Estudos';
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

/** `serviceKey`/`versionId`: tom e versão escolhidos para um culto (vêm do roteiro). */
export function SongStudy({ song, serviceKey, versionId: initialVersion }: { song: Song; serviceKey?: string; versionId?: string }) {
  const versions = songVersions(song);
  const [versionId, setVersionId] = useState(versions.find((v) => v.id === initialVersion)?.id ?? versions[0].id);
  const version = versions.find((v) => v.id === versionId) ?? versions[0];
  const versionKey = version.key || song.original_key;
  const baseKey = serviceKey || versionKey;
  const [key, setKey] = useState(baseKey);
  // Quem só canta abre direto na letra; quem toca, na cifra.
  const me = useStudio((x) => x.users.find((u) => u.id === x.currentUserId));
  const allPositions = useStudio((x) => x.positions);
  const [view, setView] = useState<'cifra' | 'letra'>(() => (!me || playsInstrument(me.position_ids, allPositions) || me.role === 'admin' ? 'cifra' : 'letra'));
  const chords = version.chords_text ?? song.chords_text;
  // A cifra pode estar escrita num tom e ser tocada em outro (L1): transpõe a partir do tom ESCRITO.
  const written = version.chords_key || detectChordsKey(chords, versionKey);
  const events = useStudio((x) => x.events), items = useStudio((x) => x.serviceItems);
  const hist = useMemo(() => songHistory(song.id, events, items), [song.id, events, items]);
  const sheet = useMemo(() => chordsInKey(chords, written, key), [chords, written, key]);
  const field = harmonicField(key);
  const bpm = version.bpm; // 0 = desconhecido (não inventa BPM)
  const ts = version.time_signature || song.time_signature;
  const pickVersion = (id: string) => { const v = versions.find((x) => x.id === id); setVersionId(id); if (v && !serviceKey) setKey(v.key || song.original_key); };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-3">
        <SongCover url={song.cover_url} size={72} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-lg font-bold">{song.title}</h2>
              <p className="text-sm text-muted">{song.artist}</p>
            </div>
            <StudyButton song={song} versionId={version.id} serviceKey={serviceKey} />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge tone="accent">{serviceKey ? `Tom do culto: ${baseKey}` : `Tom: ${baseKey}`}</Badge>
            {serviceKey && serviceKey !== versionKey && <Badge>Tom da versão: {versionKey}</Badge>}
            {bpm > 0 && <Badge>{bpm} BPM</Badge>}
            <Badge>{ts}</Badge>
            {version.duration_sec > 0 && <Badge>{formatClock(version.duration_sec)}</Badge>}
            {version.tags.map((t) => <Badge key={t}>{t}</Badge>)}
          </div>
          <p className="mt-1.5 text-[11px] text-muted">
            {hist.last ? `Última vez: ${formatDateBR(hist.last)} · ${hist.count}× nos últimos 3 meses` : 'Ainda não foi tocada em nenhum culto do app'}
            {hist.next && ` · próxima: ${formatDateBR(hist.next)}`}
          </p>
        </div>
      </div>
      {versions.length > 1 && (
        <Segmented size="sm" value={version.id} onChange={pickVersion} options={versions.map((v) => ({ value: v.id, label: v.name || 'Versão' }))} className="self-start" />
      )}
      {(song.notes || version.notes) && (
        <div className="space-y-1 rounded-lg bg-surface-2 px-3 py-2 text-xs">
          {song.notes && <p>{song.notes}</p>}
          {version.notes && <p className="text-muted">{version.notes}</p>}
        </div>
      )}
      <VersionLinks version={version} />

      <Card className="flex flex-wrap items-center gap-4 p-3">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted">Transpor</span>
          <Button size="icon" variant="ghost" onClick={() => setKey(transposeKey(key, -1))} aria-label="Meio tom abaixo"><Minus size={14} /></Button>
          <span className="w-10 text-center text-lg font-bold">{key}</span>
          <Button size="icon" variant="ghost" onClick={() => setKey(transposeKey(key, 1))} aria-label="Meio tom acima"><Plus size={14} /></Button>
          {key !== baseKey && <Button size="sm" variant="ghost" onClick={() => setKey(baseKey)}>Voltar ao tom {baseKey}</Button>}
        </div>
        <div className="h-6 w-px bg-line" />
        <Metronome bpm={bpm || 72} timeSignature={ts} />
      </Card>

      <details className="group">
        <summary className="cursor-pointer list-none px-1 pb-2 text-[13px] font-semibold text-fg/85">▸ Ver os acordes do tom {key} <span className="font-normal text-muted">(campo harmônico, para quem toca)</span></summary>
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
      </details>

      <div>
        <SectionTitle right={<Segmented size="sm" value={view} onChange={setView} options={[{ value: 'cifra', label: 'Cifra' }, { value: 'letra', label: 'Letra' }]} />}>
          <span className="inline-flex items-center gap-1"><Music2 size={12} /> {view === 'cifra' ? (written === key ? `Cifra em ${key}` : `Cifra em ${key} (escrita em ${written})`) : 'Letra (slides)'}</span>
        </SectionTitle>
        <Card className="p-4">
          {view === 'cifra' ? (chords.trim() ? <ChordSheet text={sheet} /> : <p className="text-sm text-muted">Sem cifra própria nesta versão. Use o link da cifra acima ou cadastre a sua em Editar.</p>) : (
            <div className="flex flex-col gap-3">
              {!song.lyrics_slides.length && <p className="text-sm text-muted">Sem letra cadastrada para projeção.</p>}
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
