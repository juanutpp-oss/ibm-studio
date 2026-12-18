import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Remote, RemoteChange, TableName } from './remote';

const SYNC_TABLES: TableName[] = [
  'ministries', 'roles_positions', 'users', 'events', 'event_availabilities', 'event_schedules', 'service_items', 'songs',
  'projection_themes', 'photo_presets', 'dmx_fixtures', 'dmx_scenes', 'audio_console_profiles', 'notifications',
];

export interface SupabaseRemoteOptions {
  url: string;
  anonKey: string;
  botUrl?: string; // URL do serviço services/whatsapp-bot
  /** Endereço público do app (links de confirmação/nova senha). Necessário no app instalado, que não tem endereço web. */
  siteUrl?: string;
}

export function createSupabaseClient(opts: SupabaseRemoteOptions): SupabaseClient {
  return createClient(opts.url, opts.anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
}

export function createSupabaseRemote(client: SupabaseClient, opts: SupabaseRemoteOptions): Remote {
  return {
    kind: 'supabase',
    async upsert(table, row) {
      const { error } = await client.from(table).upsert(row);
      if (error) throw error;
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
      if (!opts.botUrl) return;
      const { data } = await client.auth.getSession();
      await fetch(`${opts.botUrl.replace(/\/$/, '')}/api/events/${encodeURIComponent(eventId)}/poll`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.session?.access_token ?? ''}` },
      });
    },
  };
}
