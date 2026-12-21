import { create } from 'zustand';
import type { ProjectionTheme } from '@ibm/core';
import { createBus } from '../../lib/bus';

export type BgKind = 'color' | 'gradient' | 'image' | 'video';
export interface BackgroundLayer { kind: BgKind; value: string; name: string } // value: cor, css gradient ou URL
export interface MediaLayer { kind: 'image' | 'video'; url: string; name: string; withAudio?: boolean; /** página de PDF (sai quando um texto vai ao ar) */ deck?: boolean }
export interface TextLayer { text: string; label?: string; reference?: string; footer?: string; kind: 'lyric' | 'bible' | 'notice' }

export interface ProjectionState {
  background: BackgroundLayer | null;
  media: MediaLayer | null;
  text: TextLayer | null;
  nextText: string | null;
  logo: boolean;
  alert: string | null;
  countdownTo: number | null; // epoch ms
  blackout: boolean;
  /** Telão parado na última imagem (o palco continua acompanhando). */
  frozen?: boolean;
  /** Tira só o texto do telão, mantendo fundo e mídia. */
  hideText?: boolean;
  stageTimer: { label: string; endsAt: number | null } | null;
  stageMessage: string | null;
  /** Tema aplicado ao texto no telão (vai junto para as janelas de saída). */
  theme: ProjectionTheme | null;
  rev: number;
}

export const BUILTIN_BACKGROUNDS: BackgroundLayer[] = [
  { kind: 'gradient', name: 'Azul IBM', value: 'radial-gradient(ellipse at 30% 20%, #1e3a8a 0%, #0b1d3a 45%, #050b17 100%)' },
  { kind: 'gradient', name: 'Aurora', value: 'linear-gradient(135deg, #0f172a 0%, #312e81 40%, #0e7490 100%)' },
  { kind: 'gradient', name: 'Âmbar', value: 'radial-gradient(circle at 50% 120%, #b45309 0%, #451a03 50%, #0c0a09 100%)' },
  { kind: 'gradient', name: 'Adoração', value: 'linear-gradient(160deg, #1e1b4b 0%, #4c1d95 50%, #0f172a 100%)' },
  { kind: 'color', name: 'Preto', value: '#000000' },
  { kind: 'color', name: 'Grafite', value: '#111827' },
];

const initial: ProjectionState = {
  background: BUILTIN_BACKGROUNDS[0], media: null, text: null, nextText: null, logo: false, alert: null,
  countdownTo: null, blackout: false, stageTimer: null, stageMessage: null, theme: null, rev: 0,
};

export const projectionBus = createBus<ProjectionState>('ibm-projection');
const STORAGE_KEY = 'ibm-projection-live';

function load(): ProjectionState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as ProjectionState & { savedAt?: number };
      // Recupera o telão se o app reabrir no meio do culto; se passou muito tempo, não traz de volta
      // alerta, texto e recados (senão o alerta de um culto aparece no seguinte).
      if (!saved.savedAt || Date.now() - saved.savedAt > 3 * 3600_000) {
        return { ...initial, ...saved, text: null, nextText: null, alert: null, stageMessage: null, media: null, blackout: false, countdownTo: null, stageTimer: null };
      }
      return { ...initial, ...saved };
    }
  } catch { /* noop */ }
  return initial;
}

interface Store extends ProjectionState {
  update(p: Partial<ProjectionState>): void;
  replace(s: ProjectionState): void;
}

export const useProjection = create<Store>((set, get) => ({
  ...load(),
  update(p) {
    set({ ...p, rev: get().rev + 1 });
    const { update: _u, replace: _r, ...state } = get();
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, savedAt: Date.now() })); } catch { /* noop */ }
    void projectionBus.publish(state);
  },
  replace(s) { set(s); },
}));

/** Pede o estado atual (usado pelas janelas de saída ao abrir). */
export const helloBus = createBus<{ hello: true }>('ibm-projection-hello');
