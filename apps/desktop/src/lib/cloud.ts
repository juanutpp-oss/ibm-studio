import { createSupabaseClient, createSupabaseRemote, studioStore } from '@ibm/data';

/** Conecta à nuvem (Supabase) se houver configuração; caso contrário, segue em modo local/demonstração. */
export async function setupCloud(): Promise<boolean> {
  const cfg = studioStore.getState().settings.cloud;
  const url = cfg.supabase_url || import.meta.env.VITE_SUPABASE_URL;
  const anonKey = cfg.supabase_anon_key || import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return false;
  const client = createSupabaseClient({ url, anonKey });
  await studioStore.getState().attachRemote(createSupabaseRemote(client, { url, anonKey, botUrl: cfg.bot_url || import.meta.env.VITE_BOT_URL }));
  window.addEventListener('online', () => void studioStore.getState().flushOutbox());
  return true;
}
