// Camada remota (nuvem). O app funciona 100% offline; quando há um Remote configurado,
// cada mutação é enviada e, se falhar, fica numa fila (outbox) até a internet voltar.

export type TableName =
  | 'ministries' | 'roles_positions' | 'users' | 'events' | 'event_availabilities' | 'event_schedules' | 'service_items' | 'songs'
  | 'projection_themes' | 'photo_presets' | 'photo_sessions' | 'dmx_fixtures' | 'dmx_scenes'
  | 'audio_console_profiles' | 'notifications';

export interface OutboxEntry {
  id: string;
  op: 'upsert' | 'delete';
  table: TableName;
  row?: Record<string, unknown>;
  rowId?: string;
  at: number;
}

export interface RemoteChange {
  table: TableName;
  type: 'upsert' | 'delete';
  row?: Record<string, unknown>;
  rowId?: string;
}

export interface Remote {
  readonly kind: string;
  upsert(table: TableName, row: Record<string, unknown>): Promise<void>;
  /** Várias linhas de uma vez (importações grandes). */
  upsertMany?(table: TableName, rows: Record<string, unknown>[]): Promise<void>;
  remove(table: TableName, id: string): Promise<void>;
  pullAll(): Promise<Partial<Record<TableName, Record<string, unknown>[]>>>;
  subscribe(onChange: (c: RemoteChange) => void): () => void;
  /** Pede ao bot do Telegram que envie a enquete do evento ao grupo. */
  requestPoll?(eventId: string): Promise<{ ok: boolean; message: string }>;
}
