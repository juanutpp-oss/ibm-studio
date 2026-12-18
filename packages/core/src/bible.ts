import { stripAccents } from './util';

export interface BibleBook {
  name: string;
  abbrevs: string[]; // primeira = sigla padrão
  testament: 'AT' | 'NT';
}

// 66 livros (cânon protestante), com siglas usuais em português.
export const BIBLE_BOOKS: BibleBook[] = [
  ['Gênesis', 'gn,gen'], ['Êxodo', 'ex,exo'], ['Levítico', 'lv,lev'], ['Números', 'nm,num'], ['Deuteronômio', 'dt,deut'],
  ['Josué', 'js,jos'], ['Juízes', 'jz,jui'], ['Rute', 'rt,rute'], ['1 Samuel', '1sm,1sam'], ['2 Samuel', '2sm,2sam'],
  ['1 Reis', '1rs,1re'], ['2 Reis', '2rs,2re'], ['1 Crônicas', '1cr,1cro'], ['2 Crônicas', '2cr,2cro'], ['Esdras', 'ed,esd'],
  ['Neemias', 'ne,nee'], ['Ester', 'et,est'], ['Jó', 'jó'], ['Salmos', 'sl,sal,salmo'], ['Provérbios', 'pv,prov'],
  ['Eclesiastes', 'ec,ecl'], ['Cânticos', 'ct,cant,cantares'], ['Isaías', 'is,isa'], ['Jeremias', 'jr,jer'], ['Lamentações', 'lm,lam'],
  ['Ezequiel', 'ez,eze'], ['Daniel', 'dn,dan'], ['Oseias', 'os,ose'], ['Joel', 'jl,joel'], ['Amós', 'am,amos'],
  ['Obadias', 'ob,obd'], ['Jonas', 'jn,jon'], ['Miqueias', 'mq,miq'], ['Naum', 'na,naum'], ['Habacuque', 'hc,hab'],
  ['Sofonias', 'sf,sof'], ['Ageu', 'ag,age'], ['Zacarias', 'zc,zac'], ['Malaquias', 'ml,mal'],
  ['Mateus', 'mt,mat'], ['Marcos', 'mc,mar'], ['Lucas', 'lc,luc'], ['João', 'jo,joa'], ['Atos', 'at,atos'],
  ['Romanos', 'rm,rom'], ['1 Coríntios', '1co,1cor'], ['2 Coríntios', '2co,2cor'], ['Gálatas', 'gl,gal'], ['Efésios', 'ef,efe'],
  ['Filipenses', 'fp,fil'], ['Colossenses', 'cl,col'], ['1 Tessalonicenses', '1ts,1tes'], ['2 Tessalonicenses', '2ts,2tes'],
  ['1 Timóteo', '1tm,1tim'], ['2 Timóteo', '2tm,2tim'], ['Tito', 'tt,tit'], ['Filemom', 'fm,flm'], ['Hebreus', 'hb,heb'],
  ['Tiago', 'tg,tia'], ['1 Pedro', '1pe,1ped'], ['2 Pedro', '2pe,2ped'], ['1 João', '1jo,1joa'], ['2 João', '2jo,2joa'],
  ['3 João', '3jo,3joa'], ['Judas', 'jd,jud'], ['Apocalipse', 'ap,apoc'],
].map(([name, ab], i) => ({ name, abbrevs: ab.split(','), testament: i < 39 ? 'AT' : 'NT' }));

export interface BibleRef {
  bookIndex: number;
  book: string;
  chapter: number;
  verseStart?: number;
  verseEnd?: number;
}

function normKey(s: string): string {
  return stripAccents(s.toLowerCase()).replace(/\s+/g, '');
}

/**
 * Converte "jo 3 16", "João 3:16", "1co 13 4-7", "sl 23", "gn 1.1" em referência estruturada.
 * Regra especial: "jo" = João, "jó" (com acento) = Jó.
 */
export function parseBibleRef(input: string): BibleRef | null {
  const raw = input.trim().toLowerCase();
  const m = /^([123]?\s*[a-zà-ú]+)\.?\s*(\d+)?(?:[\s:.,]+(\d+))?(?:\s*-\s*(\d+))?\s*$/i.exec(raw);
  if (!m) return null;
  const bookRaw = m[1].replace(/\s+/g, '');
  let idx = -1;
  if (bookRaw === 'jó' || bookRaw === 'jo´') idx = BIBLE_BOOKS.findIndex((b) => b.name === 'Jó');
  if (idx < 0) {
    const k = normKey(bookRaw);
    idx = BIBLE_BOOKS.findIndex((b) => b.name !== 'Jó' && b.abbrevs.some((a) => normKey(a) === k));
    if (idx < 0) idx = BIBLE_BOOKS.findIndex((b) => b.name !== 'Jó' && normKey(b.name) === k);
    if (idx < 0 && k.length >= 3) idx = BIBLE_BOOKS.findIndex((b) => normKey(b.name).startsWith(k) && b.name !== 'Jó');
  }
  if (idx < 0) return null;
  const chapter = m[2] ? parseInt(m[2], 10) : 1;
  const verseStart = m[3] ? parseInt(m[3], 10) : undefined;
  const verseEnd = m[4] ? parseInt(m[4], 10) : undefined;
  return { bookIndex: idx, book: BIBLE_BOOKS[idx].name, chapter, verseStart, verseEnd };
}

export function formatBibleRef(r: BibleRef): string {
  let s = `${r.book} ${r.chapter}`;
  if (r.verseStart) s += `:${r.verseStart}`;
  if (r.verseEnd && r.verseEnd !== r.verseStart) s += `-${r.verseEnd}`;
  return s;
}

/**
 * Formato de arquivo de Bíblia aceito: um JSON com 66 livros na ordem canônica,
 * cada um com "chapters": string[][] (capítulo -> versículos).
 * NÃO distribuímos traduções protegidas por direitos autorais (NVI, ARA, NTLH):
 * a igreja deve importar arquivos que tenha licença para usar.
 */
export interface BibleTranslation {
  id: string; // "ARC", "NVI"...
  name: string;
  license?: string; // "public-domain" | "copyright"
  books: { chapters: string[][] }[];
}

export interface BibleVerse {
  ref: string;
  verse: number;
  text: string;
}

export function lookupVerses(t: BibleTranslation, r: BibleRef): BibleVerse[] {
  const book = t.books[r.bookIndex];
  const chapter = book?.chapters[r.chapter - 1];
  if (!chapter) return [];
  const start = r.verseStart ?? 1;
  const end = r.verseEnd ?? (r.verseStart ? r.verseStart : chapter.length);
  const out: BibleVerse[] = [];
  for (let v = start; v <= Math.min(end, chapter.length); v++) {
    const text = chapter[v - 1];
    if (text) out.push({ ref: `${r.book} ${r.chapter}:${v}`, verse: v, text });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Arquivos de Bíblia e referências cruzadas
// ---------------------------------------------------------------------------

/** Códigos OSIS (usados pelo OpenBible.info), na ordem de BIBLE_BOOKS. */
export const OSIS_BOOKS = (
  'Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal ' +
  'Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev'
).split(' ');

/**
 * Lê um arquivo de Bíblia em JSON. Aceita:
 *  - o formato do IBM Studio: { id, name, books: [{ chapters: string[][] }] }
 *  - o JSON das releases de github.com/damarals/biblias: [{ abbrev, name, chapters: string[][] }] (66 livros)
 */
export function bibleFromJson(data: unknown, fallbackId = 'BIBLIA', fallbackName = 'Bíblia importada'): BibleTranslation {
  const obj = data as { id?: string; name?: string; license?: string; books?: unknown };
  const books = Array.isArray(data) ? data : Array.isArray(obj?.books) ? obj.books : null;
  if (!books || books.length !== 66) throw new Error('Arquivo de Bíblia inválido: esperava 66 livros.');
  const out = books.map((b: { chapters?: unknown }, i: number) => {
    if (!Array.isArray(b?.chapters) || !b.chapters.every((c: unknown) => Array.isArray(c))) throw new Error(`Livro ${i + 1} sem capítulos.`);
    return { chapters: (b.chapters as unknown[][]).map((c) => c.map((v) => (typeof v === 'string' ? v : String(v ?? '')))) };
  });
  return {
    id: (Array.isArray(data) ? fallbackId : obj.id || fallbackId).toUpperCase(),
    name: Array.isArray(data) ? fallbackName : obj.name || fallbackName,
    license: Array.isArray(data) ? undefined : obj.license,
    books: out,
  };
}

/** Referências cruzadas: "livro.capítulo.versículo" (livro 1–66) → alvos separados por ";" ("43.1.1", "1.1.1-2", "40.5.3-6.2"). */
export interface XrefIndex {
  source: string;
  refs: Record<string, string>;
}

export const xrefKey = (bookIndex: number, chapter: number, verse: number) => `${bookIndex + 1}.${chapter}.${verse}`;

/** Passagem relacionada já resolvida (pode atravessar capítulos). */
export interface RelatedPassage {
  bookIndex: number;
  book: string;
  chapter: number;
  verseStart: number;
  endChapter: number;
  verseEnd: number;
}

function parseTarget(t: string): RelatedPassage | null {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-(?:(\d+)\.)?(\d+))?$/.exec(t);
  if (!m) return null;
  const b = +m[1] - 1;
  if (!BIBLE_BOOKS[b]) return null;
  const chapter = +m[2], verseStart = +m[3];
  return { bookIndex: b, book: BIBLE_BOOKS[b].name, chapter, verseStart, endChapter: m[4] ? +m[4] : chapter, verseEnd: m[5] ? +m[5] : verseStart };
}

/** Passagens relacionadas a um versículo, na ordem de relevância do arquivo. */
export function relatedPassages(index: XrefIndex | null | undefined, bookIndex: number, chapter: number, verse: number): RelatedPassage[] {
  const raw = index?.refs[xrefKey(bookIndex, chapter, verse)];
  if (!raw) return [];
  return raw.split(';').map(parseTarget).filter((x): x is RelatedPassage => !!x);
}

export function formatPassage(p: RelatedPassage): string {
  const head = `${p.book} ${p.chapter}:${p.verseStart}`;
  if (p.endChapter !== p.chapter) return `${head}–${p.endChapter}:${p.verseEnd}`;
  return p.verseEnd !== p.verseStart ? `${head}-${p.verseEnd}` : head;
}

/** Texto de uma passagem (atravessa capítulos quando preciso). */
export function passageVerses(t: BibleTranslation, p: RelatedPassage): BibleVerse[] {
  const out: BibleVerse[] = [];
  for (let c = p.chapter; c <= p.endChapter; c++) {
    const n = t.books[p.bookIndex]?.chapters[c - 1]?.length ?? 0;
    const from = c === p.chapter ? p.verseStart : 1;
    const to = c === p.endChapter ? p.verseEnd : n;
    out.push(...lookupVerses(t, { bookIndex: p.bookIndex, book: p.book, chapter: c, verseStart: from, verseEnd: Math.max(from, to) }));
  }
  return out;
}

/**
 * Converte o arquivo cross_references.txt do OpenBible.info (CC BY, openbible.info/labs/cross-references)
 * no índice compacto. Linhas: "Gen.1.1<TAB>Heb.11.3<TAB>votos"; alvo pode ser intervalo "Prov.8.22-Prov.8.30".
 * Mantém os `perVerse` alvos mais votados (votos > 0) de cada versículo.
 * (Lógica espelhada em scripts/prepare-bible.mjs — mantenha as duas iguais.)
 */
export function parseOpenBibleXrefs(text: string, perVerse = 10): XrefIndex {
  const osis = new Map(OSIS_BOOKS.map((c, i) => [c, i + 1]));
  const one = (s: string) => {
    const [b, c, v] = s.split('.');
    const n = osis.get(b);
    return n && +c > 0 && +v > 0 ? [n, +c, +v] : null;
  };
  const acc = new Map<string, { t: string; votes: number }[]>();
  for (const line of text.split(/\r?\n/)) {
    const [from, to, votesRaw] = line.split('\t');
    if (!from || !to) continue;
    const votes = parseInt(votesRaw, 10);
    if (!(votes > 0)) continue;
    const f = one(from.trim());
    const [a, z] = to.trim().split('-');
    const s = one(a), e = z ? one(z) : null;
    if (!f || !s || (z && (!e || e[0] !== s[0]))) continue;
    let t = `${s[0]}.${s[1]}.${s[2]}`;
    if (e && (e[1] !== s[1] || e[2] !== s[2])) t += e[1] === s[1] ? `-${e[2]}` : `-${e[1]}.${e[2]}`;
    const key = f.join('.');
    const list = acc.get(key) ?? [];
    list.push({ t, votes });
    acc.set(key, list);
  }
  const refs: Record<string, string> = {};
  for (const [k, list] of acc) refs[k] = list.sort((x, y) => y.votes - x.votes).slice(0, perVerse).map((x) => x.t).join(';');
  return { source: 'OpenBible.info (CC BY)', refs };
}
