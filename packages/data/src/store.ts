import { createStore } from 'zustand/vanilla';
import { persist, createJSONStorage } from 'zustand/middleware';
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import {
  type AppNotification, type AudioConsoleProfile, type AvailabilityStatus, type ChurchEvent, type DmxFixture, type DmxScene,
  type EventAvailability, type EventSchedule, type ID, type Ministry, type PhotoPreset, type Position, type ProjectionTheme,
  type ScheduleStatus, type ServiceItem, type Song, type User,
  SEED_AUDIO_PROFILES, SEED_AVAILABILITIES, SEED_EVENTS, SEED_FIXTURES, SEED_MINISTRIES, SEED_POSITIONS, SEED_PRESETS,
  SEED_SCENES, SEED_SCHEDULES, SEED_SERVICE_ITEMS, SEED_SONGS, SEED_THEMES, SEED_USERS,
  expandRecurrence, groupServiceItems, normalizeServiceOrder, pollTitle, reorder, uid, songItemDuration } from '@ibm/core';
import type { OutboxEntry, Remote, RemoteChange, TableName } from './remote';

type CollectionKey =
  | 'ministries' | 'positions' | 'users' | 'events' | 'availabilities' | 'schedules' | 'serviceItems' | 'songs' | 'themes' | 'presets'
  | 'fixtures' | 'scenes' | 'audioProfiles' | 'notifications';

const TABLE_OF: Record<CollectionKey, TableName> = {
  ministries: 'ministries', positions: 'roles_positions', users: 'users', events: 'events', availabilities: 'event_availabilities', schedules: 'event_schedules',
  serviceItems: 'service_items', songs: 'songs', themes: 'projection_themes', presets: 'photo_presets',
  fixtures: 'dmx_fixtures', scenes: 'dmx_scenes', audioProfiles: 'audio_console_profiles', notifications: 'notifications',
};
const KEY_OF = Object.fromEntries(Object.entries(TABLE_OF).map(([k, v]) => [v, k])) as Record<TableName, CollectionKey>;

export interface Settings {
  whatsapp: { instance_name: string; group_name: string; group_jid: string; connection_status: 'connected' | 'disconnected' };
  terabox: { root_share_url: string; account_email: string; connected: boolean };
  dmx: { output: 'none' | 'artnet' | 'sacn' | 'usb'; target_ip: string; universe: number; fps: number };
  cloud: { supabase_url: string; supabase_anon_key: string; bot_url: string };
}

export interface LiveState {
  eventId: ID | null;
  itemIndex: number;
  itemStartedAt: number | null; // ms epoch
  serviceStartedAt: number | null;
}

export interface StudioData {
  users: User[];
  ministries: Ministry[];
  positions: Position[];
  events: ChurchEvent[];
  availabilities: EventAvailability[];
  schedules: EventSchedule[];
  serviceItems: ServiceItem[];
  songs: Song[];
  themes: ProjectionTheme[];
  presets: PhotoPreset[];
  fixtures: DmxFixture[];
  scenes: DmxScene[];
  audioProfiles: AudioConsoleProfile[];
  notifications: AppNotification[];
  /** Notificações apagadas (não voltam na próxima sincronização). */
  dismissedNotifs: ID[];
  settings: Settings;
  currentUserId: ID;
  activeEventId: ID | null;
  live: LiveState;
  outbox: OutboxEntry[];
  online: boolean;
  lastSyncAt: number | null;
  /** Até quando as músicas locais estão em dia (updated_at do servidor). Na próxima abertura, só vêm as mudadas. */
  songsCursor: string | null;
  /** 'demo' = dados de demonstração locais; 'cloud' = dados vindos do Supabase. */
  mode: 'demo' | 'cloud';
}

export interface StudioActions {
  setCurrentUser(id: ID): void;
  setActiveEvent(id: ID | null): void;
  // Eventos
  createEvent(input: Omit<ChurchEvent, 'id' | 'status'> & { status?: ChurchEvent['status'] }, opts?: { poll?: boolean }): ChurchEvent;
  updateEvent(id: ID, patch: Partial<ChurchEvent>): void;
  deleteEvent(id: ID): void;
  generateOccurrences(id: ID, count?: number): ChurchEvent[];
  // Disponibilidade (WhatsApp ou app)
  setAvailability(eventId: ID, userId: ID, status: AvailabilityStatus, source?: EventAvailability['source']): void;
  // Escala
  assign(eventId: ID, positionId: ID, userId: ID): EventSchedule;
  unassign(scheduleId: ID): void;
  respondSchedule(scheduleId: ID, status: ScheduleStatus, reason?: string): void;
  // Liturgia
  /** Devolve o id do item criado. */
  addServiceItem(eventId: ID, item: Partial<ServiceItem> & Pick<ServiceItem, 'title' | 'type'>): ID;
  updateServiceItem(id: ID, patch: Partial<ServiceItem>): void;
  removeServiceItem(id: ID): void;
  moveServiceItem(eventId: ID, from: number, to: number): void;
  /** Move um bloco inteiro (com os itens dele) na lista de blocos. */
  moveServiceBlock(eventId: ID, fromBlock: number, toBlock: number): void;
  /** Recoloca a ordem coerente com os blocos (depois de mudar um item de bloco). */
  normalizeService(eventId: ID): void;
  // Coleções genéricas
  upsert<K extends CollectionKey>(key: K, row: StudioData[K][number]): void;
  /** Muitas linhas de uma vez (ex.: importar 1500 músicas): uma só gravação local e envio em blocos. */
  upsertMany<K extends CollectionKey>(key: K, rows: StudioData[K][number][]): void;
  remove(key: CollectionKey, id: ID): void;
  // Notificações
  notify(title: string, body: string, eventId?: ID): void;
  markAllRead(): void;
  /** Apaga uma notificação (também na nuvem, se veio de lá). */
  removeNotification(id: ID): void;
  /** Apaga todas. */
  clearNotifications(): void;
  // Configurações / ao vivo
  updateSettings<S extends keyof Settings>(section: S, patch: Partial<Settings[S]>): void;
  setLive(patch: Partial<LiveState>): void;
  // Sincronização
  attachRemote(remote: Remote | null): Promise<void>;
  flushOutbox(): Promise<void>;
  applyRemoteChange(c: RemoteChange): void;
  resetDemo(): void;
  /** Troca para o modo nuvem: descarta dados de demonstração e a fila local (nunca envia demo ao banco). */
  enterCloudMode(): void;
}

export type StudioState = StudioData & StudioActions;

export function initialData(): StudioData {
  return {
    users: SEED_USERS, ministries: SEED_MINISTRIES, positions: SEED_POSITIONS, events: SEED_EVENTS,
    availabilities: SEED_AVAILABILITIES, schedules: SEED_SCHEDULES, serviceItems: SEED_SERVICE_ITEMS, songs: SEED_SONGS,
    themes: SEED_THEMES, presets: SEED_PRESETS, fixtures: SEED_FIXTURES, scenes: SEED_SCENES, audioProfiles: SEED_AUDIO_PROFILES,
    dismissedNotifs: [],
    notifications: [
      { id: 'n_seed', title: 'Bem-vindo ao IBM Studio', body: 'Modo demonstração: os dados ficam salvos neste navegador.', created_at: new Date().toISOString(), read: false },
    ],
    settings: {
      whatsapp: { instance_name: 'ibm-studio', group_name: 'Escala IBM', group_jid: '', connection_status: 'disconnected' },
      terabox: { root_share_url: 'https://1024terabox.com/s/17us0RjyZc-mhHmB-cD8btg', account_email: '', connected: false },
      dmx: { output: 'none', target_ip: '255.255.255.255', universe: 0, fps: 44 },
      cloud: { supabase_url: '', supabase_anon_key: '', bot_url: '' },
    },
    currentUserId: 'usr_marcos',
    activeEventId: 'evt_dom20',
    live: { eventId: null, itemIndex: 0, itemStartedAt: null, serviceStartedAt: null },
    outbox: [],
    online: true,
    lastSyncAt: null,
    songsCursor: null,
    mode: 'demo',
  };
}

const hasLocalStorage = () => {
  try { return typeof localStorage !== 'undefined'; } catch { return false; }
};

let remote: Remote | null = null;
let unsubscribeRemote: (() => void) | null = null;
let flushing = false;

/** localStorage que não derruba o app quando enche (capas/fundos grandes): avisa uma vez e segue. */
/** Notificação gravada na nuvem (gatilhos do banco) — as locais não têm user_id. */
const isCloudNotif = (n: AppNotification) => !!(n as { user_id?: unknown }).user_id;

let quotaWarned = false;
// Armazenamento local: o navegador dá ~5 MB (pode variar). Com repertórios grandes (ex.: 1500 músicas do Holyrics),
// o texto é compactado (deflate) quando passa de 1 MB, e a gravação é agrupada (a cada 400 ms, e ao fechar).
const Z = '\u0001z:';
function packZ(v: string): string {
  const b = deflateSync(strToU8(v), { level: 6 });
  let bin = '';
  for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return Z + btoa(bin);
}
function unpackZ(v: string): string {
  const bin = atob(v.slice(Z.length));
  const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return strFromU8(inflateSync(b));
}
const pendingWrites = new Map<string, string>();
let writeTimer: ReturnType<typeof setTimeout> | null = null;
function writeNow(k: string, v: string) {
  try { localStorage.setItem(k, v.length > 1_000_000 ? packZ(v) : v); quotaWarned = false; } catch (e) {
    console.warn('[IBM Studio] armazenamento local cheio', e);
    if (!quotaWarned && typeof window !== 'undefined') {
      quotaWarned = true;
      window.dispatchEvent(new CustomEvent('ibm-storage-full'));
    }
  }
}
function flushWrites() {
  if (writeTimer) { clearTimeout(writeTimer); writeTimer = null; }
  for (const [k, v] of pendingWrites) writeNow(k, v);
  pendingWrites.clear();
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushWrites);
  window.addEventListener('beforeunload', flushWrites);
  document.addEventListener?.('visibilitychange', () => { if (document.visibilityState === 'hidden') flushWrites(); });
}
const safeLocalStorage = {
  getItem: (k: string) => {
    const v = pendingWrites.get(k) ?? localStorage.getItem(k);
    if (v?.startsWith(Z)) { try { return unpackZ(v); } catch { return null; } }
    return v;
  },
  removeItem: (k: string) => { pendingWrites.delete(k); localStorage.removeItem(k); },
  setItem: (k: string, v: string) => {
    pendingWrites.set(k, v);
    writeTimer ??= setTimeout(flushWrites, 400);
  },
};

/** Erros que não somem tentando de novo (RLS, chave duplicada, CHECK, FK): não devem travar a fila. */
export function isPermanentError(err: unknown): boolean {
  const code = String((err as { code?: unknown })?.code ?? '');
  return ['23505', '23503', '23514', '23502', '22P02', '42501', 'PGRST301', 'PGRST204', 'BULK'].includes(code);
}

/** Maior updated_at das músicas, com 2 min de folga (gravações simultâneas). Sem a coluna (SQL 0017): null. */
export function songsCursorOf(rows: Record<string, unknown>[]): string | null {
  let max = '';
  for (const r of rows) { const u = r.updated_at; if (typeof u === 'string' && u > max) max = u; }
  if (!max) return null;
  const t = Date.parse(max);
  return Number.isFinite(t) ? new Date(t - 120_000).toISOString() : null;
}

export function createStudioStore(opts: { persistKey?: string } = {}) {
  const store = createStore<StudioState>()(
    persist(
      (set, get) => {
        function rowKey(e: Pick<OutboxEntry, 'table' | 'row' | 'rowId'>) {
          return `${e.table}:${String((e.row as { id?: unknown } | undefined)?.id ?? e.rowId ?? '')}`;
        }
        /** Enfileira mantendo só a última alteração de cada linha (evita reenviar versão velha por cima da nova). */
        function enqueue(entry: OutboxEntry) {
          const k = rowKey(entry);
          set((s) => ({ online: remote ? false : s.online, outbox: [...s.outbox.filter((e) => rowKey(e) !== k), entry].slice(-2000) }));
        }
        /** Várias entradas na fila numa só gravação. */
        function enqueueMany(entries: OutboxEntry[]) {
          const keys = new Set(entries.map(rowKey));
          set((s) => ({ online: remote ? false : s.online, outbox: [...s.outbox.filter((e) => !keys.has(rowKey(e))), ...entries].slice(-2000) }));
        }
        function push(op: 'upsert' | 'delete', key: CollectionKey, row?: Record<string, unknown>, rowId?: ID) {
          const table = TABLE_OF[key];
          if (key === 'notifications') return; // notificações locais não sobem
          const entry: OutboxEntry = { id: uid('ob'), op, table, row, rowId, at: Date.now() };
          // Sem nuvem, ou com alteração pendente da mesma linha na fila: vai para a fila (mantém a ordem).
          if (!remote || get().outbox.some((e) => rowKey(e) === rowKey(entry))) { enqueue(entry); return; }
          const r = remote;
          const p = op === 'upsert' ? r.upsert(table, row!) : r.remove(table, rowId!);
          p.then(() => set({ online: true, lastSyncAt: Date.now() })).catch((err) => {
            if (isPermanentError(err)) { reportPermanent(err); return; }
            enqueue(entry);
          });
        }
        function reportPermanent(err: unknown) {
          const msg = (err as { message?: string })?.message ?? String(err);
          get().notify('Alteração recusada pela nuvem', `Não foi possível salvar: ${msg}. Recarregue os dados e tente de novo.`);
        }

        function upsertLocal<K extends CollectionKey>(key: K, row: StudioData[K][number]) {
          set((s) => {
            const list = s[key] as { id: ID }[];
            const r = row as { id: ID };
            const idx = list.findIndex((x) => x.id === r.id);
            const next = idx >= 0 ? list.map((x, i) => (i === idx ? r : x)) : [...list, r];
            return { [key]: next } as Partial<StudioState>;
          });
        }
        function removeLocal(key: CollectionKey, id: ID) {
          set((s) => ({ [key]: (s[key] as { id: ID }[]).filter((x) => x.id !== id) }) as Partial<StudioState>);
        }
        function save<K extends CollectionKey>(key: K, row: StudioData[K][number]) {
          upsertLocal(key, row);
          push('upsert', key, row as unknown as Record<string, unknown>);
        }
        function drop(key: CollectionKey, id: ID) {
          removeLocal(key, id);
          push('delete', key, undefined, id);
        }
        /** Grava a nova ordem do roteiro, só das linhas que mudaram (ou da nova). */
        function commitOrder(eventId: ID, next: ServiceItem[], newId?: ID) {
          const cur = new Map(get().serviceItems.filter((x) => x.event_id === eventId).map((x) => [x.id, x]));
          for (const x of next) {
            const old = cur.get(x.id);
            if (x.id === newId || !old || old.order_index !== x.order_index || (old.parent_id ?? null) !== (x.parent_id ?? null)) save('serviceItems', x);
          }
        }

        return {
          ...initialData(),

          setCurrentUser: (id) => set({ currentUserId: id }),
          setActiveEvent: (id) => set({ activeEventId: id }),

          createEvent(input, opts) {
            const ev: ChurchEvent = { status: 'published', ...input, id: uid('evt') } as ChurchEvent;
            save('events', ev);
            const title = pollTitle(ev);
            if (opts?.poll === false) return ev;
            if (remote?.requestPoll) {
              // Nuvem: a enquete vai pelo bot do Telegram (Edge Function). Só avisa o que realmente aconteceu.
              const r = remote;
              // Espera o evento chegar à nuvem antes de pedir a enquete.
              setTimeout(() => {
                r.requestPoll!(ev.id)
                  .then((res) => get().notify(res.ok ? 'Enquete enviada' : 'Enquete não enviada', res.ok ? `"${title}" foi enviada ao grupo do Telegram.` : `${res.message} Use "Enviar enquete no Telegram" na escala do culto.`, ev.id))
                  .catch(() => get().notify('Enquete não enviada', `Não foi possível enviar "${title}" ao grupo. Use "Enviar enquete no Telegram" na escala do culto.`, ev.id));
              }, 1500);
            } else if (!remote) {
              // Modo demonstração: simula o disparo do bot.
              save('events', { ...ev, whatsapp_poll_id: uid('demo_poll') });
              get().notify('Enquete enviada (demonstração)', `"${title}": ( ) Vou estar · ( ) Não posso ir`, ev.id);
            }
            return ev;
          },
          updateEvent(id, patch) {
            const ev = get().events.find((e) => e.id === id);
            if (ev) save('events', { ...ev, ...patch });
          },
          deleteEvent(id) {
            drop('events', id);
            for (const s of get().schedules.filter((x) => x.event_id === id)) removeLocal('schedules', s.id);
            for (const s of get().serviceItems.filter((x) => x.event_id === id)) removeLocal('serviceItems', s.id);
            for (const a of get().availabilities.filter((x) => x.event_id === id)) removeLocal('availabilities', a.id);
            if (get().activeEventId === id) set({ activeEventId: null });
          },
          generateOccurrences(id, count = 4) {
            const ev = get().events.find((e) => e.id === id);
            if (!ev?.recurrence_rule) return [];
            const dates = expandRecurrence(ev.date_time, ev.recurrence_rule, count + 1).slice(1, count + 1); // COUNT da regra não pode criar mais que o pedido
            const existing = new Set(get().events.filter((e) => e.title === ev.title).map((e) => e.date_time));
            const created: ChurchEvent[] = [];
            for (const d of dates) {
              if (existing.has(d)) continue;
              created.push(get().createEvent({ ...ev, date_time: d, recurrence_rule: undefined, whatsapp_poll_id: undefined }, { poll: false }));
            }
            return created;
          },

          setAvailability(eventId, userId, status, source = 'app') {
            const prev = get().availabilities.find((a) => a.event_id === eventId && a.user_id === userId);
            const row: EventAvailability = { id: prev?.id ?? uid('av'), event_id: eventId, user_id: userId, status, source, updated_at: new Date().toISOString() };
            save('availabilities', row);
            const user = get().users.find((u) => u.id === userId);
            const ev = get().events.find((e) => e.id === eventId);
            if (user && ev && prev?.status !== status) {
              const label = status === 'available' ? 'Vou estar ✅' : status === 'unavailable' ? 'Não posso ir ❌' : 'removeu o voto (Incerto)';
              get().notify('Disponibilidade atualizada', `${user.name}: ${label} — ${pollTitle(ev)}`, eventId);
            }
          },

          assign(eventId, positionId, userId) {
            const row: EventSchedule = { id: uid('sch'), event_id: eventId, user_id: userId, position_id: positionId, status: 'pending' };
            save('schedules', row);
            return row;
          },
          unassign: (id) => drop('schedules', id),
          respondSchedule(id, status, reason) {
            const s = get().schedules.find((x) => x.id === id);
            if (!s) return;
            save('schedules', { ...s, status, decline_reason: status === 'declined' ? reason : undefined });
            const user = get().users.find((u) => u.id === s.user_id);
            const ev = get().events.find((e) => e.id === s.event_id);
            if (!user || !ev) return;
            if (status === 'confirmed' || status === 'declined') {
              get().notify(status === 'confirmed' ? 'Escala confirmada' : 'Escala recusada', `${user.name} ${status === 'confirmed' ? 'confirmou' : 'recusou'} — ${pollTitle(ev)}${reason ? ` (${reason})` : ''}`, ev.id);
            } else if (s.status !== status) {
              get().notify('Resposta desfeita', `${user.name} desfez a resposta — ${pollTitle(ev)}`, ev.id);
            }
          },

          addServiceItem(eventId, item) {
            const list = get().serviceItems.filter((i) => i.event_id === eventId);
            // Música sem tempo informado: usa a duração real cadastrada (ou 5 min).
            const dflt = item.type === 'song' && item.song_id ? songItemDuration(get().songs.find((x) => x.id === item.song_id), item.version_id) : 300;
            const row = { duration_sec: dflt, ...item, id: uid('si'), event_id: eventId, order_index: list.length } as ServiceItem;
            if (!row.parent_id) { save('serviceItems', row); return row.id; }
            // Item dentro de um bloco: entra logo depois do último item do bloco.
            commitOrder(eventId, normalizeServiceOrder([...list, row]), row.id);
            return row.id;
          },
          updateServiceItem(id, patch) {
            const it = get().serviceItems.find((x) => x.id === id);
            if (it) save('serviceItems', { ...it, ...patch });
          },
          removeServiceItem(id) {
            const it = get().serviceItems.find((x) => x.id === id);
            if (!it) return;
            // Apagar um bloco apaga o que está dentro dele.
            for (const c of get().serviceItems.filter((x) => x.parent_id === id)) drop('serviceItems', c.id);
            drop('serviceItems', id);
            commitOrder(it.event_id, normalizeServiceOrder(get().serviceItems.filter((x) => x.event_id === it.event_id)));
          },

          moveServiceItem(eventId, from, to) {
            const list = reorder(get().serviceItems.filter((i) => i.event_id === eventId), from, to);
            // Item de dentro de um bloco passa a pertencer ao bloco acima de onde foi solto.
            const moved = list[to];
            if (moved?.parent_id) {
              const above = list.slice(0, to).reverse().find((x) => !x.parent_id);
              list[to] = { ...moved, parent_id: above ? above.id : null };
            }
            commitOrder(eventId, normalizeServiceOrder(list));
          },
          normalizeService(eventId) {
            commitOrder(eventId, normalizeServiceOrder(get().serviceItems.filter((i) => i.event_id === eventId)));
          },
          moveServiceBlock(eventId, from, to) {
            const groups = groupServiceItems(get().serviceItems.filter((i) => i.event_id === eventId));
            const [g] = groups.splice(from, 1);
            if (!g) return;
            groups.splice(to, 0, g);
            let n = 0;
            commitOrder(eventId, groups.flatMap((x) => [x.block, ...x.children]).map((y) => ({ ...y, order_index: n++ })));
          },

          upsert: (key, row) => save(key, row),
          upsertMany(key, rows) {
            if (!rows.length) return;
            const byId = new Map((rows as { id: ID }[]).map((r) => [r.id, r]));
            set((s) => {
              const list = s[key] as { id: ID }[];
              const next = list.map((x) => byId.get(x.id) ?? x);
              const known = new Set(list.map((x) => x.id));
              for (const r of byId.values()) if (!known.has(r.id)) next.push(r);
              return { [key]: next } as Partial<StudioState>;
            });
            if (key === 'notifications') return;
            const table = TABLE_OF[key];
            const list = [...byId.values()] as unknown as Record<string, unknown>[];
            const queue = () => enqueueMany(list.map((r) => ({ id: uid('ob'), op: 'upsert' as const, table, row: r, at: Date.now() })));
            if (!remote) { queue(); return; }
            if (!remote.upsertMany) { list.forEach((r) => push('upsert', key, r)); return; }
            remote.upsertMany(table, list).then(() => set({ online: true, lastSyncAt: Date.now() })).catch((err) => {
              if (isPermanentError(err)) { reportPermanent(err); return; }
              queue();
            });
          },
          remove: (key, id) => drop(key, id),

          notify(title, body, eventId) {
            const n: AppNotification = { id: uid('n'), title, body, event_id: eventId, created_at: new Date().toISOString(), read: false };
            set((s) => ({ notifications: [n, ...s.notifications].slice(0, 200) }));
            notificationListeners.forEach((l) => l(n));
          },
          markAllRead() {
            const unread = get().notifications.filter((n) => !n.read);
            set((s) => ({ notifications: s.notifications.map((n) => ({ ...n, read: true })) }));
            // As que vieram da nuvem (têm user_id) também ficam lidas lá; senão voltariam a cada sincronização.
            for (const n of unread) if (isCloudNotif(n)) remote?.upsert('notifications', { ...(n as unknown as Record<string, unknown>), read: true }).catch(() => {});
          },
          removeNotification(id) {
            const n = get().notifications.find((x) => x.id === id);
            set((s) => ({ notifications: s.notifications.filter((x) => x.id !== id), dismissedNotifs: [...s.dismissedNotifs, id].slice(-500) }));
            if (n && isCloudNotif(n)) remote?.remove('notifications', id).catch(() => {});
          },
          clearNotifications() {
            const all = get().notifications;
            set((s) => ({ notifications: [], dismissedNotifs: [...s.dismissedNotifs, ...all.map((n) => n.id)].slice(-500) }));
            for (const n of all) if (isCloudNotif(n)) remote?.remove('notifications', n.id).catch(() => {});
          },

          updateSettings(section, patch) {
            set((s) => ({ settings: { ...s.settings, [section]: { ...s.settings[section], ...patch } } }));
          },
          setLive: (patch) => set((s) => ({ live: { ...s.live, ...patch } })),

          async attachRemote(r) {
            unsubscribeRemote?.();
            unsubscribeRemote = null;
            remote = r;
            if (!r) return;
            await get().flushOutbox();
            try {
              // Músicas: se já tenho no aparelho, peço só as mudadas (economiza ~3 MB por abertura).
              const cursor = get().songsCursor;
              const delta = cursor && get().songs.length && r.pullChangedSongs ? await r.pullChangedSongs(cursor).catch(() => null) : null;
              const data = await r.pullAll(delta ? { skip: ['songs'] } : undefined);
              if (delta) {
                const keep = new Set(delta.ids);
                const changed = new Map(delta.changed.map((x) => [x.id as string, x]));
                const merged = get().songs.filter((x) => keep.has(x.id) && !changed.has(x.id)) as unknown as Record<string, unknown>[];
                data.songs = [...merged, ...changed.values()];
              }
              const patch: Partial<StudioData> = {};
              for (const [table, rows] of Object.entries(data) as [TableName, Record<string, unknown>[]][]) {
                if (Array.isArray(rows) && KEY_OF[table]) (patch as Record<string, unknown>)[KEY_OF[table]] = rows;
              }
              // Notificações: junta as da nuvem com as locais, sem ressuscitar as apagadas e sem desfazer "lida".
              if (patch.notifications) {
                const cur = get().notifications, gone = new Set(get().dismissedNotifs);
                const readLocal = new Set(cur.filter((n) => n.read).map((n) => n.id));
                const cloud = (patch.notifications as AppNotification[]).filter((n) => !gone.has(n.id)).map((n) => (readLocal.has(n.id) ? { ...n, read: true } : n));
                const ids = new Set(cloud.map((n) => n.id));
                patch.notifications = [...cloud, ...cur.filter((n) => !isCloudNotif(n) && !ids.has(n.id))]
                  .sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 200);
              }
              set({ ...patch, online: true, lastSyncAt: Date.now(), ...(data.songs ? { songsCursor: songsCursorOf(data.songs) } : {}) });
            } catch {
              set({ online: false });
            }
            unsubscribeRemote = r.subscribe((c) => get().applyRemoteChange(c));
          },
          async flushOutbox() {
            if (!remote || flushing) return;
            flushing = true;
            try {
              const pending = [...get().outbox];
              const done = new Set<string>();
              let failed = 0;
              for (const e of pending) {
                try {
                  if (e.op === 'upsert') await remote.upsert(e.table, e.row!);
                  else await remote.remove(e.table, e.rowId!);
                  done.add(e.id);
                } catch (err) {
                  if (isPermanentError(err)) { done.add(e.id); reportPermanent(err); } else failed++;
                }
              }
              // Remove só o que foi tratado: entradas novas, criadas durante o envio, continuam na fila.
              set((s) => {
                const outbox = s.outbox.filter((e) => !done.has(e.id));
                return { outbox, online: failed === 0, lastSyncAt: Date.now() };
              });
            } finally { flushing = false; }
          },
          applyRemoteChange(c) {
            const key = KEY_OF[c.table];
            if (!key) return;
            if (c.type === 'delete' && c.rowId) { removeLocal(key, c.rowId); return; }
            if (!c.row) return;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const row = c.row as any;
            if (key === 'notifications' && get().dismissedNotifs.includes(String(row.id))) return;
            if (key === 'availabilities') {
              const a = row as EventAvailability;
              const prev = get().availabilities.find((x) => x.id === a.id);
              upsertLocal(key, row);
              if (prev?.status !== a.status) {
                const user = get().users.find((u) => u.id === a.user_id);
                const ev = get().events.find((e) => e.id === a.event_id);
                if (user && ev) get().notify(a.source === 'app' ? 'Disponibilidade' : 'Disponibilidade (Telegram)', `${user.name}: ${a.status === 'available' ? 'Vou estar ✅' : a.status === 'unavailable' ? 'Não posso ir ❌' : '(Incerto)'} — ${pollTitle(ev)}`, ev.id);
              }
              return;
            }
            upsertLocal(key, row);
          },
          resetDemo: () => set({ ...initialData() }),
          enterCloudMode() {
            if (get().mode === 'cloud') return;
            set({
              mode: 'cloud', outbox: [], users: [], events: [], availabilities: [], schedules: [], serviceItems: [], songs: [],
              presets: [], fixtures: [], scenes: [], audioProfiles: [], notifications: [], dismissedNotifs: [], activeEventId: null, currentUserId: '',
              live: { eventId: null, itemIndex: 0, itemStartedAt: null, serviceStartedAt: null },
            });
          },
        };
      },
      {
        name: opts.persistKey ?? 'ibm-studio-data',
        version: 1,
        storage: hasLocalStorage() ? createJSONStorage(() => safeLocalStorage) : undefined,
        partialize: (s) => {
          const { online: _o, ...rest } = s;
          return Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v !== 'function')) as Partial<StudioState>;
        },
      },
    ),
  );
  if (typeof window !== 'undefined' && hasLocalStorage()) {
    window.addEventListener('ibm-storage-full', () => store.getState().notify('Armazenamento do aparelho cheio',
      'As últimas mudanças continuam na tela e são enviadas à nuvem, mas podem não ficar salvas neste aparelho. Use imagens menores nas capas e nos fundos.'));
  }
  return store;
}

type NotificationListener = (n: AppNotification) => void;
const notificationListeners = new Set<NotificationListener>();
export function onNotification(l: NotificationListener): () => void {
  notificationListeners.add(l);
  return () => notificationListeners.delete(l);
}

export type StudioStore = ReturnType<typeof createStudioStore>;
