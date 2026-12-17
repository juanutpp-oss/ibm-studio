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
