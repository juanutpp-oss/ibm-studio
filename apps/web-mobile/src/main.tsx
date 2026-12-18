import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './index.css';
import { MobileApp } from './MobileApp';
import { createSupabaseClient, initAuth, isRecoveryUrl } from '@ibm/data';

// Lido antes de criar o cliente: o supabase-js apaga o token do endereço ao iniciar.
const recovery = isRecoveryUrl();

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const opts = { url: url ?? '', anonKey: anonKey ?? '', botUrl: import.meta.env.VITE_BOT_URL as string | undefined };
// Sem URL/chave no build, o PWA roda em modo demonstração.
void initAuth(url && anonKey ? createSupabaseClient(opts) : null, opts, { recovery });

createRoot(document.getElementById('root')!).render(<StrictMode><MobileApp /></StrictMode>);
