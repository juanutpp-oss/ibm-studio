import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowLeftRight, Check, ChevronLeft, ChevronRight, FilePlus2, FileText, Loader2, Minus, Plus, Sparkles, Trash2, Upload } from 'lucide-react';
import { ALL_KEYS, baseTitle, canEditSongs, chordsInKey, findSimilarSongs, textSimilarity, parseOrder, slidesToText, slugify, stripComments, songVersions, textToSlides, transposeKey, type CifraDraft, type ID, type SongMatch } from '@ibm/core';
import { CIFRA_ACCEPT, expandCifraFiles, findImportedHash, readCifraFile, saveCifra, studioStore, useStudio, type CifraTarget } from '@ibm/data';
import { useAccess } from './access';
import { Badge, Button, Input, Segmented, Select, Textarea } from './primitives';
import { ChordSheet } from './SongStudy';
import { cn } from './cn';

const KEYS = ALL_KEYS.flatMap((k) => [k, `${k}m`]);
const METERS = ['4/4', '3/4', '6/8', '2/4', '12/8'];

interface Item {
  id: string;
  file: File;
  status: 'lendo' | 'pronto' | 'pulado' | 'erro' | 'salvo';
  /** Por que foi pulado (só letra, repetido no lote, já importado). */
  skip?: string;
  error?: string;
  warnings: string[];
  hash?: string;
  title: string; artist: string; writtenKey: string; versionKey: string; bpm: string; meter: string; versionName: string;
  chords: string; slidesText: string; orderText: string;
  matches: SongMatch[];
  target: CifraTarget;
  /** Já importado antes (mesmo arquivo). */
  dup?: { songTitle: string };
  savedSongId?: ID;
  /** Outra versão de uma música que veio neste mesmo lote (id do item). */
  versionOf?: string;
}

const uidLocal = () => Math.random().toString(36).slice(2, 10);

function fromDraft(it: Item, d: CifraDraft, hash: string): Item {
  const songs = studioStore.getState().songs;
  const matches = findSimilarSongs(d, songs);
  const dup = findImportedHash(songs, hash);
  const target: CifraTarget = dup ? { mode: 'update', songId: dup.song.id, versionId: dup.versionId }
    : matches[0] && matches[0].score >= 0.75 ? { mode: 'version', songId: matches[0].song.id } : { mode: 'new' };
  return {
    ...it, status: 'pronto', hash, warnings: d.warnings, title: d.title, artist: d.artist, writtenKey: d.writtenKey, versionKey: d.writtenKey,
    bpm: d.bpm ? String(d.bpm) : '', meter: d.timeSignature ?? '4/4', chords: d.chords, slidesText: slidesToText(d.slides),
    orderText: d.arrangement.map((i) => i + 1).join(' '), matches, target, dup: dup ? { songTitle: dup.song.title } : undefined,
  };
}

/** Importar cifras (PDF/DOCX/TXT): vários arquivos de uma vez, revisão rápida e destino (música nova ou versão). */
export function CifraImporter({ className, onDone }: { className?: string; onDone?: (songId: ID) => void }) {
  const access = useAccess();
  const [items, setItems] = useState<Item[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [mobileList, setMobileList] = useState(true);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const itemsRef = useRef<Item[]>([]);
  itemsRef.current = items;
  const update = useCallback((id: string, patch: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x))), []);

  const [notice, setNotice] = useState('');
  const addFiles = useCallback(async (picked: FileList | File[]) => {
    let list: File[];
    try { list = await expandCifraFiles([...picked]); } catch (e) { setNotice((e as Error).message); return; }
    // PDF antes do Word: quando a mesma música vem nos dois, fica a do PDF (acordes mais bem alinhados)
    const rank = (f: File) => (/\.pdf$/i.test(f.name) ? 0 : /\.docx$/i.test(f.name) ? 1 : /\.doc$/i.test(f.name) ? 3 : 2);
    list.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'pt-BR'));
    if (!list.length) { setNotice('Nenhum arquivo de cifra (PDF, Word ou texto) encontrado.'); return; }
    setNotice('');
    const fresh: Item[] = list.map((file) => ({
      id: uidLocal(), file, status: 'lendo', warnings: [], title: '', artist: '', writtenKey: '', versionKey: '', bpm: '', meter: '4/4',
      versionName: 'Arranjo IBM', chords: '', slidesText: '', orderText: '', matches: [], target: { mode: 'new' },
    }));
    setItems((xs) => [...xs, ...fresh]);
    setSel((s) => s ?? fresh[0].id);
    setMobileList(false);
    // lê um por vez (PDFs grandes não travam o aparelho)
    void (async () => {
      // mesma música em outro arquivo: igual → pula; diferente (outro tom/arranjo) → vira versão
      const seen = new Map<string, Item>();
      for (const x of itemsRef.current) if (x.status !== 'erro' && x.title && !x.versionOf) seen.set(slugify(baseTitle(x.title)), x);
      const sig = (c: string) => c.replace(/\s+/g, ' ').toLowerCase();
      for (const it of fresh) {
        if (/\.doc$/i.test(it.file.name)) { setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, status: 'erro', error: 'Word antigo (.doc): abra no Word e salve como .docx ou PDF.' } : x))); continue; }
        try {
          const { draft, hash } = await readCifraFile(it.file);
          const key = slugify(baseTitle(draft.title));
          const next = fromDraft(it, draft, hash);
          if (next.dup) next.skip = `Já importado antes (${next.dup.songTitle})`;
          else if (seen.has(key)) {
            const first = seen.get(key)!;
            if (first.writtenKey === next.writtenKey && textSimilarity(sig(first.chords), sig(next.chords)) >= 0.8) next.skip = `Cópia de “${first.title}” (outro arquivo igual)`;
            else {
              next.versionOf = first.id;
              const tag = it.file.name.replace(/\.[^.]+$/, '').split(/\s+[-–—]\s+|_/).slice(1).find((p) => !/^(pdf|cifra|docx?)$/i.test(p.trim()))?.trim();
              next.versionName = (next.writtenKey !== first.writtenKey ? `Tom ${next.writtenKey}` : tag || 'Outra versão').slice(0, 20);
              if (next.warnings.some((w) => w.startsWith('Não achei acordes'))) next.skip = 'Só letra, sem acordes';
            }
          }
          else if (draft.warnings.some((w) => w.startsWith('Não achei acordes'))) next.skip = 'Só letra, sem acordes';
          else if (!draft.slides.length) next.skip = 'Sem letra';
          if (next.skip) next.status = 'pulado';
          if (!seen.has(key)) seen.set(key, next);
          setItems((xs) => xs.map((x) => (x.id === it.id ? { ...next, id: x.id, file: x.file } : x)));
        } catch (e) {
          setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, status: 'erro', error: (e as Error).message } : x)));
        }
      }
    })();
  }, []);

  const idx = items.findIndex((x) => x.id === sel);
  const cur = idx >= 0 ? items[idx] : null;
  const go = (d: number) => { const n = items[idx + d]; if (n) setSel(n.id); };
  const pending = (x: Item) => x.status === 'pronto' || x.status === 'lendo';
  const nextPending = (from: number) => items.slice(from + 1).find(pending) ?? items.find((x, i) => i !== from && pending(x));

  const save = (it: Item, saved: Map<string, ID> = new Map()): string | null => {
    const slides = textToSlides(it.slidesText);
    if (!it.title.trim()) return 'Falta o título.';
    if (!it.writtenKey) return 'Escolha o tom em que a cifra está escrita.';
    if (!it.chords.trim() && !slides.length) return 'Nada para salvar: a cifra e a letra estão vazias.';
    const order = parseOrder(it.orderText, slides.length);
    let target = it.target;
    if (it.versionOf && target.mode === 'new') {
      const parent = items.find((x) => x.id === it.versionOf);
      const songId = saved.get(it.versionOf) ?? parent?.savedSongId;
      if (!songId) return `Salve primeiro “${parent?.title ?? 'a música principal'}”: esta é outra versão dela.`;
      target = { mode: 'version', songId };
    }
    try {
      const songId = saveCifra(target, {
        title: it.title, artist: it.artist, writtenKey: it.writtenKey, versionKey: it.versionKey || it.writtenKey,
        bpm: parseInt(it.bpm, 10) || null, timeSignature: it.meter, chords: it.chords, slides, arrangement: order,
        versionName: it.versionName, hash: it.hash,
      });
      saved.set(it.id, songId);
      update(it.id, { status: 'salvo', savedSongId: songId, error: undefined });
      return null;
    } catch (e) { return (e as Error).message; }
  };

  const saveCurrent = () => {
    if (!cur || cur.status !== 'pronto') return;
    const err = save(cur);
    if (err) { update(cur.id, { error: err }); return; }
    const n = nextPending(idx);
    if (n) setSel(n.id); else onDone?.(cur.savedSongId ?? '');
  };

  const ready = items.filter((x) => x.status === 'pronto' && x.writtenKey && x.title.trim());
  const saveAll = () => {
    const nNew = ready.filter((x) => x.target.mode === 'new' && !x.versionOf).length;
    if (!confirm(`Salvar ${ready.length} cifra(s) como estão?\n${nNew} música(s) nova(s), ${ready.length - nNew} versão(ões) de músicas que já existem.`)) return;
    const saved = new Map<string, ID>();
    for (const it of ready) { const err = save(it, saved); if (err) update(it.id, { error: err }); }
  };

  // atalhos: Ctrl+Enter salva e vai para a próxima; Alt+↑/↓ troca de arquivo
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); saveCurrent(); }
      if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); go(1); }
      if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); go(-1); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  if (!canEditSongs(access)) return <p className="p-6 text-center text-sm text-muted">Importar cifras é para o Pastor, a Administração e os líderes do Louvor.</p>;

  const drop = {
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setDrag(true); },
    onDragLeave: () => setDrag(false),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setDrag(false); void addFiles([...e.dataTransfer.files]); },
  };
  const picker = <input ref={input} type="file" multiple accept={CIFRA_ACCEPT} className="hidden" aria-label="Escolher arquivos de cifra" onChange={(e) => { if (e.target.files) void addFiles([...e.target.files]); e.target.value = ''; }} />;

  if (!items.length) {
    return (
      <div className={cn('flex flex-col', className)} {...drop}>
        {picker}
        <button onClick={() => input.current?.click()} className={cn('flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-8 text-center transition-colors', drag ? 'border-accent bg-accent/10' : 'border-line hover:border-accent/60')}>
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/15 text-accent"><Upload size={26} /></span>
          <span className="text-base font-bold">Arraste os PDFs das cifras aqui</span>
          <span className="max-w-md text-sm text-muted">Pode jogar vários de uma vez (PDF digital, Word .docx ou texto). O app lê a cifra no próprio aparelho, separa a letra em slides, descobre o tom e procura se a música já existe no repertório.</span>
          <span className="max-w-md text-xs text-muted">Dica: no Google Drive, clique com o botão direito na pasta › <b>Fazer download</b> e jogue o <b>.zip</b> aqui. O app abre o .zip, pula os arquivos que são só letra e as cópias repetidas.</span>
          <span className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-white"><FilePlus2 size={15} />Escolher arquivos</span>
        </button>
        {notice && <p className="mt-2 text-center text-sm text-danger">{notice}</p>}
      </div>
    );
  }

  const queue = (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="flex-1 text-sm font-semibold">{items.length} arquivo(s) · {items.filter((x) => x.status === 'salvo').length} salvo(s)
          {items.some((x) => x.status === 'lendo') && <span className="block text-xs font-normal text-muted">Lendo {items.filter((x) => x.status !== 'lendo').length}/{items.length}…</span>}
          {items.some((x) => x.status === 'pulado') && <span className="block text-xs font-normal text-muted">{items.filter((x) => x.status === 'pulado').length} pulado(s): só letra ou repetidos</span>}
        </span>
        <Button size="sm" variant="ghost" onClick={() => input.current?.click()} title="Adicionar arquivos"><Plus size={14} /></Button>
      </div>
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
        {items.map((x) => (
          <button key={x.id} onClick={() => { setSel(x.id); setMobileList(false); }}
            className={cn('flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors', x.status === 'pulado' && 'text-muted', x.id === sel ? 'border-accent bg-accent/10' : 'border-transparent hover:bg-surface-2')}>
            <span className={cn('mt-0.5', x.status === 'pulado' && 'opacity-50')}>{x.status === 'pulado' ? <ChevronRight size={14} className="text-muted" /> : x.status === 'lendo' ? <Loader2 size={14} className="animate-spin text-muted" /> : x.status === 'salvo' ? <Check size={14} className="text-ok" /> : x.status === 'erro' ? <AlertTriangle size={14} className="text-danger" /> : <FileText size={14} className="text-accent" />}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{x.title || x.file.name}</span>
              <span className="block truncate text-muted">
                {x.status === 'pulado' ? x.skip : x.status === 'erro' ? x.error : x.status === 'salvo' ? 'Salvo no repertório' : x.status === 'lendo' ? 'Lendo…'
                  : x.dup ? 'Já importado antes' : x.versionOf && x.target.mode === 'new' ? `Outra versão (${x.versionName}) de ${items.find((y) => y.id === x.versionOf)?.title ?? '?'}` : x.target.mode === 'new' ? `Música nova${x.writtenKey ? ` · ${x.writtenKey}` : ''}` : `Versão de ${studioStore.getState().songs.find((s) => s.id === (x.target as { songId: ID }).songId)?.title ?? '?'}`}
              </span>
            </span>
          </button>
        ))}
      </div>
      {ready.length > 1 && <Button size="sm" variant="primary" onClick={saveAll}><Sparkles size={14} />Salvar todas as prontas ({ready.length})</Button>}
      <Button size="sm" variant="ghost" onClick={() => { if (confirm('Limpar a lista? (o que já foi salvo continua no repertório)')) { setItems([]); setSel(null); } }}><Trash2 size={14} />Limpar lista</Button>
    </div>
  );

  return (
    <div className={cn('relative flex min-h-0 gap-4', className)} {...drop}>
      {picker}
      {drag && <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-2xl border-2 border-dashed border-accent bg-accent/10 text-sm font-bold">Solte para adicionar</div>}
      <aside className={cn('w-full shrink-0 flex-col lg:flex lg:w-72', mobileList ? 'flex' : 'hidden')}>{queue}</aside>
      <section className={cn('min-h-0 min-w-0 flex-1 pr-1 lg:block lg:overflow-y-auto', mobileList ? 'hidden' : 'block')}>
        {cur && <Review key={cur.id} it={cur} parentTitle={cur.versionOf ? items.find((y) => y.id === cur.versionOf)?.title : undefined} pos={`${idx + 1}/${items.length}`} update={(p) => update(cur.id, p)} onSave={saveCurrent}
          onPrev={idx > 0 ? () => go(-1) : undefined} onNext={idx < items.length - 1 ? () => go(1) : undefined} onBack={() => setMobileList(true)}
          onRemove={() => { setItems((xs) => xs.filter((x) => x.id !== cur.id)); setSel(items[idx + 1]?.id ?? items[idx - 1]?.id ?? null); }} />}
      </section>
    </div>
  );
}

function Review({ it, pos, update, onSave, onPrev, onNext, onBack, onRemove, parentTitle }: {
  it: Item; pos: string; parentTitle?: string; update: (p: Partial<Item>) => void; onSave: () => void; onPrev?: () => void; onNext?: () => void; onBack: () => void; onRemove: () => void;
}) {
  const songs = useStudio((s) => s.songs);
  const [tab, setTab] = useState<'cifra' | 'letra' | 'telao'>('cifra');
  const [page, setPage] = useState(0);
  const [other, setOther] = useState('');
  const slides = useMemo(() => textToSlides(it.slidesText), [it.slidesText]);
  const order = useMemo(() => { const o = parseOrder(it.orderText, slides.length); return o.length ? o : slides.map((_, i) => i); }, [it.orderText, slides]);
  const preview = useMemo(() => (it.writtenKey && it.versionKey && it.writtenKey !== it.versionKey ? chordsInKey(it.chords, it.writtenKey, it.versionKey) : it.chords), [it.chords, it.writtenKey, it.versionKey]);
  const targetSong = it.target.mode !== 'new' ? songs.find((s) => s.id === (it.target as { songId: ID }).songId) : undefined;
  const otherSongs = useMemo(() => {
    const q = other.trim().toLowerCase();
    return q.length < 2 ? [] : songs.filter((s) => `${s.title} ${s.artist}`.toLowerCase().includes(q)).slice(0, 8);
  }, [other, songs]);

  useEffect(() => {
    if (tab !== 'telao') return;
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea,select')) return;
      if (e.key === 'ArrowRight') setPage((p) => Math.min(order.length - 1, p + 1));
      if (e.key === 'ArrowLeft') setPage((p) => Math.max(0, p - 1));
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [tab, order.length]);

  const nav = (
    <div className="flex items-center gap-1.5">
      <Button size="sm" variant="ghost" className="lg:hidden" onClick={onBack}><ArrowLeft size={14} />Arquivos</Button>
      <span className="min-w-0 flex-1 truncate text-xs text-muted" title={it.file.name}>{pos} · {it.file.name}</span>
      <Button size="sm" variant="ghost" disabled={!onPrev} onClick={onPrev} title="Anterior (Alt+↑)"><ChevronLeft size={15} /></Button>
      <Button size="sm" variant="ghost" disabled={!onNext} onClick={onNext} title="Próximo (Alt+↓)"><ChevronRight size={15} /></Button>
      <Button size="sm" variant="ghost" onClick={onRemove} title="Tirar da lista"><Trash2 size={14} /></Button>
    </div>
  );

  if (it.status === 'lendo') return <div className="space-y-3">{nav}<p className="flex items-center gap-2 p-8 text-sm text-muted"><Loader2 size={16} className="animate-spin" />Lendo o arquivo…</p></div>;
  if (it.status === 'pulado') return <div className="space-y-3">{nav}<div className="rounded-xl border border-line bg-surface-2 p-4 text-sm"><p className="font-semibold">Pulado: {it.skip}</p><p className="mt-1 text-muted">“{it.title}”{it.writtenKey ? ` · ${it.writtenKey}` : ''} · {it.file.name}</p><Button className="mt-3" size="sm" onClick={() => update({ status: 'pronto', skip: undefined })}>Importar mesmo assim</Button></div></div>;
  if (it.status === 'erro') return <div className="space-y-3">{nav}<p className="rounded-xl border border-danger/40 bg-danger/10 p-4 text-sm text-danger">{it.error}</p></div>;
  if (it.status === 'salvo') return <div className="space-y-3">{nav}<p className="flex items-center gap-2 rounded-xl border border-ok/40 bg-ok/10 p-4 text-sm text-ok"><Check size={16} />“{it.title}” está no repertório.</p></div>;

  const field = 'text-[11px] font-semibold text-muted';
  return (
    <div className="flex min-h-0 flex-col gap-3">
      {nav}
      {it.dup && <p className="rounded-lg bg-warn/10 px-3 py-2 text-xs text-warn">Este mesmo arquivo já foi importado em “{it.dup.songTitle}”. Salvar vai só atualizar a cifra daquela versão.</p>}
      {it.warnings.length > 0 && (
        <details className="rounded-lg bg-warn/10 px-3 py-2 text-xs text-warn" open={it.warnings.length <= 2}>
          <summary className="cursor-pointer font-semibold">Conferir ({it.warnings.length})</summary>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">{it.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </details>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_1fr]">
        <label className="flex flex-col gap-1"><span className={field}>Título</span><Input value={it.title} onChange={(e) => update({ title: e.target.value })} /></label>
        <button className="self-end rounded-lg p-2 text-muted hover:bg-surface-2 hover:text-fg max-sm:hidden" title="Trocar título e artista" onClick={() => update({ title: it.artist, artist: it.title })}><ArrowLeftRight size={15} /></button>
        <label className="flex flex-col gap-1"><span className={field}>Artista / ministério</span><Input value={it.artist} onChange={(e) => update({ artist: e.target.value })} /></label>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <label className="flex flex-col gap-1"><span className={field}>Tom da cifra</span>
          <Select value={it.writtenKey} onChange={(e) => update({ writtenKey: e.target.value, versionKey: it.versionKey === it.writtenKey || !it.versionKey ? e.target.value : it.versionKey })} className={!it.writtenKey ? 'border-warn' : ''}>
            <option value="">Escolher…</option>{KEYS.map((k) => <option key={k}>{k}</option>)}
          </Select>
        </label>
        <div className="flex flex-col gap-1"><span className={field}>Tom da versão</span>
          <div className="flex items-center gap-1">
            <Button size="sm" variant="ghost" disabled={!it.versionKey} onClick={() => update({ versionKey: transposeKey(it.versionKey, -1) })} aria-label="Meio tom abaixo"><Minus size={13} /></Button>
            <span className="w-10 text-center text-sm font-bold">{it.versionKey || '—'}</span>
            <Button size="sm" variant="ghost" disabled={!it.versionKey} onClick={() => update({ versionKey: transposeKey(it.versionKey, 1) })} aria-label="Meio tom acima"><Plus size={13} /></Button>
          </div>
        </div>
        <label className="flex flex-col gap-1"><span className={field}>BPM</span><Input inputMode="numeric" value={it.bpm} placeholder="—" onChange={(e) => update({ bpm: e.target.value.replace(/\D/g, '').slice(0, 3) })} /></label>
        <label className="flex flex-col gap-1"><span className={field}>Compasso</span><Select value={it.meter} onChange={(e) => update({ meter: e.target.value })}>{METERS.map((m) => <option key={m}>{m}</option>)}</Select></label>
        <label className="flex flex-col gap-1"><span className={field}>Nome da versão</span><Input maxLength={20} value={it.versionName} onChange={(e) => update({ versionName: e.target.value })} /></label>
      </div>

      {/* destino */}
      <div className="rounded-xl border border-line p-2.5">
        <div className={cn(field, 'mb-1.5')}>Salvar como</div>
        <div className="flex flex-wrap gap-1.5">
          <Chip on={it.target.mode === 'new' && !it.versionOf} onClick={() => update({ target: { mode: 'new' }, versionOf: undefined })}>Música nova</Chip>
          {parentTitle && <Chip on={it.target.mode === 'new' && !!it.versionOf} onClick={() => update({ target: { mode: 'new' } })}>Versão de <b>{parentTitle}</b> <span className="text-muted">· deste lote</span></Chip>}
          {it.matches.map((m) => (
            <Chip key={m.song.id} on={it.target.mode !== 'new' && targetSong?.id === m.song.id} onClick={() => update({ target: { mode: 'version', songId: m.song.id } })}>
              Versão de <b>{m.song.title}</b> <span className="text-muted">· {Math.round(m.score * 100)}% {m.why}</span>
            </Chip>
          ))}
          {targetSong && !it.matches.some((m) => m.song.id === targetSong.id) && <Chip on onClick={() => {}}>Versão de <b>{targetSong.title}</b></Chip>}
        </div>
        <div className="relative mt-2">
          <Input value={other} onChange={(e) => setOther(e.target.value)} placeholder="É versão de outra música? Procure no repertório…" className="h-8 text-xs" />
          {otherSongs.length > 0 && (
            <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-line bg-surface shadow-xl">
              {otherSongs.map((s) => <button key={s.id} className="block w-full px-3 py-1.5 text-left text-xs hover:bg-surface-2" onClick={() => { update({ target: { mode: 'version', songId: s.id } }); setOther(''); }}>{s.title} <span className="text-muted">· {s.artist}</span></button>)}
            </div>
          )}
        </div>
        {targetSong && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-muted">Em “{targetSong.title}”:</span>
            <Chip on={it.target.mode === 'version'} onClick={() => update({ target: { mode: 'version', songId: targetSong.id } })}>Adicionar como nova versão</Chip>
            {songVersions(targetSong).map((v) => (
              <Chip key={v.id} on={it.target.mode === 'update' && it.target.versionId === v.id} onClick={() => update({ target: { mode: 'update', songId: targetSong.id, versionId: v.id } })}>Trocar a cifra de “{v.name}” ({v.key})</Chip>
            ))}
          </div>
        )}
      </div>

      <Segmented size="sm" value={tab} onChange={(t) => { setTab(t); setPage(0); }} options={[
        { value: 'cifra', label: 'Cifra' }, { value: 'letra', label: `Letra (${slides.length} slides)` }, { value: 'telao', label: 'Telão' },
      ]} />
      {tab === 'cifra' && (
        <div className="grid min-h-0 gap-2 lg:grid-cols-2">
          <Textarea aria-label="Cifra" spellCheck={false} wrap="off" value={it.chords} onChange={(e) => update({ chords: e.target.value })} className="min-h-[340px] overflow-x-auto whitespace-pre font-mono text-[12px] leading-relaxed" />
          <div className="max-h-[480px] overflow-auto rounded-lg border border-line bg-bg p-3">
            <div className="mb-1 text-[11px] text-muted">{it.writtenKey && it.versionKey && it.writtenKey !== it.versionKey ? `Prévia no tom da versão (${it.versionKey})` : 'Prévia'}</div>
            <ChordSheet text={preview} />
          </div>
        </div>
      )}
      {tab === 'letra' && (
        <div className="space-y-2">
          <p className="text-[11px] text-muted">Cada slide começa com <code>[Rótulo]</code> e termina numa linha em branco. A ordem usa os números dos slides e pode repetir (ex.: refrão).</p>
          <Textarea aria-label="Slides" value={it.slidesText} onChange={(e) => update({ slidesText: e.target.value })} className="min-h-[300px] text-sm leading-relaxed" />
          <label className="block space-y-1"><span className={field}>Ordem no telão</span><Input value={it.orderText} onChange={(e) => update({ orderText: e.target.value })} placeholder={slides.map((_, i) => i + 1).join(' ')} /></label>
          <div className="flex flex-wrap gap-1">{order.map((i, n) => <Badge key={n}>{i + 1}. {slides[i]?.label}</Badge>)}</div>
        </div>
      )}
      {tab === 'telao' && (
        <div className="space-y-2">
          <div className="flex aspect-video items-center justify-center rounded-xl bg-black p-6 text-center text-xl leading-snug font-semibold whitespace-pre-line text-white sm:text-2xl">{slides[order[page]] ? stripComments(slides[order[page]].text) : 'Sem letra'}</div>
          <div className="flex items-center justify-center gap-2 text-xs text-muted">
            <Button size="sm" variant="ghost" disabled={page <= 0} onClick={() => setPage(page - 1)}><ChevronLeft size={14} /></Button>
            {order.length ? `${page + 1} / ${order.length} · ${slides[order[page]]?.label ?? ''}` : '—'}
            <Button size="sm" variant="ghost" disabled={page >= order.length - 1} onClick={() => setPage(page + 1)}><ChevronRight size={14} /></Button>
          </div>
        </div>
      )}

      <div className="sticky bottom-0 z-10 flex items-center gap-2 border-t border-line bg-surface/95 py-2 backdrop-blur max-lg:bottom-20">
        {it.error && <span className="text-xs text-danger">{it.error}</span>}
        <span className="ml-auto hidden text-[11px] text-muted sm:inline">Ctrl+Enter</span>
        {onNext && <Button size="sm" variant="ghost" onClick={onNext}>Pular</Button>}
        <Button size="sm" variant="primary" onClick={onSave}><Check size={14} />{it.target.mode === 'new' ? 'Salvar música' : it.target.mode === 'version' ? 'Salvar versão' : 'Trocar cifra'}{onNext ? ' e próxima' : ''}</Button>
      </div>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={cn('rounded-full border px-2.5 py-1 text-xs transition-colors', on ? 'border-accent bg-accent/15 text-fg' : 'border-line text-muted hover:text-fg')}>
      {children}
    </button>
  );
}
