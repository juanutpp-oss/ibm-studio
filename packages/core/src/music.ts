// Transpositor de cifras, campo harmônico e utilitários musicais.

const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
/** Tonalidades que convencionalmente usam bemóis. */
const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm']);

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

const CHORD_RE = /^([A-G][#b]?)([^/\s]*)(?:\/([A-G][#b]?))?$/;

export function isChord(token: string): boolean {
  if (!CHORD_RE.test(token)) return false;
  const suffix = CHORD_RE.exec(token)![2];
  // sufixos aceitos: m, maj7, 7, 9, sus4, dim, aug, add9, º, °, (9), +, -, M7 etc
  return /^(m|M|maj|min|dim|aug|sus|add|º|°|\+|-|\(|\)|[0-9]|b|#|\/)*$/.test(suffix);
}

export function transposeChord(chord: string, semitones: number, preferFlats = false): string {
  const m = CHORD_RE.exec(chord);
  if (!m) return chord;
  const [, root, suffix, bass] = m;
  let out = transposeNote(root, semitones, preferFlats) + suffix;
  if (bass) out += '/' + transposeNote(bass, semitones, preferFlats);
  return out;
}

export function isChordLine(line: string): boolean {
  const tokens = line.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return false;
  const chords = tokens.filter((t) => isChord(t.replace(/[|]/g, '')) || /^[|:x0-9-]+$/.test(t));
  return chords.length === tokens.length && tokens.some((t) => isChord(t));
}

/**
 * Transpõe uma cifra no formato "acordes acima da letra" e também acordes inline [C].
 * Preserva o alinhamento das colunas quando possível.
 */
export function transposeChordSheet(text: string, semitones: number, targetKey?: string): string {
  if (!semitones) return text;
  const preferFlats = targetKey ? FLAT_KEYS.has(targetKey) : false;
  return text
    .split('\n')
    .map((line) => {
      let l = line.replace(/\[([^\]]+)\]/g, (_, c: string) => `[${isChord(c) ? transposeChord(c, semitones, preferFlats) : c}]`);
      if (isChordLine(l)) {
        l = l.replace(/[^\s|]+/g, (tok) => {
          if (!isChord(tok)) return tok;
          const t = transposeChord(tok, semitones, preferFlats);
          return t;
        });
      }
      return l;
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
