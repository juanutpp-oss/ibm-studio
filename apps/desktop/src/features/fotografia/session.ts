import { create } from 'zustand';
import { DEFAULT_ADJUSTMENTS, uid, type PhotoAdjustments } from '@ibm/core';
import { loadBitmap, makeThumb } from './glRenderer';

export interface SessionPhoto {
  id: string;
  name: string;
  file: Blob;
  bitmap: ImageBitmap;
  thumb: string;
  width: number;
  height: number;
  adjustments: PhotoAdjustments;
  finalized: boolean;
}

interface PhotoSessionStore {
  photos: SessionPhoto[];
  currentId: string | null;
  selected: string[];
  clipboard: Partial<PhotoAdjustments> | null;
  rejected: string[];
  add(files: File[] | Blob[], names?: string[]): Promise<void>;
  setCurrent(id: string): void;
  toggleSelect(id: string, additive: boolean): void;
  selectAll(): void;
  update(id: string, patch: Partial<PhotoAdjustments>): void;
  applyTo(ids: string[], patch: Partial<PhotoAdjustments>): void;
  setFinalized(id: string, v: boolean): void;
  remove(id: string): void;
  copy(a: Partial<PhotoAdjustments>): void;
  clear(): void;
}

const RAW_EXT = /\.(cr2|cr3|nef|arw|dng|raf|orf|rw2)$/i;

export const usePhotoSession = create<PhotoSessionStore>((set, get) => ({
  photos: [],
  currentId: null,
  selected: [],
  clipboard: null,
  rejected: [],
  async add(files, names) {
    const added: SessionPhoto[] = [];
    const rejected: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const name = names?.[i] ?? (f as File).name ?? `foto-${i + 1}.jpg`;
      if (RAW_EXT.test(name)) { rejected.push(`${name} (RAW: requer o backend nativo — pendente)`); continue; }
      try {
        const bitmap = await loadBitmap(f);
        added.push({ id: uid('ph'), name, file: f, bitmap, thumb: await makeThumb(bitmap), width: bitmap.width, height: bitmap.height, adjustments: { ...DEFAULT_ADJUSTMENTS }, finalized: false });
      } catch { rejected.push(`${name} (formato não suportado)`); }
    }
    set((s) => ({ photos: [...s.photos, ...added], currentId: s.currentId ?? added[0]?.id ?? null, rejected }));
  },
  setCurrent: (id) => set({ currentId: id }),
  toggleSelect(id, additive) {
    set((s) => ({ selected: additive ? (s.selected.includes(id) ? s.selected.filter((x) => x !== id) : [...s.selected, id]) : [id], currentId: id }));
  },
  selectAll: () => set((s) => ({ selected: s.photos.map((p) => p.id) })),
  update(id, patch) {
    set((s) => ({ photos: s.photos.map((p) => (p.id === id ? { ...p, adjustments: { ...p.adjustments, ...patch }, finalized: false } : p)) }));
  },
  applyTo(ids, patch) {
    set((s) => ({ photos: s.photos.map((p) => (ids.includes(p.id) ? { ...p, adjustments: { ...p.adjustments, ...patch }, finalized: false } : p)) }));
  },
  setFinalized(id, v) { set((s) => ({ photos: s.photos.map((p) => (p.id === id ? { ...p, finalized: v } : p)) })); },
  remove(id) {
    const p = get().photos.find((x) => x.id === id);
    p?.bitmap.close();
    set((s) => {
      const photos = s.photos.filter((x) => x.id !== id);
      return { photos, currentId: s.currentId === id ? photos[0]?.id ?? null : s.currentId, selected: s.selected.filter((x) => x !== id) };
    });
  },
  copy: (a) => set({ clipboard: a }),
  clear() { get().photos.forEach((p) => p.bitmap.close()); set({ photos: [], currentId: null, selected: [], rejected: [] }); },
}));

/** Gera fotos sintéticas (palco com luzes) para testar o editor sem precisar de arquivos. */
export async function generateSamplePhotos(n = 4): Promise<{ blobs: Blob[]; names: string[] }> {
  const blobs: Blob[] = [];
  const names: string[] = [];
  const palettes = [['#1d4ed8', '#f59e0b'], ['#7c3aed', '#0ea5e9'], ['#dc2626', '#f97316'], ['#0f766e', '#eab308']];
  for (let i = 0; i < n; i++) {
    const c = document.createElement('canvas');
    c.width = 1800; c.height = 1200;
    const g = c.getContext('2d')!;
    g.fillStyle = '#07080c';
    g.fillRect(0, 0, c.width, c.height);
    const [a, b] = palettes[i % palettes.length];
    for (let k = 0; k < 6; k++) {
      const x = 150 + k * 300;
      const grad = g.createLinearGradient(x, 0, x, 1000);
      grad.addColorStop(0, k % 2 ? a : b);
      grad.addColorStop(1, 'transparent');
      g.globalAlpha = 0.45;
      g.fillStyle = grad;
      g.beginPath(); g.moveTo(x - 20, 0); g.lineTo(x + 20, 0); g.lineTo(x + 180, 1000); g.lineTo(x - 180, 1000); g.fill();
    }
    g.globalAlpha = 1;
    g.fillStyle = '#1b1c22';
    g.fillRect(0, 930, c.width, 270);
    g.fillStyle = '#000';
    for (let k = 0; k < 5; k++) {
      const x = 330 + k * 290, h = 360 + (k % 2) * 40;
      g.beginPath(); g.arc(x, 930 - h, 42, 0, Math.PI * 2); g.fill();
      g.fillRect(x - 60, 930 - h + 40, 120, h - 40);
    }
    // ruído (simula ISO alto)
    const img = g.getImageData(0, 0, c.width, c.height);
    for (let p = 0; p < img.data.length; p += 4) {
      const nz = (Math.random() - 0.5) * 26;
      img.data[p] += nz; img.data[p + 1] += nz; img.data[p + 2] += nz;
    }
    g.putImageData(img, 0, 0);
    blobs.push(await new Promise<Blob>((r) => c.toBlob((x) => r(x!), 'image/jpeg', 0.9)));
    names.push(`IMG_${String(2041 + i).padStart(4, '0')}.jpg`);
  }
  return { blobs, names };
}
