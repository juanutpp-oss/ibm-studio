import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Remote, RemoteChange, TableName } from './remote';

const SYNC_TABLES: TableName[] = [
  'ministries', 'roles_positions', 'users', 'events', 'event_availabilities', 'event_schedules', 'service_items', 'songs',
  'projection_themes', 'photo_presets', 'dmx_fixtures', 'dmx_scenes', 'audio_console_profiles', 'notifications',
];

export interface SupabaseRemoteOptions {
  url: string;
  anonKey: string;
  /** Endereço público do app (links de confirmação/nova senha). Necessário no app instalado, que não tem endereço web. */
  siteUrl?: string;
}

const missingCols = new Set<string>();
/** Colunas obrigatórias (not null): um valor nulo vindo de dado antigo ou importado vira o padrão do banco. */
const NOT_NULL_DEFAULTS: Record<string, Record<string, unknown>> = {
  songs: { title: 'Sem título', artist: '', original_key: 'C', ibm_key: 'C', bpm: 72, time_signature: '4/4', lyrics_slides: [], chords_text: '', notes: '', versions: [] },
};
function fillDefaults(table: string, row: Record<string, unknown>): Record<string, unknown> {
  const d = NOT_NULL_DEFAULTS[table];
  if (!d) return row;
  let out = row;
  for (const [k, v] of Object.entries(d)) if (k in row && row[k] == null) { if (out === row) out = { ...row }; out[k] = v; }
  return out;
}

function stripMissing(table: string, row0: Record<string, unknown>): Record<string, unknown> {
  const row = fillDefaults(table, row0);
  if (!missingCols.size) return row;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) if (!missingCols.has(`${table}.${k}`)) out[k] = v;
  return out;
}

const PAGE = 1000;

type PgResult = { data: unknown; error: { code?: string; message?: string } | null; status: number };
/** Erro passageiro (servidor ocupado, fila de conexões cheia, rede caiu): vale tentar de novo. */
export function isTransient(r: { error: { code?: string } | null; status: number }): boolean {
  return !!r.error && (r.status === 0 || r.status >= 500 || r.status === 429 || r.error.code === 'PGRST003');
}
/** Até 3 tentativas, esperando 1–2 s, 2–4 s (com sorteio, para não voltarem todos juntos). */
export async function withRetry(run: () => PromiseLike<PgResult>, tries = 3): Promise<Record<string, unknown>[] | null> {
  for (let i = 0; ; i++) {
    let r: PgResult;
    try { r = await run(); } catch { r = { data: null, error: { code: 'network' }, status: 0 }; }
    if (!r.error && Array.isArray(r.data)) return r.data as Record<string, unknown>[];
    if (i >= tries - 1 || !isTransient(r)) return null;
    await new Promise((res) => setTimeout(res, 1000 * 2 ** i * (1 + Math.random())));
  }
}
export async function eachLimited<T>(items: T[], limit: number, fn: (x: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]);
  }));
}

export function createSupabaseClient(opts: SupabaseRemoteOptions): SupabaseClient {
  return createClient(opts.url, opts.anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
}

/** Erros de dado de uma linha (valor inválido, regra da tabela, texto grande demais...): vale tentar as outras. */
function isRowError(e: { code?: string }): boolean {
  const c = String(e.code ?? '');
  return /^(22|23)/.test(c) || c === '54000' || c === 'PGRST102';
}

/** Algumas linhas recusadas num envio em lote; as demais foram salvas. */
export class BulkUpsertError extends Error {
  code = 'BULK';
  constructor(public table: string, public failed: { row: Record<string, unknown>; error: { message?: string; code?: string } }[]) {
    super(`${failed.length} item(ns) recusado(s) em ${table}: ` + failed.slice(0, 5).map((f) => `“${String(f.row.title ?? f.row.name ?? f.row.id)}” (${f.error.message ?? f.error.code})`).join('; ') + (failed.length > 5 ? '…' : ''));
  }
}

export function createSupabaseRemote(client: SupabaseClient, opts: SupabaseRemoteOptions): Remote {
  return {
    kind: 'supabase',
    async upsert(table, row) {
      // Coluna nova que ainda não existe no banco (SQL não rodado): tira o campo e tenta de novo,
      // em vez de travar a fila de sincronização para sempre.
      let r: Record<string, unknown> = stripMissing(table, row);
      for (let tries = 0; tries < 6; tries++) {
        // Disponibilidade é única por (culto, pessoa): o voto pode ter vindo do Telegram com outro id.
        const { error } = table === 'event_availabilities'
          ? await client.from(table).upsert(r, { onConflict: 'event_id,user_id' })
          : await client.from(table).upsert(r);
        if (!error) return;
        const col = /Could not find the '([^']+)' column/i.exec(error.message ?? '')?.[1];
        if (!col || !(col in r)) throw error;
        missingCols.add(`${table}.${col}`);
        console.warn(`[IBM Studio] coluna ${table}.${col} não existe no Supabase — rode o SQL mais recente. Salvando sem ela.`);
        r = stripMissing(table, r);
      }
      throw new Error(`Muitas colunas ausentes em ${table}: rode os SQLs mais recentes no Supabase.`);
    },
    async upsertMany(table, rows) {
      // em blocos de 200 linhas (um envio por bloco, em vez de um por linha)
      const failed: { row: Record<string, unknown>; error: { message?: string; code?: string } }[] = [];
      for (let i = 0; i < rows.length; i += 200) {
        let chunk = rows.slice(i, i + 200).map((r) => stripMissing(table, r));
        for (let tries = 0; ; tries++) {
          // defaultToNull: false → coluna ausente numa linha usa o padrão do banco (ex.: notes ''), não null
          const { error } = await client.from(table).upsert(chunk, { defaultToNull: false });
          if (!error) break;
          const col = /Could not find the '([^']+)' column/i.exec(error.message ?? '')?.[1];
          if (col && tries < 6) { missingCols.add(`${table}.${col}`); chunk = chunk.map((r) => stripMissing(table, r)); continue; }
          if (!isRowError(error)) throw error;
          // Um item ruim não derruba o bloco: manda um por um e junta só os que falharam.
          for (const r of chunk) {
            const { error: e1 } = await client.from(table).upsert(r, { defaultToNull: false });
            if (e1) failed.push({ row: r, error: e1 });
          }
          break;
        }
      }
      if (failed.length) throw new BulkUpsertError(table, failed);
    },
    async remove(table, id) {
      const { error } = await client.from(table).delete().eq('id', id);
      if (error) throw error;
    },
    async pullAll(opts) {
      const out: Partial<Record<TableName, Record<string, unknown>[]>> = {};
      const tables = SYNC_TABLES.filter((t) => !opts?.skip?.includes(t));
      // Poucas tabelas por vez (não 14 juntas): com muita gente abrindo o app ao mesmo tempo, isso evita
      // esgotar as conexões do servidor (medido no teste de carga). Servidor ocupado: tenta de novo.
      await eachLimited(tables, 3, async (t) => {
        // O Supabase devolve no máximo 1000 linhas por consulta: busca em páginas (ex.: 1500+ músicas do Holyrics).
        const all: Record<string, unknown>[] = [];
        if (t === 'notifications') {
          // O app mostra só as 200 mais recentes; as antigas se acumulam no servidor e não precisam vir.
          const data = await withRetry(() => client.from(t).select('*').order('created_at', { ascending: false }).limit(200));
          if (data) out[t] = data;
          return;
        }
        for (let from = 0; ; from += PAGE) {
          const data = await withRetry(() => client.from(t).select('*').range(from, from + PAGE - 1));
          if (!data) return; // falhou no meio: não troca a lista local por uma parcial
          all.push(...data);
          if (data.length < PAGE) break;
        }
        out[t] = all;
      });
      return out;
    },
    async pullChangedSongs(since) {
      const ids: string[] = [];
      for (let from = 0; ; from += 5000) {
        const r = await client.from('songs').select('id').range(from, from + 4999);
        if (r.error) return null;
        ids.push(...(r.data as { id: string }[]).map((x) => x.id));
        if ((r.data?.length ?? 0) < 5000) break;
      }
      const changed: Record<string, unknown>[] = [];
      for (let from = 0; ; from += PAGE) {
        const r = await client.from('songs').select('*').gt('updated_at', since).range(from, from + PAGE - 1);
        if (r.error) return null; // sem a coluna updated_at (SQL 0017 ainda não rodou)
        changed.push(...(r.data as Record<string, unknown>[]));
        if ((r.data?.length ?? 0) < PAGE) break;
      }
      return { ids, changed };
    },
    subscribe(onChange) {
      const channel = client.channel(`ibm-studio-sync-${Math.random().toString(36).slice(2, 10)}`);
      for (const table of SYNC_TABLES) {
        channel.on('postgres_changes', { event: '*', schema: 'public', table }, (payload) => {
          const change: RemoteChange =
            payload.eventType === 'DELETE'
              ? { table, type: 'delete', rowId: (payload.old as { id?: string }).id }
              : { table, type: 'upsert', row: payload.new as Record<string, unknown> };
          onChange(change);
        });
      }
      channel.subscribe();
      return () => { void client.removeChannel(channel); };
    },
    async requestPoll(eventId) {
      const { data, error } = await client.functions.invoke('telegram', { body: { action: 'send_poll', event_id: eventId } });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        const detail = ctx && typeof ctx.json === 'function' ? ((await ctx.json().catch(() => null)) as { message?: string } | null) : null;
        return { ok: false, message: detail?.message ?? 'O bot do Telegram não respondeu.' };
      }
      const d = (data ?? {}) as { ok?: boolean; message?: string };
      return { ok: !!d.ok, message: d.message ?? '' };
    },
  };
}
