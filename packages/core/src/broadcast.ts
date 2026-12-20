// Transmissão: cenas, fontes e layout (lógica pura, sem DOM). O desenho fica no app desktop.

export type BroadcastSourceKind = 'camera' | 'screen' | 'telao' | 'image' | 'text' | 'color';
export interface Rect { x: number; y: number; w: number; h: number } // frações 0..1 da tela

export interface BroadcastSource {
  id: string;
  kind: BroadcastSourceKind;
  name: string;
  rect: Rect;
  visible: boolean;
  /** camera: deviceId · image: dataURL · text: texto · color: cor */
  value?: string;
  /** telao: 'lower' (letra sobre a câmera) | 'full' (igual ao telão) */
  style?: 'lower' | 'full';
  color?: string;
  background?: string;
  fontScale?: number;
}
export interface BroadcastScene { id: string; name: string; sources: BroadcastSource[] }

export const LAYOUTS: { id: string; label: string; rect: Rect }[] = [
  { id: 'full', label: 'Tela cheia', rect: { x: 0, y: 0, w: 1, h: 1 } },
  { id: 'pip', label: 'Canto (PiP)', rect: { x: 0.68, y: 0.66, w: 0.3, h: 0.3 } },
  { id: 'left', label: 'Metade esq.', rect: { x: 0, y: 0, w: 0.5, h: 1 } },
  { id: 'right', label: 'Metade dir.', rect: { x: 0.5, y: 0, w: 0.5, h: 1 } },
  { id: 'lower', label: 'Terço inferior', rect: { x: 0, y: 0.68, w: 1, h: 0.32 } },
  { id: 'top', label: 'Faixa superior', rect: { x: 0, y: 0, w: 1, h: 0.12 } },
];

const sid = () => Math.random().toString(36).slice(2, 10);
export function newSource(kind: BroadcastSourceKind, extra: Partial<BroadcastSource> = {}): BroadcastSource {
  const base: Record<BroadcastSourceKind, Partial<BroadcastSource>> = {
    camera: { name: 'Câmera', rect: LAYOUTS[0].rect },
    screen: { name: 'Tela do computador', rect: LAYOUTS[0].rect },
    telao: { name: 'Letra do telão', rect: LAYOUTS[0].rect, style: 'lower' },
    image: { name: 'Imagem', rect: LAYOUTS[1].rect },
    text: { name: 'Letreiro', rect: LAYOUTS[5].rect, value: 'Culto ao vivo · Igreja Batista Memorial', color: '#ffffff', background: 'rgba(15,23,42,0.75)' },
    color: { name: 'Cor de fundo', rect: LAYOUTS[0].rect, value: '#0b1d3a' },
  };
  return { id: sid(), kind, visible: true, ...base[kind], ...extra } as BroadcastSource;
}

export function defaultScenes(): BroadcastScene[] {
  return [
    { id: sid(), name: 'Louvor', sources: [newSource('color'), newSource('camera'), newSource('telao', { style: 'lower' })] },
    { id: sid(), name: 'Pregação', sources: [newSource('color'), newSource('camera'), newSource('text', { value: 'Mensagem' })] },
    { id: sid(), name: 'Telão', sources: [newSource('telao', { style: 'full' })] },
    { id: sid(), name: 'Início / Intervalo', sources: [newSource('color'), newSource('text', { rect: { x: 0.1, y: 0.4, w: 0.8, h: 0.2 }, value: 'Já vamos começar', background: 'transparent', fontScale: 1.6 })] },
  ];
}

export function moveSource(sources: BroadcastSource[], id: string, delta: -1 | 1): BroadcastSource[] {
  const i = sources.findIndex((s) => s.id === id), j = i + delta;
  if (i < 0 || j < 0 || j >= sources.length) return sources;
  const out = [...sources];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

/** "object-fit: cover": recorte da origem (sw×sh) para preencher o destino (dw×dh). */
export function coverCrop(sw: number, sh: number, dw: number, dh: number) {
  const s = Math.max(dw / sw, dh / sh);
  const cw = dw / s, ch = dh / s;
  return { sx: (sw - cw) / 2, sy: (sh - ch) / 2, sw: cw, sh: ch };
}
/** "object-fit: contain": área do destino onde a origem cabe inteira. */
export function containFit(sw: number, sh: number, dw: number, dh: number) {
  const s = Math.min(dw / sw, dh / sh);
  const w = sw * s, h = sh * s;
  return { dx: (dw - w) / 2, dy: (dh - h) / 2, dw: w, dh: h };
}

/** Quebra o texto em linhas que caibam na largura (respeita \n). */
export function wrapLines(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const tryLine = line ? `${line} ${word}` : word;
      if (line && measure(tryLine) > maxWidth) { out.push(line); line = word; } else line = tryLine;
    }
    out.push(line);
  }
  return out;
}

/** Cores de um gradiente CSS (para desenhar o fundo do telão no canvas). */
export function gradientStops(css: string): string[] {
  return css.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi) ?? [];
}

/** Autenticação do obs-websocket v5: base64(sha256(base64(sha256(senha + salt)) + challenge)). */
export async function obsAuth(password: string, salt: string, challenge: string): Promise<string> {
  const enc = new TextEncoder();
  const b64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const secret = b64(await crypto.subtle.digest('SHA-256', enc.encode(password + salt)));
  return b64(await crypto.subtle.digest('SHA-256', enc.encode(secret + challenge)));
}
