import { createSupabaseClient, initAuth, isRecoveryUrl, authErrorFromUrl, studioStore, type SupabaseRemoteOptions } from '@ibm/data';

/** Configuração da nuvem: só as variáveis VITE_* do build (a nuvem da igreja já vem embutida; não dá para trocar pelo app). */
export function cloudOptions(): SupabaseRemoteOptions | null {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return { url, anonKey, botUrl: import.meta.env.VITE_BOT_URL, siteUrl: import.meta.env.VITE_SITE_URL };
}

/** Liga o login real (Supabase Auth). Sem configuração, segue em modo demonstração. */
export async function setupCloud(): Promise<boolean> {
  const opts = cloudOptions();
  const recovery = isRecoveryUrl();
  const urlError = authErrorFromUrl();
  await initAuth(opts ? createSupabaseClient(opts) : null, opts ?? { url: '', anonKey: '' }, { recovery, urlError });
  if (opts) window.addEventListener('online', () => void studioStore.getState().flushOutbox());
  return !!opts;
}
