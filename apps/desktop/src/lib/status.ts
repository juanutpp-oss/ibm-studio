import { create } from 'zustand';

export interface HardwareStatus {
  axios: 'connected' | 'disconnected' | 'unknown';
  axiosLatency: number | null;
  dmxFps: number;
  dmxSending: boolean;
  outputsOpen: Record<string, boolean>;
  set(p: Partial<Omit<HardwareStatus, 'set'>>): void;
}

export const useHardware = create<HardwareStatus>((set) => ({
  axios: 'unknown',
  axiosLatency: null,
  dmxFps: 0,
  dmxSending: false,
  outputsOpen: {},
  set: (p) => set(p),
}));
