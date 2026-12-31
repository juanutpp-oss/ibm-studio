import type { LyricSlide, Song, SongVersion } from './types';
import { isChordLine } from './music';
import { uid } from './util';

export const SONG_TAGS = [
  'Louvor', 'Adoração', 'Alegria', 'Celebração', 'Contemplação', 'Consagração', 'Gratidão',
  'Ceia', 'Batismo', 'Ofertório', 'Apelo', 'Natal', 'Páscoa', 'Infantil', 'Especiais',
];

export const NOTES_MAX = 150;
export const VERSION_NAME_MAX = 20;

/** "Isaías Saad" -> "isaias-saad" (padrão de endereço do Letras e do Cifra Club). */
export function slugify(text: string): string {
  return text
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' e ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Tira "(Ao Vivo)", "(Live)", "- Acústico" etc. do título para montar endereços. */
export function baseTitle(title: string): string {
  return title.replace(/\s*[([].*?[)\]]\s*/g, ' ').replace(/\s+-\s+.*$/, '').replace(/\s+/g, ' ').trim();
}

/**
 * Autopreenchimento das referências. Letras e Cifra Club seguem o padrão /artista/musica/;
 * pode não existir para toda música (confira o link). Vídeo e áudio sem link direto viram buscas.
 */
export function suggestReferences(title: string, artist: string, deezerLink?: string): SongVersion['refs'] {
  const a = slugify(artist);
  const t = slugify(baseTitle(title));
  const q = encodeURIComponent(`${baseTitle(title)} ${artist}`.trim());
  return {
    lyrics: a && t ? `https://www.letras.mus.br/${a}/${t}/` : undefined,
    chords: a && t ? `https://www.cifraclub.com.br/${a}/${t}/` : undefined,
    audio: deezerLink || (q ? `https://open.spotify.com/search/${q}` : undefined),
    video: q ? `https://www.youtube.com/results?search_query=${q}` : undefined,
  };
}

export function newVersion(p: Partial<SongVersion> = {}): SongVersion {
  return {
    id: uid('ver'), name: 'Original', tags: [], notes: '', key: 'C', bpm: 0, duration_sec: 0,
    refs: {}, extra_refs: [], attachments: [], ...p,
  };
}

/** Versões da música; músicas antigas (sem versões) ganham uma "Original" a partir dos campos legados. */
export function songVersions(song: Song): SongVersion[] {
  if (song.versions && song.versions.length) return song.versions;
  return [newVersion({
    id: `${song.id}-original`, key: song.ibm_key || song.original_key || 'C', bpm: song.bpm || 0,
    time_signature: song.time_signature, chords_text: song.chords_text,
    refs: { video: song.youtube_url || undefined, audio: song.spotify_url || undefined },
  })];
}

/** Mantém os campos legados (usados por escala, projeção e luz) em dia com a 1ª versão. */
export function syncLegacyFields(song: Song): Song {
  const v = song.versions?.[0];
  if (!v) return song;
  return {
    ...song,
    original_key: v.key || song.original_key,
    ibm_key: v.key || song.ibm_key,
    bpm: v.bpm || song.bpm,
    time_signature: v.time_signature || song.time_signature,
    chords_text: v.chords_text ?? song.chords_text,
    youtube_url: v.refs.video && !v.refs.video.includes('/results?') ? v.refs.video : song.youtube_url,
    spotify_url: v.refs.audio && v.refs.audio.includes('spotify.com/track') ? v.refs.audio : song.spotify_url,
  };
}

/** Quais referências a música tem (para os ícones da lista). */
export function referenceFlags(song: Song): { lyrics: boolean; chords: boolean; audio: boolean; video: boolean } {
  const vs = songVersions(song);
  return {
    lyrics: vs.some((v) => !!v.refs.lyrics) || song.lyrics_slides.length > 0,
    chords: vs.some((v) => !!v.refs.chords || !!v.chords_text?.trim()),
    audio: vs.some((v) => !!v.refs.audio),
    video: vs.some((v) => !!v.refs.video),
  };
}

export function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

/** Importação em lote: uma música por linha, "Título - Artista" (ou só o título). */
export function parseImportLines(text: string): { title: string; artist: string }[] {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = /^(.*?)\s+[-–—|;]\s+(.*)$/.exec(l) ?? /^(.*?)[;\t](.*)$/.exec(l);
    return m ? { title: m[1].trim(), artist: m[2].trim() } : { title: l, artist: '' };
  });
}

const simple = (t: string) => slugify(baseTitle(t)).replace(/-/g, ' ');

/** O resultado da busca é mesmo a música pedida? (evita capa/duração erradas na importação) */
export function isSameSong(want: { title: string; artist: string }, got: { title: string; artist: string }): boolean {
  const wt = simple(want.title), gt = simple(got.title);
  if (!wt || !gt) return false;
  const titleOk = wt === gt || gt.startsWith(wt) || wt.startsWith(gt);
  if (!titleOk) return false;
  const wa = simple(want.artist), ga = simple(got.artist);
  return !wa || !ga || ga.includes(wa) || wa.includes(ga);
}

// ---------------------------------------------------------------------------
// Letra → slides de projeção
// ---------------------------------------------------------------------------

/**
 * Divide uma letra em slides. Usa as estrofes (linha em branco) quando existem; estrofes longas
 * e letras sem linha em branco (ex.: LRCLIB) são quebradas a cada `linesPerSlide` linhas.
 * Uma linha "[Refrão]" no início do bloco vira o rótulo do slide.
 */
export function lyricsTextToSlides(text: string, linesPerSlide = 4): LyricSlide[] {
  const blocks = text.replace(/\r/g, '').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const out: LyricSlide[] = [];
  let n = 0;
  for (const b of blocks) {
    let lines = b.split('\n').map((l) => l.trim()).filter(Boolean);
    let label: string | undefined;
    const m = /^\[(.+)\]$/.exec(lines[0] ?? '');
    if (m) { label = m[1]; lines = lines.slice(1); }
    if (!lines.length) continue;
    const size = lines.length <= linesPerSlide + 2 ? lines.length : linesPerSlide;
    for (let i = 0; i < lines.length; i += size) {
      n++;
      out.push({ label: label ? (i ? `${label} (cont.)` : label) : `Parte ${n}`, text: lines.slice(i, i + size).join('\n') });
    }
  }
  return out;
}

/** Tira os acordes de uma cifra ("acordes acima da letra" ou inline [C]) e deixa só a letra. */
export function lyricsFromChords(chords: string): string {
  const TAB = /^\s*[eBGDAEbgdae]\s*[|:][-0-9hpbr\/\\~x|() ]*$/; // e|--3--|  (tablatura)
  const META = /^\s*(tom|capo|capotraste|afinação|afinacao|intro|solo|riff|dedilhado|tablatura|ritmo|batida|parte \d+)\b.*$/i;
  const REPEAT = /^\s*\(?\s*(\d+\s*x|x\s*\d+|bis)\s*\)?\s*$/i;
  return chords
    .replace(/\r/g, '')
    .split('\n')
    .filter((l) => !isChordLine(l) && !TAB.test(l) && !META.test(l) && !REPEAT.test(l))
    .map((l) => l.replace(/\[([A-G][#b]?[^\]\s]*)\]/g, '').replace(/\s{2,}/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Slides para projetar: a letra cadastrada; se não houver, a letra tirada da cifra própria. */
export function projectionSlides(song: Song): LyricSlide[] {
  if (song.lyrics_slides.length) {
    const order = (song.arrangement ?? []).filter((i) => Number.isInteger(i) && i >= 0 && i < song.lyrics_slides.length);
    return order.length ? order.map((i) => song.lyrics_slides[i]) : song.lyrics_slides;
  }
  const chords = songVersions(song).map((v) => v.chords_text ?? '').find((c) => c.trim()) || song.chords_text;
  return chords?.trim() ? lyricsTextToSlides(lyricsFromChords(chords)) : [];
}

/**
 * Lê uma música em texto simples (um arquivo por música), formato comum de exportação de
 * programas de projeção: título no nome do arquivo (ou 1ª linha), "Artista:"/"Autor:" opcional,
 * estrofes separadas por linha em branco.
 */
export function parseSongTxt(fileName: string, text: string): { title: string; artist: string; slides: LyricSlide[] } {
  const fromName = fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
  let lines = text.replace(/^\uFEFF/, '').replace(/\r/g, '').split('\n');
  let artist = '';
  let title = fromName;
  lines = lines.filter((l) => {
    const m = /^\s*(artista|autor|author|artist|cantor)\s*:\s*(.+)$/i.exec(l);
    if (m) { artist = m[2].trim(); return false; }
    const t = /^\s*(t[ií]tulo|title)\s*:\s*(.+)$/i.exec(l);
    if (t) { title = t[2].trim(); return false; }
    return true;
  });
  while (lines.length && !lines[0].trim()) lines.shift();
  const simple = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const m = / - (.+)$/.exec(title);
  if (!artist && m) { artist = m[1].trim(); title = title.slice(0, m.index).trim(); }
  // 1ª linha igual ao título (seguida de linha em branco) é cabeçalho, não letra
  if (lines.length > 1 && simple(lines[0]) && [simple(title), simple(fromName)].includes(simple(lines[0])) && !lines[1].trim()) lines = lines.slice(1);
  return { title, artist, slides: lyricsTextToSlides(lines.join('\n')) };
}

/**
 * Operações do editor de slides. `pos` é a posição na apresentação (sem o slide de título):
 * quando a música tem ordem (arrangement) com partes repetidas, diz qual repetição foi clicada.
 */
export type SlideOp =
  | { type: 'edit'; idx: number; slide: LyricSlide }
  | { type: 'delete'; idx: number; pos?: number }
  | { type: 'duplicate'; idx: number; pos?: number }
  | { type: 'insertAfter'; idx: number; pos?: number; slide: LyricSlide };

/** Slides "de verdade" da música (se ela só tem cifra, gera a partir dela para poder editar). */
export function editableSlides(song: Song): LyricSlide[] {
  if (song.lyrics_slides.length) return song.lyrics_slides;
  const chords = songVersions(song).map((v) => v.chords_text ?? '').find((c) => c.trim()) || song.chords_text;
  return chords?.trim() ? lyricsTextToSlides(lyricsFromChords(chords)) : [];
}

/** A parte `idx` aparece mais de uma vez na ordem de apresentação? (apagar tira só a repetição clicada) */
export function isRepeatedInOrder(song: Song, idx: number): boolean {
  return (song.arrangement ?? []).filter((i) => i === idx).length > 1;
}

/**
 * Edita, apaga, duplica ou insere um slide da letra, mantendo a ordem de apresentação
 * (arrangement) coerente: índices depois do slide mexido andam junto.
 */
export function applySlideOp(song: Song, op: SlideOp): Pick<Song, 'lyrics_slides' | 'arrangement'> {
  const slides = [...editableSlides(song)];
  let arr = (song.arrangement ?? []).filter((i) => Number.isInteger(i) && i >= 0 && i < slides.length);
  if (op.idx < 0 || op.idx >= slides.length) return { lyrics_slides: slides, arrangement: arr };
  // Posição clicada dentro da ordem (se for válida e apontar para esta parte); senão, a última ocorrência.
  const at = arr.length ? (op.type !== 'edit' && op.pos !== undefined && arr[op.pos] === op.idx ? op.pos : arr.lastIndexOf(op.idx)) : -1;
  if (op.type === 'edit') slides[op.idx] = op.slide;
  else if (op.type === 'delete') {
    if (at >= 0 && isRepeatedInOrder(song, op.idx)) {
      arr.splice(at, 1); // só esta repetição sai da apresentação; a parte continua na música
    } else {
      slides.splice(op.idx, 1);
      const had = arr.length > 0;
      arr = arr.filter((i) => i !== op.idx).map((i) => (i > op.idx ? i - 1 : i));
      if (had && !arr.length && slides.length) arr = slides.map((_, i) => i);
    }
  } else {
    const ins = op.type === 'duplicate' ? { ...slides[op.idx] } : op.slide;
    slides.splice(op.idx + 1, 0, ins);
    arr = arr.map((i) => (i > op.idx ? i + 1 : i));
    if (at >= 0) arr.splice(at + 1, 0, op.idx + 1);
  }
  return { lyrics_slides: slides, arrangement: arr };
}

/** Qual slide de `lyrics_slides` aparece na posição `visible` da apresentação (sem contar o slide de título). */
export function slideSourceIndex(song: Song, visible: number): number {
  const n = editableSlides(song).length;
  const order = (song.arrangement ?? []).filter((i) => Number.isInteger(i) && i >= 0 && i < n);
  return order.length ? (order[visible] ?? -1) : visible < n ? visible : -1;
}

/* ---------- Duração real das músicas (soma no roteiro) ---------- */
/** Tempo usado quando a música ainda não tem duração cadastrada. */
export const DEFAULT_SONG_SEC = 300;

/** Duração cadastrada da versão escolhida (0 = sem duração). */
export function songDurationSec(song: Song | undefined, versionId?: string | null): number {
  if (!song) return 0;
  const vs = songVersions(song);
  return (vs.find((v) => v.id === versionId) ?? vs[0])?.duration_sec || 0;
}

/** Tempo da música no roteiro: a duração real, ou 5 min se ainda não tiver. */
export function songItemDuration(song: Song | undefined, versionId?: string | null): number {
  return songDurationSec(song, versionId) || DEFAULT_SONG_SEC;
}

/** Grava a duração na versão (ou em todas as versões sem duração, se `versionId` não vier). */
export function withSongDuration(song: Song, sec: number, versionId?: string): Song {
  const vs = songVersions(song).map((v) => ((versionId ? v.id === versionId : !v.duration_sec) ? { ...v, duration_sec: Math.round(sec) } : v));
  return syncLegacyFields({ ...song, versions: vs });
}

const simpleName = (x: string) => baseTitle(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
/**
 * O resultado do Deezer é a mesma música? Título igual (sem acento, "(Ao Vivo)" etc.) e, se os dois tiverem artista,
 * um nome contido no outro. Na dúvida, NÃO aceita (melhor ficar sem duração do que com a de outra música).
 */
export function sameSong(title: string, artist: string, hitTitle: string, hitArtist: string): boolean {
  const t = simpleName(title), ht = simpleName(hitTitle);
  if (!t || t !== ht) return false;
  const a = simpleName(artist), ha = simpleName(hitArtist);
  if (!a || !ha) return true;
  return a.includes(ha) || ha.includes(a);
}
