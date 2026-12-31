import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/montserrat';
import '@fontsource-variable/oswald';
import '@fontsource-variable/playfair-display';
import '@fontsource/bebas-neue';
import './index.css';
import { App } from './App';
import { configureCifraPdf, setYoutubeDownloader } from '@ibm/data';
import { loadPdfjs } from './features/projecao/pdfDecks';
configureCifraPdf(loadPdfjs);
import { OutputWindow } from './features/projecao/OutputWindow';
import { setupCloud } from './lib/cloud';
import { isTauri, openExternal, ytAudio } from './lib/platform';
if (isTauri()) setYoutubeDownloader(ytAudio);
import { setExternalOpener, setRoteiroMediaPicker } from '@ibm/ui';
import { mediaRef, saveMedia } from './features/projecao/mediaLibrary';

setExternalOpener(openExternal);
// Imagem/vídeo posto num bloco do roteiro: guarda na biblioteca deste computador e aponta para ela.
setRoteiroMediaPicker(() => new Promise((resolve) => {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'image/*,video/*';
  input.onchange = async () => {
    const f = input.files?.[0];
    const kind = f?.type.startsWith('video') ? 'video' : f?.type.startsWith('image') ? 'image' : null;
    if (!f || !kind) return resolve(null);
    const m = { id: `up_${f.name.replace(/[^\w.-]+/g, '_')}_${f.size}`, name: f.name.replace(/\.[^.]+$/, ''), kind, mime: f.type, blob: f, group: 'midia' as const, size: f.size, source: 'upload', createdAt: Date.now() } as const;
    try { await saveMedia({ ...m }); resolve({ title: m.name, url: mediaRef(m) }); } catch { resolve(null); }
  };
  input.click();
}));

const outputMatch = /^#\/output\/(main|stage|lower)/.exec(location.hash);

if (!outputMatch) void setupCloud();

/** Se alguma tela quebrar, mostra o motivo (diagnóstico do index.html) em vez de ficar vazio. */
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: Error) { (window as unknown as { __ibmBootFail?: (m: string) => void }).__ibmBootFail?.(e.stack || e.message); }
  render() { return this.state.failed ? null : this.props.children; }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><Boundary>{outputMatch ? <OutputWindow kind={outputMatch[1] as 'main' | 'stage' | 'lower'} /> : <App />}</Boundary></StrictMode>,
);
