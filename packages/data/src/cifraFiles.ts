// Abre o arquivo de cifra (PDF digital, DOCX, TXT/ChordPro) no próprio aparelho e devolve o rascunho da música.
// Nada é enviado para fora. Funciona no app instalado e no navegador.
import { unzipSync, strFromU8 } from 'fflate';
import { docxXmlToText, newVersion, parseCifra, songVersions, spansToText, syncLegacyFields, VERSION_NAME_MAX, type CifraDraft, type CifraSpan, type ID, type LyricSlide, type Song } from '@ibm/core';
import { studioStore } from './react';
import { emptySong } from './musicSearch';

/** Carregador do pdf.js (cada app injeta o seu, com o worker certo). */
type PdfJs = {
  getDocument(src: { data: Uint8Array }): { promise: Promise<PdfDoc>; destroy(): Promise<void> };
};
interface PdfDoc { numPages: number; getPage(n: number): Promise<PdfPage> }
interface PdfPage {
  getViewport(o: { scale: number }): { convertToViewportPoint(x: number, y: number): number[] };
  getTextContent(): Promise<{ items: ({ str?: string; transform?: number[]; width?: number; height?: number })[] }>;
  cleanup(): void;
}
let pdfLoader: (() => Promise<unknown>) | null = null;
export function configureCifraPdf(loader: () => Promise<unknown>) { pdfLoader = loader; }

export const CIFRA_ACCEPT = '.pdf,.docx,.doc,.txt,.cho,.chordpro,.crd,.pro,.zip';
const CIFRA_EXT = /\.(pdf|docx|doc|txt|cho|chordpro|crd|pro)$/i;
const MAX_ZIP = 300 * 1024 * 1024;

/**
 * Abre os .zip (por exemplo, a pasta do Google Drive baixada inteira) e devolve os arquivos de cifra de dentro,
 * junto com os soltos. Ignora temporários do Word (~$...) e pastas de sistema.
 */
export async function expandCifraFiles(files: File[]): Promise<File[]> {
  const out: File[] = [];
  for (const f of files) {
    if (!/\.zip$/i.test(f.name)) { if (CIFRA_EXT.test(f.name) && !/(^|\/)~\$/.test(f.name)) out.push(f); continue; }
    if (f.size > MAX_ZIP) throw new Error(`${f.name}: .zip maior que 300 MB. Divida em partes.`);
    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipSync(new Uint8Array(await f.arrayBuffer()), {
        filter: (e) => CIFRA_EXT.test(e.name) && !/(^|\/)(~\$|\._)|__MACOSX\//.test(e.name) && e.originalSize <= MAX_BYTES,
      });
    } catch { throw new Error(`${f.name}: não consegui abrir o .zip.`); }
    // nomes com acento: zip sem a marca de UTF-8 chega como latin1
    const fixName = (n: string) => { if (!/[\u0080-\u00ff]/.test(n) || /[^\u0000-\u00ff]/.test(n)) return n; try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(n, (c) => c.charCodeAt(0))); } catch { return n; } };
    for (const [name, data] of Object.entries(entries).sort(([a], [b]) => a.localeCompare(b))) {
      out.push(new File([data as BlobPart], fixName(name).replace(/^.*\//, ''), { lastModified: f.lastModified }));
    }
  }
  return out;
}
const MAX_BYTES = 25 * 1024 * 1024;

export interface CifraFileResult { draft: CifraDraft; hash: string }

async function sha256(data: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', data as BufferSource);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

function decodeText(data: Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(data); } catch { return new TextDecoder('windows-1252').decode(data); }
}

async function pdfText(data: Uint8Array): Promise<{ text: string; warnings: string[] }> {
  if (!pdfLoader) throw new Error('Leitor de PDF não configurado.');
  const pdfjs = (await pdfLoader()) as PdfJs;
  const task = pdfjs.getDocument({ data });
  try {
    const doc = await task.promise;
    if (doc.numPages > 60) throw new Error('PDF com mais de 60 páginas: parece uma coletânea. Separe as músicas.');
    const spans: CifraSpan[] = [];
    const warnings: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      let any = false;
      for (const it of content.items) {
        if (!it.str || !it.transform) continue;
        if (it.str.trim()) any = true;
        const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
        spans.push({ page: n, x, y, w: it.width ?? it.str.length * 5, h: it.height ?? 10, text: it.str });
      }
      if (!any) warnings.push(`Página ${n} sem texto (é imagem/escaneada): digite ou cole a cifra.`);
      page.cleanup();
    }
    const r = spansToText(spans);
    return { text: r.text, warnings: [...warnings, ...r.warnings] };
  } finally { void task.destroy(); }
}

/** Lê o arquivo e interpreta a cifra. */
export async function readCifraFile(file: File, linesPerSlide = 4): Promise<CifraFileResult> {
  if (file.size > MAX_BYTES) throw new Error('Arquivo maior que 25 MB.');
  const data = new Uint8Array(await file.arrayBuffer());
  const hash = await sha256(data);
  const sig = String.fromCharCode(...data.subarray(0, 5));
  let text: string;
  let warnings: string[] = [];
  if (sig === '%PDF-') ({ text, warnings } = await pdfText(data));
  else if (sig.startsWith('PK')) {
    let files: Record<string, Uint8Array>;
    try { files = unzipSync(data, { filter: (f) => f.name === 'word/document.xml' }); } catch { throw new Error('DOCX inválido ou protegido por senha.'); }
    const xml = files['word/document.xml'];
    if (!xml) throw new Error('Este arquivo compactado não é um DOCX do Word.');
    text = docxXmlToText(strFromU8(xml));
  } else if (/^\xD0\xCF\x11\xE0/.test(sig)) throw new Error('Arquivo .doc antigo: abra no Word e salve como .docx ou PDF.');
  else text = decodeText(data);
  if (!text.trim()) throw new Error('Não há texto no arquivo (talvez seja uma imagem escaneada).');
  const draft = parseCifra(file.name, text, linesPerSlide);
  draft.warnings.unshift(...warnings);
  return { draft, hash };
}

/* ------------------------------------------------------------------ salvar no repertório */

export type CifraTarget = { mode: 'new' } | { mode: 'version'; songId: ID } | { mode: 'update'; songId: ID; versionId: ID };
export interface CifraFields {
  title: string; artist: string;
  /** Tom em que a cifra está escrita. */
  writtenKey: string;
  /** Tom da versão (em que a igreja toca). */
  versionKey: string;
  bpm: number | null; timeSignature: string;
  chords: string; slides: LyricSlide[]; arrangement: number[];
  versionName: string; hash?: string;
}

/** Arquivo já importado antes? (procura o SHA-256 nas versões) */
export function findImportedHash(songs: Song[], hash: string): { song: Song; versionId: ID } | null {
  for (const song of songs) for (const v of song.versions ?? []) if (v.source_hash === hash) return { song, versionId: v.id };
  return null;
}

/** Grava a cifra: música nova, nova versão de uma música ou troca a cifra de uma versão. Devolve o id da música. */
export function saveCifra(target: CifraTarget, f: CifraFields): ID {
  const st = studioStore.getState();
  const vFields = {
    key: f.versionKey || f.writtenKey || 'C', chords_key: f.writtenKey || undefined, chords_text: f.chords,
    bpm: f.bpm ?? 0, time_signature: f.timeSignature || undefined, source_hash: f.hash,
  };
  const name = (f.versionName.trim() || 'Cifra').slice(0, VERSION_NAME_MAX);
  if (target.mode === 'new') {
    const base = emptySong(f.title.trim(), f.artist.trim());
    const song: Song = syncLegacyFields({
      ...base, original_key: f.writtenKey || vFields.key, ibm_key: vFields.key, bpm: f.bpm ?? 0, time_signature: f.timeSignature || '4/4',
      lyrics_slides: f.slides, arrangement: f.arrangement.length ? f.arrangement : null,
      versions: [{ ...base.versions![0], ...vFields, name }],
    });
    st.upsert('songs', song);
    return song.id;
  }
  const song = st.songs.find((s) => s.id === target.songId);
  if (!song) throw new Error('A música escolhida não existe mais.');
  const versions = songVersions(song);
  let next: Song;
  if (target.mode === 'update') {
    if (!versions.some((v) => v.id === target.versionId)) throw new Error('A versão escolhida não existe mais.');
    next = { ...song, versions: versions.map((v) => (v.id === target.versionId ? { ...v, ...vFields } : v)) };
  } else {
    next = { ...song, versions: [...versions, newVersion({ ...vFields, name, tags: versions[0]?.tags ?? [] })] };
  }
  // A música ainda não tinha letra para projetar: aproveita a da cifra.
  if (!song.lyrics_slides.length && f.slides.length) next = { ...next, lyrics_slides: f.slides, arrangement: f.arrangement.length ? f.arrangement : null };
  st.upsert('songs', syncLegacyFields(next));
  return song.id;
}
