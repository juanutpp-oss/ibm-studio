import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { AudioLines, FileAudio, Headphones, Loader2, Minus, Pause, Play, Plus, Repeat, RotateCcw, Rewind, FastForward, Search, Trash2, Wand2, Youtube } from 'lucide-react';
import { canEditSongs, canStudy, chordsInKey, detectChordsKey, formatClock, songVersions, transposeKey, type Song } from '@ibm/core';
import {
  STEM_HINTS, STEM_KEYS, STEM_LABELS, canSeparateHere, decodeStem, deleteStemSet, fetchStem, saveStemSet, separateStems, saveLocalStems, loadLocalStems, deleteLocalStems, useSongAudio, saveSongAudio, deleteSongAudio, saveLocalAudio, loadLocalAudio, deleteLocalAudio, canDownloadYoutube, downloadYoutubeAudio, sniffAudioMime,
  upcomingEvents, useStems, useStudio, type SeparateProgress, type StemKey,
} from '@ibm/data';
import { Badge, Button, Card, EmptyState, Input } from './primitives';
import { ChordSheet } from './SongStudy';
import { SongCover } from './songBits';
import { useAccess } from './access';
import { StudyEngine } from './studyEngine';
import { cn } from './cn';

/** "Estudar" em qualquer música abre a aba Estudos com ela. */
export const useStudyNav = create<{ songId: string | null; versionId?: string; serviceKey?: string; nonce: number; open: (songId: string, o?: { versionId?: string; serviceKey?: string }) => void }>((set) => ({
  songId: null, nonce: 0,
  open: (songId, o) => set((s) => ({ songId, versionId: o?.versionId, serviceKey: o?.serviceKey, nonce: s.nonce + 1 })),
}));

export function StudyButton({ song, versionId, serviceKey, className }: { song: Song; versionId?: string; serviceKey?: string; className?: string }) {
  const access = useAccess();
  const ready = useStems((s) => !!s.sets[song.id]);
  if (!canStudy(access)) return null;
  return (
    <Button size="sm" variant={ready ? "primary" : "secondary"} className={className} onClick={() => useStudyNav.getState().open(song.id, { versionId, serviceKey })} title="Abrir na aba Estudos (faixas separadas, tom e velocidade)">
      <Headphones size={14} /> Estudar{ready && <AudioLines size={13} className="opacity-80" />}
    </Button>
  );
}

const COLORS: Record<string, string> = { vocals: '#f472b6', drums: '#f59e0b', bass: '#22c55e', other: '#60a5fa', mix: '#a78bfa' };

function youTubeId(url?: string): string | null {
  if (!url) return null;
  const m = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/);
  return m ? m[1] : null;
}

type Track = { key: StemKey | 'mix'; label: string; hint: string };

export function Estudos() {
  const access = useAccess();
  const songs = useStudio((s) => s.songs);
  const studio = useStudio((s) => s);
  const sets = useStems((s) => s.sets);
  const stemsError = useStems((s) => s.error);
  const audios = useSongAudio((s) => s.sets);
  const audioError = useSongAudio((s) => s.error);
  const nav = useStudyNav();
  const [songId, setSongId] = useState<string | null>(nav.songId);
  const [q, setQ] = useState('');
  useEffect(() => { if (nav.songId) setSongId(nav.songId); }, [nav.nonce, nav.songId]);

  const next = useMemo(() => {
    const ev = upcomingEvents(studio)[0];
    if (!ev) return [] as string[];
    return studio.serviceItems.filter((i) => i.event_id === ev.id && i.song_id).map((i) => i.song_id as string);
  }, [studio]);
  const list = useMemo(() => {
    const n = q.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const rank = (s: Song) => (next.includes(s.id) ? 0 : sets[s.id] ? 1 : audios[s.id] ? 2 : 3);
    return songs.filter((s) => !n || norm(`${s.title} ${s.artist}`).includes(n)).sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title)).slice(0, 80);
  }, [songs, q, next, sets, audios]);

  if (!canStudy(access)) return <EmptyState icon={<Headphones size={28} />} title="Só para músicos">A aba Estudos é para quem toca ou canta no louvor.</EmptyState>;
  const song = songs.find((s) => s.id === songId) ?? null;

  return (
    <div className="grid h-full min-h-0 gap-3 p-3 lg:grid-cols-[280px_1fr]">
      <Card className={cn('flex min-h-0 flex-col gap-2 p-2', song && 'max-lg:hidden')}>
        <div className="relative">
          <Search size={14} className="absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar música…" className="pl-8" />
        </div>
        {stemsError && <p className="rounded bg-warn/15 px-2 py-1 text-[11px] text-warn">{stemsError}</p>}
        {audioError && <p className="rounded bg-warn/15 px-2 py-1 text-[11px] text-warn">{audioError}</p>}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {list.map((s) => (
            <button key={s.id} type="button" onClick={() => setSongId(s.id)} className={cn('flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-surface-2', s.id === songId && 'bg-surface-2')}>
              <SongCover url={s.cover_url} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{s.title}</span>
                <span className="block truncate text-[11px] text-muted">{s.artist}</span>
              </span>
              {next.includes(s.id) && <Badge tone="accent" className="text-[10px]">Culto</Badge>}
              {sets[s.id] ? <AudioLines size={14} className="text-ok" aria-label="Faixas prontas" /> : audios[s.id] && <FileAudio size={14} className="text-accent" aria-label="Áudio disponível" />}
            </button>
          ))}
          {!list.length && <p className="p-3 text-center text-xs text-muted">Nenhuma música.</p>}
        </div>
        <p className="px-1 text-[10px] text-muted"><AudioLines size={11} className="inline text-ok" /> = faixas separadas prontas · <FileAudio size={11} className="inline text-accent" /> = áudio disponível</p>
      </Card>
      <div className="min-h-0 overflow-y-auto">
        {song
          ? <StudyRoom key={song.id} song={song} versionId={nav.songId === song.id ? nav.versionId : undefined} serviceKey={nav.songId === song.id ? nav.serviceKey : undefined} canSave={canEditSongs(access)} onBack={() => setSongId(null)} />
          : <EmptyState icon={<Headphones size={28} />} title="Escolha uma música">Separe as faixas (voz, bateria, baixo, harmonia), mude o tom e a velocidade e estude com a cifra.</EmptyState>}
      </div>
    </div>
  );
}

function StudyRoom({ song, versionId, serviceKey, canSave, onBack }: { song: Song; versionId?: string; serviceKey?: string; canSave: boolean; onBack: () => void }) {
  const set = useStems((s) => s.sets[song.id]);
  const teamAudio = useSongAudio((s) => s.sets[song.id]);
  const versions = songVersions(song);
  const version = versions.find((v) => v.id === versionId) ?? versions[0];
  const recKey = version.key || song.original_key || 'C';
  const engine = useRef<StudyEngine | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [source, setSource] = useState<'team' | 'file' | 'local' | null>(null);
  /** Faixas separadas guardadas neste aparelho (para poder guardar para a equipe sem separar de novo). */
  const [held, setHeld] = useState<{ stems: Record<StemKey, Uint8Array>; durationSec: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [semi, setSemi] = useState(() => (serviceKey ? semitonesBetween(recKey, serviceKey) : 0));
  const [rate, setRate] = useState(1);
  const [vol, setVol] = useState<Record<string, number>>({});
  const [mute, setMute] = useState<Record<string, boolean>>({});
  const [solo, setSolo] = useState<Record<string, boolean>>({});
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [prog, setProg] = useState<SeparateProgress | null>(null);
  const abort = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const yt = youTubeId(version.refs.video) ?? youTubeId(song.youtube_url);
  const [showYt, setShowYt] = useState(false);

  const ensureEngine = () => {
    if (!engine.current) {
      engine.current = new StudyEngine();
      engine.current.onTime = (t) => { setTime(t); setPlaying(engine.current?.playing ?? false); };
    }
    return engine.current;
  };
  useEffect(() => () => { abort.current?.abort(); void engine.current?.dispose(); }, []);

  const start = async (buffers: AudioBuffer[], t: Track[], src: 'team' | 'file' | 'local') => {
    const e = ensureEngine();
    await e.load(buffers);
    e.setSemitones(semi); e.setRate(rate);
    setTracks(t); setSource(src); setDur(e.duration); setTime(0); setPlaying(false);
    setVol({}); setMute({}); setSolo({}); setLoopA(null); setLoopB(null);
  };

  const loadTeam = async () => {
    if (!set) return;
    setError(null); setLoading('Baixando as faixas (na 1ª vez)…');
    try {
      const e = ensureEngine();
      const bufs = await Promise.all(STEM_KEYS.map(async (k) => decodeStem(e.ctx, await fetchStem(set.files[k]))));
      await start(bufs, STEM_KEYS.map((k) => ({ key: k, label: STEM_LABELS[k], hint: STEM_HINTS[k] })), 'team');
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    setLoading(null);
  };

  /** Abre um áudio para estudar. `persist`: guarda para a equipe (líder) ou neste aparelho (demais). */
  const openAudio = async (bytes: ArrayBuffer, mime: string, name: string, persist: false | { source: 'file' | 'youtube'; url?: string }): Promise<File | null> => {
    setError(null); setLoading('Abrindo o áudio…');
    const f = new File([bytes], name, { type: mime });
    try {
      const e = ensureEngine();
      const buf = await e.ctx.decodeAudioData(bytes.slice(0));
      setFile(f);
      await start([buf], [{ key: 'mix', label: 'Música completa', hint: name }], 'file');
      if (persist) {
        const u8 = new Uint8Array(bytes);
        await saveLocalAudio(song.id, u8, mime).catch(() => undefined);
        if (canSave) {
          setLoading('Guardando o áudio para a equipe…');
          await saveSongAudio(song.id, u8, mime, buf.duration, persist.source, persist.url)
            .then(() => setSaved('Áudio guardado: já aparece no Repertório em "Para estudo".'))
            .catch((err) => setError(`O áudio abriu, mas não foi guardado para a equipe: ${err instanceof Error ? err.message : String(err)} Ele ficou salvo neste aparelho.`));
        }
      }
      setLoading(null);
      return f;
    } catch { setError('Não consegui abrir esse áudio. Use MP3, WAV, M4A ou OGG.'); }
    setLoading(null);
    return null;
  };
  const openFile = async (f: File) => { setSaved(null); await openAudio(await f.arrayBuffer(), f.type || 'audio/mpeg', f.name, { source: 'file' }); };

  /** Cola o link do YouTube → baixa o áudio (app do computador) → guarda → já separa as faixas. */
  const fromYoutube = async (url: string) => {
    setError(null); setSaved(null); setLoading('Baixando do YouTube…');
    try {
      const bytes = await downloadYoutubeAudio(url, (p) => setLoading(p.phase === 'install' ? 'Preparando o baixador (só na 1ª vez)…' : `Baixando do YouTube… ${Math.round(p.pct)}%`));
      const mime = sniffAudioMime(bytes);
      const f = await openAudio(bytes.slice().buffer, mime, `${song.title} (YouTube).${mime === 'audio/mp4' ? 'm4a' : 'webm'}`, { source: 'youtube', url });
      if (f && canSeparateHere()) await separate(f);
    } catch (err) {
      setLoading(null);
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const stemTracks = () => STEM_KEYS.map((k) => ({ key: k, label: STEM_LABELS[k], hint: STEM_HINTS[k] }));
  const playHeld = async (h: { stems: Record<StemKey, Uint8Array> }, src: 'team' | 'local') => {
    const e = ensureEngine();
    const bufs = await Promise.all(STEM_KEYS.map((k) => decodeStem(e.ctx, h.stems[k].slice().buffer)));
    await start(bufs, stemTracks(), src);
  };

  /** Envia para a equipe as faixas já separadas (sem separar de novo). Se falhar, continuam guardadas neste aparelho. */
  const shareHeld = async (h = held) => {
    if (!h) return;
    setSaving(true); setError(null); setSaved(null);
    try {
      await saveStemSet(song.id, h.stems, h.durationSec);
      setSource('team'); setSaved('Faixas guardadas para a equipe. Todos os músicos já podem estudar com elas.');
    } catch (err) {
      setError(`Não consegui guardar para a equipe: ${err instanceof Error ? err.message : String(err)} As faixas continuam salvas neste aparelho; tente de novo depois.`);
    }
    setSaving(false);
  };

  const separate = async (src: File | null = file) => {
    if (!src) return;
    setError(null); setSaved(null);
    abort.current = new AbortController();
    try {
      const r = await separateStems(await src.arrayBuffer(), setProg, abort.current.signal);
      setProg({ phase: 'upload', pct: 99, label: 'Guardando…' });
      await saveLocalStems(song.id, r.stems, r.durationSec).catch(() => undefined); // nunca perde o trabalho
      setHeld(r);
      await playHeld(r, 'local');
      if (canSave) await shareHeld(r); // líder: já guarda para a equipe
      else setSaved('Faixas salvas neste aparelho. Quando voltar a esta música, elas abrem sozinhas.');
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) setError(err instanceof Error ? err.message : String(err));
    }
    setProg(null); abort.current = null;
  };

  // Sem faixas da equipe: abre as que foram separadas neste aparelho antes.
  useEffect(() => {
    if (set || source) return;
    void loadLocalStems(song.id).then(async (h) => {
      if (h) { setHeld(h); await playHeld(h, 'local'); return; }
      // Sem faixas: abre o áudio guardado (da equipe, ou deste aparelho) para estudar ou separar.
      const team = useSongAudio.getState().sets[song.id];
      if (team) { setLoading('Baixando o áudio (na 1ª vez)…'); await openAudio(await fetchStem(team.path), team.mime, `${song.title}`, false); return; }
      const mine = await loadLocalAudio(song.id);
      if (mine) await openAudio(mine.bytes, mine.mime, song.title, false);
    }).catch((err) => { setLoading(null); setError(err instanceof Error ? err.message : String(err)); });
  }, [song.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Com faixas prontas da equipe, já carrega.
  useEffect(() => { if (set && !source) void loadTeam(); }, [set?.created_at]); // eslint-disable-line react-hooks/exhaustive-deps

  const e = engine.current;
  const toggle = () => { if (!e) return; if (e.playing) e.pause(); else e.play(); setPlaying(e.playing); };
  const changeSemi = (d: number) => { const v = Math.max(-7, Math.min(7, semi + d)); setSemi(v); e?.setSemitones(v); };
  const changeRate = (r: number) => { setRate(r); e?.setRate(r); };
  const idx = (k: string) => tracks.findIndex((t) => t.key === k);
  const setV = (k: string, v: number) => { setVol((s) => ({ ...s, [k]: v })); e?.setVolume(idx(k), v); };
  const setM = (k: string) => { const v = !mute[k]; setMute((s) => ({ ...s, [k]: v })); e?.setMuted(idx(k), v); };
  const setS = (k: string) => { const v = !solo[k]; setSolo((s) => ({ ...s, [k]: v })); e?.setSolo(idx(k), v); };
  const markA = () => { setLoopA(time); setLoopB(null); e?.setLoop(null); };
  const markB = () => { if (loopA == null || time <= loopA) return; setLoopB(time); e?.setLoop([loopA, time]); };
  const clearLoop = () => { setLoopA(null); setLoopB(null); e?.setLoop(null); };

  const playKey = transposeKey(recKey, semi);
  const chords = version.chords_text ?? song.chords_text;
  const written = version.chords_key || detectChordsKey(chords, recKey);
  const sheet = useMemo(() => (chords ? chordsInKey(chords, written, playKey) : ''), [chords, written, playKey]);
  const separating = !!prog;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-start gap-3">
        <Button size="sm" variant="ghost" className="lg:hidden" onClick={onBack}>‹ Músicas</Button>
        <SongCover url={song.cover_url} size={64} />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold">{song.title}</h2>
          <p className="text-sm text-muted">{song.artist}{version.name && versions.length > 1 ? ` · ${version.name}` : ''}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Badge>Tom da gravação: {recKey}</Badge>
            <Badge tone="accent">Tocando em: {playKey}{semi ? ` (${semi > 0 ? '+' : ''}${semi})` : ''}</Badge>
            {serviceKey && <Badge>Tom do culto: {serviceKey}</Badge>}
            {set && <Badge tone="ok"><AudioLines size={11} /> Faixas da equipe</Badge>}
            {!set && source === 'local' && <Badge tone="warn"><AudioLines size={11} /> Faixas deste aparelho</Badge>}
            {!set && teamAudio && <Badge tone="accent"><FileAudio size={11} /> Áudio da equipe{teamAudio.source === 'youtube' ? ' (YouTube)' : ''}</Badge>}
          </div>
        </div>
      </div>

      <Card className="flex flex-wrap items-center gap-2 p-3">
        <input ref={fileInput} type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac" hidden onChange={(ev) => { const f = ev.target.files?.[0]; ev.target.value = ''; if (f) void openFile(f); }} />
        {set && source !== 'team' && <Button size="sm" onClick={() => void loadTeam()} disabled={!!loading || separating}><AudioLines size={14} /> Usar faixas da equipe</Button>}
        <Button size="sm" variant={!set && !held && !file ? 'primary' : 'secondary'} onClick={() => fileInput.current?.click()} disabled={!!loading || separating}><FileAudio size={14} /> Abrir meu arquivo (MP3)</Button>
        {file && source === 'file' && tracks.length === 1 && canSeparateHere() && !separating && (
          <Button size="sm" variant="primary" onClick={() => void separate(file)}><Wand2 size={14} /> {canSave ? 'Separar e guardar para a equipe' : 'Separar faixas'}</Button>
        )}
        {held && canSave && source === 'local' && !separating && (
          <Button size="sm" variant="success" disabled={saving} onClick={() => void shareHeld()}>{saving ? <Loader2 size={14} className="animate-spin" /> : <AudioLines size={14} />} Guardar para a equipe</Button>
        )}
        {held && source === 'local' && !separating && (
          <Button size="sm" variant="ghost" onClick={() => { if (confirm('Apagar as faixas separadas guardadas neste aparelho?')) { void deleteLocalStems(song.id); setHeld(null); setTracks([]); setSource(null); } }}><Trash2 size={14} /> Apagar deste aparelho</Button>
        )}
        {yt && <Button size="sm" variant="ghost" onClick={() => setShowYt((v) => !v)}><Youtube size={14} /> {showYt ? 'Fechar YouTube' : 'Ouvir no YouTube'}</Button>}
        {set && canSave && !separating && (
          <Button size="sm" variant="ghost" className="ml-auto text-danger" onClick={() => { if (confirm('Apagar as faixas separadas desta música para toda a equipe?')) void deleteStemSet(song.id).catch((err) => setError(String(err))); }}><Trash2 size={14} /> Apagar faixas</Button>
        )}
        {canDownloadYoutube() && !separating && <YoutubeRow suggested={yt ? `https://www.youtube.com/watch?v=${yt}` : ''} busy={!!loading} onGo={(u) => void fromYoutube(u)} />}
        {teamAudio && canSave && !separating && !set && (
          <Button size="sm" variant="ghost" className="text-danger" onClick={() => { if (confirm('Apagar o áudio desta música guardado para a equipe?')) void deleteSongAudio(song.id).then(() => deleteLocalAudio(song.id)).catch((err) => setError(String(err))); }}><Trash2 size={14} /> Apagar áudio da equipe</Button>
        )}
        {file && tracks.length === 1 && !canSeparateHere() && <p className="w-full text-[11px] text-muted">Separar as faixas só no computador (no celular fica lento demais). Aqui você pode estudar com tom e velocidade.</p>}
        {!set && !file && !held && <p className="w-full text-[11px] text-muted">Ainda não há faixas separadas desta música. Toque em <b>Abrir meu arquivo</b> e escolha o MP3: você já pode estudar com tom e velocidade{canSeparateHere() ? ', e separar voz, bateria, baixo e harmonia' : ''}.</p>}
        {saved && <p className="w-full text-[12px] text-ok">{saved}</p>}
      </Card>

      {showYt && yt && (
        <Card className="overflow-hidden p-0">
          <iframe title="YouTube" className="aspect-video w-full" src={`https://www.youtube-nocookie.com/embed/${yt}?rel=0`} allow="encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
          <p className="px-3 py-1.5 text-[11px] text-muted">O vídeo do YouTube serve para ouvir de referência; as faixas, o tom e a velocidade valem para o áudio aberto acima.</p>
        </Card>
      )}

      {(loading || prog) && (
        <Card className="flex flex-col gap-2 p-3">
          <div className="flex items-center gap-2 text-sm"><Loader2 size={16} className="animate-spin" /> {prog?.label ?? loading}</div>
          {prog && (
            <>
              <div className="h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full bg-accent-solid transition-all" style={{ width: `${prog.pct}%` }} /></div>
              <div className="flex items-center justify-between text-[11px] text-muted">
                <span>Leva alguns minutos por música, dependendo do computador. Pode continuar usando o app.</span>
                <Button size="sm" variant="ghost" onClick={() => abort.current?.abort()}>Cancelar</Button>
              </div>
            </>
          )}
        </Card>
      )}
      {error && <p className="rounded-lg bg-danger/15 px-3 py-2 text-sm text-danger">{error}</p>}

      {tracks.length > 0 && (
        <Card className="flex flex-col gap-3 p-3">
          <div className="flex items-center gap-2">
            <Button size="icon" variant="ghost" onClick={() => e?.seek(time - 5)} aria-label="Voltar 5 segundos"><Rewind size={16} /></Button>
            <Button size="icon" variant="primary" onClick={toggle} aria-label={playing ? 'Pausar' : 'Tocar'}>{playing ? <Pause size={18} /> : <Play size={18} />}</Button>
            <Button size="icon" variant="ghost" onClick={() => e?.seek(time + 5)} aria-label="Avançar 5 segundos"><FastForward size={16} /></Button>
            <span className="w-12 text-right text-xs tabular-nums">{formatClock(Math.floor(time))}</span>
            <div className="relative flex-1">
              {loopA != null && <div className="pointer-events-none absolute top-1/2 h-2 -translate-y-1/2 rounded bg-accent/30" style={{ left: `${(loopA / (dur || 1)) * 100}%`, width: `${(((loopB ?? time) - loopA) / (dur || 1)) * 100}%` }} />}
              <input type="range" min={0} max={dur || 1} step={0.1} value={time} onChange={(ev) => e?.seek(parseFloat(ev.target.value))} className="relative w-full" aria-label="Posição" />
            </div>
            <span className="w-12 text-xs tabular-nums text-muted">{formatClock(Math.floor(dur))}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted">Repetir trecho:</span>
            <Button size="sm" variant={loopA != null ? 'secondary' : 'outline'} onClick={markA}>A {loopA != null ? formatClock(Math.floor(loopA)) : ''}</Button>
            <Button size="sm" variant={loopB != null ? 'secondary' : 'outline'} onClick={markB} disabled={loopA == null}>B {loopB != null ? formatClock(Math.floor(loopB)) : ''}</Button>
            {loopB != null && <Badge tone="accent"><Repeat size={11} /> repetindo</Badge>}
            {loopA != null && <Button size="sm" variant="ghost" onClick={clearLoop}>Limpar</Button>}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-center gap-2 rounded-lg bg-surface-2 p-2">
              <span className="text-xs text-muted">Tom</span>
              <Button size="icon" variant="ghost" onClick={() => changeSemi(-1)} aria-label="Baixar meio tom"><Minus size={16} /></Button>
              <span className="min-w-16 text-center text-lg font-bold">{playKey}</span>
              <Button size="icon" variant="ghost" onClick={() => changeSemi(1)} aria-label="Subir meio tom"><Plus size={16} /></Button>
              <span className="text-xs tabular-nums text-muted">{semi > 0 ? '+' : ''}{semi}</span>
              {semi !== 0 && <Button size="sm" variant="ghost" onClick={() => changeSemi(-semi)}><RotateCcw size={12} /></Button>}
            </div>
            <div className="flex items-center gap-2 rounded-lg bg-surface-2 p-2">
              <span className="text-xs text-muted">Velocidade</span>
              <input type="range" min={0.5} max={1.25} step={0.05} value={rate} onChange={(ev) => changeRate(parseFloat(ev.target.value))} className="flex-1" aria-label="Velocidade" />
              <span className="w-10 text-right text-xs tabular-nums">{Math.round(rate * 100)}%</span>
              {rate !== 1 && <Button size="sm" variant="ghost" onClick={() => changeRate(1)}><RotateCcw size={12} /></Button>}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            {tracks.map((t) => {
              const silent = Object.values(solo).some(Boolean) ? !solo[t.key] : mute[t.key];
              return (
                <div key={t.key} className={cn('flex items-center gap-2 rounded-lg border border-line px-2 py-1.5', silent && 'opacity-50')}>
                  <span className="h-8 w-1.5 rounded-full" style={{ background: COLORS[t.key] }} />
                  <span className="w-28 min-w-0">
                    <span className="block text-sm font-semibold">{t.label}</span>
                    <span className="block truncate text-[10px] text-muted">{t.hint}</span>
                  </span>
                  <button type="button" onClick={() => setM(t.key)} className={cn('h-7 w-7 rounded text-xs font-bold', mute[t.key] ? 'bg-danger-solid text-white' : 'bg-surface-2')} title="Mudo">M</button>
                  <button type="button" onClick={() => setS(t.key)} className={cn('h-7 w-7 rounded text-xs font-bold', solo[t.key] ? 'bg-warn text-black' : 'bg-surface-2')} title="Solo (só esta)">S</button>
                  <input type="range" min={0} max={1.5} step={0.05} value={vol[t.key] ?? 1} onChange={(ev) => setV(t.key, parseFloat(ev.target.value))} className="flex-1" aria-label={`Volume ${t.label}`} />
                </div>
              );
            })}
            {source === 'team' && <p className="text-[10px] text-muted">Separação automática (modelo SCNet). Guitarra, violão e teclado vêm juntos em "Harmonia"; pode sobrar um pouco de uma faixa na outra.</p>}
          </div>
        </Card>
      )}

      <Card className="p-3">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-bold">Cifra em {playKey}</h3>
          {written !== playKey && <span className="text-[11px] text-muted">escrita em {written}</span>}
        </div>
        {sheet ? <ChordSheet text={sheet} /> : <p className="text-xs text-muted">Esta versão ainda não tem cifra cadastrada.</p>}
      </Card>
    </div>
  );
}

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT: Record<string, string> = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };
function semitonesBetween(from: string, to: string): number {
  const root = (k: string) => { const m = k.match(/^([A-G][#b]?)/); const n = m ? FLAT[m[1]] ?? m[1] : 'C'; return NOTES.indexOf(n); };
  let d = root(to) - root(from);
  if (d > 6) d -= 12;
  if (d < -6) d += 12;
  return d;
}

/** Campo "cole o link do YouTube" (só no app do computador). */
function YoutubeRow({ suggested, busy, onGo }: { suggested: string; busy: boolean; onGo: (url: string) => void }) {
  const [url, setUrl] = useState('');
  const go = (u: string) => { if (u.trim()) onGo(u.trim()); };
  return (
    <div className="flex w-full flex-wrap items-center gap-2 border-t border-line pt-2">
      <Youtube size={16} className="text-danger" />
      <Input className="min-w-0 flex-1" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') go(url); }} placeholder="Cole o link do YouTube: baixa e já separa as faixas" aria-label="Link do YouTube" disabled={busy} />
      <Button size="sm" variant="primary" disabled={busy || !url.trim()} onClick={() => go(url)}>Baixar e separar</Button>
      {suggested && !url && <Button size="sm" variant="ghost" disabled={busy} onClick={() => go(suggested)} title={suggested}>Usar o vídeo cadastrado da música</Button>}
    </div>
  );
}
