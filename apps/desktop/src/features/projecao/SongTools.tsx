import { useState } from 'react';
import { ExternalLink, FolderOpen, ListPlus, Loader2, Music, Pencil, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import { canEditSongs, isChordLine, isSameSong, lyricsFromChords, lyricsTextToSlides, suggestReferences, syncLegacyFields, type Song } from '@ibm/core';
import { emptySong, searchLyrics, searchTracks, songFromHit, useStudio, type LyricsHit, type TrackHit } from '@ibm/data';
import { Button, Card, DriveCifras, Input, SectionTitle, Segmented, SongForm, Textarea, cn, deleteSongConfirm, openExternal, useAccess, useContextMenu } from '@ibm/ui';

/** Busca a letra no LRCLIB e devolve a melhor correspondência (ou null). */
export async function autoLyrics(song: Pick<Song, 'title' | 'artist'>): Promise<LyricsHit | null> {
  const hits = await searchLyrics(song.title, song.artist);
  return hits.find((h) => isSameSong(song, h)) ?? null;
}

/** Música sem letra: buscar automaticamente, escolher entre resultados ou colar. */
export function LyricsFixer({ song }: { song: Song }) {
  const upsert = useStudio((s) => s.upsert);
  const [hits, setHits] = useState<LyricsHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [paste, setPaste] = useState('');
  const save = (text: string) => upsert('songs', syncLegacyFields({ ...song, lyrics_slides: lyricsTextToSlides(text) }));

  async function find() {
    setBusy(true); setErr('');
    try {
      const h = await searchLyrics(song.title, song.artist);
      setHits(h);
      if (!h.length) setErr('Nenhuma letra encontrada. Cole a letra abaixo.');
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <Card className="col-span-full space-y-3 p-4">
      <div className="text-sm font-semibold">“{song.title}” ainda não tem letra para projetar</div>
      <p className="text-xs text-muted">O Deezer não fornece letras. Busque a letra numa base aberta (LRCLIB) ou cole abaixo — ela fica salva na música.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => void find()} disabled={busy}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} Buscar letra</Button>
        {suggestReferences(song.title, song.artist).lyrics && <Button onClick={() => openExternal(suggestReferences(song.title, song.artist).lyrics!)}><ExternalLink size={14} /> Abrir no Letras</Button>}
      </div>
      {err && <p className="text-xs text-warn">{err}</p>}
      {hits && hits.length > 0 && (
        <div className="grid gap-2 md:grid-cols-2">
          {hits.map((h) => (
            <div key={h.id} className="rounded-lg border border-line p-2.5">
              <div className="text-xs font-semibold">{h.title} · <span className="text-muted">{h.artist}</span></div>
              <div className="text-[10px] text-muted">{h.album}</div>
              <p className="my-1.5 line-clamp-4 text-[11px] whitespace-pre-line">{h.lyrics}</p>
              <Button size="sm" variant={isSameSong(song, h) ? 'primary' : 'secondary'} onClick={() => save(h.lyrics)}>Usar esta letra</Button>
            </div>
          ))}
        </div>
      )}
      <SectionTitle className="pt-1">Ou cole a letra</SectionTitle>
      <Textarea rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Uma linha em branco separa os slides.\n[Refrão] no início do bloco vira o nome do slide.'} />
      <Button disabled={!paste.trim()} onClick={() => save(paste)}>Salvar letra</Button>
    </Card>
  );
}

/** Painel "Músicas" da Projeção: repertório + pesquisa no Deezer (adiciona já com a letra, se achar). */
/** Músicas na Projeção: repertório + Deezer, ou o Drive de Cifras com cadastro rápido. `onAdd` põe a música no roteiro do culto. */
export function SongSearchPanel({ selectedId, onPick, onAdd, onPdf }: { selectedId?: string; onPick: (id: string) => void; onAdd?: (id: string) => void; onPdf?: (f: File) => void }) {
  const [view, setView] = useState<'rep' | 'drive'>('rep');
  return (
    <div className="space-y-2">
      <Segmented size="sm" className="w-full [&>button]:flex-1" value={view} onChange={setView} options={[
        { value: 'rep', label: <span className="flex items-center justify-center gap-1.5"><Music size={13} />Repertório e Deezer</span> },
        { value: 'drive', label: <span className="flex items-center justify-center gap-1.5"><FolderOpen size={13} />Drive de Cifras</span> },
      ]} />
      <div key={view} className="anim-enter">
        {view === 'rep' ? <SongSearch selectedId={selectedId} onPick={onPick} onAdd={onAdd} /> : <DriveQuickAdd onPdf={onPdf} onAdd={(id) => { onPick(id); onAdd?.(id); }} />}
      </div>
    </div>
  );
}

/** Pasta do Drive dentro do app (PDF vai direto para a Projeção) + cadastrar a música achada lá colando a letra/cifra. */
function DriveQuickAdd({ onAdd, onPdf }: { onAdd: (id: string) => void; onPdf?: (f: File) => void }) {
  const upsert = useStudio((s) => s.upsert);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [text, setText] = useState('');
  const hasChords = text.split('\n').some((l) => l.trim() && isChordLine(l));
  const save = () => {
    const base = emptySong(title.trim(), artist.trim());
    const lyrics = hasChords ? lyricsFromChords(text) : text;
    const song: Song = { ...base, lyrics_slides: lyricsTextToSlides(lyrics), chords_text: hasChords ? text : '', versions: base.versions?.map((v, i) => (i === 0 && hasChords ? { ...v, chords_text: text } : v)) };
    upsert('songs', syncLegacyFields(song));
    onAdd(song.id);
    setTitle(''); setArtist(''); setText('');
  };
  return (
    <div className="space-y-3">
      <DriveCifras className="h-[44vh] shrink-0" onProjectPdf={onPdf} />
      <Card className="space-y-2 p-3">
        <div className="text-sm font-semibold">Achou a música no Drive?</div>
        <p className="text-[11px] text-muted">Abra o arquivo, copie a letra ou a cifra e cole aqui. Ela entra no repertório e no roteiro do culto.</p>
        <div className="grid grid-cols-2 gap-1.5">
          <Input placeholder="Título" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Título da música" />
          <Input placeholder="Artista (opcional)" value={artist} onChange={(e) => setArtist(e.target.value)} aria-label="Artista" />
        </div>
        <Textarea rows={6} placeholder="Cole a letra ou a cifra aqui (deixe uma linha em branco entre as partes)" value={text} onChange={(e) => setText(e.target.value)} aria-label="Letra ou cifra" />
        {text.trim() && <p className="text-[11px] text-muted">{hasChords ? 'Cifra detectada: os acordes ficam guardados e o telão mostra só a letra.' : `${lyricsTextToSlides(text).length} slide(s).`}</p>}
        <Button variant="primary" className="w-full justify-center" disabled={!title.trim() || !text.trim()} onClick={save}><ListPlus size={14} /> Salvar e pôr no roteiro</Button>
      </Card>
    </div>
  );
}

function SongSearch({ selectedId, onPick, onAdd }: { selectedId?: string; onPick: (id: string) => void; onAdd?: (id: string) => void }) {
  const songs = useStudio((s) => s.songs);
  const upsert = useStudio((s) => s.upsert);
  const access = useAccess();
  const canEdit = canEditSongs(access);
  const menu = useContextMenu();
  const [editing, setEditing] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<TrackHit[] | null>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const local = songs.filter((x) => norm(`${x.title} ${x.artist}`).includes(norm(q)));
  const [limit, setLimit] = useState(150); // repertórios grandes: desenha aos poucos

  async function searchDeezer() {
    if (!q.trim()) return;
    setBusy('deezer'); setErr('');
    try { setHits(await searchTracks(q, 15)); } catch { setErr('Não foi possível buscar no Deezer agora.'); } finally { setBusy(''); }
  }
  async function add(h: TrackHit) {
    const existing = songs.find((x) => isSameSong(x, { title: h.titleShort || h.title, artist: h.artist }));
    if (existing) { onPick(existing.id); onAdd?.(existing.id); return; }
    setBusy(h.id);
    let song = songFromHit(h, null);
    try {
      const l = await autoLyrics(song);
      if (l) song = { ...song, lyrics_slides: lyricsTextToSlides(l.lyrics) };
    } catch { /* sem letra: o operador busca/cola depois */ }
    upsert('songs', syncLegacyFields(song));
    setBusy('');
    onPick(song.id);
    onAdd?.(song.id);
  }

  return (
    <>
      <form className="relative mb-2 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); void searchDeezer(); }}>
        <Search size={14} className="absolute top-2.5 left-2.5 text-muted" />
        <Input className="pl-8" placeholder="Buscar música ou artista..." aria-label="Buscar música" value={q} onChange={(e) => { setQ(e.target.value); setHits(null); }} />
        <Button type="submit" title="Buscar também no Deezer" disabled={!q.trim() || busy === 'deezer'}>{busy === 'deezer' ? <Loader2 size={14} className="animate-spin" /> : 'Deezer'}</Button>
      </form>
      <SectionTitle>Repertório ({local.length})</SectionTitle>
      {local.slice(0, limit).map((x) => {
        const n = x.lyrics_slides.length;
        return (
          <div key={x.id} onContextMenu={(e) => menu.open(e, [
            { label: 'Abrir', icon: <Music size={14} />, onClick: () => onPick(x.id) },
            ...(onAdd ? [{ label: 'Pôr no roteiro do culto', icon: <ListPlus size={14} />, onClick: () => onAdd(x.id) }] : []),
            ...(canEdit ? [
              { label: 'Editar música', icon: <Pencil size={14} />, onClick: () => setEditing(x.id) },
              { label: 'Excluir do repertório', icon: <Trash2 size={14} />, danger: true, onClick: () => { deleteSongConfirm(x); } },
            ] : []),
          ])} className={cn('group mb-1 flex items-center gap-1 rounded-lg border pr-1', selectedId === x.id ? 'border-[color-mix(in_oklab,var(--tab)_55%,var(--line))] bg-[color-mix(in_oklab,var(--tab)_12%,var(--surface))]' : 'border-transparent hover:bg-surface-2')}>
            <button onClick={() => onPick(x.id)} className="min-w-0 flex-1 px-2.5 py-2 text-left text-sm">
              <div className="truncate">{x.title}</div><div className="truncate text-[11px] text-muted">{n ? `${n} slides` : 'sem letra'} · {x.artist}</div>
            </button>
            {onAdd && <Button size="sm" variant="ghost" className="opacity-60 group-hover:opacity-100" title="Pôr no roteiro do culto" aria-label={`Pôr ${x.title} no roteiro`} onClick={() => onAdd(x.id)}><ListPlus size={15} /></Button>}
          </div>
        );
      })}
      {local.length > limit && <button onClick={() => setLimit((n) => n + 300)} className="w-full rounded-lg border border-dashed border-line py-2 text-xs text-muted hover:text-fg">Mostrar mais ({local.length - limit}) — ou busque acima</button>}
      {editing && songs.find((x) => x.id === editing) && <SongForm song={songs.find((x) => x.id === editing)!} onClose={() => setEditing(null)} />}
      {menu.node}
      {q.trim() && hits === null && <p className="px-1 py-2 text-[11px] text-muted">Não achou? Aperte <b>Enter</b> para buscar no Deezer.</p>}
      {err && <p className="px-1 text-[11px] text-warn">{err}</p>}
      {hits && (
        <>
          <SectionTitle className="pt-2">Deezer ({hits.length})</SectionTitle>
          {hits.map((h) => (
            <div key={h.id} className="mb-1 flex items-center gap-2 rounded-lg px-1.5 py-1.5 hover:bg-surface-2">
              {h.cover ? <img src={h.cover} alt="" className="h-9 w-9 rounded object-cover" /> : <Music size={16} className="text-muted" />}
              <div className="min-w-0 flex-1"><div className="truncate text-sm">{h.title}</div><div className="truncate text-[11px] text-muted">{h.artist}</div></div>
              <Button size="sm" onClick={() => void add(h)} disabled={!!busy} title={onAdd ? 'Adicionar ao repertório e ao roteiro (busca a letra)' : 'Adicionar ao repertório (busca a letra)'}>
                {busy === h.id ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />}
              </Button>
            </div>
          ))}
        </>
      )}
    </>
  );
}
