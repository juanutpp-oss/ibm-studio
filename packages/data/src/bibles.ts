import { create } from 'zustand';
import { unzipSync, strFromU8 } from 'fflate';
import { SAMPLE_BIBLE, bibleFromJson, parseOpenBibleXrefs, type BibleTranslation, type XrefIndex } from '@ibm/core';

/**
 * Bíblias do app.
 *  - Embutidas (domínio público): TB, BLIVRE, ALM1911 — servidas em <app>/bible/<ID>.json.
 *  - Online: as outras 15 do mesmo pacote, baixadas da fonte original na 1ª vez e guardadas no aparelho.
 *  - Importadas: lidas do zip "biblias-x.y.z.zip" (github.com/damarals/biblias) ou de um JSON,
 *    guardadas só NESTE aparelho (IndexedDB). Não vão para a nuvem nem para o repositório.
 *  - Referências cruzadas: <app>/bible/xrefs.json (OpenBible.info, CC BY), gerado no build,
 *    ou um cross_references.txt importado.
 */

export interface BibleVersionInfo {
  id: string;
  name: string;
  source: 'builtin' | 'online' | 'imported' | 'sample';
  license?: string;
  publisher?: string;
}

export const BUILTIN_BIBLES: BibleVersionInfo[] = [
  { id: 'TB', name: 'Tradução Brasileira', source: 'builtin', license: 'public-domain' },
  { id: 'ALM1911', name: 'Almeida 1911', source: 'builtin', license: 'public-domain' },
  { id: 'BLIVRE', name: 'Bíblia Livre', source: 'builtin', license: 'public-domain' },
];
/**
 * Demais versões do pacote damarals/biblias (v1.0.0). Não ficam no repositório (são das editoras):
 * cada aparelho baixa o texto direto da fonte original na 1ª vez que a versão é aberta e guarda no IndexedDB.
 */
const ONLINE: [string, string, string][] = [
  ['ARA', 'Almeida Revista e Atualizada', 'SBB'], ['NAA', 'Nova Almeida Atualizada', 'SBB'], ['ARC', 'Almeida Revista e Corrigida', 'SBB'],
  ['ACF', 'Almeida Corrigida e Fiel', 'SBTB'], ['NVI', 'Nova Versão Internacional', 'Biblica'], ['NTLH', 'Nova Tradução na Linguagem de Hoje', 'SBB'],
  ['NVT', 'Nova Versão Transformadora', 'Mundo Cristão'], ['NBV', 'Nova Bíblia Viva', 'Mundo Cristão'], ['AS21', 'Almeida Século 21', 'Vida Nova'],
  ['JFAA', 'Almeida Atualizada', ''], ['KJA', 'King James Atualizada', 'Abba Press'], ['KJF', 'King James Fiel', 'BVBooks'],
  ['OL', 'O Livro', 'Biblica'], ['MENS', 'A Mensagem', 'Editora Vida'], ['VFL', 'Versão Fácil de Ler', 'Bible League International'],
];
export const ONLINE_BIBLES: BibleVersionInfo[] = ONLINE.map(([id, name, publisher]) => ({ id, name, publisher, source: 'online', license: 'copyright' }));
const ALL_BIBLES = [...BUILTIN_BIBLES, ...ONLINE_BIBLES];
/** Fonte fixada na tag v1.0.0 (o mesmo conteúdo do biblias-1.0.0.zip). raw.githubusercontent.com responde com CORS liberado. */
export const BIBLE_SOURCE_URL = 'https://raw.githubusercontent.com/damarals/biblias/154a2fdbab737b15db568ced7442b8814c0ff3cd/data/canonical/';
const USFM = ('GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL ' +
  'MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV').split(' ');

/** Lista final: todas as versões conhecidas (importadas substituem a origem) + importadas extras. */
function mergeVersions(imported: BibleVersionInfo[]): BibleVersionInfo[] {
  const byId = new Map(imported.map((v) => [v.id, v]));
  return [...ALL_BIBLES.map((v) => (byId.has(v.id) ? { ...v, source: 'imported' as const } : v)), ...imported.filter((v) => !ALL_BIBLES.some((a) => a.id === v.id))];
}

const SAMPLE_INFO: BibleVersionInfo = { id: SAMPLE_BIBLE.id, name: SAMPLE_BIBLE.name, source: 'sample' };

let baseUrl = '';
/** Pasta onde o app serve os arquivos (padrão: "bible/" relativo à página). */
export function configureBibles(opts: { baseUrl?: string }) {
  if (opts.baseUrl) baseUrl = opts.baseUrl.endsWith('/') ? opts.baseUrl : opts.baseUrl + '/';
}
const assetUrl = (file: string) => (baseUrl || new URL('bible/', document.baseURI).href) + file;

// ---------------------------------------------------------------- IndexedDB
const DB = 'ibm-bibles';
function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function kv<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await idb();
  return new Promise<T>((resolve, reject) => {
    const req = fn(db.transaction('kv', mode).objectStore('kv'));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}
const kvGet = <T>(k: string) => kv<T | undefined>('readonly', (s) => s.get(k));
const kvSet = (k: string, v: unknown) => kv<void>('readwrite', (s) => s.put(v, k));
const kvDel = (k: string) => kv<void>('readwrite', (s) => s.delete(k));

// ---------------------------------------------------------------- store
interface BibleState {
  versions: BibleVersionInfo[];
  /** Download em andamento: id → livros baixados (0–66). */
  downloading: Record<string, number>;
  loaded: Record<string, BibleTranslation>;
  xrefs: XrefIndex | null;
  xrefsStatus: 'idle' | 'loading' | 'ready' | 'missing';
  error: string | null;
}

export const useBibles = create<BibleState>(() => ({
  versions: mergeVersions([]),
  downloading: {},
  loaded: { [SAMPLE_BIBLE.id]: SAMPLE_BIBLE },
  xrefs: null,
  xrefsStatus: 'idle',
  error: null,
}));

let initDone: Promise<void> | null = null;
/** Lê a lista de versões importadas e as referências cruzadas. Pode chamar várias vezes. */
export function initBibles(): Promise<void> {
  initDone ??= (async () => {
    try {
      const imported = (await kvGet<BibleVersionInfo[]>('versions')) ?? [];
      useBibles.setState({ versions: mergeVersions(imported) });
    } catch { /* sem IndexedDB: só as embutidas */ }
    void loadXrefs();
  })();
  return initDone;
}

const pending: Record<string, Promise<BibleTranslation>> = {};
/** Carrega (uma vez) o texto de uma versão. Em modo demonstração sem os arquivos, cai na amostra. */
export function loadBible(id: string): Promise<BibleTranslation> {
  const have = useBibles.getState().loaded[id];
  if (have) return Promise.resolve(have);
  pending[id] ??= (async () => {
    await initBibles(); // a lista de importadas precisa estar lida antes
    const info = useBibles.getState().versions.find((v) => v.id === id);
    let t: BibleTranslation;
    if (info?.source === 'imported') {
      const raw = await kvGet<BibleTranslation>('bible:' + id);
      if (!raw) throw new Error(`A versão ${id} não está mais neste aparelho. Importe de novo.`);
      t = raw;
    } else if (info?.source === 'online') {
      t = await downloadBible(info);
      await saveImported(t);
    } else {
      const res = await fetch(assetUrl(`${id}.json`));
      if (!res.ok) throw new Error(`Arquivo da versão ${id} não encontrado (${res.status}).`);
      const body = await res.text();
      if (!body.trimStart().startsWith('{') && !body.trimStart().startsWith('[')) throw new Error(`Arquivo da versão ${id} não encontrado.`);
      t = bibleFromJson(JSON.parse(body), id, info?.name);
    }
    useBibles.setState((s) => ({ loaded: { ...s.loaded, [id]: t }, error: null }));
    return t;
  })().catch((e) => {
    delete pending[id];
    if (!useBibles.getState().versions.some((v) => v.id === SAMPLE_INFO.id)) {
      useBibles.setState((s) => ({ versions: [...s.versions, SAMPLE_INFO] }));
    }
    useBibles.setState({ error: (e as Error).message });
    throw e;
  });
  return pending[id];
}

async function downloadBible(info: BibleVersionInfo): Promise<BibleTranslation> {
  let done = 0;
  const tick = () => useBibles.setState((s) => ({ downloading: { ...s.downloading, [info.id]: done } }));
  tick();
  try {
    const books: CanonicalBook[] = new Array(66);
    let next = 0;
    const worker = async () => {
      while (next < 66) {
        const i = next++;
        let last: unknown;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const res = await fetch(`${BIBLE_SOURCE_URL}${info.id}/${USFM[i]}.json`);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            books[i] = (await res.json()) as CanonicalBook;
            last = null;
            break;
          } catch (e) { last = e; }
        }
        if (last) throw new Error(`Não foi possível baixar ${info.id} (${USFM[i]}). Verifique a internet e tente de novo.`);
        done++;
        tick();
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    return bibleFromCanonical(books, { id: info.id, name: info.name, license: info.license });
  } finally {
    useBibles.setState((s) => { const d = { ...s.downloading }; delete d[info.id]; return { downloading: d }; });
  }
}

async function loadXrefs() {
  useBibles.setState({ xrefsStatus: 'loading' });
  try {
    const local = await kvGet<XrefIndex>('xrefs').catch(() => undefined);
    if (local) return useBibles.setState({ xrefs: local, xrefsStatus: 'ready' });
    const res = await fetch(assetUrl('xrefs.json'));
    if (!res.ok) throw new Error(String(res.status));
    const idx = JSON.parse(await res.text()) as XrefIndex; // HTML de fallback do servidor → erro → "missing"
    if (!idx?.refs) throw new Error('formato');
    useBibles.setState({ xrefs: idx, xrefsStatus: 'ready' });
  } catch {
    useBibles.setState({ xrefsStatus: 'missing' });
  }
}

// ---------------------------------------------------------------- importação
export interface ZipBibleChoice {
  id: string;
  name: string;
  license?: string;
  year?: number;
  publisher?: string;
}

/** Arquivo aberto pelo usuário, guardado entre "listar versões" e "importar". */
export interface OpenedBibleFile {
  kind: 'zip' | 'json' | 'xrefs';
  name: string;
  bytes: Uint8Array;
  choices: ZipBibleChoice[];
}

const META_RE = /(?:^|\/)data\/canonical\/([^/]+)\/meta\.json$/;
const BOOK_RE = /(?:^|\/)data\/canonical\/([^/]+)\/([0-9A-Z]{3})\.json$/;

/** Abre um .zip (pacote damarals/biblias), um .json (uma versão) ou o cross_references.txt / xrefs.json. */
export async function openBibleFile(file: File): Promise<OpenedBibleFile> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.txt') || lower.includes('xref') || lower.includes('cross')) {
    return { kind: 'xrefs', name: file.name, bytes, choices: [] };
  }
  if (lower.endsWith('.zip')) {
    const metas = unzipSync(bytes, { filter: (f) => META_RE.test(f.name) });
    const choices = Object.entries(metas).map(([path, data]) => {
      const m = JSON.parse(strFromU8(data)) as { code?: string; name?: string; license?: string; year?: number; publisher?: string };
      return { id: (m.code || META_RE.exec(path)![1]).toUpperCase(), name: m.name || META_RE.exec(path)![1], license: m.license, year: m.year, publisher: m.publisher };
    });
    if (choices.length === 0) throw new Error('Este .zip não tem a pasta data/canonical/<VERSÃO>/ do pacote de Bíblias.');
    return { kind: 'zip', name: file.name, bytes, choices: choices.sort((a, b) => a.id.localeCompare(b.id)) };
  }
  const id = file.name.replace(/\.json$/i, '').toUpperCase();
  return { kind: 'json', name: file.name, bytes, choices: [{ id, name: id }] };
}

interface CanonicalBook { id: number; chapters: { number: number; verses: { number: number; text: string }[] }[] }

export function bibleFromCanonical(books: CanonicalBook[], c: ZipBibleChoice): BibleTranslation {
  const out: { chapters: string[][] }[] = Array.from({ length: 66 }, () => ({ chapters: [] }));
  for (const b of books) {
    if (!(b.id >= 1 && b.id <= 66)) continue;
    out[b.id - 1] = {
      chapters: b.chapters.map((ch) => {
        const arr: string[] = [];
        for (const v of ch.verses) arr[v.number - 1] = v.text;
        return Array.from(arr, (x) => x ?? '');
      }),
    };
  }
  const missing = out.filter((b) => b.chapters.length === 0).length;
  if (missing > 0) throw new Error(`${c.id}: faltam ${missing} livro(s) no arquivo.`);
  return { id: c.id, name: c.name, license: c.license, books: out };
}

async function saveImported(t: BibleTranslation) {
  await kvSet('bible:' + t.id, t);
  const imported = ((await kvGet<BibleVersionInfo[]>('versions')) ?? []).filter((v) => v.id !== t.id);
  imported.push({ id: t.id, name: t.name, source: 'imported', license: t.license });
  await kvSet('versions', imported);
  useBibles.setState((s) => ({
    versions: mergeVersions(imported),
    loaded: { ...s.loaded, [t.id]: t },
  }));
}

/** Importa as versões escolhidas. Retorna quantas entraram. */
export async function importBibles(opened: OpenedBibleFile, ids: string[], onProgress?: (msg: string) => void): Promise<number> {
  if (opened.kind === 'xrefs') {
    const text = strFromU8(opened.bytes);
    const idx = text.trimStart().startsWith('{') ? (JSON.parse(text) as XrefIndex) : parseOpenBibleXrefs(text);
    if (!idx.refs || Object.keys(idx.refs).length === 0) throw new Error('Nenhuma referência reconhecida no arquivo.');
    await kvSet('xrefs', idx);
    useBibles.setState({ xrefs: idx, xrefsStatus: 'ready' });
    return 1;
  }
  if (opened.kind === 'json') {
    const c = opened.choices[0];
    const t = bibleFromJson(JSON.parse(strFromU8(opened.bytes)), ids[0] || c.id, c.name);
    await saveImported(t);
    return 1;
  }
  let n = 0;
  for (const id of ids) {
    const c = opened.choices.find((x) => x.id === id);
    if (!c) continue;
    onProgress?.(`Importando ${c.name}…`);
    await new Promise((r) => setTimeout(r, 0)); // deixa a tela atualizar
    const files = unzipSync(opened.bytes, { filter: (f) => BOOK_RE.exec(f.name)?.[1]?.toUpperCase() === id });
    const books = Object.values(files).map((d) => JSON.parse(strFromU8(d)) as CanonicalBook);
    await saveImported(bibleFromCanonical(books, c));
    n++;
  }
  return n;
}

export async function removeImportedBible(id: string) {
  await kvDel('bible:' + id);
  const imported = ((await kvGet<BibleVersionInfo[]>('versions')) ?? []).filter((v) => v.id !== id);
  await kvSet('versions', imported);
  useBibles.setState((s) => {
    const loaded = { ...s.loaded };
    delete loaded[id];
    return { versions: mergeVersions(imported), loaded };
  });
}
