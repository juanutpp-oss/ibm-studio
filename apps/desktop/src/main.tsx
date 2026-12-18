import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource-variable/montserrat';
import '@fontsource-variable/oswald';
import '@fontsource-variable/playfair-display';
import '@fontsource/bebas-neue';
import './index.css';
import { App } from './App';
import { OutputWindow } from './features/projecao/OutputWindow';
import { setupCloud } from './lib/cloud';
import { openExternal } from './lib/platform';
import { setExternalOpener } from '@ibm/ui';

setExternalOpener(openExternal);

const outputMatch = /^#\/output\/(main|stage|lower)/.exec(location.hash);

if (!outputMatch) void setupCloud();

createRoot(document.getElementById('root')!).render(
  <StrictMode>{outputMatch ? <OutputWindow kind={outputMatch[1] as 'main' | 'stage' | 'lower'} /> : <App />}</StrictMode>,
);
