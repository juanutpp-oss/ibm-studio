// Transpositor de cifras, campo harmônico e utilitários musicais.

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
/** Tonalidades que convencionalmente usam bemóis. */
// Gb fica de fora: no louvor brasileiro o comum é escrever F# (e F#m, C#m...).
const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm']);

export const ALL_KEYS = ['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

export function noteIndex(note: string): number {
  const n = note.charAt(0).toUpperCase() + note.slice(1);
  let i = SHARPS.indexOf(n);
  if (i < 0) i = FLATS.indexOf(n);
  if (i < 0 && n === 'Cb') i = 11;
  if (i < 0 && n === 'Fb') i = 4;
  if (i < 0 && n === 'E#') i = 5;
  if (i < 0 && n === 'B#') i = 0;
  return i;
}

function rootOfKey(key: string): { root: string; minor: boolean } {
  const m = /^([A-Ga-g][#b]?)(m)?/.exec(key.trim());
  if (!m) return { root: 'C', minor: false };
  return { root: m[1].charAt(0).toUpperCase() + m[1].slice(1), minor: !!m[2] };
}

export function semitonesBetween(fromKey: string, toKey: string): number {
  const a = noteIndex(rootOfKey(fromKey).root);
  const b = noteIndex(rootOfKey(toKey).root);
  if (a < 0 || b < 0) return 0;
  return (b - a + 12) % 12;
}

export function transposeNote(note: string, semitones: number, preferFlats = false): string {
  const i = noteIndex(note);
  if (i < 0) return note;
  const j = (((i + semitones) % 12) + 12) % 12;
  return (preferFlats ? FLATS : SHARPS)[j];
}

// sufixo pode ter "/9", "(4/9)" (C7M/9, E7(4/9)); depois da barra com letra é o baixo (D/F#)
const CHORD_RE = /^([A-G][#b]?)((?:[^/\s]|\/(?=[0-9]))*)(?:\/([A-G][#b]?))?$/;

export function isChord(token: string): boolean {
  if (!CHORD_RE.test(token)) return false;
  const suffix = CHORD_RE.exec(token)![2];
  // sufixos aceitos: m, maj7, 7, 9, sus4, dim, aug, add9, º, °, (9), +, -, M7 etc
  return /^(m|M|maj|min|dim|aug|sus|add|º|°|ø|\+|-|\(|\)|[0-9]|b|#|\/)*$/.test(suffix);
}

export function transposeChord(chord: string, semitones: number, preferFlats = false): string {
  const m = CHORD_RE.exec(chord);
  if (!m) return chord;
  const [, root, suffix, bass] = m;
  let out = transposeNote(root, semitones, preferFlats) + suffix;
  if (bass) out += '/' + transposeNote(bass, semitones, preferFlats);
  return out;
}

/** Enfeites que aparecem nas linhas de acordes: | || : - % (2x) x2 etc. */
const DECOR_RE = /^(\|+|:|\|:|:\||-+|%|~|>|\.+|\(?\d+x\)?|\(?x\d+\)?|\(|\))$/i;
/** Rótulo de parte no começo da linha: [Intro], [Refrão], Intro:, Solo: ... */
const LABEL_RE = /^(\s*)(\[[^\]]+\]|[A-Za-zÀ-ú][A-Za-zÀ-ú0-9 ]{1,20}:)(\s*)/;

function splitLabel(line: string): { label: string; rest: string } {
  const m = LABEL_RE.exec(line);
  if (!m) return { label: '', rest: line };
  const inner = m[2].replace(/^\[|\]$/g, '');
  if (m[2].startsWith('[') && isChord(inner)) return { label: '', rest: line }; // [C] é acorde, não rótulo
  return { label: m[0], rest: line.slice(m[0].length) };
}

export function isChordLine(line: string): boolean {
  const rest = splitLabel(line).rest;
  const tokens = rest.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return false;
  const clean = (t: string) => t.replace(/^[|(]+|[|)]+$/g, '');
  const ok = tokens.every((t) => isChord(clean(t)) || DECOR_RE.test(t) || clean(t) === '');
  const chords = tokens.filter((t) => isChord(clean(t)));
  if (!ok || !chords.length) return false;
  // "A E" / "E A" com espaço simples é letra em português, não acorde.
  if (chords.every((t) => t === 'A' || t === 'E') && !/\S\s{2,}\S/.test(rest) && chords.length === tokens.length) return false;
  return true;
}

/** Linha "Tom: G" / "Tom: Am (forma dos acordes: G)" no cabeçalho da cifra. */
const KEY_LINE_RE = /^(\s*tom\s*:\s*)([A-G][#b]?m?)\b/i;

/**
 * Transpõe uma cifra no formato "acordes acima da letra" e também acordes inline [C].
 * Aceita linhas do Cifra Club: "[Intro] G  D/F#", "Tom: G", "G  D | Em  C | (2x)".
 * Preserva o alinhamento das colunas quando possível.
 */
export function transposeChordSheet(text: string, semitones: number, targetKey?: string): string {
  if (!semitones) return text;
  const preferFlats = targetKey ? FLAT_KEYS.has(targetKey) : false;
  const tc = (c: string) => transposeChord(c, semitones, preferFlats);
  return text
    .split('\n')
    .map((line) => {
      const km = KEY_LINE_RE.exec(line);
      if (km) return line.replace(KEY_LINE_RE, (_, pre: string, k: string) => pre + (targetKey ?? transposeKey(k, semitones)));
      if (isChordLine(line)) {
        const { label, rest } = splitLabel(line);
        return label + rest.replace(/[^\s|]+/g, (tok) => { const m = /^(\(?)(.*?)(\)?)$/.exec(tok)!; return isChord(m[2]) ? m[1] + tc(m[2]) + m[3] : tok; });
      }
      return line.replace(/\[([^\]]+)\]/g, (_, c: string) => `[${isChord(c) ? tc(c) : c}]`);
    })
    .join('\n');
}

export function transposeKey(key: string, semitones: number): string {
  const { root, minor } = rootOfKey(key);
  const target = transposeNote(root, semitones);
  const flatVersion = transposeNote(root, semitones, true);
  const candidate = flatVersion + (minor ? 'm' : '');
  const name = FLAT_KEYS.has(candidate) ? flatVersion : target;
  return name + (minor ? 'm' : '');
}

export interface HarmonicDegree {
  degree: string; // I, ii, iii...
  chord: string;
  fn: 'Tônica' | 'Subdominante' | 'Dominante';
}

/** Campo harmônico maior ou menor natural (tríades). */
export function harmonicField(key: string): HarmonicDegree[] {
  const { root, minor } = rootOfKey(key);
  const preferFlats = FLAT_KEYS.has(root + (minor ? 'm' : ''));
  const r = noteIndex(root);
  const n = (st: number) => (preferFlats ? FLATS : SHARPS)[(r + st) % 12];
  if (!minor) {
    return [
      { degree: 'I', chord: n(0), fn: 'Tônica' },
      { degree: 'ii', chord: n(2) + 'm', fn: 'Subdominante' },
      { degree: 'iii', chord: n(4) + 'm', fn: 'Tônica' },
      { degree: 'IV', chord: n(5), fn: 'Subdominante' },
      { degree: 'V', chord: n(7), fn: 'Dominante' },
      { degree: 'vi', chord: n(9) + 'm', fn: 'Tônica' },
      { degree: 'vii°', chord: n(11) + '°', fn: 'Dominante' },
    ];
  }
  return [
    { degree: 'i', chord: n(0) + 'm', fn: 'Tônica' },
    { degree: 'ii°', chord: n(2) + '°', fn: 'Subdominante' },
    { degree: 'III', chord: n(3), fn: 'Tônica' },
    { degree: 'iv', chord: n(5) + 'm', fn: 'Subdominante' },
    { degree: 'v', chord: n(7) + 'm', fn: 'Dominante' },
    { degree: 'VI', chord: n(8), fn: 'Subdominante' },
    { degree: 'VII', chord: n(10), fn: 'Dominante' },
  ];
}

export function beatsPerBar(timeSignature: string): number {
  const n = parseInt(timeSignature.split('/')[0], 10);
  return Number.isFinite(n) && n > 0 ? n : 4;
}

/**
 * Em que tom a cifra está escrita: linha "Tom: X" > 1º acorde da 1ª linha de acordes > `fallback`.
 * (O 1º acorde é só um palpite: a maioria das músicas começa na tônica, mas não todas.)
 */
export function detectChordsKey(text: string | undefined, fallback: string): string {
  if (!text) return fallback;
  for (const line of text.split('\n')) {
    const k = KEY_LINE_RE.exec(line);
    if (k) return k[2];
  }
  for (const line of text.split('\n')) {
    if (!isChordLine(line)) continue;
    const first = splitLabel(line).rest.trim().split(/\s+/).map((t) => t.replace(/^\|+|\|+$/g, '')).find((t) => isChord(t));
    if (first) {
      const m = CHORD_RE.exec(first)!;
      return m[1] + (/^m(?!aj)/.test(m[2]) ? 'm' : '');
    }
  }
  return fallback;
}

/** Cifra mostrada no tom pedido, partindo do tom em que ela foi escrita. */
export function chordsInKey(text: string, writtenKey: string, wantedKey: string): string {
  return transposeChordSheet(text, semitonesBetween(writtenKey, wantedKey), wantedKey);
}
