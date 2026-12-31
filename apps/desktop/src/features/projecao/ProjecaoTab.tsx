import { ServiceCheckButton } from './ServiceCheck';
import { shortcutOk } from '../../lib/shortcuts';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MonitorPlay, CheckCircle2, GripVertical, ListPlus, Plus, Wrench,
  AlertTriangle, BookOpen, Palette, Eraser, Film, Image as ImageIcon, Lightbulb, ListMusic, Monitor, MonitorOff, Music, Radio, Search,
  Copy, EyeOff, FileText, Pencil, Loader2, Snowflake, Timer, Trash2, Tv, Upload, X,
} from 'lucide-react';
import { applySlideOp, lyricLines, canAddToService, canEditSlides, canEditSongs, editableSlides, isRepeatedInOrder, slideSourceIndex, syncLegacyFields, type SlideOp, projectionSlides, formatBibleRef, formatPassage, lookupVerses, parseBibleRef, passageVerses, type BibleVerse, type RelatedPassage, type ServiceItem } from '@ibm/core';
import { editSongSlides, itemsOfEvent, studioStore, upcomingEvents, useStudio } from '@ibm/data';
import { AreaNotes, Badge, Button, Card, Input, Kbd, SectionTitle, Segmented, cn, ITEM_ICON, todayISO, useAccess, useContextMenu } from '@ibm/ui';
import { SlideEditDialog } from './SlideEdit';
import { Stage } from './Stage';
import { LibraryMediaList, MediaLibraryGrid } from './MediaLibraryGrid';
import { mediaRef, parseMediaRef, saveMedia } from './mediaLibrary';
import { BUILTIN_BACKGROUNDS, helloBus, useProjection, type BackgroundLayer, type MediaLayer, type TextLayer } from './state';
import { listMonitors, openOutputWindow } from '../../lib/platform';
import { useSticky } from '../../lib/sticky';
import { useHardware } from '../../lib/status';
import { setStageDim, triggerScene } from '../iluminacao/runtime';
import { useLiturgyLive } from '../../components/LiveClock';
import { LyricsFixer, SongSearchPanel } from './SongTools';
import { ThemesPanel, useActiveTheme } from './Themes';
import { ArrangeButton, ArrangementDialog, AutoAdvance, useAutoAdvance, usePresenterPrefs } from './Presenter';
import { ServiceHistory } from './ServiceHistory';
import { useServiceLog } from './serviceLog';
import { BibleBrowser, RelatedPanel, refToVerse, useBibleText, type VerseId } from './BibleSource';
import { deleteDeck, listDecks, pdfToDeck, saveDeck, type PdfDeck } from './pdfDecks';

interface Slide { label: string; text: string; reference?: string; footer?: string; kind: TextLayer['kind']; verse?: VerseId; image?: string }
type Source = { type: 'item'; id: string } | { type: 'song'; id: string } | { type: 'pdf'; id: string } | { type: 'bible'; query: string; passage?: RelatedPassage } | null;

const sourceTitle = (src: Extract<Source, { type: 'bible' }>) => {
  if (src.passage) return formatPassage(src.passage);
  const r = parseBibleRef(src.query);
  return r ? formatBibleRef(r) : src.query;
};

export function ProjecaoTab() {
  const s = useStudio((x) => x);
  const proj = useProjection();
  const live = useLiturgyLive();
  const [panel, setPanel] = useState<'musicas' | 'biblia' | 'midias' | 'temas' | 'ferramentas'>('musicas');
  const [flash, setFlash] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [quickText, setQuickText] = useSticky('proj.quickText', '');
  const [quickKind, setQuickKind] = useSticky<'msg' | 'aviso'>('proj.quickKind', 'msg');
  const [source, setSource] = useSticky<Source>('proj.source', null);
  const [liveKey, setLiveKey] = useSticky<string | null>('proj.liveKey', null);
  const [liveIdx, setLiveIdx] = useSticky<number>('proj.liveIdx', -1);
  const [bibleQuery, setBibleQuery] = useSticky('proj.bibleQuery', 'jo 3 16');
  const [bibleId, setBibleId] = useState(() => localStorage.getItem('ibm.bible') || 'TB');
  const [liveVerse, setLiveVerse] = useSticky<VerseId | null>('proj.liveVerse', null);
  const [showRelated, setShowRelated] = useState(true);
  const [history, setHistory] = useSticky<Extract<Source, { type: 'bible' }>[]>('proj.history', []);
  const [prefs, setPrefs] = usePresenterPrefs();
  const [autoRun, setAutoRun] = useSticky('proj.autoRun', false);
  const [arranging, setArranging] = useState(false);
  const played = useServiceLog((x) => x.played);
  const setPlayed = useServiceLog((x) => x.setPlayed);
  const [media, setMedia] = useSticky<MediaLayer[]>('proj.media', []);
  const [alertText, setAlertText] = useSticky('proj.alertText', '');
  const [alertTo, setAlertTo] = useSticky<'telao' | 'retorno'>('proj.alertTo', 'telao');
  const [autoLight, setAutoLight] = useSticky('proj.autoLight', true);
  const [autoDim, setAutoDim] = useSticky('proj.autoDim', true);
  const fileRef = useRef<HTMLInputElement>(null);
  const pdfRef = useRef<HTMLInputElement>(null);
  const [decks, setDecks] = useState<PdfDeck[]>([]);
  const [pdfBusy, setPdfBusy] = useState<string | null>(null);
  useEffect(() => { listDecks().then(setDecks).catch(() => {}); }, []);
  // Sem culto escolhido na Escala: usa o próximo culto (igual à aba Escala).
  const activeEv = s.events.find((e) => e.id === s.activeEventId);
  // Culto encerrado sai do roteiro (vai para o Histórico): mostra o próximo.
  const eventId = (activeEv && activeEv.status !== 'done' ? activeEv.id : null) ?? upcomingEvents(s, todayISO())[0]?.id ?? null;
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
    if (src.type === 'pdf') return deckSlides(src.id);
    if (src.type === 'bible') return src.passage ? toSlides(passageVerses(bible, src.passage).map((v) => ({ ...v, bookIndex: src.passage!.bookIndex }))) : bibleSlides(src.query);
    const it = items.find((i) => i.id === src.id);
    if (!it) return [];
    if (it.type === 'song' && it.song_id) return songSlides(it.song_id);
    if (it.type === 'bible' && it.bible_ref) return bibleSlides(it.bible_ref);
    if (it.media_url?.startsWith('pdf:')) return deckSlides(it.media_url.slice(4));
    return [{ label: it.type === 'media' ? 'Mídia' : 'Aviso', text: it.title, kind: 'notice' }];
  };
  function songSlides(id: string): Slide[] {
    const song = s.songs.find((x) => x.id === id);
    if (!song) return [];
    const footer = [song.title, song.artist].filter(Boolean).join(' — ');
    const body = projectionSlides(song).map((sl) => ({ label: sl.label, text: sl.text, footer, kind: 'lyric' as const }));
    return body.length && prefs.titleSlide ? [{ label: 'Título', text: [song.title, song.artist].filter(Boolean).join('\n'), kind: 'lyric' as const }, ...body] : body;
  }
  function deckSlides(id: string): Slide[] {
    const d = decks.find((x) => x.id === id);
    return d ? d.pages.map((img, i) => ({ label: `Página ${i + 1}`, text: '', image: img, footer: d.name, kind: 'notice' as const })) : [];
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
  const slides = useMemo(() => slidesFor(source), [source, s.songs, items, bible, prefs.titleSlide, decks]); // eslint-disable-line react-hooks/exhaustive-deps
  const sourceKey = source ? JSON.stringify(source) : '';
  const sourceItem = source?.type === 'item' ? items.find((i) => i.id === source.id) : undefined;
  const sourceSongId = source?.type === 'song' ? source.id : sourceItem?.song_id;
  const access = useAccess();
  const roteiroEditable = canAddToService(access);
  const slideMenu = useContextMenu();
  const [slideEdit, setSlideEdit] = useState<{ idx: number; pos: number; mode: 'edit' | 'insert' } | null>(null);
  const editSong = sourceSongId && canEditSlides(access) ? s.songs.find((x) => x.id === sourceSongId) : undefined;
  const titleOffset = editSong && prefs.titleSlide && projectionSlides(editSong).length ? 1 : 0;
  const slideSrc = (i: number, label: string) => (!editSong || label === 'Título' ? -1 : slideSourceIndex(editSong, i - titleOffset));
  const slideOp = (op: SlideOp) => {
    if (!editSong) return;
    if (canEditSongs(access)) s.upsert('songs', syncLegacyFields({ ...editSong, ...applySlideOp(editSong, op) }));
    else void editSongSlides(editSong.id, applySlideOp(editSong, op)); // operador da Projeção: só a letra
    // Se esta música está no ar, atualiza o telão e mantém o slide atual no lugar certo.
    if (liveKey === sourceKey && liveIdx >= 0) {
      const pos = op.type === 'edit' || op.pos === undefined ? -1 : op.pos + titleOffset;
      let idx = liveIdx;
      if (op.type === 'delete' && pos >= 0 && pos < liveIdx) idx--;
      else if (op.type !== 'edit' && op.type !== 'delete' && pos >= 0 && pos < liveIdx) idx++;
      refreshLive.current = idx; // aplicado quando a lista de slides recalcular (efeito abaixo)
    }
  };

  function selectItem(it: ServiceItem) {
    setSource({ type: 'item', id: it.id });
  }

  function goSlide(i: number) {
    if (i < 0 || i >= slides.length) return;
    const sl = slides[i];
    putOnAir(sourceKey, slides, i);
  }
  const refreshLive = useRef<number | null>(null);
  useEffect(() => {
    const idx = refreshLive.current;
    if (idx === null) return;
    refreshLive.current = null;
    if (slides.length && liveKey === sourceKey) putOnAir(sourceKey, slides, Math.max(0, Math.min(idx, slides.length - 1)));
  }, [slides]); // eslint-disable-line react-hooks/exhaustive-deps
  function putOnAir(key: string, list: Slide[], i: number) {
    const sl = list[i];
    // Luz: só dispara quando o 1º slide da música entra NO AR (não ao clicar no item).
    if (autoLight && i === 0 && key !== liveKey) {
      const src = JSON.parse(key) as Source;
      const songId = src?.type === 'song' ? src.id : src?.type === 'item' ? items.find((x) => x.id === src.id)?.song_id : undefined;
      const sc = songId ? s.songs.find((x) => x.id === songId)?.default_light_scene_id : undefined;
      if (sc) triggerScene(sc, 3000);
    }
    setLiveKey(key);
    setLiveIdx(i);
    setLiveVerse(sl.verse ?? null);
    if (played[played.length - 1]?.key !== key) setPlayed((h) => [...h.slice(-49), { key, title: titleOf(JSON.parse(key) as Source) || sl.label, at: Date.now() }]);
    if (sl.image) {
      proj.update({ media: { kind: 'image', url: sl.image, name: `${sl.footer ?? 'PDF'} · ${sl.label}`, deck: true }, text: null, nextText: null, blackout: false });
      return;
    }
    proj.update({
      ...(proj.media?.deck ? { media: null } : {}),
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
    if (src.type === 'pdf') return decks.find((d) => d.id === src.id)?.name ?? 'PDF';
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
      if (!shortcutOk(e)) return; // tecla segurada não pula vários slides; Ctrl+F não congela
      const onThis = liveKey === sourceKey;
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); goSlide(onThis ? liveIdx + 1 : 0); }
      else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); goSlide(onThis ? liveIdx - 1 : 0); }
      else if (e.key === 'Escape' && e.shiftKey) setBg(null);
      else if (e.key === 'Escape') proj.update({ text: null, nextText: null });
      else if (e.key.toLowerCase() === 'b') proj.update({ blackout: !proj.blackout });
      else if (e.key.toLowerCase() === 'l') proj.update({ logo: !proj.logo });
      else if (e.key.toLowerCase() === 'm') clearMedia();
      else if (e.key.toLowerCase() === 'h') proj.update({ hideText: !proj.hideText });
      else if (e.key.toLowerCase() === 'f') proj.update({ frozen: !proj.frozen });
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  const outputs = useHardware((h) => h.outputsOpen);
  const [monitors, setMonitors] = useState<{ name: string; width: number; height: number }[]>([]);
  useEffect(() => { void listMonitors().then(setMonitors).catch(() => {}); }, []);
  const monitorFor = (k: string): number | undefined => { const v = localStorage.getItem(`ibm-monitor-${k}`); return v === null ? undefined : Number(v); };
  const open = (k: 'main' | 'stage' | 'lower') => { void openOutputWindow(k, monitorFor(k)); useHardware.getState().set({ outputsOpen: { ...outputs, [k]: true } }); };
  const monitorPicker = (k: string) => monitors.length > 1 ? (
    <select className="rounded bg-transparent text-[10px] text-muted hover:text-fg" title="Em qual tela abrir" defaultValue={monitorFor(k) ?? ''}
      onChange={(e) => { if (e.target.value === '') localStorage.removeItem(`ibm-monitor-${k}`); else localStorage.setItem(`ibm-monitor-${k}`, e.target.value); }}>
      <option value="">Tela auto</option>
      {monitors.map((m, i) => <option key={i} value={i}>{`Tela ${i + 1} · ${m.width}×${m.height}`}</option>)}
    </select>
  ) : null;

  const onPdf = async (f?: File) => {
    if (!f) return;
    try {
      setPdfBusy('Abrindo o PDF...');
      const d = await pdfToDeck(f, (n, t) => setPdfBusy(`Preparando página ${n} de ${t}...`));
      if (!d.pages.length) throw new Error('O PDF não tem páginas.');
      await saveDeck(d);
      setDecks((l) => [d, ...l]);
      setSource({ type: 'pdf', id: d.id });
      setFlash(`“${d.name}” pronto: ${d.pages.length} slides`);
    } catch (e) {
      setFlash(`Não consegui abrir o PDF: ${(e as Error).message}`);
    } finally { setPdfBusy(null); }
  };
  const onFiles = (files: FileList | null) => {
    if (!files) return;
    for (const f of Array.from(files)) {
      const kind = f.type.startsWith('video') ? 'video' : f.type.startsWith('image') ? 'image' : null;
      if (!kind) continue;
      // guarda neste computador: continua disponível depois de fechar o app
      void saveMedia({ id: `up_${f.name.replace(/[^\w.-]+/g, '_')}_${f.size}`, name: f.name.replace(/\.[^.]+$/, ''), kind, mime: f.type, blob: f, group: 'midia', size: f.size, source: 'upload', createdAt: Date.now() }).catch(() => setMedia((m) => [...m, { kind, url: URL.createObjectURL(f), name: f.name, withAudio: kind === 'video' }]));
    }
  };

  // ---- Roteiro do culto: adicionar na hora (música, leitura, mensagem, aviso, mídia) ----
  const addToRoteiro = (item: Partial<ServiceItem> & Pick<ServiceItem, 'title' | 'type'>) => {
    if (!eventId) { setFlash('Escolha um culto na aba Escala para montar o roteiro.'); return; }
    if (!canAddToService(access)) { setFlash('Só líderes e o Pastor/Admin mudam o roteiro do culto.'); return; }
    s.addServiceItem(eventId, item.type === 'song' ? item : { duration_sec: 300, ...item });
    const added = itemsOfEvent(studioStore.getState(), eventId).at(-1);
    if (added) { setJustAdded(added.id); setSource({ type: 'item', id: added.id }); }
    setFlash(`“${item.title}” entrou no roteiro`);
  };
  const addSong = (id: string) => { const song = studioStore.getState().songs.find((x) => x.id === id); /* pode ter acabado de ser criada */ if (song) addToRoteiro({ type: 'song', title: song.title, song_id: id }); };
  const addBible = (q: string) => { const r = parseBibleRef(q); if (r) addToRoteiro({ type: 'bible', title: `Leitura: ${formatBibleRef(r)}`, bible_ref: q, duration_sec: 120 }); };
  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(null), 2600); return () => clearTimeout(t); }, [flash]);
  useEffect(() => {
    if (!justAdded) return;
    requestAnimationFrame(() => document.querySelector(`[data-item="${justAdded}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    const t = setTimeout(() => setJustAdded(null), 1600);
    return () => clearTimeout(t);
  }, [justAdded]);
  const currentEvent = s.events.find((e) => e.id === eventId);
  const sourceAddable = source?.type === 'song' || source?.type === 'bible';
  const addCurrentSource = () => {
    if (source?.type === 'song') addSong(source.id);
    else if (source?.type === 'bible') addBible(source.passage ? formatPassage(source.passage) : source.query);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1">
        {/* Esquerda: roteiro do culto */}
        <aside className="flex w-80 shrink-0 flex-col border-r border-line">
          <div className="flex items-center gap-2 px-3 pt-3 pb-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: 'color-mix(in oklab, var(--tab) 18%, transparent)', color: 'var(--tab)' }}><ListMusic size={16} /></span>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="text-sm font-bold">Roteiro do culto</div>
              <div className="truncate text-[11px] text-muted">{currentEvent ? `${currentEvent.title} · ${items.length} itens` : 'Nenhum culto escolhido'}</div>
            </div>
            <ServiceCheckButton eventId={eventId} />
          </div>
          <div className="flex-1 overflow-y-auto px-2 pb-2">
            {items.map((it, idx) => {
              const Icon = ITEM_ICON[it.type];
              const isLive = live.live.eventId === eventId && live.live.itemIndex === idx;
              const selected = source?.type === 'item' && source.id === it.id;
              return (
                <div key={it.id} data-item={it.id} draggable={roteiroEditable} onDragStart={() => setDragIdx(idx)} onDragEnd={() => { setDragIdx(null); setOverIdx(null); }}
                  onDragOver={(e) => { e.preventDefault(); setOverIdx(idx); }}
                  onDrop={(e) => { e.preventDefault(); if (eventId && dragIdx !== null && dragIdx !== idx) s.moveServiceItem(eventId, dragIdx, idx); setDragIdx(null); setOverIdx(null); }}
                  className={cn('group relative mb-1 flex items-center rounded-lg border transition-[background-color,border-color,opacity]', dragIdx === idx && 'opacity-40', it.parent_id && 'ml-4',
                    selected ? 'border-[color-mix(in_oklab,var(--tab)_55%,var(--line))] bg-[color-mix(in_oklab,var(--tab)_12%,var(--surface))]' : 'border-transparent hover:bg-surface-2',
                    justAdded === it.id && 'anim-pop')}>
                  {overIdx === idx && dragIdx !== null && dragIdx !== idx && <span className="absolute inset-x-1 -top-0.5 h-0.5 rounded-full" style={{ background: 'var(--tab)' }} />}
                  <GripVertical size={13} className="ml-0.5 shrink-0 cursor-grab text-muted/40 group-hover:text-muted" />
                  <button onClick={() => selectItem(it)} className={cn('flex min-w-0 flex-1 items-center gap-2 py-1.5 pr-1 pl-1 text-left text-sm', selected && 'font-semibold')}>
                    <span className={cn('flex shrink-0 items-center justify-center rounded-md bg-surface-2 text-muted', it.parent_id ? 'h-6 w-6' : 'h-7 w-7')}><Icon size={it.parent_id ? 12 : 14} /></span>
                    <span className={cn('flex-1 truncate', !it.parent_id && items.some((x) => x.parent_id === it.id) && 'text-[11px] font-bold tracking-wide text-muted uppercase')}>{it.title}</span>
                  </button>
                  {isLive && (outputs.main
                    ? <Badge tone="danger" className="mr-1"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-danger" />NO AR</Badge>
                    : <Badge tone="warn" className="mr-1" title="O telão está fechado: o público não está vendo">Telão fechado</Badge>)}
                  {it.song_id && s.songs.find((x) => x.id === it.song_id)?.default_light_scene_id && <Lightbulb size={12} className="mr-1 text-amber-400" />}
                  {roteiroEditable && <button className="mr-1 rounded p-1 text-muted opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-danger" title="Tirar do roteiro" aria-label={`Tirar ${it.title} do roteiro`}
                    onClick={() => { if (confirm(`Tirar “${it.title}” do roteiro?`)) { s.removeServiceItem(it.id); if (selected) setSource(null); } }}><X size={13} /></button>}
                </div>
              );
            })}
            {items.length === 0 && (
              <div className="m-1 rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">
                {eventId ? 'O roteiro está vazio. Adicione músicas e leituras pela coluna da direita, ou escreva uma mensagem abaixo.' : 'Escolha um culto na aba Escala.'}
              </div>
            )}
            <ServiceHistory onOpen={(k) => setSource(JSON.parse(k) as Source)} canEdit={roteiroEditable} />
          </div>
          <form className="space-y-1.5 border-t border-line p-2" onSubmit={(e) => { e.preventDefault(); const t = quickText.trim(); if (t) { addToRoteiro({ type: 'note', title: quickKind === 'msg' ? `Mensagem: ${t}` : t, duration_sec: quickKind === 'msg' ? 1800 : 180 }); setQuickText(''); } }}>
            <Segmented size="sm" className="w-full [&>button]:flex-1" value={quickKind} onChange={setQuickKind} options={[{ value: 'msg', label: 'Mensagem' }, { value: 'aviso', label: 'Aviso' }]} />
            <div className="flex gap-1.5">
              <Input value={quickText} onChange={(e) => setQuickText(e.target.value)} placeholder={quickKind === 'msg' ? 'Tema ou pregador da mensagem' : 'Texto do aviso'} aria-label="Novo item do roteiro" />
              <Button type="submit" variant="primary" disabled={!quickText.trim()} title="Pôr no roteiro"><Plus size={15} /></Button>
            </div>
          </form>
          {flash && <div role="status" className="anim-enter mx-2 mb-2 flex items-center gap-2 rounded-lg bg-ok/12 px-2.5 py-1.5 text-xs text-ok"><CheckCircle2 size={14} className="shrink-0" />{flash}</div>}
        </aside>

        {/* Centro: slides */}
        <section className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line px-4 py-2.5">
            <span className="text-base font-bold">{source ? (sourceItem?.title ?? (source.type === 'song' ? s.songs.find((x) => x.id === source.id)?.title : source.type === 'bible' ? `${sourceTitle(source)} · ${bible.id}` : '')) : 'Selecione um item'}</span>
            {sourceAddable && <Button size="sm" variant="primary" onClick={addCurrentSource}><ListPlus size={14} /> Pôr no roteiro</Button>}
            {sourceSongId && s.songs.find((x) => x.id === sourceSongId)?.default_light_scene_id && (
              <Badge tone="warn"><Lightbulb size={11} /> Cena: {s.scenes.find((sc) => sc.id === s.songs.find((x) => x.id === sourceSongId)?.default_light_scene_id)?.name}</Badge>
            )}
            {sourceItem?.notes_projection && <Badge tone="accent">Nota: {sourceItem.notes_projection}</Badge>}
            {slides.length > 1 && <AutoAdvance running={autoRun} setRunning={setAutoRun} prefs={prefs} setPrefs={setPrefs} />}
            {arrangeSong && <ArrangeButton onClick={() => setArranging(true)} />}
            {sourceSongId && <label className="flex items-center gap-1 text-[11px] whitespace-nowrap text-muted"><input type="checkbox" className="accent-[var(--tab)]" checked={prefs.titleSlide} onChange={(e) => setPrefs({ titleSlide: e.target.checked })} /> slide de título</label>}
            {isBibleContext && !showRelated && <Button size="sm" variant="ghost" onClick={() => setShowRelated(true)}>Passagens relacionadas</Button>}
            {source && <div className="ml-auto flex items-center gap-1 text-[11px] text-muted"><Kbd>←</Kbd><Kbd>→</Kbd> slides <Kbd>Esc</Kbd> limpar <Kbd>B</Kbd> preto <Kbd>H</Kbd> ocultar <Kbd>F</Kbd> congelar</div>}
          </div>
          <AreaNotes areas={['projection']} className="mx-4 mt-3" />
          <div key={sourceKey || 'vazio'} className="stagger grid flex-1 auto-rows-min grid-cols-2 gap-3 overflow-y-auto p-4 2xl:grid-cols-3">
            {!source && (
              <div className="col-span-full flex flex-col items-center gap-4 py-12 text-center">
                <span className="anim-pop flex h-20 w-20 items-center justify-center rounded-3xl" style={{ background: 'color-mix(in oklab, var(--tab) 16%, transparent)', color: 'var(--tab)' }}><MonitorPlay size={36} /></span>
                <div><div className="text-lg font-bold">Escolha o que projetar</div><p className="mt-1 max-w-sm text-sm text-muted">Clique num item do roteiro, ou busque uma música ou uma passagem na coluna da direita.</p></div>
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
                <div key={i} className="group relative" onContextMenu={(e) => {
                  const k = slideSrc(i, sl.label);
                  if (k < 0 || !editSong) return;
                  const pos = i - titleOffset;
                  const repeated = isRepeatedInOrder(editSong, k);
                  slideMenu.open(e, [
                    { label: 'Projetar este slide', icon: <Radio size={14} />, onClick: () => goSlide(i) },
                    { label: 'Editar texto do slide', icon: <Pencil size={14} />, onClick: () => setSlideEdit({ idx: k, pos, mode: 'edit' }) },
                    { label: 'Duplicar slide', icon: <Copy size={14} />, onClick: () => slideOp({ type: 'duplicate', idx: k, pos }) },
                    { label: 'Novo slide depois deste', icon: <Plus size={14} />, onClick: () => setSlideEdit({ idx: k, pos, mode: 'insert' }) },
                    repeated
                      ? { label: 'Tirar esta repetição', icon: <Trash2 size={14} />, danger: true, onClick: () => slideOp({ type: 'delete', idx: k, pos }) }
                      : { label: 'Apagar slide', icon: <Trash2 size={14} />, danger: true, onClick: () => { if (confirm(`Apagar o slide "${sl.label}" da música?`)) slideOp({ type: 'delete', idx: k, pos }); } },
                  ]);
                }}>
                  <button onClick={() => goSlide(i)} className={cn('pressable flex w-full flex-col overflow-hidden rounded-xl border text-left transition-[border-color,box-shadow,transform] hover:-translate-y-0.5', isLive ? 'border-danger shadow-[0_0_0_2px_var(--danger),0_10px_30px_-10px_var(--danger)]' : 'border-line hover:border-[color-mix(in_oklab,var(--tab)_60%,var(--line))] hover:shadow-[0_10px_24px_-14px_var(--tab)]')}>
                    <div className={cn('flex items-center justify-between px-3 py-1.5 text-[11px] font-semibold', isLive ? 'bg-danger/15 text-danger' : 'bg-surface-2 text-muted')}>
                      <span className="flex items-center gap-1.5"><span className="tabular flex h-4 min-w-4 items-center justify-center rounded bg-black/20 px-1 text-[10px]">{i + 1}</span>{sl.label}</span>{isLive && (outputs.main
                        ? <span className="flex items-center gap-1"><Radio size={11} className="animate-pulse" />NO AR</span>
                        : <span className="flex items-center gap-1 text-warn" title="Abra o telão principal (embaixo, à esquerda) para o público ver">Telão fechado</span>)}
                    </div>
                    {sl.image ? <img src={sl.image} alt={sl.label} className="aspect-video w-full bg-black object-contain" /> : <div className="flex aspect-[16/7] items-center justify-center bg-[radial-gradient(ellipse_at_top,#173a6e,#0b1d3a_70%)] p-3 text-center text-sm leading-snug font-semibold whitespace-pre-line text-white [text-shadow:0_1px_3px_rgba(0,0,0,.5)]"><div>{lyricLines(sl.text).map((l, i) => <div key={i} className={l.comment ? 'text-[10px] font-medium italic text-amber-300' : undefined}>{l.text}</div>)}</div></div>}
                  </button>
                  {slideSrc(i, sl.label) >= 0 && (
                    <button className="absolute top-1 right-1 rounded-md bg-surface/90 p-1 text-muted opacity-0 shadow group-hover:opacity-100 hover:text-fg" title="Editar slide (ou clique com o botão direito)" aria-label={`Editar slide ${i + 1}`}
                      onClick={() => setSlideEdit({ idx: slideSrc(i, sl.label), pos: i - titleOffset, mode: 'edit' })}><Pencil size={13} /></button>
                  )}
                  {sl.kind === 'bible' && sl.reference && (
                    <button className="absolute top-1 right-1 rounded-md bg-surface/90 p-1 text-muted opacity-0 shadow group-hover:opacity-100 hover:text-fg" title="Pôr este versículo no roteiro" aria-label={`Pôr ${sl.reference} no roteiro`}
                      onClick={() => addBible(sl.reference!.replace(/\s*\([^)]*\)$/, ''))}><ListPlus size={14} /></button>
                  )}
                </div>
              );
            })}
            {slideMenu.node}
            {slideEdit && editSong && (
              <SlideEditDialog title={slideEdit.mode === 'edit' ? 'Editar slide' : 'Novo slide'}
                initial={slideEdit.mode === 'edit' ? editableSlides(editSong)[slideEdit.idx] ?? { label: '', text: '' } : { label: 'Verso', text: '' }}
                onClose={() => setSlideEdit(null)}
                onSave={(sl) => { slideOp(slideEdit.mode === 'edit' ? { type: 'edit', idx: slideEdit.idx, slide: sl } : { type: 'insertAfter', idx: slideEdit.idx, pos: slideEdit.pos, slide: sl }); setSlideEdit(null); }} />
            )}
            {source && slides.length === 0 && sourceSongId && s.songs.find((x) => x.id === sourceSongId) && <LyricsFixer song={s.songs.find((x) => x.id === sourceSongId)!} />}
            {source && slides.length === 0 && !sourceSongId && <p className="col-span-full p-6 text-center text-sm text-muted">Nada para projetar neste item (verifique a referência ou a letra cadastrada).</p>}
            {sourceItem?.type === 'media' && !sourceItem.media_url?.startsWith('pdf:') && (
              <Card className="col-span-full flex items-center gap-3 p-3 text-sm">
                <Film size={18} className="text-muted" />
                {parseMediaRef(sourceItem.media_url)
                  ? <><span className="flex-1">{sourceItem.title}</span><Button size="sm" variant="primary" onClick={() => showMedia({ kind: parseMediaRef(sourceItem.media_url)!.kind, url: sourceItem.media_url!, name: sourceItem.title, withAudio: true })}>Mostrar no telão</Button></>
                  : <>Item de mídia: importe o vídeo em <b>Mídias</b> e clique em “Mostrar”.</>}
                {autoDim && <Badge tone="warn">A luz do palco reduz 70% ao exibir vídeo</Badge>}
              </Card>
            )}
          </div>
        </section>

        {isBibleContext && showRelated && (
          <RelatedPanel verse={relatedVerse} onAir={textOnAir && !!liveVerse} bible={bible} onOpen={openPassage} onProject={projectPassage}
            back={history.length ? sourceTitle(history[history.length - 1]) : undefined} onBack={goBack} onClose={() => setShowRelated(false)} />
        )}

        {arranging && arrangeSong && <ArrangementDialog song={arrangeSong} onClose={() => setArranging(false)} />}

        {/* Direita: fontes e ferramentas */}
        <aside className="flex w-[380px] shrink-0 flex-col border-l border-line">
          <div className="p-2">
            <Segmented size="sm" className="w-full [&>button]:flex-1" value={panel} onChange={setPanel} options={([
              ['musicas', 'Músicas', Music], ['biblia', 'Bíblia', BookOpen], ['midias', 'Mídias', Film], ['temas', 'Temas', Palette], ['ferramentas', 'Ferramentas', Wrench],
            ] as const).map(([value, label, Icon]) => ({ value, label: <span className="flex flex-col items-center gap-0.5 py-0.5 text-[11px]"><Icon size={15} />{label}</span> }))} />
          </div>
          <div key={panel} className="anim-enter flex-1 overflow-y-auto px-2 pb-3">
            {panel === 'musicas' && (
              <SongSearchPanel selectedId={source?.type === 'song' ? source.id : undefined} onPick={(id) => setSource({ type: 'song', id })} onAdd={addSong} onPdf={(f) => void onPdf(f)} />
            )}
            {panel === 'biblia' && (
              <BibleBrowser bibleId={bibleId} setBibleId={setBibleId} query={bibleQuery} setQuery={setBibleQuery} bible={bible}
                onOpen={(q) => openBible({ type: 'bible', query: q })} onAdd={addBible} />
            )}
            {panel === 'temas' && <ThemesPanel lyricTheme={lyricTheme} bibleTheme={bibleTheme} setLyric={setLyricTheme} setBible={setBibleTheme} />}
            {panel === 'midias' && (
              <div className="space-y-3">
                <input ref={fileRef} type="file" multiple accept="image/*,video/*" className="hidden" onChange={(e) => onFiles(e.target.files)} />
                <input ref={pdfRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => { void onPdf(e.target.files?.[0]); e.target.value = ''; }} />
                <div className="grid grid-cols-2 gap-1.5">
                  <Button size="sm" className="justify-center" onClick={() => fileRef.current?.click()}><Upload size={14} /> Imagens / vídeos</Button>
                  <Button size="sm" className="justify-center" disabled={!!pdfBusy} onClick={() => pdfRef.current?.click()}>{pdfBusy ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />} PDF em slides</Button>
                </div>
                {pdfBusy && <p className="px-1 text-[11px] text-muted">{pdfBusy}</p>}
                {decks.length > 0 && <SectionTitle>Apresentações (PDF)</SectionTitle>}
                {decks.map((d) => (
                  <div key={d.id} className={cn('flex items-center gap-2 rounded-lg border p-1.5 text-xs', source?.type === 'pdf' && source.id === d.id ? 'border-[var(--tab)]' : 'border-line')}>
                    <img src={d.pages[0]} alt="" className="h-9 w-16 shrink-0 rounded bg-black object-contain" />
                    <button className="min-w-0 flex-1 text-left" onClick={() => setSource({ type: 'pdf', id: d.id })}><div className="truncate font-medium">{d.name}</div><div className="text-muted">{d.pages.length} páginas</div></button>
                    <Button size="sm" variant="ghost" title="Pôr no roteiro" aria-label={`Pôr ${d.name} no roteiro`} onClick={() => addToRoteiro({ type: 'media', title: `Slides: ${d.name}`, media_url: `pdf:${d.id}`, duration_sec: 600 })}><ListPlus size={14} /></Button>
                    <Button size="sm" variant="ghost" title="Excluir deste computador" aria-label={`Excluir ${d.name}`} onClick={() => { if (confirm(`Excluir “${d.name}” deste computador?`)) void deleteDeck(d.id).then(() => setDecks((l) => l.filter((x) => x.id !== d.id))); }}><Trash2 size={13} /></Button>
                  </div>
                ))}
                <SectionTitle>Mídias</SectionTitle>
                {media.map((m, i) => (
                  <div key={i} className="flex items-center gap-1.5 rounded-lg border border-line p-2 text-xs">
                    {m.kind === 'video' ? <Film size={14} /> : <ImageIcon size={14} />}
                    <span className="flex-1 truncate">{m.name}</span>
                    <Button size="sm" onClick={() => showMedia(m)}>Mostrar</Button>
                    <Button size="sm" variant="ghost" onClick={() => setBg({ kind: m.kind, value: m.url, name: m.name })}>Fundo</Button>
                    <Button size="sm" variant="ghost" title="Pôr no roteiro" aria-label={`Pôr ${m.name} no roteiro`} onClick={() => addToRoteiro({ type: 'media', title: m.name, duration_sec: 120 })}><ListPlus size={14} /></Button>
                  </div>
                ))}
                {media.length === 0 && <p className="px-1 text-[11px] text-muted">Vídeos de avisos, slides da pregação (imagens) ou loops de fundo.</p>}
                <SectionTitle>Vídeos e imagens deste computador</SectionTitle>
                <LibraryMediaList onShow={showMedia} onBg={(m) => setBg({ kind: m.kind, value: mediaRef(m), name: m.name })} onRoteiro={(m) => addToRoteiro({ type: 'media', title: m.name, media_url: mediaRef(m), duration_sec: 120 })} />
                <SectionTitle>Fundos deste computador</SectionTitle>
                <MediaLibraryGrid group="fundo" allowDelete selected={proj.background?.value} onPick={(m) => setBg({ kind: m.kind, value: mediaRef(m), name: m.name })} />
                <SectionTitle>Fundos</SectionTitle>
                <div className="grid grid-cols-3 gap-1.5">
                  {BUILTIN_BACKGROUNDS.map((b) => (
                    <button key={b.name} onClick={() => setBg(b)} className={cn('pressable aspect-video rounded-md border text-[10px] font-semibold text-white/80', proj.background?.name === b.name ? 'border-accent ring-1 ring-accent' : 'border-line')} style={{ background: b.value }}>{b.name}</button>
                  ))}
                </div>
              </div>
            )}
            {panel === 'ferramentas' && (
              <div className="space-y-3">
                <Card className="space-y-2 p-3">
                  <SectionTitle>Alerta rápido</SectionTitle>
                  <Segmented size="sm" className="w-full [&>button]:flex-1" value={alertTo} onChange={setAlertTo} options={[
                    { value: 'telao', label: 'No telão (igreja vê)' }, { value: 'retorno', label: 'Só no retorno (equipe)' },
                  ]} />
                  <div className="flex gap-1.5">
                    <Input value={alertText} onChange={(e) => setAlertText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && alertText) proj.update(alertTo === 'telao' ? { alert: alertText } : { stageMessage: alertText }); }}
                      placeholder={alertTo === 'telao' ? 'Ex: Placa ABC-1234, favor comparecer' : 'Ex: Pastor, mais 5 minutos'} />
                    <Button variant={alertTo === 'telao' ? 'danger' : 'primary'} onClick={() => alertText && proj.update(alertTo === 'telao' ? { alert: alertText } : { stageMessage: alertText })} title={alertTo === 'telao' ? 'Mostrar no telão' : 'Mostrar só no retorno de palco'}><AlertTriangle size={14} /></Button>
                  </div>
                  <p className="text-[11px] text-muted">{alertTo === 'telao' ? 'Aparece na tela principal, para toda a igreja.' : 'Aparece só na tela de retorno (louvor e pastor). A igreja não vê.'}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(alertTo === 'telao' ? ['Pais do(a) ____ ao berçário', 'Veículo bloqueando a garagem', 'Silencie o celular'] : ['Mais um refrão', 'Encerrar', '5 minutos', 'Subir o tom']).map((a) => (
                      <button key={a} className="pressable rounded-full border border-line px-2 py-0.5 text-[11px] text-muted hover:text-fg" onClick={() => setAlertText(a)}>{a}</button>
                    ))}
                    {proj.alert && <Button size="sm" variant="ghost" onClick={() => proj.update({ alert: null })}>Tirar do telão</Button>}
                    {proj.stageMessage && <Button size="sm" variant="ghost" onClick={() => proj.update({ stageMessage: null })}>Tirar do retorno</Button>}
                  </div>
                </Card>
                <Card className="space-y-2 p-3">
                  <SectionTitle>Cronômetro regressivo</SectionTitle>
                  <div className="flex flex-wrap gap-1.5">
                    {[1, 3, 5, 10].map((m) => <Button key={m} size="sm" onClick={() => proj.update({ countdownTo: Date.now() + m * 60000 })}><Timer size={12} />{m} min</Button>)}
                    {proj.countdownTo && <Button size="sm" variant="ghost" onClick={() => proj.update({ countdownTo: null })}>Parar</Button>}
                  </div>
                </Card>
                <Card className="space-y-2 p-3">
                  <SectionTitle>Mensagem só para o palco</SectionTitle>
                  <div className="flex flex-wrap gap-1.5">
                    {['Mais um refrão', 'Encerrar', '2 minutos'].map((m) => <Button key={m} size="sm" onClick={() => proj.update({ stageMessage: m })}>{m}</Button>)}
                    {proj.stageMessage && <Button size="sm" variant="ghost" onClick={() => proj.update({ stageMessage: null })}><X size={12} /></Button>}
                  </div>
                </Card>
                <Card className="space-y-2 p-3 text-xs">
                  <SectionTitle>Automação com Iluminação</SectionTitle>
                  <label className="flex items-center gap-2"><input type="checkbox" className="accent-[var(--tab)]" checked={autoLight} onChange={(e) => setAutoLight(e.target.checked)} /> Ao pôr o 1º slide da música no ar, disparar a cena de luz dela (fade 3 s)</label>
                  <label className="flex items-center gap-2"><input type="checkbox" className="accent-[var(--tab)]" checked={autoDim} onChange={(e) => setAutoDim(e.target.checked)} /> Reduzir a luz do palco em 70% ao exibir vídeo</label>
                </Card>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Embaixo: telões e ações */}
      <footer className="flex h-[188px] shrink-0 items-stretch gap-3 border-t border-line bg-surface/60 px-3 py-2.5">
        <OutputPreview label="Telão principal" kind="main" onOpen={() => open('main')} opened={!!outputs.main} extra={monitorPicker('main')} className="h-full">
          <Stage kind="main" state={proj} theme={theme ?? undefined} preview className="aspect-video h-[136px]" />
        </OutputPreview>
        <OutputPreview label="Retorno de palco" kind="stage" onOpen={() => open('stage')} opened={!!outputs.stage} extra={monitorPicker('stage')} className="h-full">
          <Stage kind="stage" state={proj} preview className="aspect-video h-[136px]" />
        </OutputPreview>
        <OutputPreview label="Transmissão (OBS)" kind="lower" onOpen={() => open('lower')} opened={!!outputs.lower} extra={monitorPicker('lower')} className="h-full">
          <Stage kind="lower" state={proj} preview className="aspect-video h-[136px] bg-[repeating-conic-gradient(#1f2937_0%_25%,#111827_0%_50%)] bg-[length:16px_16px]" />
        </OutputPreview>
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
          <div className="flex min-w-0 flex-wrap gap-1.5 text-[11px]">
            {([
              ['Fundo', proj.background?.name, () => setBg(null)],
              ['Mídia', proj.media?.name, clearMedia],
              ['Texto', proj.text ? proj.text.text.split('\n')[0] : undefined, () => proj.update({ text: null, nextText: null })],
              ['Alerta', proj.alert ?? undefined, () => proj.update({ alert: null })],
              ['Retorno', proj.stageMessage ?? undefined, () => proj.update({ stageMessage: null })],
            ] as const).filter(([, v]) => v).map(([k, v, clear]) => (
              <span key={k} className="anim-enter inline-flex max-w-[220px] items-center gap-1 rounded-full border border-line bg-surface py-0.5 pr-1 pl-2">
                <b className="text-muted">{k}:</b><span className="truncate">{v}</span>
                <button onClick={clear} className="rounded-full p-0.5 text-muted hover:text-danger" aria-label={`Tirar ${k}`}><X size={11} /></button>
              </span>
            ))}
            {proj.nextText && <span className="inline-flex max-w-[260px] items-center gap-1 truncate rounded-full bg-surface-2 px-2 py-0.5 text-muted">Próximo: {proj.nextText.split('\n')[0]}</span>}
          </div>
          <div className="grid grid-cols-6 gap-1.5">
            {([
              ['Limpar texto', Eraser, false, () => proj.update({ text: null, nextText: null }), 'var(--muted)'],
              ['Limpar fundo', X, false, () => setBg(null), 'var(--muted)'],
              ['Ocultar texto', EyeOff, !!proj.hideText, () => proj.update({ hideText: !proj.hideText }), 'var(--warn)'],
              ['Congelar', Snowflake, !!proj.frozen, () => proj.update({ frozen: !proj.frozen }), '#38bdf8'],
              ['Tela preta', MonitorOff, proj.blackout, () => proj.update({ blackout: !proj.blackout }), 'var(--danger)'],
              ['Logo IBM', Tv, proj.logo, () => proj.update({ logo: !proj.logo }), 'var(--accent)'],
            ] as const).map(([label, Icon, on, fn, c]) => (
              <button key={label} onClick={fn} aria-pressed={on} className="pressable flex flex-col items-center gap-1.5 rounded-xl border px-1 py-2.5 text-[11px] font-semibold transition-colors"
                style={on ? { background: `color-mix(in oklab, ${c} 18%, var(--surface))`, borderColor: c, color: c } : { borderColor: 'var(--line)', background: 'var(--surface)' }}>
                <Icon size={18} key={String(on)} className={on ? 'anim-pop' : 'text-muted'} />{label}
              </button>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}

function OutputPreview({ label, children, onOpen, opened, className, extra }: { label: string; kind: string; children: React.ReactNode; onOpen: () => void; opened: boolean; className?: string; extra?: React.ReactNode }) {
  return (
    <div className={cn('shrink-0', className)}>
      <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-muted">
        <span className="flex items-center gap-1.5">{label}{opened && <span className="flex items-center gap-1 rounded-full bg-ok/15 px-1.5 py-px text-[10px] text-ok"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ok" />aberto</span>}</span>
        <span className="flex items-center gap-1">{extra}<button className="pressable flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-surface-2 hover:text-fg" onClick={onOpen}><Monitor size={11} /> {opened ? 'Trazer' : 'Abrir'}</button></span>
      </div>
      <div className="w-fit overflow-hidden rounded-lg ring-1 ring-line transition-shadow hover:ring-[color-mix(in_oklab,var(--tab)_50%,var(--line))]">{children}</div>
    </div>
  );
}

function LayerRow({ n, label, value, onClear }: { n: number; label: string; value?: string; onClear: () => void }) {
  return (
    <div className="flex items-center gap-2 py-1 text-xs">
      <span className={cn('flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold transition-colors', value ? 'text-white' : 'bg-surface-3')} style={value ? { background: 'var(--tab)' } : undefined}>{n}</span>
      <span className="w-14 text-muted">{label}</span>
      <span className={cn('flex-1 truncate', value ? 'text-fg' : 'text-muted')}>{value ?? 'vazio'}</span>
      {value && <button className="text-muted hover:text-danger" onClick={onClear}><X size={13} /></button>}
    </div>
  );
}
