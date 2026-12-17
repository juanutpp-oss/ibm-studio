import { useStore } from 'zustand';
import { createStudioStore, type StudioState } from './store';

export const studioStore = createStudioStore();

export function useStudio<T>(selector: (s: StudioState) => T): T {
  return useStore(studioStore, selector);
}

/** Sincroniza o estado entre janelas/abas do mesmo app (ex.: telão aberto em outra janela). */
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === 'ibm-studio-data') void studioStore.persist.rehydrate();
  });
}
export { useShallow } from 'zustand/react/shallow';
