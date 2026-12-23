// Importação do Holyrics: mídias do .hbac (em claro) + músicas e temas do .json exportado pelo próprio Holyrics.
import {
  classifyHbacEntry, holyricsBackgroundId, holyricsBackgroundName, isSameSong, parseHolyricsExport, sniffMedia,
  songsFromHolyrics, themeFromHolyrics, holyricsThemeBackgroundId, type HbacKind, type ProjectionTheme, type Song,
} from '@ibm/core';
import { studioStore } from '@ibm/data';
import { listZipEntries, readZipEntry, type ZipEntry } from '../../lib/zipStream';
import { getMedia, hasMedia, mediaRef, saveMedia } from './mediaLibrary';

export interface HbacSummary {
  /** Quantos arquivos de cada tipo o backup tem. */
  counts: Partial<Record<HbacKind, number>>;
  /** Fundos dos temas (um por id; prefere o arquivo cheio à miniatura). */
  media: ZipEntry[];
  /** Tamanho total dos fundos (bytes). */
  mediaBytes: number;
  /** Biblioteca de mídia da igreja (files/media): fotos, vídeos e PDFs. */
  images: ZipEntry[];
  videos: ZipEntry[];
  pdfs: ZipEntry[];
  /** Ficam de fora (o app ainda não abre): apresentações e áudios. */
  presentations: ZipEntry[];
  audios: ZipEntry[];
}

export const zipFileName = (e: ZipEntry) => e.name.replace(/^.*\//, '');
export const bytesOf = (l: ZipEntry[]) => l.reduce((n, e) => n + e.size, 0);
const byName = (a: ZipEntry, b: ZipEntry) => zipFileName(a).localeCompare(zipFileName(b), 'pt-BR', { numeric: true });

/** Lê só o índice do .hbac e decide o que entra. */
export async function scanHbac(file: File): Promise<HbacSummary> {
  const entries = (await listZipEntries(file)).filter((e) => !e.name.endsWith('/'));
  const counts: Partial<Record<HbacKind, number>> = {};
  const full = new Map<string, ZipEntry>(), thumbs = new Map<string, ZipEntry>();
  const g: Record<'images' | 'videos' | 'pdfs' | 'presentations' | 'audios', ZipEntry[]> = { images: [], videos: [], pdfs: [], presentations: [], audios: [] };
  for (const e of entries) {
    const k = classifyHbacEntry(e.name);
    counts[k] = (counts[k] ?? 0) + 1;
    if (k === 'video-fundo' || k === 'imagem-usuario') full.set(holyricsBackgroundId(e.name), e);
    else if (k === 'miniatura-fundo' && /\/b-/.test(e.name)) thumbs.set(holyricsBackgroundId(e.name), e);
    else if (k === 'midia-imagem') g.images.push(e);
    else if (k === 'midia-video') g.videos.push(e);
    else if (k === 'midia-pdf') g.pdfs.push(e);
    else if (k === 'midia-apresentacao') g.presentations.push(e);
    else if (k === 'midia-audio') g.audios.push(e);
  }
  for (const [id, e] of thumbs) if (!full.has(id)) full.set(id, e);
  const media = [...full.values()];
  for (const l of Object.values(g)) l.sort(byName);
  return { counts, media, mediaBytes: bytesOf(media), ...g };
}

export interface HbacSelection { backgrounds: boolean; images: boolean; pdfs: boolean; /** caminhos (no zip) dos vídeos escolhidos */ videos: Set<string> }

async function ensureSpace(bytes: number) {
  try {
    await navigator.storage?.persist?.(); // não deixar o navegador apagar a biblioteca quando faltar espaço
    const est = await navigator.storage?.estimate?.();
    if (est?.quota && est.usage != null && bytes > est.quota - est.usage) {
      throw new Error(`Sem espaço: a seleção ocupa ${Math.round(bytes / 1024 ** 2)} MB e há cerca de ${Math.round((est.quota - est.usage) / 1024 ** 2)} MB livres para o app neste computador. Desmarque alguns vídeos.`);
    }
  } catch (e) { if ((e as Error).message.startsWith('Sem espaço')) throw e; }
}

const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_').slice(-90);
const VIDEO_EXT = /(\.(mp4|mov|m4v|mpe?g|webm|mkv|avi|wmv))+$/i;

/** Copia o que foi escolhido do .hbac para este computador. Confere o tipo real de cada arquivo. */
export async function importHbac(file: File, s: HbacSummary, sel: HbacSelection, onProgress?: (done: number, total: number, name: string) => void) {
  type Job = { e: ZipEntry; id: string; name: string; group: 'fundo' | 'midia'; lowRes?: boolean; pdf?: boolean };
  const jobs: Job[] = [];
  if (sel.backgrounds) for (const e of s.media) jobs.push({ e, id: `hly_${holyricsBackgroundId(e.name).replace(/[^\w-]/g, '')}`, name: holyricsBackgroundName(e.name), group: 'fundo', lowRes: classifyHbacEntry(e.name) === 'miniatura-fundo' });
  if (sel.images) for (const e of s.images) jobs.push({ e, id: `hlym_${slug(e.name)}`, name: zipFileName(e).replace(/\.[^.]+$/, ''), group: 'midia' });
  for (const e of s.videos) if (sel.videos.has(e.name)) jobs.push({ e, id: `hlym_${slug(e.name)}`, name: zipFileName(e).replace(VIDEO_EXT, ''), group: 'midia' });
  if (sel.pdfs) for (const e of s.pdfs) jobs.push({ e, id: `hlypdf_${slug(e.name)}`, name: zipFileName(e).replace(/(\.(pdf|pptx))+$/i, ''), group: 'midia', pdf: true });
  await ensureSpace(bytesOf(jobs.map((j) => j.e)));
  const decks = jobs.some((j) => j.pdf) ? await import('./pdfDecks') : null;
  const existingDecks = new Set(decks ? (await decks.listDecks().catch(() => [])).map((d) => d.id) : []);
  let added = 0, skipped = 0, pdfs = 0;
  const failed: string[] = [];
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    onProgress?.(i, jobs.length, j.name);
    try {
      if (j.pdf && decks) {
        if (existingDecks.has(j.id)) { skipped++; continue; }
        const blob = await readZipEntry(file, j.e);
        if (sniffMedia(new Uint8Array(await blob.slice(0, 16).arrayBuffer())) !== 'application/pdf') { failed.push(j.name); continue; }
        const deck = await decks.pdfToDeck(new File([blob], `${j.name}.pdf`, { type: 'application/pdf' }), (d, t) => onProgress?.(i, jobs.length, `${j.name} (página ${d}/${t})`));
        await decks.saveDeck({ ...deck, id: j.id, name: j.name });
        pdfs++;
        continue;
      }
      const existing = await getMedia(j.id).catch(() => undefined);
      if (existing && (!existing.lowRes || j.lowRes)) { skipped++; continue; }
      const blob = await readZipEntry(file, j.e);
      const mime = sniffMedia(new Uint8Array(await blob.slice(0, 16).arrayBuffer()));
      if (!mime || mime === 'application/pdf') { failed.push(j.name); continue; } // não é imagem/vídeo de verdade: não entra
      await saveMedia({
        id: j.id, name: j.name, kind: mime.startsWith('video') ? 'video' : 'image', mime, group: j.group, size: j.e.size,
        blob: new Blob([blob], { type: mime }), source: 'holyrics', lowRes: j.lowRes, createdAt: Date.now(),
      });
      added++;
    } catch { failed.push(j.name); }
  }
  onProgress?.(jobs.length, jobs.length, '');
  return { added, skipped, pdfs, failed };
}

export interface JsonPreview { songs: Song[]; themes: ProjectionTheme[]; newSongs: number; sameSongs: number; missingBg: number }

/** Prepara músicas e temas do .json do Holyrics (sem gravar ainda). */
export async function previewHolyricsJson(text: string): Promise<JsonPreview> {
  const exp = parseHolyricsExport(text);
  const songs = songsFromHolyrics(exp);
  const existing = studioStore.getState().songs;
  const sameSongs = songs.filter((s) => existing.some((x) => x.id === s.id || isSameSong(x, s))).length;
  let missingBg = 0;
  const themes: ProjectionTheme[] = [];
  for (const t of exp.themes) {
    const bgId = holyricsThemeBackgroundId(t);
    const libId = bgId ? `hly_${bgId.replace(/[^\w-]/g, '')}` : undefined;
    const item = libId && (await hasMedia(libId)) ? await getMedia(libId) : undefined;
    if (bgId && !item) missingBg++;
    themes.push(themeFromHolyrics(t, () => (item ? mediaRef(item) : undefined)));
  }
  return { songs, themes, newSongs: songs.length - sameSongs, sameSongs, missingBg };
}

/** Grava no IBM Studio. Músicas já existentes (mesmo título/artista) são atualizadas só se `replace`. */
export function applyHolyricsImport(p: JsonPreview, opts: { replace?: boolean } = {}) {
  const st = studioStore.getState();
  const songs: Song[] = [];
  for (const s of p.songs) {
    const same = st.songs.find((x) => x.id === s.id || isSameSong(x, s));
    if (same && !opts.replace) continue;
    songs.push(same ? { ...same, ...s, id: same.id, cover_url: s.cover_url ?? same.cover_url, versions: s.versions?.length ? s.versions : [] } : s);
  }
  st.upsertMany('songs', songs);
  st.upsertMany('themes', p.themes);
  return { songs: songs.length, themes: p.themes.length };
}
