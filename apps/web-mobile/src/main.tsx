import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './index.css';
import { MobileApp } from './MobileApp';
import { createSupabaseClient, createSupabaseRemote, studioStore } from '@ibm/data';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
if (url && anonKey) {
  const client = createSupabaseClient({ url, anonKey });
  void studioStore.getState().attachRemote(createSupabaseRemote(client, { url, anonKey, botUrl: import.meta.env.VITE_BOT_URL }));
}

createRoot(document.getElementById('root')!).render(<StrictMode><MobileApp /></StrictMode>);
