// Importação do Holyrics → IBM Studio.
//
// O backup .hbac do Holyrics é um ZIP. Nele, as MÍDIAS (vídeos, imagens, miniaturas dos fundos) ficam em claro,
// mas as MÚSICAS e os TEMAS ficam criptografados pelo próprio Holyrics. Não quebramos essa proteção: músicas e
// temas vêm do JSON que o próprio Holyrics exporta (script `HOLYRICS_EXPORT_SCRIPT`, ações oficiais de leitura
// GetSongs/GetThemes do JavaScript interno / API Server). As mídias vêm do .hbac.
import type { LyricSlide, ProjectionTheme, Song, SongVersion, ThemeStyle } from './types';
import { NOTES_MAX, VERSION_NAME_MAX, newVersion, syncLegacyFields } from './songs';
import { uid } from './util';

// ----------------------------------------------------------------------------------------- .hbac (zip)

export type HbacKind =
  | 'video-fundo' | 'imagem-usuario' | 'miniatura-fundo' | 'previa-video-usuario'
  | 'midia-imagem' | 'midia-video' | 'midia-audio' | 'midia-pdf' | 'midia-apresentacao' | 'midia-outro'
  | 'criptografado' | 'sqlite-com-musicas-criptografadas' | 'sqlite-cache-miniaturas' | 'texto'
  | 'ignorar-executavel' | 'ignorar-biblia-direitos-autorais' | 'ignorar-copia-de-seguranca' | 'ignorar-dicionario'
  | 'desconhecido';

/** Classifica um arquivo do .hbac pelo caminho (nada é executado). */
export function classifyHbacEntry(name: string): HbacKind {
  const n = name.replace(/^files\//, '');
  // Biblioteca de mídia da igreja (arquivos comuns, em claro): files/media/{image,video,audio,file}/
  if (n.startsWith('media/') && !/\.(exe|dll|jar|bat|cmd|ps1|vbs|msi|com|scr|tmp)$/i.test(n)) {
    if (/\.(jpe?g|png|gif|webp|bmp)$/i.test(n)) return 'midia-imagem';
    if (/\.(mp4|mov|m4v|webm|mkv|avi|mpe?g|wmv)$/i.test(n)) return 'midia-video';
    if (/\.(mp3|m4a|wav|ogg|aac|flac|wma)$/i.test(n)) return 'midia-audio';
    if (/\.pdf$/i.test(n)) return 'midia-pdf';
    if (/\.(pptx?|ppsx?|key|odp)$/i.test(n)) return 'midia-apresentacao';
    return 'midia-outro';
  }
  if (/\.(exe|dll|jar|bat|cmd|ps1|vbs|tmp|msi|com|scr)$/i.test(n)) return 'ignorar-executavel';
  if (n.startsWith('recovery-files/') || n.startsWith('settings/set_hly_bkps/')) return 'ignorar-copia-de-seguranca';
  if (n.startsWith('Bible LG/') || /\.bib$/i.test(n)) return 'ignorar-biblia-direitos-autorais';
  if (n.startsWith('dictionary/')) return 'ignorar-dicionario';
  if (n.startsWith('cache-theme-bg/')) return 'miniatura-fundo';
  if (n.startsWith('videos/')) return 'video-fundo';
  if (n.startsWith('my-images/')) return 'imagem-usuario';
  if (n.startsWith('my-videos-img/')) return 'previa-video-usuario';
  if (/\.(hly|dat)$/i.test(n) || n.startsWith('default/')) return 'criptografado';
  if (n === 'database.db') return 'sqlite-com-musicas-criptografadas';
  if (/thumbs(_bkp)?\.db$/.test(n)) return 'sqlite-cache-miniaturas';
  if (n === 'settings.properties') return 'texto';
  return 'desconhecido';
}

/** Arquivos do .hbac que valem a pena importar (mídias em claro). */
export const HBAC_MEDIA_KINDS: HbacKind[] = ['video-fundo', 'imagem-usuario', 'miniatura-fundo'];

/** Tipo real pelo começo do arquivo (ignora a extensão, ex.: ".arquivo" que é JPEG). null = não é mídia. */
export function sniffMedia(b: Uint8Array): 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp' | 'image/bmp' | 'video/mp4' | 'video/quicktime' | 'video/webm' | 'video/mpeg' | 'application/pdf' | null {
  if (b.length < 12) return null;
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return b[8] === 0x71 && b[9] === 0x74 ? 'video/quicktime' : 'video/mp4';
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'application/pdf';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return 'image/webp';
  if (b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'video/webm';
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && (b[3] === 0xba || b[3] === 0xb3)) return 'video/mpeg';
  // .mov antigo: átomo "moov"/"mdat"/"wide" no começo
  if (/^(moov|mdat|wide|free|skip)$/.test(String.fromCharCode(b[4], b[5], b[6], b[7]))) return 'video/quicktime';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'image/gif';
  return null;
}

/** id do fundo pelo nome: cache-theme-bg/b-VIDEO04 → "VIDEO04"; my-images/123.arquivo → "123". */
export function holyricsBackgroundId(name: string): string {
  const base = name.replace(/^.*\//, '');
  if (name.includes('cache-theme-bg/')) return base.replace(/^[smb]-/, '').replace(/^ImageHL_v2/, '');
  return base.replace(/\.(arquivo|mp4|jpe?g|png|gif)$/i, '').replace(/-(img|gif)$/, '');
}

/** Nome amigável do fundo. */
export function holyricsBackgroundName(name: string): string {
  const id = holyricsBackgroundId(name);
  if (/^VIDEO\d+$/i.test(id)) return `Vídeo ${id.replace(/\D/g, '')} (Holyrics)`;
  if (/^image-\d+$/i.test(id)) return `Imagem ${id.replace(/\D/g, '')} (Holyrics)`;
  return `Fundo ${id}`;
}

// ----------------------------------------------------------------------------------------- JSON exportado

/** Script para colar no JavaScript do Holyrics: só LÊ (GetSongs/GetThemes/GetSongGroups) e salva um .json. */
export const HOLYRICS_EXPORT_SCRIPT = `function scriptAction(obj) {
  // IBM Studio — exportar músicas (com letras) e temas do Holyrics. Só leitura: não altera nada no Holyrics.
  var list = h.hly('GetSongs').data; // GetSongs não traz as letras: busca cada música com GetLyrics
  var songs = [];
  for (var i = 0; i < list.length; i++) {
    try { var r = h.hly('GetLyrics', { id: list[i].id }); songs.push(r.data != null ? r.data : list[i]); }
    catch (e) { songs.push(list[i]); }
  }
  var themes = h.hly('GetThemes').data;
  var groups = [];
  try { groups = h.hly('GetSongGroups').data; } catch (e) {}
  h.exportJSON({ format: 'holyrics-export', version: 2, exported_at: new Date().toISOString(), songs: songs, themes: themes, groups: groups }, { name: 'ibm-studio-holyrics', pretty: true });
  return songs.length + ' músicas exportadas';
}`;

/* Formato da documentação oficial do Holyrics (classes Lyrics/Theme). Campos opcionais: versões diferem. */
interface HSlide { text?: string; slide_description?: string }
export interface HolyricsSong {
  id?: string | number; title?: string; artist?: string; author?: string; note?: string; copyright?: string;
  key?: string; bpm?: number | string; time_sig?: string; order?: string; archived?: boolean;
  slides?: HSlide[]; groups?: { name?: string }[];
  streaming?: { audio?: { youtube?: string; spotify?: string } };
  /** Extra do IBM Studio (arquivo mesclado): versões prontas (cifra do Jardel, original do Deezer), capa e artista. */
  ibm?: { versions?: Partial<SongVersion>[]; cover_url?: string; deezer_id?: string; artist?: string };
}
export interface HolyricsTheme {
  id?: string | number; name?: string; base_color?: string;
  font?: { name?: string; size?: number; bold?: boolean; italic?: boolean; color?: string; line_spacing?: number; char_spacing?: number };
  align?: { horizontal?: string; vertical?: string; margin?: { top?: number; right?: number; bottom?: number; left?: number } };
  effect?: { outline_color?: string; outline_weight?: number; brightness_color?: string; brightness_weight?: number; shadow_color?: string; shadow_x_weight?: number; shadow_y_weight?: number; blur?: boolean };
  shape_fill?: { enabled?: boolean; color?: string; corner?: number };
  comment?: { color?: string; relative_size?: number; italic?: boolean; bold?: boolean };
  background?: { type?: string; id?: string | number; opacity?: number };
  settings?: { uppercase?: boolean };
}

export interface HolyricsExport { songs: HolyricsSong[]; themes: HolyricsTheme[] }

/** Aceita: o .json do script, a resposta da API ({status,data}) ou um array de músicas. */
export function parseHolyricsExport(input: unknown): HolyricsExport {
  const j = typeof input === 'string' ? JSON.parse(input) : input;
  const o = j as { data?: unknown; songs?: unknown; themes?: unknown };
  if (Array.isArray(j)) return { songs: j as HolyricsSong[], themes: [] };
  if (o && Array.isArray(o.songs)) return { songs: o.songs as HolyricsSong[], themes: Array.isArray(o.themes) ? (o.themes as HolyricsTheme[]) : [] };
  if (o && Array.isArray(o.data)) return { songs: o.data as HolyricsSong[], themes: [] };
  throw new Error('Arquivo do Holyrics não reconhecido. Use o .json gerado pelo script de exportação do IBM Studio.');
}

const KEYS = new Set('C C# Db D D# Eb E F F# Gb G G# Ab A A# Bb B'.split(' ').flatMap((k) => [k, `${k}m`]));
const TIME = new Set(['2/2', '2/4', '3/4', '4/4', '5/4', '6/4', '3/8', '6/8', '7/8', '9/8', '12/8']);
const clip = (s: unknown, n: number) => (s ?? '').toString().trim().slice(0, n);

/** "1,2,3,2,2" (base 1) → [0,1,2,1,1]. Ordem igual à natural vira [] (sem ordem). */
export function parseHolyricsOrder(order: string | undefined, n: number): number[] {
  if (!order) return [];
  const arr = String(order).split(',').map((x) => parseInt(x.trim(), 10) - 1).filter((i) => Number.isInteger(i) && i >= 0 && i < n);
  return arr.length === n && arr.every((v, i) => v === i) ? [] : arr;
}

export function songFromHolyrics(h: HolyricsSong): Song {
  const slides: LyricSlide[] = (h.slides ?? []).map((s, i) => ({ label: clip(s.slide_description, 40) || `Parte ${i + 1}`, text: (s.text ?? '').replace(/\r/g, '').trim() }));
  const remap = new Map<number, number>();
  slides.forEach((s, i) => { if (s.text) remap.set(i, remap.size); });
  const arrangement = parseHolyricsOrder(h.order, slides.length).filter((i) => remap.has(i)).map((i) => remap.get(i)!);
  const key = h.key && KEYS.has(h.key) ? h.key : 'C';
  const audio = h.streaming?.audio ?? {};
  const yt = audio.youtube ? (/^https?:/.test(audio.youtube) ? audio.youtube : `https://www.youtube.com/watch?v=${encodeURIComponent(audio.youtube)}`) : undefined;
  const sp = audio.spotify?.startsWith('spotify:track:') ? `https://open.spotify.com/track/${audio.spotify.split(':')[2]}` : audio.spotify && /^https:\/\/open\.spotify\.com\//.test(audio.spotify) ? audio.spotify : undefined;
  return {
    id: h.id != null ? `hly_${String(h.id).replace(/[^\w-]/g, '')}` : uid('song'),
    title: clip(h.title, 200) || 'Sem título',
    artist: clip(h.artist || h.author, 200),
    original_key: key,
    ibm_key: key,
    bpm: Number(h.bpm) > 0 ? Math.round(Number(h.bpm)) : 72,
    time_signature: h.time_sig && TIME.has(h.time_sig) ? h.time_sig : '4/4',
    lyrics_slides: slides.filter((s) => s.text),
    arrangement,
    chords_text: '',
    notes: clip([h.note, h.copyright && `© ${h.copyright}`].filter(Boolean).join(' · '), 150),
    folder: clip(h.groups?.[0]?.name, 60) || undefined,
    youtube_url: yt,
    spotify_url: sp,
    ...ibmExtras(h, key),
  };
}

/** Versões, capa e artista vindos do arquivo mesclado (validados: nada inválido chega ao banco). */
function ibmExtras(h: HolyricsSong, key: string): Partial<Song> {
  const x = h.ibm;
  if (!x) return {};
  const versions: SongVersion[] = (x.versions ?? []).filter((v) => v && typeof v === 'object').slice(0, 10).map((v, i) => newVersion({
    id: `${h.id != null ? `hly_${String(h.id).replace(/[^\w-]/g, '')}` : 'v'}-v${i + 1}`,
    name: clip(v.name, VERSION_NAME_MAX) || `Versão ${i + 1}`,
    tags: Array.isArray(v.tags) ? v.tags.filter((t) => typeof t === 'string').slice(0, 6) : [],
    notes: clip(v.notes, NOTES_MAX),
    key: v.key && KEYS.has(v.key) ? v.key : key,
    bpm: Number(v.bpm) > 0 ? Math.round(Number(v.bpm)) : 0,
    time_signature: v.time_signature && TIME.has(v.time_signature) ? v.time_signature : undefined,
    duration_sec: Number(v.duration_sec) > 0 ? Math.round(Number(v.duration_sec)) : 0,
    refs: v.refs && typeof v.refs === 'object' ? Object.fromEntries(Object.entries(v.refs).filter(([, u]) => typeof u === 'string' && /^https:\/\//.test(u))) : {},
    chords_text: typeof v.chords_text === 'string' ? v.chords_text.slice(0, 20000) : undefined,
    chords_key: v.chords_key && KEYS.has(v.chords_key) ? v.chords_key : undefined,
    source_hash: typeof v.source_hash === 'string' ? v.source_hash.slice(0, 80) : undefined,
  }));
  const cover = typeof x.cover_url === 'string' && /^https:\/\//.test(x.cover_url) ? x.cover_url : undefined;
  return {
    ...(versions.length ? { versions } : {}),
    ...(cover ? { cover_url: cover } : {}),
    ...(x.deezer_id ? { deezer_id: String(x.deezer_id).replace(/\D/g, '').slice(0, 20) || undefined } : {}),
    ...(x.artist && !h.artist ? { artist: clip(x.artist, 200) } : {}),
  };
}

/** Músicas do export (sem as arquivadas, a menos que peça), só as que têm letra. */
export function songsFromHolyrics(exp: HolyricsExport, opts: { includeArchived?: boolean } = {}): Song[] {
  return exp.songs.filter((h) => opts.includeArchived || !h.archived).map(songFromHolyrics).filter((s) => s.lyrics_slides.length).map((s) => (s.versions?.length ? syncLegacyFields(s) : s));
}

const W = 1920, H = 1080;
const hex = (c: unknown, fb: string) => { const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(String(c ?? '').trim()); return m ? `#${m[1].toLowerCase()}` : fb; };
const rgba = (c: unknown, fb: string) => {
  const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(String(c ?? '').trim());
  if (!m) return fb;
  const n = parseInt(m[1], 16), a = m[2] ? parseInt(m[2], 16) / 255 : 1;
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${+a.toFixed(2)})`;
};
const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const MEDIA_BG = ['my_video', 'my_image', 'video', 'image', 'image_file', 'video_file'];

/** id do fundo de mídia do tema (para achar o arquivo importado do .hbac). */
export function holyricsThemeBackgroundId(t: HolyricsTheme): string | undefined {
  return t.background && MEDIA_BG.includes(t.background.type ?? '') && t.background.id != null ? String(t.background.id) : undefined;
}

/** Tema do Holyrics → tema do IBM Studio. `mediaUrl(id)` devolve o fundo importado (ou undefined). */
export function themeFromHolyrics(t: HolyricsTheme, mediaUrl: (bgId: string) => string | undefined = () => undefined): ProjectionTheme {
  const f = t.font ?? {}, a = t.align ?? {}, ef = t.effect ?? {}, bg = t.background ?? {}, fill = t.shape_fill ?? {}, cm = t.comment ?? {};
  const mg = a.margin ?? {};
  const alignment = (({ top: 'top', bottom: 'bottom' } as Record<string, 'top' | 'bottom'>)[a.vertical ?? ''] ?? 'center') as ProjectionTheme['alignment'];
  const style: ThemeStyle = {
    uppercase: !!t.settings?.uppercase,
    weight: f.bold ? 700 : 400,
    italic: !!f.italic,
    text_align: (({ left: 'left', right: 'right' } as Record<string, 'left' | 'right'>)[a.horizontal ?? ''] ?? 'center'),
    line_height: +clamp(1 + num(f.line_spacing, 0.3), 1, 1.8).toFixed(2),
    letter_spacing: Math.round(num(f.char_spacing, 0) / 10),
    margin: {
      top: Math.round(num(mg.top, 3) / 100 * H), bottom: Math.round(num(mg.bottom, 3) / 100 * H),
      left: Math.round(num(mg.left, 3) / 100 * W), right: Math.round(num(mg.right, 3) / 100 * W),
    },
    google_font: f.name || undefined,
  };
  if (num(ef.outline_weight, 0) > 0) { style.outline_width = Math.round(clamp(num(ef.outline_weight, 0) / 100 * 12, 1, 12)); style.outline_color = hex(ef.outline_color, '#404040'); }
  if (num(ef.shadow_x_weight, 0) || num(ef.shadow_y_weight, 0)) {
    style.shadow = true; style.shadow_color = hex(ef.shadow_color, '#000000');
    style.shadow_offset = Math.round(Math.hypot(num(ef.shadow_x_weight, 0), num(ef.shadow_y_weight, 0)) / 100 * 20);
    style.shadow_blur = ef.blur ? 8 : 0;
  }
  if (num(ef.brightness_weight, 0) > 0) { style.glow_color = hex(ef.brightness_color, '#c0c0c0'); style.glow_size = Math.round(num(ef.brightness_weight, 0) / 100 * 30); }
  if (fill.enabled) { style.box = rgba(fill.color, 'rgba(0,0,0,.45)'); style.box_radius = Math.round(num(fill.corner, 0) / 100 * 40); style.box_padding = 24; }
  if (cm.color) { style.comment_color = hex(cm.color, '#a0a0a0'); style.comment_scale = +clamp(num(cm.relative_size, 100) / 100, 0.4, 1).toFixed(2); style.comment_italic = !!cm.italic; style.comment_bold = !!cm.bold; }
  const bgId = holyricsThemeBackgroundId(t);
  if (bgId && num(bg.opacity, 100) < 100) style.bg_dim = +clamp(1 - num(bg.opacity, 100) / 100, 0, 0.8).toFixed(2);
  return {
    id: t.id != null ? `hly_th_${String(t.id).replace(/[^\w-]/g, '')}` : uid('th'),
    name: clip(t.name, 60) || 'Tema do Holyrics',
    font_family: f.name ? `"${f.name.replace(/"/g, '')}", Inter, system-ui, sans-serif` : 'Inter, system-ui, sans-serif',
    font_size: Math.round(clamp(num(f.size, 10) / 100 * H, 24, 140)),
    text_color: hex(f.color, '#ffffff'),
    bg_color: bg.type === 'color' ? hex(bg.id, '#000000') : '#000000',
    bg_media_url: bgId ? mediaUrl(bgId) : undefined,
    alignment,
    layout_type: 'main',
    style,
  };
}
