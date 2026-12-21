// IBM Studio — função 'telegram' em ARQUIVO ÚNICO, para colar no editor de Edge Functions do painel do Supabase.
// Gerado de supabase/functions/telegram/{logic.ts,index.ts}. Não edite aqui: edite os originais.

import { createClient } from 'npm:@supabase/supabase-js@2';

// Lógica do bot do Telegram (sem dependências do Deno: testável com vitest).
// O index.ts liga isto ao Supabase (chave de serviço) e à API do Telegram.

export const POLL_YES = 'Vou estar';
export const POLL_NO = 'Não posso ir';
export const TOKEN_TTL_MIN = 30;

export interface TgUser { id: number; first_name?: string; username?: string }
export interface TgChat { id: number; type: 'private' | 'group' | 'supergroup' | 'channel'; title?: string }
export interface TgUpdate {
  message?: { message_id: number; from?: TgUser; chat: TgChat; text?: string; migrate_to_chat_id?: number };
  poll_answer?: { poll_id: string; user?: TgUser; option_ids: number[] };
}

export interface AppUser { id: string; name: string; role: string; status?: string | null; leader_of?: string[] | null; telegram_id?: number | null }
export interface EventRow { id: string; title: string; date_time: string; status?: string }

/** O que o bot precisa do banco e do Telegram (injetado: banco real no index.ts, falso nos testes). */
export interface Deps {
  takeLinkToken(token: string): Promise<{ user_id: string; created_at: string } | null>;
  userById(id: string): Promise<AppUser | null>;
  userByTelegram(tgId: number): Promise<AppUser | null>;
  linkTelegram(userId: string, tgId: number, username: string | null): Promise<void>;
  pollEvent(pollId: string): Promise<string | null>;
  setAvailability(eventId: string, userId: string, status: 'available' | 'unavailable' | 'uncertain' | null): Promise<void>;
  setConfig(key: string, value: string): Promise<void>;
  getConfig(key: string): Promise<string | null>;
  eventById(id: string): Promise<EventRow | null>;
  savePoll(p: { poll_id: string; event_id: string; chat_id: number; message_id: number; sent_by: string }): Promise<void>;
  reply(chatId: number, text: string): Promise<void>;
  sendPoll(chatId: number, question: string, options: string[]): Promise<{ poll_id: string; message_id: number }>;
  now(): Date;
}

const isSupreme = (u: AppUser) => u.status !== 'pending' && u.status !== 'inactive' && (u.role === 'admin' || u.role === 'pastor');
const isActive = (u: AppUser) => u.status !== 'pending' && u.status !== 'inactive';
/** Pode mandar enquete: Pastor/Admin ou qualquer líder (mesma regra do roteiro/escala). */
export const canSendPoll = (u: AppUser) => isActive(u) && (isSupreme(u) || (u.leader_of ?? []).length > 0 || u.role === 'leader');

const pad = (n: number) => String(n).padStart(2, '0');
/** Mesmo título da enquete do WhatsApp: "Culto Domingo (20/12)". */
export function pollQuestion(e: EventRow): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(e.date_time);
  const suffix = m ? `(${m[3]}/${m[2]})` : '';
  const hm = /T(\d{2}):(\d{2})/.exec(e.date_time);
  const base = e.title.includes(suffix) ? e.title : `${e.title} ${suffix}`.trim();
  return hm ? `${base} · ${hm[1]}h${hm[2] === '00' ? '' : hm[2]}` : base;
}

/** Voto da enquete → disponibilidade. Voto retirado (lista vazia) = apaga a resposta. */
export function voteStatus(optionIds: number[]): 'available' | 'unavailable' | null {
  if (optionIds.includes(1)) return 'unavailable';
  if (optionIds.includes(0)) return 'available';
  return null;
}

/** Trata uma atualização vinda do Telegram (webhook). */
export async function handleUpdate(u: TgUpdate, d: Deps): Promise<void> {
  if (u.poll_answer) {
    const a = u.poll_answer;
    if (!a.user) return;
    const eventId = await d.pollEvent(a.poll_id);
    if (!eventId) return;
    const user = await d.userByTelegram(a.user.id);
    if (!user || !isActive(user)) return; // quem não ligou a conta: voto ignorado (o bot avisa no /start)
    await d.setAvailability(eventId, user.id, voteStatus(a.option_ids));
    return;
  }
  const m = u.message;
  // Grupo virou supergrupo (o Telegram troca o id): segue mandando as enquetes para o grupo novo.
  if (m?.migrate_to_chat_id) {
    if ((await d.getConfig('telegram_group_chat_id')) === String(m.chat.id)) await d.setConfig('telegram_group_chat_id', String(m.migrate_to_chat_id));
    return;
  }
  if (!m?.text || !m.from) return;
  const [cmdRaw, arg] = m.text.trim().split(/\s+/, 2);
  const cmd = cmdRaw.replace(/@\w+$/, '').toLowerCase(); // "/vincular@IBMBot" → "/vincular"

  if (cmd === '/start' && m.chat.type === 'private') {
    if (!arg) {
      const known = await d.userByTelegram(m.from.id);
      await d.reply(m.chat.id, known
        ? `Oi, ${known.name.split(' ')[0]}! Sua conta já está ligada. Responda as enquetes de escala no grupo.`
        : 'Oi! Para ligar sua conta, abra o IBM Studio › seu nome › "Conectar Telegram".');
      return;
    }
    const tok = await d.takeLinkToken(arg);
    if (!tok || d.now().getTime() - new Date(tok.created_at).getTime() > TOKEN_TTL_MIN * 60_000) {
      await d.reply(m.chat.id, 'Esse link expirou ou já foi usado. Gere outro no app: seu nome › "Conectar Telegram".');
      return;
    }
    const user = await d.userById(tok.user_id);
    if (!user || !isActive(user)) { await d.reply(m.chat.id, 'Sua conta ainda não foi aprovada no IBM Studio.'); return; }
    const other = await d.userByTelegram(m.from.id);
    if (other && other.id !== user.id) { await d.reply(m.chat.id, `Este Telegram já está ligado a outra pessoa (${other.name}). Peça ao Pastor/Admin para verificar.`); return; }
    await d.linkTelegram(user.id, m.from.id, m.from.username ?? null);
    await d.reply(m.chat.id, `Pronto, ${user.name.split(' ')[0]}! Sua conta do IBM Studio está ligada. Seus votos nas enquetes de escala vão direto para o app.`);
    return;
  }

  if (cmd === '/vincular' && (m.chat.type === 'group' || m.chat.type === 'supergroup')) {
    const user = await d.userByTelegram(m.from.id);
    if (!user || !isSupreme(user)) { await d.reply(m.chat.id, 'Só o Pastor ou o Administrador (com a conta ligada) pode definir o grupo das escalas.'); return; }
    await d.setConfig('telegram_group_chat_id', String(m.chat.id));
    await d.setConfig('telegram_group_title', m.chat.title ?? '');
    await d.reply(m.chat.id, `Este grupo (${m.chat.title ?? 'sem nome'}) agora recebe as enquetes de escala do IBM Studio.`);
  }
}

/** Ação vinda do app: enviar a enquete de um culto ao grupo. Devolve uma mensagem para mostrar na tela. */
export async function sendEventPoll(userId: string, eventId: string, d: Deps): Promise<{ ok: boolean; message: string }> {
  const user = await d.userById(userId);
  if (!user || !canSendPoll(user)) return { ok: false, message: 'Só o Pastor, o Admin ou líderes podem enviar enquetes.' };
  const chat = await d.getConfig('telegram_group_chat_id');
  if (!chat) return { ok: false, message: 'Nenhum grupo definido. No grupo do Telegram, o Pastor/Admin manda /vincular.' };
  const ev = await d.eventById(eventId);
  if (!ev) return { ok: false, message: 'Culto não encontrado.' };
  if (ev.status === 'cancelled' || ev.status === 'draft') return { ok: false, message: 'Este culto está cancelado ou em rascunho: enquete não enviada.' };
  const sent = await d.sendPoll(Number(chat), pollQuestion(ev), [POLL_YES, POLL_NO]);
  await d.savePoll({ poll_id: sent.poll_id, event_id: ev.id, chat_id: Number(chat), message_id: sent.message_id, sent_by: user.id });
  return { ok: true, message: `Enquete "${pollQuestion(ev)}" enviada ao grupo.` };
}

export const _test = { pad };

// Edge Function "telegram" (Supabase / Deno).
// - Webhook do bot: Telegram → aqui (cabeçalho X-Telegram-Bot-Api-Secret-Token confere com TELEGRAM_WEBHOOK_SECRET).
// - Ações do app (com o login da pessoa): { action: 'send_poll', event_id } e { action: 'setup' } (registra o webhook).
// Secrets necessários (painel do Supabase › Edge Functions › Secrets): TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET.
// SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem por padrão nas Edge Functions.
// Publicar SEM verificação de JWT (o Telegram não manda login): `supabase functions deploy telegram --no-verify-jwt`.

const TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '';
const SECRET = Deno.env.get('TELEGRAM_WEBHOOK_SECRET') ?? '';
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

/** Tira o token do bot de qualquer texto que possa voltar ao app (mensagens de erro do Deno trazem a URL). */
const scrub = (s: string) => (TOKEN ? s.split(TOKEN).join('***') : s).replace(/bot\d+:[\w-]+/g, 'bot***');

async function tg<T>(method: string, body: Record<string, unknown>, retried = false): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error(`Telegram ${method}: falha de rede ao falar com o Telegram.`);
  }
  const j = await r.json().catch(() => ({ ok: false })) as { ok: boolean; result: T; description?: string; parameters?: { migrate_to_chat_id?: number } };
  // Grupo virou supergrupo: grava o id novo e tenta de novo uma vez.
  const moved = j.parameters?.migrate_to_chat_id;
  if (!j.ok && moved && 'chat_id' in body && !retried) {
    await deps.setConfig('telegram_group_chat_id', String(moved));
    return tg<T>(method, { ...body, chat_id: moved }, true);
  }
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description ?? r.status}`);
  return j.result;
}

const one = async <T>(q: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T | null> => {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data;
};
const USER_COLS = 'id,name,role,status,leader_of,telegram_id';

const deps: Deps = {
  async takeLinkToken(token) {
    // Lê e apaga numa operação só: o mesmo código não serve duas vezes.
    const row = await one(db.from('telegram_link_tokens').delete().eq('token', token).select('user_id,created_at').maybeSingle());
    await db.from('telegram_link_tokens').delete().lt('created_at', new Date(Date.now() - 86400_000).toISOString());
    return row as { user_id: string; created_at: string } | null;
  },
  userById: (id) => one(db.from('users').select(USER_COLS).eq('id', id).maybeSingle()),
  userByTelegram: (tgId) => one(db.from('users').select(USER_COLS).eq('telegram_id', tgId).maybeSingle()),
  async linkTelegram(userId, tgId, username) {
    const { error } = await db.from('users').update({ telegram_id: tgId, telegram_username: username }).eq('id', userId);
    if (error) throw new Error(error.message);
  },
  async pollEvent(pollId) {
    const row = await one(db.from('telegram_polls').select('event_id').eq('poll_id', pollId).maybeSingle());
    return (row as { event_id: string } | null)?.event_id ?? null;
  },
  async setAvailability(eventId, userId, status) {
    if (status === null) { await db.from('event_availabilities').delete().eq('event_id', eventId).eq('user_id', userId).eq('source', 'telegram_poll'); return; }
    const { error } = await db.from('event_availabilities').upsert(
      { event_id: eventId, user_id: userId, status, source: 'telegram_poll', updated_at: new Date().toISOString() },
      { onConflict: 'event_id,user_id' },
    );
    if (error) throw new Error(error.message);
  },
  async setConfig(key, value) {
    const { error } = await db.from('app_config').upsert({ key, value, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
  },
  async getConfig(key) {
    const row = await one(db.from('app_config').select('value').eq('key', key).maybeSingle());
    return (row as { value: string } | null)?.value || null;
  },
  eventById: (id) => one(db.from('events').select('id,title,date_time,status').eq('id', id).maybeSingle()),
  async savePoll(p) {
    const { error } = await db.from('telegram_polls').insert(p);
    if (error) throw new Error(error.message);
    await db.from('events').update({ telegram_poll_id: p.poll_id }).eq('id', p.event_id);
  },
  async reply(chatId, text) { await tg('sendMessage', { chat_id: chatId, text }); },
  async sendPoll(chatId, question, options) {
    const r = await tg<{ message_id: number; poll: { id: string } }>('sendPoll', { chat_id: chatId, question, options: options.map((text) => ({ text })), is_anonymous: false });
    return { poll_id: r.poll.id, message_id: r.message_id };
  },
  now: () => new Date(),
};

/** Quem está chamando pelo app (pelo token de login do Supabase). */
async function appUserId(req: Request): Promise<string | null> {
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jwt) return null;
  const { data } = await db.auth.getUser(jwt);
  if (!data.user) return null;
  const row = await one(db.from('users').select('id').eq('auth_user_id', data.user.id).maybeSingle());
  return (row as { id: string } | null)?.id ?? null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'use POST' }, 405);
  if (!TOKEN) return json({ ok: false, message: 'Falta o secret TELEGRAM_BOT_TOKEN na Edge Function.' }, 500);

  // 1) Webhook do Telegram
  const tgSecret = req.headers.get('X-Telegram-Bot-Api-Secret-Token');
  if (tgSecret !== null) {
    if (!SECRET || tgSecret !== SECRET) return json({ error: 'secret inválido' }, 401);
    try { await handleUpdate(await req.json() as TgUpdate, deps); } catch (e) { console.error(e); }
    return json({ ok: true }); // sempre 200: senão o Telegram reenvia sem parar
  }

  // 2) Ações do app
  const userId = await appUserId(req);
  if (!userId) return json({ ok: false, message: 'Entre no IBM Studio para usar o Telegram.' }, 401);
  const body = await req.json().catch(() => ({})) as { action?: string; event_id?: string };
  try {
    if (body.action === 'send_poll' && body.event_id) return json(await sendEventPoll(userId, body.event_id, deps));
    if (body.action === 'setup') {
      const u = await deps.userById(userId);
      if (!u || !['admin', 'pastor'].includes(u.role) || u.status === 'pending' || u.status === 'inactive') return json({ ok: false, message: 'Só o Pastor ou o Administrador.' }, 403);
      if (!SECRET) return json({ ok: false, message: 'Falta o secret TELEGRAM_WEBHOOK_SECRET na Edge Function.' }, 500);
      const url = `${Deno.env.get('SUPABASE_URL')}/functions/v1/telegram`;
      await tg('setWebhook', { url, secret_token: SECRET, allowed_updates: ['message', 'poll_answer'], drop_pending_updates: true });
      const me = await tg<{ username: string }>('getMe', {});
      await deps.setConfig('telegram_bot_username', me.username);
      return json({ ok: true, message: `Bot @${me.username} ligado ao IBM Studio.`, bot: me.username });
    }
    return json({ ok: false, message: 'Ação desconhecida.' }, 400);
  } catch (e) {
    console.error(scrub(String(e)));
    return json({ ok: false, message: scrub((e as Error).message ?? 'Erro no bot.') }, 500);
  }
});
