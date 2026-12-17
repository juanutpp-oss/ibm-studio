import type { ChurchEvent, PhotoAdjustments } from './types';
import { parseLocal, pad2 } from './util';

export const DEFAULT_ADJUSTMENTS: PhotoAdjustments = {
  exposure: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0,
  temperature: 0, tint: 0, vibrance: 0, saturation: 0, sharpness: 0, noise_reduction: 0,
  rotation: 0, crop_aspect: 'original', crop_zoom: 1, watermark: false,
};

export interface AdjustmentSpec {
  key: keyof PhotoAdjustments;
  label: string;
  min: number;
  max: number;
  step: number;
  group: 'Luz' | 'Cor' | 'Detalhe' | 'Geometria';
}

export const ADJUSTMENT_SPECS: AdjustmentSpec[] = [
  { key: 'exposure', label: 'Exposição', min: -3, max: 3, step: 0.05, group: 'Luz' },
  { key: 'contrast', label: 'Contraste', min: -100, max: 100, step: 1, group: 'Luz' },
  { key: 'highlights', label: 'Realces', min: -100, max: 100, step: 1, group: 'Luz' },
  { key: 'shadows', label: 'Sombras', min: -100, max: 100, step: 1, group: 'Luz' },
  { key: 'whites', label: 'Brancos', min: -100, max: 100, step: 1, group: 'Luz' },
  { key: 'blacks', label: 'Pretos', min: -100, max: 100, step: 1, group: 'Luz' },
  { key: 'temperature', label: 'Temperatura', min: -100, max: 100, step: 1, group: 'Cor' },
  { key: 'tint', label: 'Matiz', min: -100, max: 100, step: 1, group: 'Cor' },
  { key: 'vibrance', label: 'Vibração', min: -100, max: 100, step: 1, group: 'Cor' },
  { key: 'saturation', label: 'Saturação', min: -100, max: 100, step: 1, group: 'Cor' },
  { key: 'sharpness', label: 'Nitidez', min: 0, max: 100, step: 1, group: 'Detalhe' },
  { key: 'noise_reduction', label: 'Redução de Ruído', min: 0, max: 100, step: 1, group: 'Detalhe' },
  { key: 'rotation', label: 'Endireitar (°)', min: -45, max: 45, step: 0.1, group: 'Geometria' },
  { key: 'crop_zoom', label: 'Zoom do Recorte', min: 1, max: 3, step: 0.01, group: 'Geometria' },
];

export function withDefaults(a?: Partial<PhotoAdjustments>): PhotoAdjustments {
  return { ...DEFAULT_ADJUSTMENTS, ...(a ?? {}) };
}

export function isAdjusted(a: PhotoAdjustments): boolean {
  return (Object.keys(DEFAULT_ADJUSTMENTS) as (keyof PhotoAdjustments)[]).some((k) => a[k] !== DEFAULT_ADJUSTMENTS[k]);
}

/** Campos copiáveis em lote (exclui geometria, que é específica de cada foto). */
export function copyableAdjustments(a: PhotoAdjustments, includeGeometry = false): Partial<PhotoAdjustments> {
  const { rotation, crop_aspect, crop_zoom, ...rest } = a;
  return includeGeometry ? { ...rest, rotation, crop_aspect, crop_zoom } : rest;
}

export interface PhotoLike {
  finalized: boolean;
}

/**
 * Regra de UX crítica: "SALVAR NA NUVEM" só é liberado quando TODAS as fotos
 * da sessão estiverem finalizadas/salvas (e houver ao menos uma).
 */
export function canSaveToCloud(photos: PhotoLike[]): boolean {
  return photos.length > 0 && photos.every((p) => p.finalized);
}

export function sanitizeFolderName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120);
}

/** Sugestão padrão: "Culto Domingo (20-12-2026)" */
export function suggestFolderName(event?: Pick<ChurchEvent, 'title' | 'date_time'>): string {
  if (!event) {
    const d = new Date();
    return `Fotos (${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()})`;
  }
  const d = parseLocal(event.date_time);
  const title = event.title.replace(/\s*\(\d{2}[/-]\d{2}([/-]\d{4})?\)\s*$/, '');
  return sanitizeFolderName(`${title} (${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()})`);
}

export const CROP_RATIOS: Record<PhotoAdjustments['crop_aspect'], number | null> = {
  free: null, original: null, '1:1': 1, '4:5': 4 / 5, '16:9': 16 / 9, '3:2': 3 / 2,
};

/** Calcula o retângulo de saída (em pixels da imagem original) para o recorte. */
export function computeCropRect(w: number, h: number, a: PhotoAdjustments): { sx: number; sy: number; sw: number; sh: number } {
  const ratio = CROP_RATIOS[a.crop_aspect] ?? w / h;
  let sw = w, sh = w / ratio;
  if (sh > h) { sh = h; sw = h * ratio; }
  sw /= a.crop_zoom; sh /= a.crop_zoom;
  return { sx: (w - sw) / 2, sy: (h - sh) / 2, sw, sh };
}
