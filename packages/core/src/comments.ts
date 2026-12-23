// Comentários na letra: só a equipe vê (retorno/operador); o telão da igreja mostra só a letra.
import { isChordLine } from './music';

const DASH_RE = /^\s*--(.*?)--\s*$/;
const SLASH_RE = /^\s*\/\/\s?(.*?)\s*(?:\/\/)?\s*$/;
/** "texto // comentário" (não pega "https://"). */
const INLINE_RE = /(^|[^:/])\s+\/\/\s?(.*)$/;

/**
 * Se a linha inteira é comentário, devolve o texto dele; se não, null.
 * Comentário: "--Só voz--", "// Banda entra" e linhas só de acordes ("C  G/B  Am").
 */
export function commentOf(line: string): string | null {
  const d = DASH_RE.exec(line);
  if (d) return d[1].trim();
  const s = SLASH_RE.exec(line);
  if (s) return s[1].trim();
  if (line.trim() && isChordLine(line)) return line.trim();
  return null;
}

export interface LyricLine { text: string; comment: boolean }

/** Separa a letra em linhas de letra e de comentário (inclui "letra // comentário" no fim da linha). */
export function lyricLines(text: string): LyricLine[] {
  const out: LyricLine[] = [];
  for (const line of text.split('\n')) {
    const c = commentOf(line);
    if (c !== null) { out.push({ text: c, comment: true }); continue; }
    const m = INLINE_RE.exec(line);
    if (m) {
      const lyric = line.slice(0, m.index + m[1].length).trimEnd();
      if (lyric.trim()) out.push({ text: lyric, comment: false });
      if (m[2].trim()) out.push({ text: m[2].replace(/\s*\/\/\s*$/, '').trim(), comment: true });
      continue;
    }
    out.push({ text: line, comment: false });
  }
  return out;
}

/** Só a letra, para o telão da igreja. */
export function stripComments(text: string): string {
  return lyricLines(text).filter((l) => !l.comment).map((l) => l.text).join('\n').replace(/^\n+|\n+$/g, '').replace(/\n{3,}/g, '\n\n');
}
