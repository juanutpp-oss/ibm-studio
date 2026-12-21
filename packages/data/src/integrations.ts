// Integrações: configuração compartilhada (app_config), Google Drive (pasta de cifras) e bot do Telegram.
import { create } from 'zustand';
import type { ID } from '@ibm/core';
import { cloudDb } from './auth';
import { studioStore } from './react';
import { currentUser } from './selectors';

/* ---------------------------------------------------------------- configuração compartilhada */
export type ConfigKey = 'drive_folder_url' | 'google_api_key' | 'telegram_bot_username' | 'telegram_group_chat_id' | 'telegram_group_title';
interface ConfigState { values: Partial<Record<ConfigKey, string>>; loaded: boolean; error: string | null }
export const useAppConfig = create<ConfigState>(() => ({ values: {}, loaded: false, error: null }));

const DEMO_CFG = 'ibm-app-config';
let cfgStop: (() => void) | null = null;

/** Carrega a configuração (nuvem: tabela app_config do SQL 0011; demonstração: este aparelho). */
export async function loadAppConfig(): Promise<void> {
  cfgStop?.(); cfgStop = null;
  const db = cloudDb();
  if (!db) {
    let v: ConfigState['values'] = {};
    try { v = JSON.parse(localStorage.getItem(DEMO_CFG) ?? '{}'); } catch { /* recomeça */ }
    const legacy = localStorage.getItem('ibm.cifras.drive'); // link salvo nas versões antigas
    if (!v.drive_folder_url && legacy) v.drive_folder_url = legacy;
    useAppConfig.setState({ values: v, loaded: true, error: null });
    return;
  }
  const { data, error } = await db.from('app_config').select('key,value');
  if (error) {
    // Sem o SQL 0011: usa o link antigo deste aparelho para o Drive continuar funcionando.
    const legacy = localStorage.getItem('ibm.cifras.drive');
    useAppConfig.setState({ values: legacy ? { drive_folder_url: legacy } : {}, loaded: true, error: /app_config/.test(error.message) ? 'Rode o SQL 0011 no Supabase para salvar estas configurações na nuvem.' : error.message });
    return;
  }
  useAppConfig.setState({ values: Object.fromEntries((data ?? []).map((r) => [r.key, r.value])), loaded: true, error: null });
  const ch = db.channel(`ibm-config-${Math.random().toString(36).slice(2, 8)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'app_config' }, (p) => {
      const row = (p.eventType === 'DELETE' ? p.old : p.new) as { key: ConfigKey; value?: string };
      useAppConfig.setState((s) => ({ values: { ...s.values, [row.key]: p.eventType === 'DELETE' ? undefined : row.value } }));
    })
    .subscribe();
  cfgStop = () => { void db.removeChannel(ch); };
}

export async function setAppConfig(key: ConfigKey, value: string): Promise<void> {
  const db = cloudDb();
  useAppConfig.setState((s) => ({ values: { ...s.values, [key]: value } }));
  if (!db) { localStorage.setItem(DEMO_CFG, JSON.stringify(useAppConfig.getState().values)); return; }
  const { error } = await db.from('app_config').upsert({ key, value, updated_at: new Date().toISOString() });
  if (error) throw new Error(/app_config/.test(error.message) ? 'Rode o SQL 0011 no Supabase.' : error.message);
}

/* ---------------------------------------------------------------- Google Drive */
export interface DriveFile { id: string; name: string; mimeType: string; size?: string; modifiedTime?: string; thumbnailLink?: string }
export const DRIVE_FOLDER = 'application/vnd.google-apps.folder';

/** Pega o id da pasta de um link do Google Drive ("…/folders/<id>?usp=sharing"). */
export function driveFolderId(url: string): string | null {
  const m = /\/folders\/([A-Za-z0-9_-]{10,})/.exec(url) ?? /[?&]id=([A-Za-z0-9_-]{10,})/.exec(url);
  return m ? m[1] : null;
}

/** Lista uma pasta pública ("qualquer pessoa com o link") pela Drive API v3 com chave de API. */
export async function listDriveFolder(folderId: string, apiKey: string, fetchFn: typeof fetch = fetch): Promise<DriveFile[]> {
  const out: DriveFile[] = [];
  let pageToken = '';
  for (let page = 0; page < 10; page++) {
    const q = new URLSearchParams({
      q: `'${folderId}' in parents and trashed = false`,
      fields: 'nextPageToken,files(id,name,mimeType,size,modifiedTime,thumbnailLink)',
      orderBy: 'folder,name', pageSize: '200', key: apiKey,
      supportsAllDrives: 'true', includeItemsFromAllDrives: 'true',
      ...(pageToken ? { pageToken } : {}),
    });
    const r = await fetchFn(`https://www.googleapis.com/drive/v3/files?${q}`);
    const j = await r.json().catch(() => ({})) as { files?: DriveFile[]; nextPageToken?: string; error?: { message?: string; status?: string } };
    if (!r.ok) {
      const msg = j.error?.message ?? `erro ${r.status}`;
      if (r.status === 400 && /API key/i.test(msg)) throw new Error('A chave do Google é inválida. Confira em Ajustes › Drive de Cifras.');
      if (r.status === 403) throw new Error(`O Google recusou (${msg}). Confira se a "Google Drive API" está ativada para esta chave e se a chave permite este app.`);
      if (r.status === 404) throw new Error('Pasta não encontrada. Ela precisa estar compartilhada como "qualquer pessoa com o link".');
      throw new Error(msg);
    }
    out.push(...(j.files ?? []));
    if (!j.nextPageToken) break;
    pageToken = j.nextPageToken;
  }
  return out;
}

/** Endereço para ver o arquivo DENTRO do app (visualização do próprio Google, sem sair da tela). */
export function drivePreviewUrl(f: Pick<DriveFile, 'id' | 'mimeType'>): string {
  if (f.mimeType === 'application/vnd.google-apps.document') return `https://docs.google.com/document/d/${f.id}/preview`;
  if (f.mimeType === 'application/vnd.google-apps.spreadsheet') return `https://docs.google.com/spreadsheets/d/${f.id}/preview`;
  if (f.mimeType === 'application/vnd.google-apps.presentation') return `https://docs.google.com/presentation/d/${f.id}/preview`;
  return `https://drive.google.com/file/d/${f.id}/preview`;
}
export const driveOpenUrl = (f: Pick<DriveFile, 'id'>) => `https://drive.google.com/file/d/${f.id}/view`;

/** Baixa o arquivo (PDF) para projetar. Documentos do Google viram PDF. */
export async function downloadDriveFile(f: Pick<DriveFile, 'id' | 'mimeType'>, apiKey: string): Promise<Blob> {
  const url = f.mimeType.startsWith('application/vnd.google-apps.')
    ? `https://www.googleapis.com/drive/v3/files/${f.id}/export?mimeType=application/pdf&key=${encodeURIComponent(apiKey)}`
    : `https://www.googleapis.com/drive/v3/files/${f.id}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(apiKey)}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Não consegui baixar do Drive (erro ${r.status}).`);
  return r.blob();
}

/* ---------------------------------------------------------------- Telegram */
function randomToken(): string {
  const b = new Uint8Array(18);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Gera o link de uso único "t.me/<bot>?start=<código>" para ligar a conta do app ao Telegram. */
export async function telegramConnectLink(): Promise<string> {
  const db = cloudDb();
  const bot = useAppConfig.getState().values.telegram_bot_username;
  if (!bot) throw new Error('O bot do Telegram ainda não foi ativado (Ajustes › Telegram).');
  if (!db) throw new Error('No modo demonstração não dá para ligar o Telegram.');
  const me = currentUser(studioStore.getState());
  const token = randomToken();
  const { error } = await db.from('telegram_link_tokens').insert({ token, user_id: me.id });
  if (error) throw new Error(/telegram_link_tokens/.test(error.message) ? 'Rode o SQL 0011 no Supabase.' : error.message);
  return `https://t.me/${bot.replace(/^@/, '')}?start=${token}`;
}

export async function telegramUnlink(): Promise<void> {
  const db = cloudDb();
  if (!db) return;
  const { error } = await db.rpc('telegram_unlink');
  if (error) throw new Error(error.message);
  const me = currentUser(studioStore.getState());
  studioStore.setState((s) => ({ users: s.users.map((u) => (u.id === me.id ? { ...u, telegram_id: null, telegram_username: null } : u)) }));
}

async function callBot(body: Record<string, unknown>): Promise<{ ok: boolean; message: string; bot?: string }> {
  const db = cloudDb();
  if (!db) return { ok: false, message: 'No modo demonstração o Telegram não é usado.' };
  const { data, error } = await db.functions.invoke('telegram', { body });
  if (error) {
    // Edge Function ainda não publicada, ou respondeu com erro (a mensagem vem no corpo).
    const ctx = (error as { context?: Response }).context;
    const detail = ctx && typeof ctx.json === 'function' ? await ctx.json().catch(() => null) as { message?: string } | null : null;
    return { ok: false, message: detail?.message ?? 'Não consegui falar com o bot. Confira se a Edge Function "telegram" foi publicada (docs/TELEGRAM.md).' };
  }
  return data as { ok: boolean; message: string; bot?: string };
}

export const sendTelegramPoll = (eventId: ID) => callBot({ action: 'send_poll', event_id: eventId });
export async function setupTelegramBot() {
  const r = await callBot({ action: 'setup' });
  if (r.ok && r.bot) useAppConfig.setState((s) => ({ values: { ...s.values, telegram_bot_username: r.bot } }));
  return r;
}
