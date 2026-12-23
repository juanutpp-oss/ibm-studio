// Leitura de cifras (PDF/DOCX/TXT já convertidos em texto) → música do repertório.
// Tudo local, sem serviço externo. Inspirado no protótipo "IBM Cifra Engine" (Rust), reescrito em TypeScript
// para rodar também na web (ministros e pastores pelo navegador).
import type { LyricSlide, Song } from './types';
import { detectChordsKey, isChord, isChordLine } from './music';
import { baseTitle, slugify } from './songs';

/* ------------------------------------------------------------------ PDF: pedaços de texto → linhas */

/** Pedaço de texto de uma página (coordenadas da tela: origem no canto superior esquerdo). */
export interface CifraSpan { page: number; x: number; y: number; w: number; h: number; text: string }

/**
 * Monta as linhas do PDF mantendo o alinhamento dos acordes sobre a letra: cada pedaço vai para a coluna
 * x / largura-de-letra (mesma escala para a linha de acordes e a de letra) e os espaços maiores entre linhas
 * viram linha em branco (separação de estrofes, que o PDF não guarda como texto).
 */
export function spansToText(spans: CifraSpan[]): { text: string; warnings: string[] } {
  const warnings: string[] = [];
  const pages = new Map<number, CifraSpan[]>();
  for (const s of spans) if (s.text && Number.isFinite(s.x) && Number.isFinite(s.y)) (pages.get(s.page) ?? pages.set(s.page, []).get(s.page)!).push(s);
  const out: string[] = [];
  let twoCols = false;
  for (const page of [...pages.keys()].sort((a, b) => a - b)) {
    const list = pages.get(page)!.sort((a, b) => a.y - b.y || a.x - b.x);
    // largura típica de uma letra nesta página (mediana)
    const widths = list.filter((s) => s.text.trim().length >= 2).map((s) => s.w / s.text.length).filter((w) => w > 0).sort((a, b) => a - b);
    const cw = widths.length ? widths[Math.floor(widths.length / 2)] : 5;
    const minX = Math.min(...list.map((s) => s.x));
    // agrupa por linha (y parecido)
    const rows: CifraSpan[][] = [];
    for (const s of list) {
      const row = rows[rows.length - 1];
      const tol = Math.min(4, Math.max(1, Math.abs(s.h) * 0.4));
      if (row && Math.abs(row[0].y - s.y) <= tol) row.push(s);
      else rows.push([s]);
    }
    const gaps = rows.slice(1).map((r, i) => r[0].y - rows[i][0].y).filter((g) => g > 0).sort((a, b) => a - b);
    const lineGap = gaps.length ? gaps[Math.floor(gaps.length * 0.3)] : 12; // espaçamento normal (percentil baixo)
    if (out.length) out.push('');
    rows.forEach((row, i) => {
      if (i > 0 && row[0].y - rows[i - 1][0].y > lineGap * 1.7) out.push('');
      row.sort((a, b) => a.x - b.x);
      let line = '';
      let right = -Infinity;
      for (const s of row) {
        if (s.x - right > cw * 25 && right > -Infinity) twoCols = true;
        const col = Math.max(0, Math.round((s.x - minX) / cw));
        if (col > line.length) line += ' '.repeat(col - line.length);
        else if (line && !line.endsWith(' ') && s.x - right > cw * 0.3) line += ' ';
        line += s.text;
        right = s.x + s.w;
      }
      out.push(line.replace(/\s+$/, ''));
    });
  }
  if (twoCols) warnings.push('Parece haver duas colunas no PDF: confira a ordem da letra.');
  return { text: out.join('\n'), warnings };
}

/* ------------------------------------------------------------------ DOCX: XML → texto */

/** Texto do word/document.xml (parágrafos, tabulações e quebras). Sem DOM: funciona no navegador e nos testes. */
export function docxXmlToText(xml: string): string {
  let out = '';
  const re = /<w:(p|t|tab|br|cr)\b[^>]*?(\/)?>([^<]*)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const [, tag, selfClose, after] = m;
    if (tag === 'p') { out += '\n'; continue; }
    if (tag === 't' && !selfClose) out += after;
    else if (tag === 'tab') out += '    ';
    else if (tag === 'br' || tag === 'cr') out += '\n';
  }
  return out.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(+n)).replace(/&amp;/g, '&').replace(/^\n+/, '');
}

/* ------------------------------------------------------------------ texto → rascunho de música */

export interface CifraDraft {
  title: string;
  artist: string;
  /** Tom em que a cifra está escrita ('' = não achou). */
  writtenKey: string;
  bpm: number | null;
  timeSignature: string | null;
  capo: number | null;
  /** Cifra limpa (acordes sobre a letra), para guardar na versão. */
  chords: string;
  slides: LyricSlide[];
  /** Ordem de projeção (índices de `slides`, pode repetir o refrão). */
  arrangement: number[];
  warnings: string[];
}

const JUNK = [
  /https?:\/\/|www\.|\.com(\.br)?\b/i,
  /^\s*p[áa]gina\s+\d+(\s+de\s+\d+)?\s*$/i,
  /^\s*\d+\s*\/\s*\d+\s*$/,
  /cifra ?club|cifras\.com|letras\.mus|exibir cifra|cifra simplificada|aprenda a tocar|google play|app store/i,
];
const META_RE = /^\s*\{?\s*(tom|key|t[íi]tulo|title|artista|artist|int[ée]rprete|bpm|tempo|andamento|compasso|time|capo|capotraste|afina[çc][ãa]o|composi[çc][ãa]o|autor(?:es)?|vers[ãa]o)\s*[:=]\s*(.*?)\s*\}?\s*$/i;
const SECTION_RE = /^\s*[[(]?\s*(intro(?:du[çc][ãa]o)?|verso|estrofe|(?:primeira|segunda|terceira)\s+parte|parte|pr[ée][- ]?refr[ãa]o|refr[ãa]o|coro|chorus|ponte|bridge|final|outro|solo|interl[úu]dio|instrumental|tag|vamp|passagem|riff|base)\s*(\d+)?\s*[\])]?\s*:?\s*(.*)$/i;
const REPEAT_RE = /^\s*\(?\s*(?:(\d+)\s*x|x\s*(\d+)|(bis))\s*\)?\s*$/i;
const TRAILING_REPEAT_RE = /\s*\(?\s*(?:(\d+)\s*x|x\s*(\d+)|(bis))\s*\)?\s*$/i;
const TAB_RE = /^\s*[eBGDAEbgdae]\s*[|:][-0-9hpbr/\\~x|() .]*$/;
const INSTRUMENTAL = /^(intro|solo|interl|instrumental|riff|base|passagem|final instrumental|vamp)/i;

const repeatCount = (m: RegExpExecArray | null) => (m ? (m[3] ? 2 : Math.min(8, Math.max(1, +(m[1] ?? m[2] ?? 2)))) : 1);

function niceLabel(word: string, n?: string): string {
  const w = word.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const name = w.startsWith('pre') ? 'Pré-refrão' : w.startsWith('refr') || w === 'coro' || w === 'chorus' ? 'Refrão'
    : w === 'ponte' || w === 'bridge' ? 'Ponte' : w.startsWith('intro') ? 'Intro' : w.startsWith('interl') ? 'Interlúdio'
    : w.includes('parte') || w === 'verso' || w === 'estrofe' ? 'Verso' : w[0].toUpperCase() + w.slice(1);
  const ord = /primeira/.test(w) ? '1' : /segunda/.test(w) ? '2' : /terceira/.test(w) ? '3' : n;
  return ord ? `${name} ${ord}` : name;
}

function chordTokensOnly(s: string): boolean {
  const t = s.trim();
  return !t || isChordLine(t) || REPEAT_RE.test(t);
}

/** Interpreta o texto de uma cifra. `linesPerSlide` controla o tamanho dos slides (2 a 6 linhas). */
export function parseCifra(fileName: string, text: string, linesPerSlide = 4): CifraDraft {
  const per = Math.min(6, Math.max(2, linesPerSlide));
  const warnings: string[] = [];
  const raw = text.replace(/^\uFEFF/, '').replace(/\r/g, '').replace(/\t/g, '    ').replace(/\u00a0/g, ' ').split('\n').map((l) => l.replace(/\s+$/, ''));
  const lines = raw.filter((l) => !JUNK.some((r) => r.test(l)));

  // ---- cabeçalho: metadados e título/artista antes do primeiro acorde ou parte
  let title = '', artist = '', writtenKey = '', bpm: number | null = null, timeSignature: string | null = null, capo: number | null = null;
  const header: string[] = [];
  let bodyStart = 0;
  {
    let i = 0;
    while (i < lines.length && !lines[i].trim()) i++;
    const cand: string[] = [];
    let j = i;
    const isStop = (l: string) => { const t = l.trim(); return !t || META_RE.test(t) || isChordLine(t) || TAB_RE.test(t) || (SECTION_RE.test(t) && chordTokensOnly(SECTION_RE.exec(t)![3])); };
    while (j < lines.length && cand.length < 3 && !isStop(lines[j])) {
      const t = lines[j].trim();
      if (t.length > 60 || /\[[A-G][^\]\s]*\]/.test(t)) break;
      cand.push(t); j++;
    }
    // só é cabeçalho se tiver 1 a 2 linhas e logo depois vier linha em branco, metadado, acordes ou parte
    if (cand.length >= 1 && cand.length <= 2 && (j >= lines.length || isStop(lines[j]))) { header.push(...cand); bodyStart = j; }
    else bodyStart = i;
  }

  const body: string[] = [];
  for (const l of lines.slice(bodyStart)) {
    const m = META_RE.exec(l);
    if (!m) { body.push(l); continue; }
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'tom' || k === 'key') {
      const km = /^([A-G][#b]?m?)\b/.exec(v);
      if (km && !writtenKey) writtenKey = km[1];
      body.push(l); // fica na cifra ("Tom: G" é transposto junto)
    } else if (/^(t[íi]tulo|title)$/.test(k)) title ||= v;
    else if (/^(artista|artist|int[ée]rprete)$/.test(k)) artist ||= v;
    else if (/^(bpm|tempo|andamento)$/.test(k)) { const n = parseInt(v, 10); if (n > 20 && n <= 300) bpm = n; }
    else if (/^(compasso|time)$/.test(k)) { const t = /\b(2|3|4|5|6|7|9|12)\/(2|4|8)\b/.exec(v); if (t) timeSignature = t[0]; }
    else if (/^capo/.test(k)) { const n = parseInt(v, 10); if (n >= 0 && n <= 12) capo = n; }
  }
  for (const h of header) {
    const bm = /(\d{2,3})\s*bpm/i.exec(h);
    if (bm && !bpm) { bpm = +bm[1]; continue; }
    if (!title) title = h; else if (!artist) artist = h;
  }
  const stem = fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
  if (!title) {
    const [a, b] = stem.split(/\s+-\s+/);
    title = a?.trim() || stem;
    if (!artist && b) artist = b.trim();
  }

  // ---- corpo: seções, estrofes e cifra limpa
  interface Block { label: string; lines: string[]; repeat: number }
  const blocks: Block[] = [];
  /** Partes chamadas sem letra embaixo ("[Refrão]" de novo): repetem a última parte com esse nome. */
  const order: ({ block: number } | { recall: string; times: number })[] = [];
  let label = 'Verso';
  let cur: Block | null = null;
  let headerPending: { label: string; times: number } | null = null;
  const chords: string[] = [];
  let chordLines = 0;
  const close = () => {
    if (cur && cur.lines.length) { blocks.push(cur); order.push({ block: blocks.length - 1 }); }
    cur = null;
  };
  const flushHeader = () => { if (headerPending) { order.push({ recall: headerPending.label, times: headerPending.times }); headerPending = null; } };

  for (const line of body) {
    const t = line.trim();
    if (!t) { chords.push(''); close(); continue; }
    const sec = SECTION_RE.exec(t);
    if (sec && chordTokensOnly(sec[3])) {
      close(); flushHeader();
      label = niceLabel(sec[1], sec[2]);
      const times = repeatCount(TRAILING_REPEAT_RE.exec(sec[3]));
      headerPending = { label, times };
      chords.push(line);
      if (isChordLine(sec[3])) chordLines++;
      continue;
    }
    const rep = REPEAT_RE.exec(t);
    if (rep) {
      chords.push(line);
      const n = repeatCount(rep);
      const last = order[order.length - 1];
      if (cur && (cur as Block).lines.length) (cur as Block).repeat = n;
      else if (last && 'block' in last) blocks[last.block].repeat = n;
      continue;
    }
    if (TAB_RE.test(t) || /^[-=_*~]{3,}$/.test(t)) { chords.push(line); continue; }
    if (isChordLine(t)) { chords.push(line); chordLines++; continue; }
    // letra (pode ter acordes inline [C])
    chords.push(line);
    let lyric = t.replace(/\[([^\]\s]+)\]/g, (all, c: string) => (isChord(c) ? '' : all)).replace(/\s{2,}/g, ' ').trim();
    const tr = TRAILING_REPEAT_RE.exec(lyric);
    let lineRepeat = 1;
    if (tr && tr.index > 0) { lineRepeat = repeatCount(tr); lyric = lyric.slice(0, tr.index).trim(); }
    if (!lyric || /^[([].*[)\]]$/.test(lyric) && lyric.length < 40 && !/[a-zà-ú]{4,}.*\s.*[a-zà-ú]{4,}/i.test(lyric)) continue; // (instrução) curtinha
    if (!cur) { cur = { label, lines: [], repeat: 1 }; headerPending = null; }
    cur.lines.push(lyric);
    if (lineRepeat > 1) cur.repeat = Math.max(cur.repeat, lineRepeat);
  }
  close(); flushHeader();

  // ---- slides (sem repetir texto igual) e ordem
  const slides: LyricSlide[] = [];
  const byText = new Map<string, number>();
  const blockSlides: number[][] = blocks.map((b) => {
    const n = Math.ceil(b.lines.length / per);
    const size = Math.ceil(b.lines.length / n); // divide por igual (5 linhas → 3 + 2)
    const ids: number[] = [];
    for (let i = 0; i < b.lines.length; i += size) {
      const txt = b.lines.slice(i, i + size).join('\n');
      const key = txt.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      let id = byText.get(key);
      if (id === undefined) { id = slides.length; byText.set(key, id); slides.push({ label: b.label, text: txt }); }
      ids.push(id);
    }
    return ids;
  });
  const lastOfLabel = new Map<string, number[]>();
  const arrangement: number[] = [];
  for (const o of order) {
    if ('block' in o) {
      const ids = blockSlides[o.block];
      for (let r = 0; r < blocks[o.block].repeat; r++) arrangement.push(...ids);
      lastOfLabel.set(blocks[o.block].label, ids);
      lastOfLabel.set(blocks[o.block].label.replace(/\s+\d+$/, ''), ids);
    } else if (!INSTRUMENTAL.test(o.recall)) {
      const ids = lastOfLabel.get(o.recall) ?? lastOfLabel.get(o.recall.replace(/\s+\d+$/, ''));
      if (ids) for (let r = 0; r < o.times; r++) arrangement.push(...ids);
    }
  }

  const chordsText = chords.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  writtenKey ||= detectChordsKey(chordsText, '');
  if (!writtenKey) { // só acordes inline: o 1º [X] é o palpite
    const m = /\[([A-G][#b]?)(m(?!aj))?[^\]\s]*\]/.exec(chordsText);
    if (m) writtenKey = m[1] + (m[2] ?? '');
  }
  if (!chordLines && !/\[[A-G]/.test(chordsText)) warnings.push('Não achei acordes: o arquivo pode ser só letra.');
  if (!slides.length) warnings.push('Não achei letra: confira se é uma cifra só instrumental.');
  if (!writtenKey) warnings.push('Não consegui descobrir o tom: escolha o tom em que a cifra está escrita.');
  if (/\b(t[íi]tulo|title)\s*:/i.test(body.join('\n'))) warnings.push('Parece haver mais de uma música no arquivo: separe antes de importar.');
  return { title: title.slice(0, 120), artist: artist.slice(0, 120), writtenKey, bpm, timeSignature, capo, chords: chordsText, slides, arrangement, warnings };
}

/* ------------------------------------------------------------------ músicas parecidas */

const simpleTitle = (t: string) => slugify(baseTitle(t)).replace(/-/g, ' ');
function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  const t = ` ${s} `;
  for (let i = 0; i < t.length - 1; i++) { const b = t.slice(i, i + 2); m.set(b, (m.get(b) ?? 0) + 1); }
  return m;
}
/** Semelhança de 0 a 1 entre dois textos curtos (coeficiente de Dice em pares de letras). */
export function textSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A = bigrams(a), B = bigrams(b);
  let inter = 0, total = 0;
  for (const [k, n] of A) { inter += Math.min(n, B.get(k) ?? 0); total += n; }
  for (const n of B.values()) total += n;
  return total ? (2 * inter) / total : 0;
}
const words = (s: string) => new Set(slugify(s).split('-').filter((w) => w.length > 2));
function lyricOverlap(a: string, b: string): number {
  const A = words(a), B = words(b);
  if (A.size < 5 || B.size < 5) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / Math.min(A.size, B.size);
}

export interface SongMatch { song: Song; score: number; why: string }

/** Músicas do repertório parecidas com a cifra importada (título e/ou letra). */
export function findSimilarSongs(d: Pick<CifraDraft, 'title' | 'artist' | 'slides'>, songs: Song[], limit = 5): SongMatch[] {
  const t = simpleTitle(d.title);
  const lyr = d.slides.slice(0, 6).map((s) => s.text).join(' ');
  const out: SongMatch[] = [];
  for (const song of songs) {
    const ts = textSimilarity(t, simpleTitle(song.title));
    const ls = lyr ? lyricOverlap(lyr, song.lyrics_slides.slice(0, 8).map((s) => s.text).join(' ')) : 0;
    const artistBonus = d.artist && song.artist && textSimilarity(simpleTitle(d.artist), simpleTitle(song.artist)) > 0.7 ? 0.08 : 0;
    const score = Math.min(1, Math.max(ts, ls * 0.95, ts * 0.6 + ls * 0.4) + (ts > 0.5 ? artistBonus : 0));
    if (score >= 0.5) out.push({ song, score, why: ls > ts ? 'letra parecida' : ts >= 0.98 ? 'mesmo título' : 'título parecido' });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

/* ------------------------------------------------------------------ ordem de projeção em texto */

/** "1 2 3 2" ↔ [0,1,2,1]. Números fora do intervalo são ignorados. */
export function parseOrder(text: string, count: number): number[] {
  return text.split(/[\s,;]+/).map((n) => parseInt(n, 10) - 1).filter((i) => Number.isInteger(i) && i >= 0 && i < count);
}

/** Slides em texto editável: blocos separados por linha em branco, cada um começando com [Rótulo]. */
export function slidesToText(slides: LyricSlide[]): string {
  return slides.map((s) => `[${s.label || 'Parte'}]\n${s.text}`).join('\n\n');
}
export function textToSlides(text: string): LyricSlide[] {
  return text.replace(/\r/g, '').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean).map((b) => {
    const lines = b.split('\n');
    const m = /^\[(.+)\]$/.exec(lines[0].trim());
    return { label: m ? m[1].trim() : 'Parte', text: (m ? lines.slice(1) : lines).map((l) => l.trim()).filter(Boolean).join('\n') };
  }).filter((s) => s.text);
}
