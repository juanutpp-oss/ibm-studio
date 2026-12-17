import { useEffect } from 'react';
import { useStudio } from '@ibm/data';
import { Stage } from './Stage';
import { helloBus, projectionBus, useProjection } from './state';

/** Janela de saída (Telão / Retorno de Palco / Lower Third para OBS via Browser Source/captura de janela). */
export function OutputWindow({ kind }: { kind: 'main' | 'stage' | 'lower' }) {
  const state = useProjection();
  const theme = useStudio((s) => s.themes.find((t) => t.layout_type === kind));
  useEffect(() => {
    document.documentElement.style.background = kind === 'lower' ? 'transparent' : '#000';
    document.body.style.background = kind === 'lower' ? 'transparent' : '#000';
    document.title = kind === 'main' ? 'Telão' : kind === 'stage' ? 'Retorno de Palco' : 'Lower Third';
    const off = projectionBus.subscribe((s) => useProjection.getState().replace(s));
    void helloBus.publish({ hello: true });
    const onStorage = (e: StorageEvent) => { if (e.key === 'ibm-projection-live' && e.newValue) useProjection.getState().replace(JSON.parse(e.newValue)); };
    window.addEventListener('storage', onStorage);
    const fs = (e: KeyboardEvent) => { if (e.key === 'f' || e.key === 'F11') void document.documentElement.requestFullscreen?.(); };
    window.addEventListener('keydown', fs);
    return () => { off(); window.removeEventListener('storage', onStorage); window.removeEventListener('keydown', fs); };
  }, [kind]);
  return <Stage kind={kind} state={state} theme={theme} className="h-screen w-screen" />;
}
