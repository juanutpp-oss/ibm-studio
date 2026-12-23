import { Component, StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { configureCifraPdf } from '@ibm/data';
import { loadPdfjs } from './pdf';
configureCifraPdf(loadPdfjs);
import '@fontsource-variable/inter';
import './index.css';
import { MobileApp } from './MobileApp';
import { createSupabaseClient, initAuth, isRecoveryUrl, authErrorFromUrl } from '@ibm/data';

// Lido antes de criar o cliente: o supabase-js apaga o token do endereço ao iniciar.
const recovery = isRecoveryUrl();
const urlError = authErrorFromUrl();

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const opts = { url: url ?? '', anonKey: anonKey ?? '' };
// Sem URL/chave no build, o PWA roda em modo demonstração.
void initAuth(url && anonKey ? createSupabaseClient(opts) : null, opts, { recovery, urlError });

/** Se alguma tela quebrar, mostra um aviso com botão de recarregar em vez de tela branca. */
class Boundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: Error) { return { error: e.message || String(e) }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, textAlign: 'center', fontFamily: 'Inter Variable, system-ui, sans-serif' }}>
        <div style={{ fontSize: 18, fontWeight: 700 }}>Algo deu errado nesta tela</div>
        <div style={{ fontSize: 14, opacity: 0.75, maxWidth: 320 }}>Seus dados estão salvos. Toque em “Recarregar” para voltar.</div>
        <button onClick={() => location.reload()} style={{ padding: '12px 24px', borderRadius: 12, border: 0, background: '#2563eb', color: '#fff', fontSize: 16, fontWeight: 600 }}>Recarregar</button>
        <code style={{ fontSize: 11, opacity: 0.5, maxWidth: 320, wordBreak: 'break-word' }}>{this.state.error}</code>
      </div>
    );
  }
}

createRoot(document.getElementById('root')!).render(<StrictMode><Boundary><MobileApp /></Boundary></StrictMode>);
