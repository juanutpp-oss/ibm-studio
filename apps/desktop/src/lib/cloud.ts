import { createSupabaseClient, initAuth, isRecoveryUrl, authErrorFromUrl, studioStore, type SupabaseRemoteOptions } from '@ibm/data';

/** Configuração da nuvem: painel de Configurações (este computador) ou variáveis VITE_* do build. */
export function cloudOptions(): SupabaseRemoteOptions | null {
  const cfg = studioStore.getState().settings.cloud;
  const url = cfg.supabase_url || import.meta.env.VITE_SUPABASE_URL;
  const anonKey = cfg.supabase_anon_key || import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  return { url, anonKey, botUrl: cfg.bot_url || import.meta.env.VITE_BOT_URL, siteUrl: import.meta.env.VITE_SITE_URL };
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
