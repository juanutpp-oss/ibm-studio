import { useState } from 'react';
import { ExternalLink, Loader2, Music, Plus, Search, Sparkles } from 'lucide-react';
import { isSameSong, lyricsTextToSlides, suggestReferences, syncLegacyFields, type Song } from '@ibm/core';
import { searchLyrics, searchTracks, songFromHit, useStudio, type LyricsHit, type TrackHit } from '@ibm/data';
import { Button, Card, Input, SectionTitle, Textarea, cn, openExternal } from '@ibm/ui';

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
export function SongSearchPanel({ selectedId, onPick }: { selectedId?: string; onPick: (id: string) => void }) {
  const songs = useStudio((s) => s.songs);
  const upsert = useStudio((s) => s.upsert);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<TrackHit[] | null>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const local = songs.filter((x) => norm(`${x.title} ${x.artist}`).includes(norm(q)));

  async function searchDeezer() {
    if (!q.trim()) return;
    setBusy('deezer'); setErr('');
    try { setHits(await searchTracks(q, 15)); } catch { setErr('Não foi possível buscar no Deezer agora.'); } finally { setBusy(''); }
  }
  async function add(h: TrackHit) {
    const existing = songs.find((x) => isSameSong(x, { title: h.titleShort || h.title, artist: h.artist }));
    if (existing) return onPick(existing.id);
    setBusy(h.id);
    let song = songFromHit(h, null);
    try {
      const l = await autoLyrics(song);
      if (l) song = { ...song, lyrics_slides: lyricsTextToSlides(l.lyrics) };
    } catch { /* sem letra: o operador busca/cola depois */ }
    upsert('songs', syncLegacyFields(song));
    setBusy('');
    onPick(song.id);
  }

  return (
    <>
      <form className="relative mb-2 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); void searchDeezer(); }}>
        <Search size={14} className="absolute top-2.5 left-2.5 text-muted" />
        <Input className="pl-8" placeholder="Buscar música ou artista..." aria-label="Buscar música" value={q} onChange={(e) => { setQ(e.target.value); setHits(null); }} />
        <Button type="submit" title="Buscar também no Deezer" disabled={!q.trim() || busy === 'deezer'}>{busy === 'deezer' ? <Loader2 size={14} className="animate-spin" /> : 'Deezer'}</Button>
      </form>
      <SectionTitle>Repertório ({local.length})</SectionTitle>
      {local.map((x) => {
        const n = x.lyrics_slides.length;
        return (
          <button key={x.id} onClick={() => onPick(x.id)} className={cn('mb-1 w-full rounded-lg border px-2.5 py-2 text-left text-sm', selectedId === x.id ? 'border-accent bg-accent/10' : 'border-transparent hover:bg-surface-2')}>
            {x.title}<div className="text-[11px] text-muted">{n ? `${n} slides` : 'sem letra'} · {x.artist}</div>
          </button>
        );
      })}
      {q.trim() && hits === null && <p className="px-1 py-2 text-[11px] text-muted">Não achou? Aperte <b>Enter</b> para buscar no Deezer.</p>}
      {err && <p className="px-1 text-[11px] text-warn">{err}</p>}
      {hits && (
        <>
          <SectionTitle className="pt-2">Deezer ({hits.length})</SectionTitle>
          {hits.map((h) => (
            <div key={h.id} className="mb-1 flex items-center gap-2 rounded-lg px-1.5 py-1.5 hover:bg-surface-2">
              {h.cover ? <img src={h.cover} alt="" className="h-9 w-9 rounded object-cover" /> : <Music size={16} className="text-muted" />}
              <div className="min-w-0 flex-1"><div className="truncate text-sm">{h.title}</div><div className="truncate text-[11px] text-muted">{h.artist}</div></div>
              <Button size="sm" onClick={() => void add(h)} disabled={!!busy} title="Adicionar ao repertório (busca a letra)">
                {busy === h.id ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />}
              </Button>
            </div>
          ))}
        </>
      )}
    </>
  );
}
