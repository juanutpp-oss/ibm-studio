import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Compass, Eye, FileUp, ListPlus, Radio, Trash2 } from 'lucide-react';
import {
  BIBLE_BOOKS, formatPassage, parseBibleRef, passageVerses, relatedPassages, type BibleRef, type BibleTranslation, type RelatedPassage,
} from '@ibm/core';
import { importBibles, initBibles, loadBible, openBibleFile, removeImportedBible, useBibles, type OpenedBibleFile } from '@ibm/data';
import { Badge, Button, Card, Dialog, Input, SectionTitle, cn } from '@ibm/ui';

export interface VerseId { bookIndex: number; chapter: number; verse: number }

/** Versão ativa carregada (com fallback para a amostra enquanto carrega ou se faltar o arquivo). */
export function useBibleText(id: string): { bible: BibleTranslation; loading: boolean } {
  const loaded = useBibles((s) => s.loaded[id]);
  const sample = useBibles((s) => s.loaded.AMOSTRA);
  const last = useRef<BibleTranslation | null>(null);
  if (loaded) last.current = loaded;
  useEffect(() => { void initBibles(); if (!loaded) loadBible(id).catch(() => undefined); }, [id, loaded]);
  // enquanto baixa a nova versão, continua mostrando a anterior
  return { bible: loaded ?? last.current ?? sample, loading: !loaded };
}

/** Painel esquerdo "Bíblia": versão, referência, livro/capítulo e importação. */
export function BibleBrowser({ bibleId, setBibleId, query, setQuery, onOpen, onAdd, bible }: {
  bibleId: string; setBibleId: (id: string) => void; query: string; setQuery: (q: string) => void;
  onOpen: (q: string) => void; onAdd?: (q: string) => void; bible: BibleTranslation;
}) {
  const versions = useBibles((s) => s.versions);
  const error = useBibles((s) => s.error);
  const downloading = useBibles((s) => s.downloading[bibleId]);
  const xrefsStatus = useBibles((s) => s.xrefsStatus);
  const [book, setBook] = useState(42);
  const [importing, setImporting] = useState(false);
  const ref = parseBibleRef(query);
  useEffect(() => { if (ref) setBook(ref.bookIndex); }, [ref?.bookIndex]); // eslint-disable-line react-hooks/exhaustive-deps
  const chapters = bible.books[book]?.chapters.length ?? 0;
  const info = versions.find((v) => v.id === bibleId);

  return (
    <div className="space-y-2">
      <form onSubmit={(e) => { e.preventDefault(); onOpen(query); }} className="flex gap-1.5">
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ex: jo 3 16, sl 23, 1co 13 4-7" aria-label="Referência bíblica" />
        <Button type="submit" variant="primary">Abrir</Button>
        {onAdd && <Button title="Pôr esta leitura no roteiro do culto" aria-label="Pôr leitura no roteiro" disabled={!ref} onClick={() => onAdd(query)}><ListPlus size={15} /></Button>}
      </form>
      <div className="text-[11px] text-muted">{ref ? `→ ${ref.book} ${ref.chapter}${ref.verseStart ? `:${ref.verseStart}${ref.verseEnd ? `-${ref.verseEnd}` : ''}` : ''}` : 'Referência não reconhecida'}</div>
      <div className="flex gap-1.5">
        <select value={bibleId} onChange={(e) => setBibleId(e.target.value)} aria-label="Versão" className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-bg px-2 text-xs">
          <optgroup label="Prontas neste aparelho">
            {versions.filter((v) => v.source !== 'online').map((v) => <option key={v.id} value={v.id}>{v.id} · {v.name}</option>)}
          </optgroup>
          {versions.some((v) => v.source === 'online') && (
            <optgroup label="Baixam na 1ª vez (precisa de internet)">
              {versions.filter((v) => v.source === 'online').map((v) => <option key={v.id} value={v.id}>{v.id} · {v.name}</option>)}
            </optgroup>
          )}
        </select>
        <Button size="sm" onClick={() => setImporting(true)} title="Importar versões / referências"><FileUp size={13} /></Button>
      </div>
      {downloading !== undefined && (
        <div className="space-y-1">
          <p className="text-[11px] text-accent">Baixando {bibleId}… {downloading}/66 livros (só na primeira vez)</p>
          <div className="h-1 overflow-hidden rounded bg-surface-3"><div className="h-full bg-accent transition-all" style={{ width: `${(downloading / 66) * 100}%` }} /></div>
        </div>
      )}
      {info?.license === 'copyright' && <p className="text-[10px] text-muted">Versão com direitos da editora: use conforme a licença da igreja.</p>}
      {error && bible.id === 'AMOSTRA' && downloading === undefined && <Card className="border-warn/30 bg-warn/5 p-2 text-[11px] text-muted">{error} Mostrando a amostra.</Card>}

      <SectionTitle className="pt-1">Livro</SectionTitle>
      <select value={book} onChange={(e) => setBook(+e.target.value)} aria-label="Livro" className="h-8 w-full rounded-lg border border-line bg-bg px-2 text-xs">
        {BIBLE_BOOKS.map((b, i) => <option key={b.name} value={i}>{b.name}</option>)}
      </select>
      <div className="grid grid-cols-8 gap-1">
        {Array.from({ length: chapters }, (_, i) => i + 1).map((c) => (
          <button key={c} onClick={() => { const q = `${BIBLE_BOOKS[book].name} ${c}`; setQuery(q); onOpen(q); }}
            className={cn('h-7 rounded-md border text-[11px]', ref && ref.bookIndex === book && ref.chapter === c ? 'border-accent bg-accent/15 font-semibold' : 'border-line hover:border-accent')}>{c}</button>
        ))}
      </div>
      <p className="pt-1 text-[10px] leading-snug text-muted">
        {xrefsStatus === 'ready' ? 'Passagens relacionadas: OpenBible.info (CC BY).' : xrefsStatus === 'missing' ? 'Sem arquivo de referências cruzadas — importe o cross_references.txt do OpenBible.info (botão acima).' : ''}
      </p>
      <ImportDialog open={importing} onClose={() => setImporting(false)} />
    </div>
  );
}

function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const versions = useBibles((s) => s.versions);
  const fileRef = useRef<HTMLInputElement>(null);
  const [opened, setOpened] = useState<OpenedBibleFile | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  async function onFile(f: File | undefined) {
    if (!f) return;
    setMsg(''); setBusy('Lendo arquivo…');
    try {
      const o = await openBibleFile(f);
      setOpened(o);
      setPicked(o.kind === 'zip' ? o.choices.filter((c) => !versions.some((v) => v.id === c.id)).map((c) => c.id) : o.choices.map((c) => c.id));
      if (o.kind === 'xrefs') await run(o, []);
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(''); }
  }
  async function run(o: OpenedBibleFile, ids: string[]) {
    setBusy('Importando…');
    try {
      const n = await importBibles(o, ids, setBusy);
      setMsg(o.kind === 'xrefs' ? 'Referências cruzadas importadas.' : `${n} versão(ões) importada(s) neste aparelho.`);
      setOpened(null);
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(''); }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Importar Bíblias">
      <div className="space-y-3 text-sm">
        <p className="text-xs text-muted">
          Escolha o <b>biblias-x.y.z.zip</b> (pacote com 18 versões), o JSON de uma versão, ou o <b>cross_references.txt</b> do OpenBible.info.
          As versões ficam guardadas só neste computador. TB, ALM1911 e BLIVRE (domínio público) já vêm no app.
        </p>
        <input ref={fileRef} type="file" accept=".zip,.json,.txt" className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
        <Button onClick={() => fileRef.current?.click()} disabled={!!busy}><FileUp size={14} /> Escolher arquivo…</Button>
        {opened?.kind === 'zip' && (
          <div className="max-h-72 space-y-1 overflow-y-auto rounded-lg border border-line p-2">
            {opened.choices.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={picked.includes(c.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id)))} />
                <b className="w-16">{c.id}</b><span className="flex-1">{c.name}{c.year ? ` (${c.year})` : ''}</span>
                {c.license === 'public-domain' ? <Badge tone="ok">domínio público</Badge> : <Badge tone="warn">editora{c.publisher ? `: ${c.publisher}` : ''}</Badge>}
              </label>
            ))}
          </div>
        )}
        {opened && opened.kind !== 'xrefs' && (
          <Button variant="primary" disabled={!!busy || picked.length === 0} onClick={() => void run(opened, picked)}>Importar {picked.length} versão(ões)</Button>
        )}
        {busy && <p className="text-xs text-muted">{busy}</p>}
        {msg && <p className="text-xs">{msg}</p>}
        {versions.some((v) => v.source === 'imported') && (
          <div>
            <SectionTitle>Importadas neste aparelho</SectionTitle>
            {versions.filter((v) => v.source === 'imported').map((v) => (
              <div key={v.id} className="flex items-center gap-2 py-0.5 text-xs">
                <b className="w-16">{v.id}</b><span className="flex-1">{v.name}</span>
                <button className="text-muted hover:text-danger" title="Remover" onClick={() => void removeImportedBible(v.id)}><Trash2 size={13} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
    </Dialog>
  );
}

/**
 * "Explorar · Passagens relacionadas" do versículo no ar (ou do selecionado).
 * O operador decide: abrir a passagem para ver os versículos, ou projetar direto.
 */
export function RelatedPanel({ verse, onAir, bible, onOpen, onProject, back, onBack, onClose }: {
  verse: VerseId | null; onAir: boolean; bible: BibleTranslation;
  onOpen: (p: RelatedPassage) => void; onProject: (p: RelatedPassage) => void;
  back?: string; onBack?: () => void; onClose: () => void;
}) {
  const xrefs = useBibles((s) => s.xrefs);
  const status = useBibles((s) => s.xrefsStatus);
  const list = verse ? relatedPassages(xrefs, verse.bookIndex, verse.chapter, verse.verse) : [];
  const label = verse ? `${BIBLE_BOOKS[verse.bookIndex].name} ${verse.chapter}:${verse.verse}` : '';

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-line" aria-label="Passagens relacionadas">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
        <Compass size={15} className="text-accent" />
        <span className="text-sm font-semibold">Explorar</span>
        <button className="ml-auto text-[11px] text-muted hover:text-fg" onClick={onClose}>ocultar</button>
      </div>
      <div className="flex-1 overflow-y-auto p-3">
        {back && onBack && (
          <button onClick={onBack} className="mb-2 flex items-center gap-1 text-xs text-accent hover:underline"><ArrowLeft size={12} /> Voltar para {back}</button>
        )}
        <SectionTitle>Passagens relacionadas</SectionTitle>
        {verse && (
          <div className="mb-2 flex items-center gap-1.5 text-xs">
            {onAir ? <Badge tone="danger"><Radio size={10} /> No ar</Badge> : <Badge>Selecionado</Badge>}
            <b>{label}</b>
          </div>
        )}
        {!verse && <p className="text-xs text-muted">Projete ou abra um versículo para ver sugestões.</p>}
        {verse && status === 'missing' && <p className="text-xs text-muted">Arquivo de referências cruzadas não encontrado. Importe o cross_references.txt do OpenBible.info em Bíblia → importar.</p>}
        {verse && status === 'ready' && list.length === 0 && <p className="text-xs text-muted">Nenhuma passagem relacionada para este versículo.</p>}
        <div className="space-y-2">
          {list.map((p) => {
            const text = passageVerses(bible, p).map((v) => v.text).join(' ');
            return (
              <Card key={formatPassage(p)} className="p-2.5">
                <div className="mb-1 text-xs font-semibold">{formatPassage(p)}</div>
                <p className="line-clamp-3 text-[11px] leading-snug text-muted">{text || '—'}</p>
                <div className="mt-2 flex gap-1.5">
                  <Button size="sm" onClick={() => onOpen(p)}><Eye size={12} /> Abrir</Button>
                  <Button size="sm" variant="primary" onClick={() => onProject(p)}><Radio size={12} /> Projetar</Button>
                </div>
              </Card>
            );
          })}
        </div>
        {status === 'ready' && verse && list.length > 0 && <p className="mt-3 text-[10px] text-muted">Fonte: OpenBible.info (CC BY), ordenado por relevância.</p>}
      </div>
    </aside>
  );
}

export function refToVerse(r: BibleRef | null): VerseId | null {
  return r ? { bookIndex: r.bookIndex, chapter: r.chapter, verse: r.verseStart ?? 1 } : null;
}
