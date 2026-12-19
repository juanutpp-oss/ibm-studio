import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MonitorPlay,
  AlertTriangle, BookOpen, Palette, Eraser, Film, Image as ImageIcon, Lightbulb, ListMusic, Monitor, MonitorOff, Music, Radio, Search,
  Timer, Tv, Upload, X,
} from 'lucide-react';
import { projectionSlides, formatBibleRef, formatPassage, lookupVerses, parseBibleRef, passageVerses, type BibleVerse, type RelatedPassage, type ServiceItem } from '@ibm/core';
import { itemsOfEvent, useStudio } from '@ibm/data';
import { Badge, Button, Card, Input, Kbd, SectionTitle, Segmented, cn, ITEM_ICON } from '@ibm/ui';
import { Stage } from './Stage';
import { BUILTIN_BACKGROUNDS, helloBus, useProjection, type BackgroundLayer, type MediaLayer, type TextLayer } from './state';
import { openOutputWindow } from '../../lib/platform';
import { useHardware } from '../../lib/status';
import { setStageDim, triggerScene } from '../iluminacao/runtime';
import { useLiturgyLive } from '../../components/LiveClock';
import { LyricsFixer, SongSearchPanel } from './SongTools';
import { ThemesPanel, useActiveTheme } from './Themes';
import { ArrangeButton, ArrangementDialog, AutoAdvance, HistoryList, useAutoAdvance, usePresenterPrefs, type HistoryEntry } from './Presenter';
import { BibleBrowser, RelatedPanel, refToVerse, useBibleText, type VerseId } from './BibleSource';

interface Slide { label: string; text: string; reference?: string; footer?: string; kind: TextLayer['kind']; verse?: VerseId }
type Source = { type: 'item'; id: string } | { type: 'song'; id: string } | { type: 'bible'; query: string; passage?: RelatedPassage } | null;

const sourceTitle = (src: Extract<Source, { type: 'bible' }>) => {
  if (src.passage) return formatPassage(src.passage);
  const r = parseBibleRef(src.query);
  return r ? formatBibleRef(r) : src.query;
};

export function ProjecaoTab() {
  const s = useStudio((x) => x);
  const proj = useProjection();
  const live = useLiturgyLive();
  const [panel, setPanel] = useState<'culto' | 'musicas' | 'biblia' | 'midias' | 'temas'>('culto');
  const [source, setSource] = useState<Source>(null);
  const [liveKey, setLiveKey] = useState<string | null>(null);
  const [liveIdx, setLiveIdx] = useState<number>(-1);
  const [bibleQuery, setBibleQuery] = useState('jo 3 16');
  const [bibleId, setBibleId] = useState(() => localStorage.getItem('ibm.bible') || 'TB');
  const [liveVerse, setLiveVerse] = useState<VerseId | null>(null);
  const [showRelated, setShowRelated] = useState(true);
  const [history, setHistory] = useState<Extract<Source, { type: 'bible' }>[]>([]);
  const [prefs, setPrefs] = usePresenterPrefs();
  const [autoRun, setAutoRun] = useState(false);
  const [arranging, setArranging] = useState(false);
  const [played, setPlayed] = useState<HistoryEntry[]>([]);
  const [songQuery, setSongQuery] = useState('');
  const [media, setMedia] = useState<MediaLayer[]>([]);
  const [alertText, setAlertText] = useState('');
  const [autoLight, setAutoLight] = useState(true);
  const [autoDim, setAutoDim] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const eventId = s.activeEventId;
  const items = itemsOfEvent(s, eventId);
  const [lyricTheme, setLyricTheme] = useActiveTheme('lyric');
  const [bibleTheme, setBibleTheme] = useActiveTheme('bible');
  const themeFor = (kind?: TextLayer['kind']) => (kind === 'bible' ? bibleTheme : lyricTheme) ?? null;
  const theme = themeFor(proj.text?.kind);
  // trocar/editar o tema em uso atualiza o telão na hora
  useEffect(() => { if (proj.text) proj.update({ theme: themeFor(proj.text.kind) }); }, [lyricTheme, bibleTheme]); // eslint-disable-line react-hooks/exhaustive-deps

  // Responde às janelas de saída recém-abertas com o estado atual.
  useEffect(() => helloBus.subscribe(() => useProjection.getState().update({})), []);

  // Escala → Projeção: acompanha o bloco ao vivo da liturgia.
  useEffect(() => {
    if (live.live.eventId && live.item && live.live.eventId === eventId) setSource({ type: 'item', id: live.item.id });
  }, [live.live.eventId, live.live.itemIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  const { bible } = useBibleText(bibleId);
  useEffect(() => { localStorage.setItem('ibm.bible', bibleId); }, [bibleId]);
  const slidesFor = (src: Source): Slide[] => {
    if (!src) return [];
    if (src.type === 'song') return songSlides(src.id);
    if (src.type === 'bible') return src.passage ? toSlides(passageVerses(bible, src.passage).map((v) => ({ ...v, bookIndex: src.passage!.bookIndex }))) : bibleSlides(src.query);
    const it = items.find((i) => i.id === src.id);
    if (!it) return [];
    if (it.type === 'song' && it.song_id) return songSlides(it.song_id);
    if (it.type === 'bible' && it.bible_ref) return bibleSlides(it.bible_ref);
    return [{ label: it.type === 'media' ? 'Mídia' : 'Aviso', text: it.title, kind: 'notice' }];
  };
  function songSlides(id: string): Slide[] {
    const song = s.songs.find((x) => x.id === id);
    if (!song) return [];
    const footer = [song.title, song.artist].filter(Boolean).join(' — ');
    const body = projectionSlides(song).map((sl) => ({ label: sl.label, text: sl.text, footer, kind: 'lyric' as const }));
    return body.length && prefs.titleSlide ? [{ label: 'Título', text: [song.title, song.artist].filter(Boolean).join('\n'), kind: 'lyric' as const }, ...body] : body;
  }
  function bibleSlides(q: string): Slide[] {
    const ref = parseBibleRef(q);
    if (!ref) return [];
    return toSlides(lookupVerses(bible, ref).map((v) => ({ ...v, bookIndex: ref.bookIndex })));
  }
  function toSlides(verses: (BibleVerse & { bookIndex?: number })[]): Slide[] {
    return verses.map((v) => {
      const m = /^(.*) (\d+):(\d+)$/.exec(v.ref);
      const bookIndex = v.bookIndex ?? parseBibleRef(v.ref)?.bookIndex ?? 0;
      return {
        label: `${m ? `${m[2]}:` : 'v. '}${v.verse}`, text: v.text, reference: `${v.ref} (${bible.id})`, kind: 'bible' as const,
        verse: m ? { bookIndex, chapter: +m[2], verse: +m[3] } : undefined,
      };
    });
  }
  const slides = useMemo(() => slidesFor(source), [source, s.songs, items, bible, prefs.titleSlide]); // eslint-disable-line react-hooks/exhaustive-deps
  const sourceKey = source ? JSON.stringify(source) : '';
  const sourceItem = source?.type === 'item' ? items.find((i) => i.id === source.id) : undefined;
  const sourceSongId = source?.type === 'song' ? source.id : sourceItem?.song_id;

  function selectItem(it: ServiceItem) {
    setSource({ type: 'item', id: it.id });
    if (autoLight && it.song_id) {
      const sc = s.songs.find((x) => x.id === it.song_id)?.default_light_scene_id;
      if (sc) triggerScene(sc, 3000);
    }
  }

  function goSlide(i: number) {
    if (i < 0 || i >= slides.length) return;
    const sl = slides[i];
    putOnAir(sourceKey, slides, i);
  }
  function putOnAir(key: string, list: Slide[], i: number) {
    const sl = list[i];
    setLiveKey(key);
    setLiveIdx(i);
    setLiveVerse(sl.verse ?? null);
    if (played[played.length - 1]?.key !== key) setPlayed((h) => [...h.slice(-49), { key, title: titleOf(JSON.parse(key) as Source) || sl.label, at: Date.now() }]);
    proj.update({
      text: { text: sl.text, label: sl.label, reference: sl.reference, footer: sl.footer, kind: sl.kind },
      theme: themeFor(sl.kind),
      nextText: list[i + 1]?.text ?? null,
      blackout: false,
      stageTimer: live.isLive ? { label: live.item!.title, endsAt: (s.live.itemStartedAt ?? Date.now()) + live.item!.duration_sec * 1000 } : null,
    });
  }
  function titleOf(src: Source): string {
    if (!src) return '';
    if (src.type === 'song') return s.songs.find((x) => x.id === src.id)?.title ?? '';
    if (src.type === 'bible') return sourceTitle(src);
    return items.find((i) => i.id === src.id)?.title ?? '';
  }
  // Apresentação automática
  useAutoAdvance(autoRun, prefs.autoSec, () => {
    const onThis = liveKey === sourceKey;
    const nextIdx = onThis ? liveIdx + 1 : 0;
    if (nextIdx < slides.length) goSlide(nextIdx);
    else if (prefs.autoRepeat && slides.length) goSlide(0);
    else setAutoRun(false);
  }, `${sourceKey}|${liveIdx}|${liveKey}`);
  useEffect(() => { setAutoRun(false); }, [sourceKey]);
  const arrangeSong = sourceSongId ? s.songs.find((x) => x.id === sourceSongId && x.lyrics_slides.length > 1) : undefined;

  // Bíblia: abrir referência / passagem relacionada (com histórico para "Voltar")
  const openBible = (next: Extract<Source, { type: 'bible' }>, push = true) => {
    if (push && source?.type === 'bible') setHistory((h) => [...h.slice(-9), source]);
    setSource(next);
    setShowRelated(true);
  };
  const openPassage = (p: RelatedPassage) => openBible({ type: 'bible', query: formatPassage(p), passage: p });
  const projectPassage = (p: RelatedPassage) => {
    const next = { type: 'bible' as const, query: formatPassage(p), passage: p };
    const list = toSlides(passageVerses(bible, p).map((v) => ({ ...v, bookIndex: p.bookIndex })));
    if (!list.length) return;
    openBible(next);
    putOnAir(JSON.stringify(next), list, 0);
  };
  const goBack = () => { const prev = history[history.length - 1]; if (prev) { setHistory((h) => h.slice(0, -1)); openBible(prev, false); } };
  const textOnAir = !!proj.text && proj.text.kind === 'bible';
  const relatedVerse: VerseId | null = (textOnAir ? liveVerse : null)
    ?? (source?.type === 'bible' ? (source.passage ? { bookIndex: source.passage.bookIndex, chapter: source.passage.chapter, verse: source.passage.verseStart } : refToVerse(parseBibleRef(source.query))) : null)
    ?? (sourceItem?.type === 'bible' && sourceItem.bible_ref ? refToVerse(parseBibleRef(sourceItem.bible_ref)) : null);
  const isBibleContext = source?.type === 'bible' || sourceItem?.type === 'bible' || textOnAir;

  const showMedia = (m: MediaLayer) => {
    proj.update({ media: m });
    if (autoDim && m.kind === 'video') setStageDim(0.3, 1500);
  };
  const clearMedia = () => { proj.update({ media: null }); if (autoDim) setStageDim(1, 1500); };
  const setBg = (b: BackgroundLayer | null) => proj.update({ background: b });

  // Atalhos de teclado
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea,select')) return;
      const onThis = liveKey === sourceKey;
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); goSlide(onThis ? liveIdx + 1 : 0); }
      else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); goSlide(onThis ? liveIdx - 1 : 0); }
      else if (e.key === 'Escape' && e.shiftKey) setBg(null);
      else if (e.key === 'Escape') proj.update({ text: null, nextText: null });
      else if (e.key.toLowerCase() === 'b') proj.update({ blackout: !proj.blackout });
      else if (e.key.toLowerCase() === 'l') proj.update({ logo: !proj.logo });
      else if (e.key.toLowerCase() === 'm') clearMedia();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  const outputs = useHardware((h) => h.outputsOpen);
  const open = (k: 'main' | 'stage' | 'lower') => { void openOutputWindow(k); useHardware.getState().set({ outputsOpen: { ...outputs, [k]: true } }); };

  const onFiles = (files: FileList | null) => {
    if (!files) return;
    const added: MediaLayer[] = [];
    for (const f of Array.from(files)) {
      const kind = f.type.startsWith('video') ? 'video' : f.type.startsWith('image') ? 'image' : null;
      if (kind) added.push({ kind, url: URL.createObjectURL(f), name: f.name, withAudio: kind === 'video' });
    }
    setMedia((m) => [...m, ...added]);
  };

  return (
    <div className="flex h-full">
      {/* Coluna esquerda: fontes */}
      <aside className="flex w-80 shrink-0 flex-col border-r border-line">
        <div className="p-2">
          <Segmented size="sm" className="w-full [&>button]:flex-1" value={panel} onChange={setPanel} options={([
            ['culto', 'Culto', ListMusic], ['musicas', 'Músicas', Music], ['biblia', 'Bíblia', BookOpen], ['midias', 'Mídias', Film], ['temas', 'Temas', Palette],
          ] as const).map(([value, label, Icon]) => ({ value, label: <span className="flex flex-col items-center gap-0.5 py-0.5 text-[11px]"><Icon size={15} />{label}</span> }))} />
        </div>
        <div key={panel} className="anim-enter flex-1 overflow-y-auto px-2 pb-3">
          {panel === 'culto' && (
            <>
              <SectionTitle>Playlist do culto · {s.events.find((e) => e.id === eventId)?.title ?? '—'}</SectionTitle>
              {items.map((it, idx) => {
                const Icon = ITEM_ICON[it.type];
                const isLive = live.live.eventId === eventId && live.live.itemIndex === idx;
                return (
                  <button key={it.id} onClick={() => selectItem(it)}
                    className={cn('pressable mb-1 flex w-full items-center gap-2.5 rounded-lg border px-2 py-1.5 text-left text-sm', source?.type === 'item' && source.id === it.id ? 'border-[color-mix(in_oklab,var(--tab)_55%,var(--line))] bg-[color-mix(in_oklab,var(--tab)_12%,var(--surface))] font-semibold' : 'border-transparent hover:bg-surface-2')}>
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-surface-2 text-muted"><Icon size={14} /></span>
                    <span className="flex-1 truncate">{it.title}</span>
                    {isLive && <Badge tone="danger"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-danger" />NO AR</Badge>}
                    {it.song_id && s.songs.find((x) => x.id === it.song_id)?.default_light_scene_id && <Lightbulb size={12} className="text-amber-400" />}
                  </button>
                );
              })}
              {items.length === 0 && <p className="p-3 text-xs text-muted">A ordem de culto do evento ativo está vazia. Monte-a na aba Escala.</p>}
              <HistoryList entries={played} onOpen={(k) => setSource(JSON.parse(k) as Source)} />
            </>
          )}
          {panel === 'musicas' && (
            <SongSearchPanel selectedId={source?.type === 'song' ? source.id : undefined} onPick={(id) => setSource({ type: 'song', id })} />
          )}
          {panel === 'biblia' && (
            <BibleBrowser bibleId={bibleId} setBibleId={setBibleId} query={bibleQuery} setQuery={setBibleQuery} bible={bible}
              onOpen={(q) => openBible({ type: 'bible', query: q })} />
          )}
          {panel === 'temas' && <ThemesPanel lyricTheme={lyricTheme} bibleTheme={bibleTheme} setLyric={setLyricTheme} setBible={setBibleTheme} />}
          {panel === 'midias' && (
            <div className="space-y-3">
              <input ref={fileRef} type="file" multiple accept="image/*,video/*" className="hidden" onChange={(e) => onFiles(e.target.files)} />
              <Button size="sm" className="w-full justify-center" onClick={() => fileRef.current?.click()}><Upload size={14} /> Importar imagens / vídeos</Button>
              <SectionTitle>Camada 2 · Mídia</SectionTitle>
              {media.map((m, i) => (
                <div key={i} className="flex items-center gap-2 rounded-lg border border-line p-2 text-xs">
                  {m.kind === 'video' ? <Film size={14} /> : <ImageIcon size={14} />}
                  <span className="flex-1 truncate">{m.name}</span>
                  <Button size="sm" onClick={() => showMedia(m)}>Mostrar</Button>
                  <Button size="sm" variant="ghost" onClick={() => setBg({ kind: m.kind, value: m.url, name: m.name })}>Fundo</Button>
                </div>
              ))}
              {media.length === 0 && <p className="px-1 text-[11px] text-muted">Vídeos de avisos, slides da pregação (imagens) ou loops de fundo.</p>}
              <SectionTitle>Camada 1 · Fundos</SectionTitle>
              <div className="grid grid-cols-3 gap-1.5">
                {BUILTIN_BACKGROUNDS.map((b) => (
                  <button key={b.name} onClick={() => setBg(b)} className={cn('aspect-video rounded-md border text-[9px] font-semibold text-white/80', proj.background?.name === b.name ? 'border-accent ring-1 ring-accent' : 'border-line')} style={{ background: b.value }}>{b.name}</button>
                ))}
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Centro: slides */}
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line px-4 py-2.5">
          <span className="text-base font-bold">{source ? (sourceItem?.title ?? (source.type === 'song' ? s.songs.find((x) => x.id === source.id)?.title : source.type === 'bible' ? `${sourceTitle(source)} · ${bible.id}` : '')) : 'Selecione um item'}</span>
          {sourceSongId && s.songs.find((x) => x.id === sourceSongId)?.default_light_scene_id && (
            <Badge tone="warn"><Lightbulb size={11} /> Cena: {s.scenes.find((sc) => sc.id === s.songs.find((x) => x.id === sourceSongId)?.default_light_scene_id)?.name}</Badge>
          )}
          {sourceItem?.notes_projection && <Badge tone="accent">Nota: {sourceItem.notes_projection}</Badge>}
          {slides.length > 1 && <AutoAdvance running={autoRun} setRunning={setAutoRun} prefs={prefs} setPrefs={setPrefs} />}
          {arrangeSong && <ArrangeButton onClick={() => setArranging(true)} />}
          {sourceSongId && <label className="flex items-center gap-1 text-[11px] whitespace-nowrap text-muted"><input type="checkbox" checked={prefs.titleSlide} onChange={(e) => setPrefs({ titleSlide: e.target.checked })} /> slide de título</label>}
          {isBibleContext && !showRelated && <Button size="sm" variant="ghost" onClick={() => setShowRelated(true)}>Passagens relacionadas</Button>}
          {source && <div className="ml-auto flex items-center gap-1 text-[11px] text-muted"><Kbd>←</Kbd><Kbd>→</Kbd> slides <Kbd>Esc</Kbd> limpar <Kbd>B</Kbd> preto <Kbd>L</Kbd> logo</div>}
        </div>
        <div key={sourceKey ?? 'vazio'} className="stagger grid flex-1 auto-rows-min grid-cols-2 gap-3 overflow-y-auto p-4 2xl:grid-cols-3">
          {!source && (
            <div className="col-span-full flex flex-col items-center gap-4 py-16 text-center">
              <span className="anim-pop flex h-20 w-20 items-center justify-center rounded-3xl" style={{ background: 'color-mix(in oklab, var(--tab) 16%, transparent)', color: 'var(--tab)' }}><MonitorPlay size={36} /></span>
              <div><div className="text-lg font-bold">Escolha o que projetar</div><p className="mt-1 max-w-sm text-sm text-muted">Clique num item do culto, busque uma música ou abra uma passagem da Bíblia na coluna da esquerda.</p></div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs text-muted">
                <span className="flex items-center gap-2"><Kbd>→</Kbd> próximo slide</span><span className="flex items-center gap-2"><Kbd>←</Kbd> slide anterior</span>
                <span className="flex items-center gap-2"><Kbd>Esc</Kbd> limpar texto</span><span className="flex items-center gap-2"><Kbd>B</Kbd> tela preta</span>
                <span className="flex items-center gap-2"><Kbd>L</Kbd> logo IBM</span><span className="flex items-center gap-2"><Kbd>M</Kbd> tirar mídia</span>
              </div>
            </div>
          )}
          {slides.map((sl, i) => {
            const isLive = liveKey === sourceKey && liveIdx === i;
            return (
              <button key={i} onClick={() => goSlide(i)} className={cn('pressable group flex flex-col overflow-hidden rounded-xl border text-left transition-[border-color,box-shadow,transform] hover:-translate-y-0.5', isLive ? 'border-danger shadow-[0_0_0_2px_var(--danger),0_10px_30px_-10px_var(--danger)]' : 'border-line hover:border-[color-mix(in_oklab,var(--tab)_60%,var(--line))] hover:shadow-[0_10px_24px_-14px_var(--tab)]')}>
                <div className={cn('flex items-center justify-between px-3 py-1.5 text-[11px] font-semibold', isLive ? 'bg-danger/15 text-danger' : 'bg-surface-2 text-muted')}>
                  <span className="flex items-center gap-1.5"><span className="tabular flex h-4 min-w-4 items-center justify-center rounded bg-black/20 px-1 text-[10px]">{i + 1}</span>{sl.label}</span>{isLive && <span className="flex items-center gap-1"><Radio size={11} className="animate-pulse" />NO AR</span>}
                </div>
                <div className="flex aspect-[16/7] items-center justify-center bg-[radial-gradient(ellipse_at_top,#173a6e,#0b1d3a_70%)] p-3 text-center text-sm leading-snug font-semibold whitespace-pre-line text-white [text-shadow:0_1px_3px_rgba(0,0,0,.5)]">{sl.text}</div>
              </button>
            );
          })}
          {source && slides.length === 0 && sourceSongId && s.songs.find((x) => x.id === sourceSongId) && <LyricsFixer song={s.songs.find((x) => x.id === sourceSongId)!} />}
          {source && slides.length === 0 && !sourceSongId && <p className="col-span-full p-6 text-center text-sm text-muted">Nada para projetar neste item (verifique a referência ou a letra cadastrada).</p>}
          {sourceItem?.type === 'media' && (
            <Card className="col-span-full flex items-center gap-3 p-3 text-sm">
              <Film size={18} className="text-muted" /> Item de mídia: importe o vídeo em <b>Mídias</b> e clique em “Mostrar”. {autoDim && <Badge tone="warn">A luz do palco reduz 70% ao exibir vídeo</Badge>}
            </Card>
          )}
        </div>
      </section>

      {isBibleContext && showRelated && (
        <RelatedPanel verse={relatedVerse} onAir={textOnAir && !!liveVerse} bible={bible} onOpen={openPassage} onProject={projectPassage}
          back={history.length ? sourceTitle(history[history.length - 1]) : undefined} onBack={goBack} onClose={() => setShowRelated(false)} />
      )}

      {arranging && arrangeSong && <ArrangementDialog song={arrangeSong} onClose={() => setArranging(false)} />}

      {/* Direita: saídas e controles */}
      <aside className="flex w-[420px] shrink-0 flex-col gap-3 overflow-y-auto border-l border-line p-3">
        <OutputPreview label="Telão principal" kind="main" onOpen={() => open('main')} opened={!!outputs.main}><Stage kind="main" state={proj} theme={theme ?? undefined} className="aspect-video w-full rounded-lg" /></OutputPreview>
        <div className="grid grid-cols-2 gap-3">
          <OutputPreview label="Retorno de palco" kind="stage" onOpen={() => open('stage')} opened={!!outputs.stage}><Stage kind="stage" state={proj} className="aspect-video w-full rounded-lg" /></OutputPreview>
          <OutputPreview label="Transmissão (OBS)" kind="lower" onOpen={() => open('lower')} opened={!!outputs.lower}>
            <Stage kind="lower" state={proj} className="aspect-video w-full rounded-lg bg-[repeating-conic-gradient(#1f2937_0%_25%,#111827_0%_50%)] bg-[length:16px_16px]" />
          </OutputPreview>
        </div>

        <Card className="p-3">
          <SectionTitle>Camadas</SectionTitle>
          <LayerRow n={1} label="Fundo" value={proj.background?.name} onClear={() => setBg(null)} />
          <LayerRow n={2} label="Mídia" value={proj.media?.name} onClear={clearMedia} />
          <LayerRow n={3} label="Texto" value={proj.text ? proj.text.text.split('\n')[0] : undefined} onClear={() => proj.update({ text: null, nextText: null })} />
          <LayerRow n={4} label="Overlay" value={[proj.logo && 'Logo', proj.alert && 'Alerta', proj.countdownTo && 'Cronômetro'].filter(Boolean).join(' + ') || undefined}
            onClear={() => proj.update({ logo: false, alert: null, countdownTo: null })} />
        </Card>

        <div className="grid grid-cols-4 gap-2">
          {([
            ['Limpar texto', Eraser, false, () => proj.update({ text: null, nextText: null }), 'var(--muted)'],
            ['Limpar fundo', X, false, () => setBg(null), 'var(--muted)'],
            ['Tela preta', MonitorOff, proj.blackout, () => proj.update({ blackout: !proj.blackout }), 'var(--danger)'],
            ['Logo IBM', Tv, proj.logo, () => proj.update({ logo: !proj.logo }), 'var(--accent)'],
          ] as const).map(([label, Icon, on, fn, c]) => (
            <button key={label} onClick={fn} aria-pressed={on} className="pressable flex flex-col items-center gap-1.5 rounded-xl border px-1 py-2.5 text-[11px] font-semibold transition-colors"
              style={on ? { background: `color-mix(in oklab, ${c} 18%, var(--surface))`, borderColor: c, color: c } : { borderColor: 'var(--line)', background: 'var(--surface)' }}>
              <Icon size={18} key={String(on)} className={on ? 'anim-pop' : 'text-muted'} />{label}
            </button>
          ))}
        </div>

        <Card className="space-y-2 p-3">
          <SectionTitle>Alerta rápido no telão</SectionTitle>
          <div className="flex gap-1.5">
            <Input value={alertText} onChange={(e) => setAlertText(e.target.value)} placeholder="Ex: Placa ABC-1234, favor comparecer" />
            <Button variant="danger" onClick={() => alertText && proj.update({ alert: alertText })}><AlertTriangle size={14} /></Button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['Pais do(a) ____ ao berçário', 'Veículo bloqueando a garagem', 'Silencie o celular'].map((a) => (
              <button key={a} className="rounded-full border border-line px-2 py-0.5 text-[11px] text-muted hover:text-fg" onClick={() => setAlertText(a)}>{a}</button>
            ))}
            {proj.alert && <Button size="sm" variant="ghost" onClick={() => proj.update({ alert: null })}>Remover alerta</Button>}
          </div>
          <SectionTitle className="pt-2">Cronômetro regressivo</SectionTitle>
          <div className="flex gap-1.5">
            {[1, 3, 5, 10].map((m) => <Button key={m} size="sm" onClick={() => proj.update({ countdownTo: Date.now() + m * 60000 })}><Timer size={12} />{m} min</Button>)}
            {proj.countdownTo && <Button size="sm" variant="ghost" onClick={() => proj.update({ countdownTo: null })}>Parar</Button>}
          </div>
          <SectionTitle className="pt-2">Mensagem só para o palco</SectionTitle>
          <div className="flex gap-1.5">
            {['Mais um refrão', 'Encerrar', '2 minutos'].map((m) => <Button key={m} size="sm" onClick={() => proj.update({ stageMessage: m })}>{m}</Button>)}
            {proj.stageMessage && <Button size="sm" variant="ghost" onClick={() => proj.update({ stageMessage: null })}><X size={12} /></Button>}
          </div>
        </Card>

        <Card className="space-y-2 p-3 text-xs">
          <SectionTitle>Automação com Iluminação</SectionTitle>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-[var(--tab)]" checked={autoLight} onChange={(e) => setAutoLight(e.target.checked)} /> Disparar a cena de luz vinculada à música (fade 3 s)</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="accent-[var(--tab)]" checked={autoDim} onChange={(e) => setAutoDim(e.target.checked)} /> Reduzir a luz do palco em 70% ao exibir vídeo</label>
        </Card>
      </aside>
    </div>
  );
}

function OutputPreview({ label, children, onOpen, opened }: { label: string; kind: string; children: React.ReactNode; onOpen: () => void; opened: boolean }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-muted">
        <span className="flex items-center gap-1.5">{label}{opened && <span className="flex items-center gap-1 rounded-full bg-ok/15 px-1.5 py-px text-[10px] text-ok"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ok" />aberto</span>}</span>
        <button className="pressable flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-surface-2 hover:text-fg" onClick={onOpen}><Monitor size={11} /> {opened ? 'Trazer' : 'Abrir'}</button>
      </div>
      <div className="overflow-hidden rounded-lg ring-1 ring-line transition-shadow hover:ring-[color-mix(in_oklab,var(--tab)_50%,var(--line))]">{children}</div>
    </div>
  );
}

function LayerRow({ n, label, value, onClear }: { n: number; label: string; value?: string; onClear: () => void }) {
  return (
    <div className="flex items-center gap-2 py-1 text-xs">
      <span className={cn('flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold transition-colors', value ? 'text-white' : 'bg-surface-3')} style={value ? { background: 'var(--tab)' } : undefined}>{n}</span>
      <span className="w-14 text-muted">{label}</span>
      <span className={cn('flex-1 truncate', value ? 'text-fg' : 'text-muted/50')}>{value ?? 'vazio'}</span>
      {value && <button className="text-muted hover:text-danger" onClick={onClear}><X size={13} /></button>}
    </div>
  );
}
