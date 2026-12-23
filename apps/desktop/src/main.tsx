import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/montserrat';
import '@fontsource-variable/oswald';
import '@fontsource-variable/playfair-display';
import '@fontsource/bebas-neue';
import './index.css';
import { App } from './App';
import { configureCifraPdf } from '@ibm/data';
import { loadPdfjs } from './features/projecao/pdfDecks';
configureCifraPdf(loadPdfjs);
import { OutputWindow } from './features/projecao/OutputWindow';
import { setupCloud } from './lib/cloud';
import { openExternal } from './lib/platform';
import { setExternalOpener } from '@ibm/ui';

setExternalOpener(openExternal);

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
