import { useMemo, useRef, useState } from 'react';
import {
  ChevronLeft, Copy, ExternalLink, FileUp, Folder, Hand, ImagePlus, Loader2, Paperclip, Pencil, Plus, Search, Trash2, User, X, Zap,
  MoreVertical, ListPlus, Clock, AudioLines, FileAudio, Headphones } from 'lucide-react';
import {
  ALL_KEYS, NOTES_MAX, SONG_TAGS, isSameSong, VERSION_NAME_MAX, formatClock, newVersion, parseImportLines, songVersions, suggestReferences,
  syncLegacyFields, tapTempo, uid, type Song, type SongAttachment, type SongVersion,
  lyricsTextToSlides,
  detectChordsKey,
} from '@ibm/core';
import {
  coverFromFile, emptySong, removeSongFile, searchLyrics, searchTracks, songFromHit, trackBpm, uploadSongFile, useStudio, type TrackHit,
  studioStore, fillSongDurations, songsWithoutDuration, type DurationProgress, useStems, useSongAudio } from '@ibm/data';
import { Badge, Button, Dialog, Field, Input, Segmented, Select, Textarea } from './primitives';
import { cn } from './cn';
import { openExternal } from './external';
import { ChordSheet } from './SongStudy';
import { lyricsToSlides, slidesToLyrics } from './SongEditor';
import { useContextMenu } from './ContextMenu';
import { AttachmentButton, REF_META, RefIcons, SongCover } from './songBits';
import { AddToServiceDialog } from './AddToService';

const KEYS = ALL_KEYS.flatMap((k) => [k, `${k}m`]);
const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const withScheme = (u: string) => { const t = u.trim(); return !t || /^https?:\/\//i.test(t) ? t : `https://${t.replace(/^[a-z][a-z0-9+.-]*:\/*/i, '')}`; };

function Counter({ value, max }: { value: string; max: number }) {
  return <span className={cn('self-end text-[10px]', value.length >= max ? 'text-warn' : 'text-muted')}>{value.length}/{max}</span>;
}

// =====================================================================================
// Lista do repertório
// =====================================================================================

type Tab = 'musicas' | 'estudo' | 'pastas' | 'artistas';

/** Letra automática (LRCLIB). Em caso de erro ou sem correspondência, devolve null. */
async function findLyrics(title: string, artist: string): Promise<string | null> {
  try { return (await searchLyrics(title, artist)).find((x) => isSameSong({ title, artist }, x))?.lyrics ?? null; } catch { return null; }
}

export function RepertoireList({ writable, selectedId, onOpen, className }: {
  writable: boolean; selectedId?: string | null; onOpen: (id: string) => void; className?: string;
}) {
  const songs = useStudio((s) => s.songs);
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(150); // desenha aos poucos (repertórios grandes, ex.: 1500 músicas)
  const [tab, setTab] = useState<Tab>('musicas');
  const stemSets = useStems((x) => x.sets);
  const audioSets = useSongAudio((x) => x.sets);
  const studyCount = songs.filter((s) => stemSets[s.id] || audioSets[s.id]).length;
  const [filter, setFilter] = useState<{ kind: 'folder' | 'artist'; value: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Song | null>(null);
  const [edit, setEdit] = useState<Song | null>(null);
  const [toService, setToService] = useState<Song | null>(null);
  const menu = useContextMenu();
  const songMenu = (x: Song) => [
    { label: 'Abrir', icon: <Search size={14} />, onClick: () => onOpen(x.id) },
    { label: 'Adicionar à ordem de culto', icon: <ListPlus size={14} />, onClick: () => setToService(x) },
    { label: 'Editar música', icon: <Pencil size={14} />, onClick: () => setEdit(x) },
    { label: 'Excluir do repertório', icon: <Trash2 size={14} />, danger: true, onClick: () => { deleteSongConfirm(x); } },
  ];

  const sorted = useMemo(() => [...songs].sort((a, b) => a.title.localeCompare(b.title, 'pt-BR')), [songs]);
  const folders = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of songs) { const f = s.folder?.trim() || 'Sem pasta'; m.set(f, (m.get(f) ?? 0) + 1); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
  }, [songs]);
  const artists = useMemo(() => {
    const m = new Map<string, Song[]>();
    for (const s of songs) { const a = s.artist.trim() || 'Sem artista'; m.set(a, [...(m.get(a) ?? []), s]); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
  }, [songs]);

  const nq = norm(q.trim());
  const visible = sorted.filter((s) => {
    if (tab === 'estudo' && !stemSets[s.id] && !audioSets[s.id]) return false;
    if (filter?.kind === 'folder' && (s.folder?.trim() || 'Sem pasta') !== filter.value) return false;
    if (filter?.kind === 'artist' && (s.artist.trim() || 'Sem artista') !== filter.value) return false;
    if (!nq) return true;
    const tags = songVersions(s).flatMap((v) => v.tags).join(' ');
    return norm(`${s.title} ${s.artist} ${s.folder ?? ''} ${tags}`).includes(nq);
  });

  return (
    <div className={cn('flex min-h-0 flex-col gap-3', className)}>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={14} className="absolute top-2.5 left-2.5 text-muted" />
          <Input className="pl-8" placeholder="Título, artista ou classificação" value={q} onChange={(e) => { setQ(e.target.value); if (tab !== 'musicas') setTab('musicas'); }} aria-label="Buscar no repertório" />
        </div>
        {writable && <Button variant="primary" onClick={() => setAdding(true)}><Plus size={15} /> Música</Button>}
      </div>
      <Segmented value={tab} onChange={(t) => { setTab(t); if (t !== 'musicas' && t !== 'estudo') setFilter(null); }} className="w-full [&>button]:flex-1"
        options={[
          { value: 'musicas', label: <>Músicas <span className="text-accent">{songs.length}</span></> },
          { value: 'estudo', label: <span title="Músicas com áudio ou faixas separadas para estudar"><Headphones size={12} className="mr-1 inline" />Para estudo <span className="text-accent">{studyCount}</span></span> },
          { value: 'pastas', label: <>Pastas <span className="text-accent">{folders.length}</span></> },
          { value: 'artistas', label: <>Artistas <span className="text-accent">{artists.length}</span></> },
        ]} />
      {writable && <DurationFiller songs={songs} />}

      {tab === 'musicas' && filter && (
        <div className="flex items-center gap-2 text-xs">
          <Badge tone="accent" className="inline-flex items-center gap-1">
            {filter.kind === 'folder' ? <Folder size={11} /> : <User size={11} />} {filter.value}
            <button onClick={() => setFilter(null)} aria-label="Limpar filtro"><X size={11} /></button>
          </Badge>
          <span className="text-muted">{visible.length} música(s)</span>
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
        {tab === 'estudo' && !visible.length && <p className="p-6 text-center text-sm text-muted">Nenhuma música com áudio para estudo ainda. Na aba <b>Estudos</b>, abra o MP3 ou cole o link do YouTube da música.</p>}
        {(tab === 'musicas' || tab === 'estudo') && visible.slice(0, limit).map((s) => {
          const vs = songVersions(s);
          const tags = [...new Set(vs.flatMap((v) => v.tags))];
          return (
            <div key={s.id} className={cn('group flex w-full items-center rounded-xl transition', selectedId === s.id ? 'bg-accent/10 ring-1 ring-accent' : 'hover:bg-surface-2')}
              onContextMenu={writable ? (e) => menu.open(e, songMenu(s)) : undefined}>
              <button onClick={() => onOpen(s.id)} className="flex min-w-0 flex-1 items-center gap-3 p-2 text-left">
                <SongCover url={s.cover_url} size={44} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{s.title}</div>
                  <div className="truncate text-xs text-muted">{[s.artist, tags.join(', ')].filter(Boolean).join(' · ')}</div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="flex items-center gap-1">{vs[0].duration_sec > 0 && <span className="text-[11px] text-muted tabular-nums">{formatClock(vs[0].duration_sec)}</span>}<span className="rounded-full bg-surface-3 px-2 py-0.5 text-[11px] font-bold">{vs[0].key}</span></span>
                  <span className="flex items-center gap-1">
                    {stemSets[s.id] ? <span title="Faixas separadas prontas (Estudos)"><AudioLines size={13} className="text-ok" /></span> : audioSets[s.id] && <span title="Áudio disponível para estudo"><FileAudio size={13} className="text-accent" /></span>}
                    <RefIcons song={s} />
                  </span>
                </div>
              </button>
              {writable && (
                <button className="mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface-3 hover:text-fg"
                  aria-label={`Opções de ${s.title}`} title="Ordem de culto, editar ou excluir"
                  onClick={(e) => menu.open(e, songMenu(s))}><MoreVertical size={18} /></button>
              )}
            </div>
          );
        })}
        {tab === 'musicas' && visible.length > limit && (
          <button onClick={() => setLimit((n) => n + 300)} className="w-full rounded-xl border border-dashed border-line py-2 text-xs text-muted hover:text-fg">Mostrar mais ({visible.length - limit} restantes) — ou use a busca</button>
        )}
        {tab === 'musicas' && !visible.length && (
          <p className="py-8 text-center text-sm text-muted">{songs.length ? 'Nenhuma música encontrada.' : 'O repertório está vazio.'}{writable && ' Toque em "+ Música" para adicionar.'}</p>
        )}
        {tab === 'pastas' && folders.map(([f, n]) => (
          <button key={f} onClick={() => { setFilter({ kind: 'folder', value: f }); setTab('musicas'); }} className="flex w-full items-center gap-3 rounded-xl p-3 text-left hover:bg-surface-2">
            <Folder size={20} className="text-accent" /><span className="flex-1 text-sm font-medium">{f}</span><Badge>{n}</Badge>
          </button>
        ))}
        {tab === 'pastas' && <p className="px-2 pt-2 text-[11px] text-muted">Defina a pasta de cada música em Editar → Pasta.</p>}
        {tab === 'artistas' && artists.map(([a, list]) => (
          <button key={a} onClick={() => { setFilter({ kind: 'artist', value: a }); setTab('musicas'); }} className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-surface-2">
            <SongCover url={list.find((s) => s.cover_url)?.cover_url} size={40} className="rounded-full" /><span className="flex-1 text-sm font-medium">{a}</span><Badge>{list.length}</Badge>
          </button>
        ))}
      </div>

      <AddSongDialog open={adding} onClose={() => setAdding(false)} onPick={(s) => { setAdding(false); setDraft(s); }} />
      {draft && <SongForm song={draft} isNew onClose={() => setDraft(null)} onSaved={(id) => { setDraft(null); onOpen(id); }} />}
      {edit && <SongForm song={edit} onClose={() => setEdit(null)} />}
      {toService && <AddToServiceDialog song={toService} onClose={() => setToService(null)} />}
      {menu.node}
    </div>
  );
}

// =====================================================================================
// Adicionar música: busca (Deezer), cadastro manual e importação
// =====================================================================================

export function AddSongDialog({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (song: Song) => void }) {
  const songs = useStudio((s) => s.songs);
  const upsert = useStudio((s) => s.upsert);
  const [mode, setMode] = useState<'buscar' | 'importar'>('buscar');
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<TrackHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importText, setImportText] = useState('');
  const [useDeezer, setUseDeezer] = useState(true);
  const [progress, setProgress] = useState<string | null>(null);

  const search = async () => {
    if (!q.trim()) return;
    setBusy(true); setError(null);
    try { setHits(await searchTracks(q)); } catch (e) { setError((e as Error).message); setHits(null); } finally { setBusy(false); }
  };
  const exists = (h: TrackHit) => songs.some((s) => s.deezer_id === h.id || (norm(s.title) === norm(h.titleShort) && norm(s.artist) === norm(h.artist)));
  const pick = async (h: TrackHit) => {
    setPicking(h.id);
    const [bpm, lyr] = await Promise.all([trackBpm(h.id), findLyrics(h.titleShort || h.title, h.artist)]);
    setPicking(null);
    const song = songFromHit(h, bpm);
    onPick(lyr ? { ...song, lyrics_slides: lyricsTextToSlides(lyr) } : song);
  };
  const runImport = async () => {
    const lines = parseImportLines(importText);
    if (!lines.length) return;
    setError(null);
    let done = 0, found = 0;
    for (const l of lines) {
      setProgress(`Importando ${done + 1} de ${lines.length}...`);
      let song: Song | null = null;
      if (useDeezer) {
        try {
          const hits = await searchTracks(`${l.title} ${l.artist}`.trim(), 5);
          const h = hits.find((x) => isSameSong(l, { title: x.titleShort, artist: x.artist }));
          if (h) { song = { ...songFromHit(h, null), title: l.title || h.titleShort, artist: l.artist || h.artist }; found++; }
        } catch { /* sem internet ou sem resultado: cadastra só com o que veio na linha */ }
      }
      if (song && !song.lyrics_slides.length) {
        const lyr = await findLyrics(song.title, song.artist);
        if (lyr) song = { ...song, lyrics_slides: lyricsTextToSlides(lyr) };
      }
      if (!song) {
        song = emptySong(l.title, l.artist);
        song.versions![0].refs = suggestReferences(l.title, l.artist);
      }
      upsert('songs', syncLegacyFields(song));
      done++;
    }
    setProgress(`${done} música(s) importada(s)${useDeezer ? `, ${found} com dados do Deezer` : ''}. Confira o tom de cada uma.`);
    setImportText('');
  };

  const close = () => { setProgress(null); setError(null); onClose(); };
  return (
    <Dialog open={open} onClose={close} title={mode === 'buscar' ? 'Adicionar música' : 'Importar músicas'} className="max-w-2xl">
      {mode === 'buscar' ? (
        <div className="space-y-4">
          <div className="space-y-2 rounded-xl border border-line p-3">
            <p className="text-xs text-muted">Pesquise pelo título ou artista: capa, duração e links (letra, cifra, áudio, vídeo) são preenchidos para você. O tom você confirma na edição.</p>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void search(); }}>
              <Input autoFocus placeholder="Pesquisar" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Pesquisar música" />
              <Button type="submit" variant="primary" size="icon" disabled={busy || !q.trim()} aria-label="Buscar">{busy ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}</Button>
            </form>
            <p className="text-[10px] text-muted">Dados de busca: Deezer.</p>
          </div>
          {error && <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">{error}</p>}
          {hits && !hits.length && <p className="text-center text-sm text-muted">Nada encontrado. Tente outro termo ou cadastre manualmente.</p>}
          {hits && hits.length > 0 && (
            <div className="space-y-1">
              {hits.map((h) => (
                <div key={h.id} className="flex items-center gap-3 rounded-xl p-2 hover:bg-surface-2">
                  <SongCover url={h.cover} size={48} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{h.title}</div>
                    <div className="truncate text-xs text-muted">{h.artist} · {h.album} · {formatClock(h.duration)}</div>
                    {exists(h) && <div className="text-[10px] text-warn">Já está no repertório</div>}
                  </div>
                  <Button size="sm" variant="primary" disabled={!!picking} onClick={() => void pick(h)}>
                    {picking === h.id ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Adicionar
                  </Button>
                </div>
              ))}
            </div>
          )}
          <div className="space-y-2 border-t border-line pt-3">
            <button onClick={() => onPick(emptySong(q.trim()))} className="flex w-full items-center gap-3 rounded-xl bg-surface-2 p-3 text-left text-sm font-medium hover:bg-surface-3"><Plus size={16} /> Cadastrar manualmente</button>
            <button onClick={() => setMode('importar')} className="flex w-full items-center gap-3 rounded-xl bg-surface-2 p-3 text-left text-sm font-medium hover:bg-surface-3"><FileUp size={16} /> Importar músicas</button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <button onClick={() => setMode('buscar')} className="flex items-center gap-1 text-xs text-muted hover:text-fg"><ChevronLeft size={14} /> Voltar</button>
          <Field label="Uma música por linha: Título - Artista" hint="Exemplo: Bondade de Deus - Isaías Saad. Também aceita ; ou | como separador, ou só o título.">
            <Textarea rows={10} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={'Bondade de Deus - Isaías Saad\nAmor do Pai - Aline Barros'} />
          </Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={useDeezer} onChange={(e) => setUseDeezer(e.target.checked)} /> Completar com dados do Deezer (capa, duração e links)</label>
          <Button variant="primary" disabled={!importText.trim() || (progress?.startsWith('Importando') ?? false)} onClick={() => void runImport()}><FileUp size={14} /> Importar {parseImportLines(importText).length || ''}</Button>
          {progress && <p className="rounded-lg bg-surface-2 px-3 py-2 text-xs">{progress}</p>}
        </div>
      )}
    </Dialog>
  );
}

// =====================================================================================
// Nova música / Editar música
/** Exclui a música do repertório (com confirmação) e apaga os anexos dela. */
export function deleteSongConfirm(song: Song): boolean {
  if (!confirm(`Excluir "${song.title}" do repertório? Isso não tem volta.`)) return false;
  songVersions(song).flatMap((v) => v.attachments).forEach((a) => void removeSongFile(a));
  studioStore.getState().remove('songs', song.id);
  return true;
}

// =====================================================================================

export function SongForm({ song, isNew, onClose, onSaved }: { song: Song; isNew?: boolean; onClose: () => void; onSaved?: (id: string) => void }) {
  const upsert = useStudio((x) => x.upsert);
  const scenes = useStudio((x) => x.scenes);
  const songs = useStudio((x) => x.songs);
  const [d, setD] = useState<Song>(() => ({ ...song, notes: song.notes ?? '', versions: songVersions(song).map((v) => ({ ...v })) }));
  const [lyrics, setLyrics] = useState(slidesToLyrics(song.lyrics_slides));
  const [editing, setEditing] = useState<{ v: SongVersion; isNew: boolean } | null>(null);
  const [coverErr, setCoverErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (p: Partial<Song>) => setD((x) => ({ ...x, ...p }));
  const versions = d.versions!;
  const folders = [...new Set(songs.map((s) => s.folder?.trim()).filter(Boolean))] as string[];
  const valid = d.title.trim() && d.artist.trim();

  const save = () => {
    const final = syncLegacyFields({ ...d, title: d.title.trim(), artist: d.artist.trim(), folder: d.folder?.trim() || undefined, lyrics_slides: lyricsToSlides(lyrics) });
    // Anexos que saíram de todas as versões: apaga do armazenamento.
    const kept = new Set(versions.flatMap((v) => v.attachments.map((a) => a.path)));
    songVersions(song).flatMap((v) => v.attachments).filter((a) => !kept.has(a.path)).forEach((a) => void removeSongFile(a));
    upsert('songs', final);
    onSaved?.(final.id);
    onClose();
  };
  const del = () => { if (deleteSongConfirm(song)) onClose(); };
  const putVersion = (v: SongVersion) => set({ versions: versions.some((x) => x.id === v.id) ? versions.map((x) => (x.id === v.id ? v : x)) : [...versions, v] });
  const onCover = async (f?: File) => {
    if (!f) return;
    setCoverErr(null);
    try { set({ cover_url: await coverFromFile(f) }); } catch (e) { setCoverErr((e as Error).message); }
  };

  return (
    <Dialog open onClose={() => { if (!editing) onClose(); }} title={isNew ? 'Nova música' : 'Editar música'} className="max-w-2xl"
      footer={<>
        {!isNew && <Button variant="danger" className="mr-auto" onClick={del}><Trash2 size={14} /> Excluir</Button>}
        <Button onClick={onClose}>Cancelar</Button>
        <Button variant="primary" disabled={!valid} onClick={save}>Salvar</Button>
      </>}>
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <SongCover url={d.cover_url} size={88} />
          <div className="space-y-1.5">
            <div className="text-xs font-medium">Capa do álbum</div>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" onClick={() => fileRef.current?.click()}><ImagePlus size={13} /> Alterar imagem</Button>
              {d.cover_url && <Button size="sm" variant="ghost" onClick={() => set({ cover_url: undefined })}>Remover</Button>}
            </div>
            {coverErr && <p className="text-[11px] text-danger">{coverErr}</p>}
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { void onCover(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Título *"><Input value={d.title} onChange={(e) => set({ title: e.target.value })} /></Field>
          <Field label="Artista *"><Input value={d.artist} onChange={(e) => set({ artist: e.target.value })} /></Field>
        </div>
        <Field label="Observações gerais">
          <Textarea rows={2} maxLength={NOTES_MAX} value={d.notes} onChange={(e) => set({ notes: e.target.value })} />
          <Counter value={d.notes ?? ''} max={NOTES_MAX} />
        </Field>
        <Field label="Pasta (opcional)" hint="Agrupa músicas na aba Pastas. Ex.: Natal, Ceia, Jovens.">
          <Input list="ibm-song-folders" value={d.folder ?? ''} onChange={(e) => set({ folder: e.target.value })} />
          <datalist id="ibm-song-folders">{folders.map((f) => <option key={f} value={f} />)}</datalist>
        </Field>

        <div>
          <div className="mb-2 flex items-center gap-3">
            <span className="text-sm font-semibold">Versões {versions.length}</span>
            <button className="flex items-center gap-1 text-xs font-medium text-accent" onClick={() => setEditing({
              isNew: true,
              v: newVersion({ name: '', key: versions[0]?.key ?? 'C', tags: versions[0]?.tags ?? [], duration_sec: versions[0]?.duration_sec ?? 0, refs: { ...versions[0]?.refs } }),
            })}><Plus size={13} /> Adicionar</button>
          </div>
          <div className="space-y-2">
            {versions.map((v) => (
              <div key={v.id} className="overflow-hidden rounded-xl border border-line">
                <div className="flex items-start gap-3 p-3">
                  <div className="min-w-0 flex-1 space-y-0.5 text-xs">
                    <div className="text-sm font-semibold">{v.name || 'Sem nome'}</div>
                    <div><b>Classificações:</b> {v.tags.join(', ') || '—'}</div>
                    <div><b>Tom:</b> {v.key} {v.bpm > 0 && <> · <b>BPM:</b> {v.bpm}</>} {v.duration_sec > 0 && <> · <b>Duração:</b> {formatClock(v.duration_sec)}</>}</div>
                    {v.attachments.length > 0 && <div className="flex items-center gap-1 text-muted"><Paperclip size={11} /> {v.attachments.length} arquivo(s)</div>}
                  </div>
                  <RefIcons song={{ ...d, versions: [v], lyrics_slides: [] }} />
                </div>
                <div className="flex justify-end gap-1 bg-surface-2 px-2 py-1">
                  <Button size="sm" variant="ghost" onClick={() => setEditing({ isNew: true, v: { ...v, id: uid('ver'), name: `${v.name} (cópia)`.slice(0, VERSION_NAME_MAX), attachments: [] } })}><Copy size={13} /> Clonar</Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditing({ isNew: false, v })}><Pencil size={13} /> Editar</Button>
                  {versions.length > 1 && <Button size="sm" variant="ghost" onClick={() => { if (confirm(`Excluir a versão "${v.name}"?`)) set({ versions: versions.filter((x) => x.id !== v.id) }); }}><Trash2 size={13} /></Button>}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-muted">A 1ª versão define o tom e o BPM usados na escala e na projeção.</p>
        </div>

        <details className="rounded-xl border border-line p-3">
          <summary className="cursor-pointer text-sm font-semibold">Projeção e iluminação</summary>
          <div className="mt-3 space-y-3">
            <Field label="Letra para projeção" hint="Linha em branco separa os slides; use [Refrão] para rotular. Cole somente letras que a igreja pode usar.">
              <Textarea rows={8} value={lyrics} onChange={(e) => setLyrics(e.target.value)} className="font-mono text-xs" />
            </Field>
            <Field label="Cena de luz padrão">
              <Select value={d.default_light_scene_id ?? ''} onChange={(e) => set({ default_light_scene_id: e.target.value || undefined })}>
                <option value="">— Nenhuma —</option>{scenes.map((sc) => <option key={sc.id} value={sc.id}>{sc.name}</option>)}
              </Select>
            </Field>
          </div>
        </details>
      </div>
      {editing && (
        <VersionEditor initial={editing.v} isNew={editing.isNew} songId={d.id} title={d.title} artist={d.artist}
          onClose={() => setEditing(null)} onSave={(v) => { putVersion(v); setEditing(null); }} />
      )}
    </Dialog>
  );
}

// =====================================================================================
// Editar versão
// =====================================================================================

export function VersionEditor({ initial, isNew, songId, title, artist, onSave, onClose }: {
  initial: SongVersion; isNew?: boolean; songId: string; title: string; artist: string; onSave: (v: SongVersion) => void; onClose: () => void;
}) {
  const [v, setV] = useState<SongVersion>(() => ({ ...initial, refs: { ...initial.refs }, extra_refs: initial.extra_refs.map((r) => ({ ...r })), attachments: [...initial.attachments] }));
  const [customTag, setCustomTag] = useState('');
  const [taps, setTaps] = useState<number[]>([]);
  const [chordView, setChordView] = useState<'editar' | 'ver'>('editar');
  const [info, setInfo] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (p: Partial<SongVersion>) => setV((x) => ({ ...x, ...p }));
  const h = Math.floor(v.duration_sec / 3600), m = Math.floor((v.duration_sec % 3600) / 60), s = v.duration_sec % 60;
  const setDur = (hh: number, mm: number, ss: number) => set({ duration_sec: Math.max(0, (hh || 0) * 3600 + (mm || 0) * 60 + (ss || 0)) });
  const allTags = [...SONG_TAGS, ...v.tags.filter((t) => !SONG_TAGS.includes(t))];

  const tap = () => {
    const now = performance.now();
    const next = [...taps.filter((t) => now - t < 3000), now];
    setTaps(next);
    const bpm = tapTempo(next);
    if (bpm) set({ bpm });
  };
  const autofill = () => {
    const sug = suggestReferences(title, artist);
    const refs = { ...v.refs };
    let n = 0;
    for (const k of ['lyrics', 'chords', 'audio', 'video'] as const) if (!refs[k] && sug[k]) { refs[k] = sug[k]; n++; }
    set({ refs });
    setInfo(n ? `${n} link(s) preenchido(s). Abra cada um para conferir se é a música certa.` : 'Todos os links já estavam preenchidos.');
  };
  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true); setFileErr(null);
    try {
      const added: SongAttachment[] = [];
      for (const f of Array.from(files)) added.push(await uploadSongFile(f, songId));
      setV((x) => ({ ...x, attachments: [...x.attachments, ...added] }));
    } catch (e) { setFileErr((e as Error).message); } finally { setUploading(false); }
  };
  const save = () => onSave({
    ...v, name: v.name.trim() || 'Original',
    refs: Object.fromEntries(Object.entries(v.refs).map(([k, u]) => [k, withScheme(u ?? '') || undefined])),
    extra_refs: v.extra_refs.filter((r) => r.url.trim()).map((r) => ({ label: r.label.trim() || 'Link', url: withScheme(r.url) })),
  });

  return (
    <Dialog open onClose={onClose} title={isNew ? 'Nova versão' : 'Editar versão'} className="max-w-2xl"
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={save}>Salvar versão</Button></>}>
      <div className="space-y-4">
        <div className="text-sm"><b>{title || 'Música sem título'}</b> <span className="text-muted">· {artist}</span></div>
        <Field label="Nome da versão">
          <Input maxLength={VERSION_NAME_MAX} placeholder="Original, Acústico, Tom feminino..." value={v.name} onChange={(e) => set({ name: e.target.value })} />
          <Counter value={v.name} max={VERSION_NAME_MAX} />
        </Field>
        <div>
          <div className="mb-1.5 text-xs font-medium text-muted">Classificações</div>
          <div className="flex flex-wrap gap-1.5">
            {allTags.map((t) => {
              const on = v.tags.includes(t);
              return <button key={t} onClick={() => set({ tags: on ? v.tags.filter((x) => x !== t) : [...v.tags, t] })}
                className={cn('rounded-full border px-2.5 py-1 text-xs', on ? 'border-accent bg-accent/15 text-accent' : 'border-line text-muted hover:text-fg')} aria-pressed={on}>{t}</button>;
            })}
            <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); const t = customTag.trim(); if (t && !v.tags.includes(t)) set({ tags: [...v.tags, t] }); setCustomTag(''); }}>
              <Input className="h-7 w-28 text-xs" placeholder="Outra..." value={customTag} onChange={(e) => setCustomTag(e.target.value)} />
            </form>
          </div>
        </div>
        <Field label="Observações">
          <Textarea rows={2} maxLength={NOTES_MAX} value={v.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Ex.: começa só voz e violão; repetir refrão 2x" />
          <Counter value={v.notes} max={NOTES_MAX} />
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Field label="Tom (tocar em)"><Select value={v.key} onChange={(e) => set({ key: e.target.value })}>{KEYS.map((k) => <option key={k}>{k}</option>)}</Select></Field>
          <Field label="Cifra escrita em"><Select value={v.chords_key ?? ''} onChange={(e) => set({ chords_key: e.target.value || undefined })} title="Em que tom a cifra colada está escrita. Detectar = pela linha “Tom:” ou pelo 1º acorde.">
            <option value="">{`Detectar (${detectChordsKey(v.chords_text, v.key)})`}</option>{KEYS.map((k) => <option key={k}>{k}</option>)}</Select></Field>
          <Field label="BPM">
            <div className="flex gap-1">
              <Input type="number" min={0} max={300} value={v.bpm || ''} onChange={(e) => set({ bpm: Math.max(0, +e.target.value || 0) })} />
              <Button size="icon" onClick={tap} title="Toque no ritmo da música para medir o BPM" aria-label="Medir BPM tocando"><Hand size={15} /></Button>
            </div>
          </Field>
          <Field label="Compasso"><Select value={v.time_signature ?? '4/4'} onChange={(e) => set({ time_signature: e.target.value })}>{['4/4', '3/4', '6/8', '2/4', '12/8'].map((k) => <option key={k}>{k}</option>)}</Select></Field>
          <Field label={`Duração ${formatClock(v.duration_sec)}`}>
            <div className="flex items-center gap-1">
              <Input aria-label="Horas" type="number" min={0} className="px-1 text-center" value={h} onChange={(e) => setDur(+e.target.value, m, s)} />:
              <Input aria-label="Minutos" type="number" min={0} max={59} className="px-1 text-center" value={m} onChange={(e) => setDur(h, +e.target.value, s)} />:
              <Input aria-label="Segundos" type="number" min={0} max={59} className="px-1 text-center" value={s} onChange={(e) => setDur(h, m, +e.target.value)} />
            </div>
          </Field>
        </div>
        {title && <button className="text-xs text-accent hover:underline" onClick={() => openExternal(suggestReferences(title, artist).chords!)}>Não sabe o tom? Ver no Cifra Club ↗</button>}

        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold">Referências</span>
            <button className="flex items-center gap-1 text-xs font-medium text-accent" onClick={autofill} disabled={!title.trim()}><Zap size={13} /> Autopreenchimento</button>
          </div>
          {info && <p className="text-[11px] text-muted">{info}</p>}
          {REF_META.map(({ key, label, icon: Icon }) => (
            <div key={key} className="flex items-center gap-2">
              <span className="flex w-24 shrink-0 items-center gap-1.5 text-xs text-muted"><Icon size={14} /> Link {label.toLowerCase()}</span>
              <Input value={v.refs[key] ?? ''} placeholder="https://" onChange={(e) => set({ refs: { ...v.refs, [key]: e.target.value } })} aria-label={`Link ${label.toLowerCase()}`} />
              <Button size="icon" variant="ghost" disabled={!v.refs[key]} onClick={() => openExternal(withScheme(v.refs[key]!))} aria-label={`Abrir ${label.toLowerCase()}`}><ExternalLink size={15} /></Button>
            </div>
          ))}
          {v.extra_refs.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input className="w-24 shrink-0 text-xs" placeholder="Nome" value={r.label} onChange={(e) => set({ extra_refs: v.extra_refs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
              <Input placeholder="https://" value={r.url} onChange={(e) => set({ extra_refs: v.extra_refs.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })} />
              <Button size="icon" variant="ghost" onClick={() => set({ extra_refs: v.extra_refs.filter((_, j) => j !== i) })} aria-label="Remover referência"><X size={15} /></Button>
            </div>
          ))}
          <Button className="w-full justify-center" onClick={() => set({ extra_refs: [...v.extra_refs, { label: '', url: '' }] })}><Plus size={14} /> Adicionar referência</Button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold">Cifra própria</span>
            <Segmented size="sm" value={chordView} onChange={setChordView} options={[{ value: 'editar', label: 'Editar' }, { value: 'ver', label: 'Visualizar' }]} />
          </div>
          {chordView === 'editar' ? (
            <Textarea rows={10} className="font-mono text-xs" value={v.chords_text ?? ''} onChange={(e) => set({ chords_text: e.target.value })}
              placeholder={'[Intro]\nD  A  Bm  G\n\n[Verso]\nD          A\nEscreva a cifra do seu jeito:\nacordes na linha de cima da letra'} />
          ) : <div className="rounded-xl border border-line p-3">{v.chords_text?.trim() ? <ChordSheet text={v.chords_text} /> : <p className="text-xs text-muted">Nada escrito ainda.</p>}</div>}
          <p className="text-[11px] text-muted">Escreva a cifra no tom desta versão ({v.key}); na tela da música dá para transpor.</p>
        </div>

        <div className="space-y-2">
          <span className="text-sm font-semibold">Arquivos</span>
          <div className="flex flex-wrap items-start gap-2">
            {v.attachments.map((a) => (
              <span key={a.path} className="inline-flex items-center gap-1">
                <AttachmentButton att={a} />
                <Button size="icon" variant="ghost" onClick={() => set({ attachments: v.attachments.filter((x) => x.path !== a.path) })} aria-label={`Remover ${a.name}`}><X size={14} /></Button>
              </span>
            ))}
          </div>
          <Button onClick={() => fileRef.current?.click()} disabled={uploading}>{uploading ? <Loader2 size={14} className="animate-spin" /> : <Paperclip size={14} />} Anexar arquivo (PDF, imagem...)</Button>
          <input ref={fileRef} type="file" multiple hidden accept=".pdf,image/*,.txt,.doc,.docx,.cho,.chopro" onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }} />
          {fileErr && <p role="alert" className="text-xs text-danger">{fileErr}</p>}
        </div>
      </div>
    </Dialog>
  );
}

/**
 * Duração real das músicas (Deezer), para o roteiro somar o tempo de louvor de verdade.
 * Só aparece enquanto há músicas sem duração. Pode cancelar no meio sem perder o que já achou.
 */
function DurationFiller({ songs }: { songs: Song[] }) {
  const missing = useMemo(() => songsWithoutDuration(songs), [songs]);
  const [run, setRun] = useState<{ p: DurationProgress; ctl: AbortController } | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [showMiss, setShowMiss] = useState<string[] | null>(null);
  if (!missing && !run && !result) return null;
  const start = async () => {
    const ctl = new AbortController();
    setResult(null); setShowMiss(null);
    setRun({ p: { done: 0, total: missing, found: 0, notFound: [] }, ctl });
    const p = await fillSongDurations((x) => setRun((r) => (r ? { ...r, p: x } : r)), ctl.signal) as DurationProgress & { updatedItems?: number };
    setRun(null);
    setResult(`${p.found} música(s) ganharam a duração do Deezer${p.updatedItems ? ` · ${p.updatedItems} item(ns) dos próximos roteiros atualizados` : ''}${p.notFound.length ? ` · ${p.notFound.length} não encontrada(s) (dá para pôr o tempo à mão em Editar)` : ''}.`);
    if (p.notFound.length) setShowMiss(p.notFound);
  };
  return (
    <div className="rounded-xl border border-line bg-surface-2/50 p-2 text-xs">
      {run ? (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2"><Loader2 size={13} className="animate-spin" /><span className="flex-1">Buscando tempos no Deezer… {run.p.done}/{run.p.total} · {run.p.found} achadas</span><Button size="sm" variant="ghost" onClick={() => run.ctl.abort()}>Parar</Button></div>
          <div className="h-1.5 overflow-hidden rounded-full bg-surface-3"><div className="h-full bg-accent transition-[width]" style={{ width: `${run.p.total ? (run.p.done / run.p.total) * 100 : 0}%` }} /></div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Clock size={13} className="text-muted" />
          <span className="flex-1">{missing ? <><b>{missing}</b> música(s) sem duração: o roteiro usa 5:00 para elas.</> : 'Todas as músicas têm duração.'}</span>
          {missing > 0 && <Button size="sm" onClick={() => void start()}>Buscar tempos no Deezer</Button>}
        </div>
      )}
      {result && <p className="mt-1.5 text-ok">{result}</p>}
      {showMiss && <details className="mt-1 text-muted"><summary className="cursor-pointer">Ver as não encontradas</summary><p className="mt-1 max-h-32 overflow-y-auto">{showMiss.join(' · ')}</p></details>}
      <p className="mt-1 text-[11px] text-muted">A duração é a da gravação publicada no Deezer; se a igreja toca mais longo, ajuste em Editar › Duração.</p>
    </div>
  );
}
