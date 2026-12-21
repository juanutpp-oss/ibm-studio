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
