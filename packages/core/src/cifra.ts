// Leitura de cifras (PDF/DOCX/TXT já convertidos em texto) → música do repertório.
// Tudo local, sem serviço externo. Inspirado no protótipo "IBM Cifra Engine" (Rust), reescrito em TypeScript
// para rodar também na web (ministros e pastores pelo navegador).
import type { LyricSlide, Song } from './types';
import { detectChordsKey, isChord, isChordLine, noteIndex } from './music';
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
  xml = xml.replace(/<w:pPr>[\s\S]*?<\/w:pPr>/g, '').replace(/<w:rPr>[\s\S]*?<\/w:rPr>/g, '');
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
  /^\s*p[áa]gina\s+\d+(\s+de\s+\d+)?\s*$/i,
  /^\s*\d+\s*\/\s*\d+\s*$/,
  /cifra ?club|cifras\.com|letras\.mus|exibir cifra|cifra simplificada|aprenda a tocar|google play|app store/i,
  /[\w.+-]+@[\w-]+\.[\w.]+/, // rodapé com e-mail
  /\(\d{2}\)\s*9?\s?\d{4}/, // rodapé com telefone
  /^\s*(cifrad[oa]|transcri[çc][ãa]o|arranjo)\s+(por|de)\b/i,
  /^\s*minist[ée]rio de m[úu]sica\s+[–-]/i,
];
const URL_RE = /\s*(https?:\/\/\S+|www\.\S+)/gi;
const META_RE = /^\s*\{?\s*(tom|key|t[íi]tulo|title|artista|artist|int[ée]rprete|bpm|tempo|andamento|compasso|time|capo|capotraste|afina[çc][ãa]o|composi[çc][ãa]o|autor(?:es)?|vers[ãa]o)\s*[:=]\s*(.*?)\s*\}?\s*$/i;
const SECTION_WORDS = String.raw`intro(?:du[çc][ãa]o)?|verso|estrofe|(?:primeira|segunda|terceira)\s+parte|parte|pr[ée][- ]?refr[ãa]o|refr[ãa]o|coro|chorus|ponte|bridge|final|outro|solo|interl[úu]dio|instrumental|tag|vamp|passagem|riff|base`;
const SECTION_RE = new RegExp(String.raw`^\s*[[(>\-–➢➤►•*<]*\s*(${SECTION_WORDS})\s*(\d+)?\s*[\])]?\s*([:>\-–]*)\s*(.*)$`, 'i');
const REPEAT_RE = /^\s*\(?\s*(?:(\d+)\s*x|x\s*(\d+)|(bis)|(\w+)\s+vezes)\s*\)?\s*$/i;
const TRAILING_REPEAT_RE = /\s*\(?\s*(?:(\d+)\s*x|x\s*(\d+)|(bis)|(duas|tr[êe]s|quatro)\s+vezes|(?<=\p{L}\s)([2-4]))\s*\)?\s*$/iu;
const TAB_RE = /^\s*[eBGDAEbgdae]\s*[|:][-0-9hpbr/\\~x|() .]*$/;
const INSTRUMENTAL = /^(intro|solo|interl|instrumental|riff|base|passagem|vamp)/i;
/** "Bar >", "Sop >", "Todos >", "> " (quem canta) no começo da linha. */
const VOICE_RE = /^\s*(?:(?:bar|bar[íi]tono|sop|soprano|contralto|tenor|baixo|duo|trio|todos|homens|mulheres|vozes|coro|solista|ministro|min|back|backs|igreja|crian[çc]as)\s*)?>+\s*/i;
/** Hino com estrofes intercaladas: "1A - texto", "2B – texto". */
const HYMN_RE = /^\s*([1-9])\s*([A-Ha-h])\s*[-–—).]\s*(.+)$/;
const WORD_NUM: Record<string, number> = { duas: 2, tres: 3, três: 3, quatro: 4 };

const repeatCount = (m: RegExpExecArray | null) => {
  if (!m) return 1;
  if (m[5]) return +m[5];
  if (m[3]) return 2;
  if (m[4]) return WORD_NUM[m[4].toLowerCase()] ?? 1;
  return Math.min(8, Math.max(1, +(m[1] ?? m[2] ?? 2)));
};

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
  return !t || isChordLine(t) || REPEAT_RE.test(t) || /^(\|[^|]*)+\|?\s*(\(.*\))?$/.test(t) && isChordLine(t.replace(/\(.*\)/g, ''));
}

/** "A 9  A 7M  C #m/B  B m 7  D /F#" → acordes sem os espaços perdidos no PDF (só para reconhecer a linha). */
function tightChords(t: string): string {
  let s = t;
  for (let i = 0; i < 2; i++) s = s.replace(/(^|\s)([A-G][#b]?m?)\s(?=(?:[#b]|m\b|m\d|7M|M7|\d{1,2}\b|\/[A-G]|sus|dim|add|º|°))/g, '$1$2');
  return s;
}
const isChordish = (t: string) => { const x = tightChords(t).replace(/\[[^\]]*\]/g, (g) => g.slice(1, -1)); return isChordLine(x) || isChordLine(x.replace(/\(.*?\)/g, '')); };

/** Linha de parte: "[Refrão]", "Intro: | C | G |", "Interlúdio > ...", "> PONTE ->". Partes instrumentais aceitam qualquer resto. */
function sectionOf(t: string): RegExpExecArray | null {
  const m = SECTION_RE.exec(t);
  if (!m) return null;
  const rest = m[4];
  // "Refrão (Suave)", "Ponte 1: Compasso 8/8...", "Intro: | C | G |"; mas "Parte do meu coração" é letra
  if (INSTRUMENTAL.test(m[1]) || chordTokensOnly(rest) || /^\(.*\)\s*$/.test(rest) || (m[3] && m[3].includes(':')) || /^\s*[[(>\-–➢➤►•*]/.test(t) && rest.split(/\s+/).length <= 4) {
    m[3] = rest; // compatível com quem lê m[3] como o resto
    return m;
  }
  return null;
}

/** "G R A Ç A" → "GRAÇA" (letras espaçadas para marcar o ritmo). */
const unspace = (s: string) => s.split(/(\s{2,})/).map((seg) => (/^(\p{L} )+\p{L}$/u.test(seg) ? seg.replace(/ /g, '') : seg)).join('').replace(/(?<![\p{L}])(\p{L})((?: \p{L}){3,})(?![\p{L}])/gu, (all) => all.replace(/ /g, ''));

/** Limpa uma linha de letra: acordes inline, compassos "|F#m | D |", marcas de ritmo "___", "U_sa", voz "Bar >". */
function cleanLyric(t: string): string {
  let l = t.replace(VOICE_RE, '');
  // acordes soltos no começo/fim (PDF em duas colunas) e grupos "[Bm C#m | D7M]"
  l = l.replace(/\[([^\]]*)\]/g, (all, g: string) => (isChordish(g.replace(/\|/g, ' ')) ? ' ' : all));
  const loose = (c: string, gap: string) => isChord(c) && (/[\d/#°º]/.test(c) || gap.length >= 5);
  l = l.replace(/^\s*([A-G][^\s]*)(\s{2,})/, (all, c: string, g: string) => (loose(c, g) ? '' : all)).replace(/(\s{2,})([A-G][^\s]*)\s*$/, (all, g: string, c: string) => (loose(c, g) ? '' : all));
  l = l.replace(/\[([^\]\s]+)\]/g, (all, c: string) => (isChord(c) ? '' : all));
  l = l.replace(/\|(?:\s*[A-G][^|\s]*\s*\|)+/g, ' '); // |F#m | D | A | E |
  l = l.replace(/(\p{L})_+(\p{L})/gu, '$1$2').replace(/_+/g, ' ');
  l = unspace(l);
  return l.replace(/\s+([,.;!?])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

const SMALL = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'o', 'a', 'os', 'as', 'em', 'no', 'na', 'nos', 'nas', 'com', 'por', 'para', 'pra', 'ao', 'aos', 'um', 'uma']);
/** "PRIMEIRO AMOR" → "Primeiro Amor" (só quando está tudo em maiúsculas). */
export function titleCase(s: string): string {
  if (/\p{Ll}/u.test(s) || !/\p{Lu}{2}/u.test(s)) return s;
  return s.split(/(\s+)/).map((orig, i) => {
    if (!/[AEIOUÁÉÍÓÚÂÊÔÃÕÀaeiou]/.test(orig) && /^\p{Lu}{2,6}\.?$/u.test(orig)) return orig; // siglas: PC, MM, CTMDT
    const w = orig.toLowerCase();
    return i > 0 && SMALL.has(w) ? w : w.replace(/^(\p{L})/u, (c) => c.toUpperCase());
  }).join('');
}

const KEY_ONLY = /^\(?([A-G][#b]?m?)\)?$/;
const HYMNALS: [RegExp, string][] = [[/^HCC$/i, 'Hinário para o Culto Cristão'], [/^CC$/i, 'Cantor Cristão'], [/^HC$/i, 'Harpa Cristã']];

/** Título/artista/tom a partir do nome do arquivo: "A BENÇÃO - A.pdf", "Renova-me - Marcos Góes - D", "154 CC - Firme nas Promessas". */
function fromFileName(fileName: string): { title: string; artist: string; key: string; hymn: string } {
  let stem = fileName.replace(/^.*[\\/]/, '').replace(/(\.(pdf|docx?|txt|cho|chordpro|pro|crd))+$/i, '').replace(/^~\$/, '');
  stem = stem.replace(/\s+_\s+/g, ' - ').replace(/^c[óo]pia de\s+/i, '').replace(/\s*\(\d+\)\s*$/, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  stem = stem.replace(/[\s-]+(pdf|cifra|letra|letras|cifrada|preto no branco)\s*$/i, '').replace(/[\s-]+(pdf|cifra|letra)\s*$/i, '').trim();
  const NOT_ARTIST = /^(vocal|base|medley|pot.?pourri|posl[úu]dio|prel[úu]dio|cifra|letra|playback|instrumental|banda)$/i;
  const parts0 = stem.split(/\s+[-–—]\s+|\s*[-–—]\s+(?=\S)|\s+[-–—](?=\s|$)/).map((p) => p.trim()).filter(Boolean);
  let key = '';
  const parts = parts0.filter((p, i) => { if (i > 0 && KEY_ONLY.test(p)) { key ||= KEY_ONLY.exec(p)![1]; return false; } return i === 0 || !NOT_ARTIST.test(p); });
  const pk = /\(([A-G][#b]?m?)\)\s*$/.exec(parts[parts.length - 1] ?? '');
  if (!key && pk) { key = pk[1]; parts[parts.length - 1] = parts[parts.length - 1].replace(pk[0], '').trim(); }
  let hymn = '';
  const hm = /^(\d{1,3})\s+(HCC|CC|HC)$/i.exec(parts[0] ?? '') ?? /^(HCC|CC|HC)\s*(\d{1,3})$/i.exec(parts[0] ?? '');
  if (hm) {
    const [num, book] = /^\d/.test(hm[1]) ? [hm[1], hm[2]] : [hm[2], hm[1]];
    hymn = `${HYMNALS.find(([r]) => r.test(book))![1]} ${num}`;
    parts.shift();
  }
  return { title: parts[0] ?? stem, artist: parts.slice(1).join(' - '), key, hymn };
}

/** Linha de título do cabeçalho: "PRIMEIRO AMOR - Grupo Rebanhão", "G R A Ç A - (Davi Silva)", "HCC 433, USA, SENHOR", "154 FIRME NAS PROMESSAS". */
function splitTitleLine(line: string): { title: string; artist: string; hymn: string } {
  let t = unspace(line).replace(/\s+/g, ' ').trim();
  let hymn = '';
  const hm = /^(HCC|CC|HC)\s*(\d{1,3})\s*[,.\-–—]?\s*(.+)$/i.exec(t) ?? /^(\d{1,3})\s*(HCC|CC|HC)\b\s*[,.\-–—]?\s*(.+)$/i.exec(t);
  if (hm) { const [book, num] = /^\d/.test(hm[1]) ? [hm[2], hm[1]] : [hm[1], hm[2]]; hymn = `${HYMNALS.find(([r]) => r.test(book))![1]} ${num}`; t = hm[3]; }
  else { const nm = /^(\d{1,3})\s*[-.–]?\s+(\D.+)$/.exec(t); if (nm) { hymn = `nº ${nm[1]}`; t = nm[2]; } }
  t = t.replace(/\s*\(\s*[A-G][#b]?m?\s*\)\s*$/, '').replace(/[\s,;:–—-]+$/, '');
  const [a, ...rest0] = t.split(/\s+[-–—]\s+|\s*[–—]\s*/);
  const rest = rest0.filter((p) => !KEY_ONLY.test(p.trim()) && !/^(vocal|base|medley|cifra|letra|posl[úu]dio|prel[úu]dio)$/i.test(p.trim()));
  const artist = rest.join(' - ').replace(/^\(|\)$/g, '').trim();
  const pm = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(a);
  return pm && !artist ? { title: pm[1].trim(), artist: pm[2].trim(), hymn } : { title: a.trim(), artist, hymn };
}

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
/** Tom provável pelos acordes: quantos cabem no campo harmônico, com peso para o 1º e o último acorde. */
export function estimateKey(chords: string[]): string {
  const parsed = chords.map((c) => /^([A-G][#b]?)(.*)$/.exec(c.split('/')[0])).filter(Boolean).map((m) => ({ r: noteIndex(m![1]), minor: /^m(?!aj)/.test(m![2]), dim: /^(dim|º|°|m7b5|ø)/.test(m![2]) }));
  if (!parsed.length) return '';
  let best = '', bestScore = -1;
  for (let t = 0; t < 12; t++) for (const minor of [false, true]) {
    const tonic = minor ? (t + 3) % 12 : t; // relativo maior
    const fit = (c: { r: number; minor: boolean; dim: boolean }) => {
      const d = (c.r - tonic + 12) % 12;
      if (c.dim) return d === 11 || d === 2 ? 0.5 : 0;
      if (c.minor) return d === 2 || d === 4 || d === 9 ? 1 : 0;
      return d === 0 || d === 5 || d === 7 ? 1 : d === 4 || d === 2 ? 0.3 : 0; // V/vi e V/V são comuns
    };
    let sc = parsed.reduce((a, c) => a + fit(c), 0);
    const isT = (c: { r: number; minor: boolean }) => c.r === t && c.minor === minor;
    if (isT(parsed[0])) sc += 2;
    if (isT(parsed[parsed.length - 1])) sc += 1.5;
    sc += parsed.filter(isT).length * 0.5;
    if (sc > bestScore) { bestScore = sc; best = NOTE_NAMES[t] + (minor ? 'm' : ''); }
  }
  return best;
}

/** Interpreta o texto de uma cifra. `linesPerSlide` controla o tamanho dos slides (2 a 6 linhas). */
export function parseCifra(fileName: string, text: string, linesPerSlide = 4): CifraDraft {
  const per = Math.min(6, Math.max(2, linesPerSlide));
  const warnings: string[] = [];
  let title = '', artist = '', writtenKey = '', bpm: number | null = null, timeSignature: string | null = null, capo: number | null = null;
  const raw = text.replace(/^\uFEFF/, '').replace(/\r/g, '').replace(/\t/g, '    ').replace(/[\u00a0\u2007\u202f]/g, ' ').split('\n');
  const lines: string[] = [];
  for (let l of raw) {
    if (JUNK.some((r) => r.test(l))) continue;
    const had = l.trim();
    l = l.replace(URL_RE, '').replace(/\s+$/, '');
    if (had && !l.trim()) continue; // a linha era só um link
    const cm = /\(?\s*capo(?:traste)?\s*(?:na|em|:)?\s*(\d{1,2})\s*[ªa°º]?\s*(?:casa)?\s*\)?/i.exec(l);
    if (cm) { capo = +cm[1]; l = l.replace(cm[0], '').replace(/\s+$/, ''); }
    lines.push(l);
  }

  // ---- cabeçalho: título (e artista) antes do primeiro acorde ou parte
  const header: string[] = [];
  let bodyStart = 0;
  {
    let i = 0;
    while (i < lines.length && !lines[i].trim()) i++;
    // "A BENÇÃO - Intro: | F#m7 | D7M |": o título vem na mesma linha da intro
    const first = lines[i] ?? '';
    const inl = new RegExp(String.raw`^(.*?\S)\s*(?:[-–—,>]|<>|\s{3,})\s*((?:${SECTION_WORDS}|intr|tom)\b.*)$`, 'i').exec(first.trim());
    if (inl && !isChordLine(inl[1])) { header.push(inl[1]); lines[i] = inl[2]; bodyStart = i; }
    else {
      const cand: string[] = [];
      let j = i;
      const isStop = (l: string) => { const t = l.trim(); return !t || META_RE.test(t) || isChordLine(t) || TAB_RE.test(t) || !!sectionOf(t) || HYMN_RE.test(t); };
      while (j < lines.length && cand.length < 3 && !isStop(lines[j])) {
        const t = lines[j].trim();
        if (cand.length && /^\(.*\)$/.test(t)) { j++; continue; } // (observação) abaixo do título
        if (t.length > 70 || /\[[A-G][^\]\s]*\]/.test(t)) break;
        cand.push(t); j++;
      }
      if (cand.length >= 1 && cand.length <= 2 && (j >= lines.length || isStop(lines[j]))) { header.push(...cand); bodyStart = j; }
      else bodyStart = i;
    }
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
  const fromName = fromFileName(fileName);
  let hymn = fromName.hymn;
  for (const h of header) {
    const bm = /(\d{2,3})\s*bpm/i.exec(h);
    if (bm && !bpm) { bpm = +bm[1]; continue; }
    if (!title) { const st = splitTitleLine(h); title = st.title; artist ||= st.artist; hymn ||= st.hymn; }
    else if (!artist && /\p{L}{3}/u.test(h)) artist = h.replace(/^\(|\)$/g, '');
  }
  if (!title) title = fromName.title;
  if (!artist && fromName.artist && fromName.artist.length < 50) artist = fromName.artist;
  if (hymn && /^nº/.test(hymn) && !artist) artist = hymn;
  else if (hymn && !/^nº/.test(hymn)) artist = artist || hymn;
  { // sobras de formatação: "Medley ____", "Graças Dou >", "Título | Artista", "... cópia"
    const [t0, a0] = title.split(/\s+\|\s+/);
    title = t0.replace(/[\s_>|:–—-]+$/, '').replace(/\s+c[óo]pia$/i, '').trim() || title;
    if (a0 && !artist) artist = a0.trim();
  }
  title = titleCase(title);
  artist = titleCase(artist);

  // ---- corpo: seções, estrofes e cifra limpa
  /** notes: comentários para a equipe ("// Banda entra"), pela posição da linha em que aparecem antes. */
  interface Block { label: string; lines: string[]; repeat: number; auto: boolean; notes?: Map<number, string[]> }
  const blocks: Block[] = [];
  /** Partes chamadas sem letra embaixo ("[Refrão]" de novo): repetem a última parte com esse nome. */
  const order: ({ block: number } | { recall: string; times: number })[] = [];
  let label = 'Verso', autoLabel = true;
  let cur: Block | null = null;
  let headerPending: { label: string; times: number } | null = null;
  const chords: string[] = [];
  let chordLines = 0;
  const hymnVerses = new Map<number, string[]>();
  let hymnAt = -1;
  const close = () => {
    if (cur && cur.lines.length) { blocks.push(cur); order.push({ block: blocks.length - 1 }); }
    cur = null;
  };
  const flushHeader = () => { if (headerPending) { order.push({ recall: headerPending.label, times: headerPending.times }); headerPending = null; } };
  let pendingNotes: string[] = [];
  /** Observação da banda: vira comentário "//" no slide (só a equipe vê no retorno). */
  const addNote = (raw: string) => {
    const n = raw.replace(/^[\s•·▪●*➢➤►✓>\-]+/, '').replace(/^\/\/\s?/, '').replace(/\s{2,}/g, ' ').trim();
    if (!n || !/\p{L}{2}/u.test(n)) return;
    if (cur && (cur as Block).lines.length) { const c = cur as Block; c.notes ??= new Map(); const at = c.lines.length; c.notes.set(at, [...(c.notes.get(at) ?? []), n]); }
    else pendingNotes.push(n);
  };
  const addLyric = (lyric: string, repeat = 1) => {
    if (!cur) {
      const inst = INSTRUMENTAL.test(label);
      cur = { label: inst ? 'Verso' : label, lines: [], repeat: 1, auto: inst || autoLabel };
      if (pendingNotes.length) { cur.notes = new Map([[0, pendingNotes]]); pendingNotes = []; }
      headerPending = null;
    }
    const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    if (cur.lines.length && norm(cur.lines[cur.lines.length - 1]) === norm(lyric)) return; // mesma linha de novo (vozes diferentes)
    cur.lines.push(lyric);
    if (repeat > 1) cur.repeat = Math.max(cur.repeat, repeat);
  };

  const textLines = body.filter((l) => /\p{L}{3}/u.test(l) && !isChordish(l.trim()));
  const mostlyLower = textLines.filter((l) => /\p{Ll}/u.test(l)).length >= textLines.length * 0.6;
  for (const line of body) {
    const t = line.trim();
    if (!t) { chords.push(''); close(); continue; }
    if (/^\/\//.test(t)) { chords.push(line); addNote(t); continue; }
    chords.push(line);
    const sec = sectionOf(t.replace(/^>+\s*/, ''));
    if (sec) {
      close(); flushHeader();
      label = niceLabel(sec[1], sec[2]); autoLabel = false;
      headerPending = { label, times: repeatCount(TRAILING_REPEAT_RE.exec(sec[3])) };
      if (/[A-G]/.test(sec[3]) && isChordLine(sec[3].replace(/\(.*?\)/g, ''))) chordLines++;
      continue;
    }
    const rep = REPEAT_RE.exec(t);
    if (rep) {
      const n = repeatCount(rep);
      const last = order[order.length - 1];
      if (cur && (cur as Block).lines.length) (cur as Block).repeat = n;
      else if (last && 'block' in last) blocks[last.block].repeat = n;
      continue;
    }
    if (TAB_RE.test(t) || /^[-=_*~.]{3,}$/.test(t)) continue;
    if (isChordish(t)) { chordLines++; continue; }
    if (/^\s*\d\s*[ªa]\s*vez\b|\b(segue|retorna|volta)\s+(para|ao|à)\b|\b(encerra|encera)\b|^\s*(banda|com batera|sem batera|só (voz|piano|violão|teclado)|todos juntos|vocal|piano|bateria)\b/i.test(t) && !/[.!?,;]\s*\p{L}/u.test(t.slice(0, -1))) { addNote(t); continue; } // instrução para a banda
    if (/^[•·▪●*➢➤►✓-]\s*/.test(t) && !/^-\s*\p{Ll}/u.test(t)) { addNote(t); continue; } // observação para a banda
    const letters = t.replace(/[^\p{L}]/gu, '');
    if (mostlyLower && letters.length >= 6 && !/\p{Ll}/u.test(letters) && t.split(/\s+/).length >= 2) { addNote(t); continue; } // "ENTRA A BANDA..." (instrução em maiúsculas)
    const hm = HYMN_RE.exec(t);
    if (hm) {
      close();
      if (hymnAt < 0) hymnAt = order.length;
      const n = +hm[1];
      const lyric = cleanLyric(hm[3]);
      if (lyric) (hymnVerses.get(n) ?? hymnVerses.set(n, []).get(n)!).push(lyric);
      continue;
    }
    const barLine = /\|\s*[A-G][^|\s]*\s*\|/.test(t);
    let lyric = cleanLyric(t);
    const tr = TRAILING_REPEAT_RE.exec(lyric);
    let lineRepeat = 1;
    if (tr && tr.index > 0) { lineRepeat = repeatCount(tr); lyric = lyric.slice(0, tr.index).trim(); }
    if (!lyric || !/\p{L}{2}/u.test(lyric)) continue;
    if (/^[([].*[)\]]$/.test(lyric) && lyric.length < 40) { addNote(lyric.slice(1, -1)); continue; } // (instrução) curtinha
    if (barLine) { close(); addLyric(lyric, lineRepeat); close(); continue; }
    addLyric(lyric, lineRepeat);
  }
  close(); flushHeader();

  // Hino: estrofe 1, refrão, estrofe 2, refrão...
  if (hymnVerses.size) {
    const before = order.slice(0, hymnAt), after = order.slice(hymnAt);
    for (const o of after) if ('block' in o && blocks[o.block].auto) { blocks[o.block].label = 'Refrão'; blocks[o.block].auto = false; }
    const rebuilt: typeof order = [...before];
    for (const n of [...hymnVerses.keys()].sort((a, b) => a - b)) {
      blocks.push({ label: `Estrofe ${n}`, lines: hymnVerses.get(n)!, repeat: 1, auto: false });
      rebuilt.push({ block: blocks.length - 1 }, ...after);
    }
    order.splice(0, order.length, ...rebuilt);
  }

  // ---- slides (sem repetir texto igual) e ordem
  const slides: LyricSlide[] = [];
  const byText = new Map<string, number>();
  const blockSlides: number[][] = blocks.map((b) => {
    const chars = b.lines.reduce((a, l) => a + l.length, 0);
    const n = Math.min(b.lines.length, Math.max(Math.ceil(b.lines.length / per), Math.ceil(chars / 190)));
    const size = Math.ceil(b.lines.length / n); // divide por igual (5 linhas → 3 + 2)
    const ids: number[] = [];
    for (let i = 0; i < b.lines.length; i += size) {
      const plain = b.lines.slice(i, i + size).join('\n');
      const withNotes: string[] = [];
      for (let j = i; j < Math.min(i + size, b.lines.length); j++) {
        for (const n of b.notes?.get(j) ?? []) withNotes.push(`// ${n}`);
        withNotes.push(b.lines[j]);
      }
      if (i + size >= b.lines.length) for (const n of b.notes?.get(b.lines.length) ?? []) withNotes.push(`// ${n}`);
      const txt = withNotes.join('\n');
      const key = plain.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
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
  // Trechos sem rótulo: o que mais volta é o refrão; os outros viram Verso 1, 2...
  {
    const autoIds = new Set(blocks.flatMap((b, i) => (b.auto ? blockSlides[i] : [])));
    const count = new Map<number, number>();
    for (const id of arrangement) if (autoIds.has(id)) count.set(id, (count.get(id) ?? 0) + 1);
    const counts = [...autoIds].map((id) => count.get(id) ?? 0);
    const max = Math.max(0, ...counts);
    const chorus = max >= 2 && counts.some((c) => c < max) ? max : Infinity;
    let v = 0, prevVerse = -2;
    const firstSeen = [...new Set(arrangement)].concat([...autoIds].filter((id) => !arrangement.includes(id)));
    const verseNo = new Map<number, number>();
    for (const id of firstSeen) {
      if (!autoIds.has(id)) continue;
      if ((count.get(id) ?? 0) >= chorus) { slides[id].label = 'Refrão'; continue; }
      const blk = blockSlides.findIndex((ids) => ids.includes(id));
      if (!verseNo.has(blk)) verseNo.set(blk, blk === prevVerse ? v : ++v);
      prevVerse = blk;
      slides[id].label = `Verso ${verseNo.get(blk)}`;
    }
    if (v === 1) for (const id of autoIds) if (slides[id].label === 'Verso 1') slides[id].label = 'Verso';
  }

  const chordsText = chords.filter((l) => !/^[\s_\-=~.*·•]{4,}$/.test(l) || !l.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!writtenKey) writtenKey = fromName.key || detectChordsKey(chordsText.split('\n').filter((l) => /^\s*(tom|key)\s*[:=]/i.test(l)).join('\n'), '');
  if (!writtenKey) {
    const toks: string[] = [];
    for (const l of chordsText.split('\n')) {
      const body = tightChords(l.replace(/^\s*[^|:>]*?(intro|interl\S*|solo|final|base|ponte|refr\S*)\s*[:>-]*/i, ''));
      if (!isChordish(body) && !/^\s*[A-G][#b]?\s*$/.test(body)) continue;
      for (const tk of body.replace(/\(.*?\)/g, ' ').split(/[\s|\[\]]+/)) if (tk && isChord(tk)) toks.push(tk);
    }
    for (const m of chordsText.matchAll(/\[([A-G][^\]\s]*)\]/g)) if (isChord(m[1])) toks.push(m[1]);
    writtenKey = estimateKey(toks);
  }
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
