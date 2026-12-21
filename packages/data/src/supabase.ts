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
function stripMissing(table: string, row: Record<string, unknown>): Record<string, unknown> {
  if (!missingCols.size) return row;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) if (!missingCols.has(`${table}.${k}`)) out[k] = v;
  return out;
}

export function createSupabaseClient(opts: SupabaseRemoteOptions): SupabaseClient {
  return createClient(opts.url, opts.anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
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
    async remove(table, id) {
      const { error } = await client.from(table).delete().eq('id', id);
      if (error) throw error;
    },
    async pullAll() {
      const out: Partial<Record<TableName, Record<string, unknown>[]>> = {};
      await Promise.all(
        SYNC_TABLES.map(async (t) => {
          const { data, error } = await client.from(t).select('*');
          if (!error && data) out[t] = data as Record<string, unknown>[];
        }),
      );
      return out;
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
