import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { POLL_OPTIONS, phonesMatch, pollTitle, voteToStatus } from '@ibm/core';
import { findGroupByName, getQrCode, sendPoll, connectionState, type EvolutionConfig } from './evolution';
import { extractPollVotes } from './votes';

const env = (k: string, d = '') => process.env[k] ?? d;
const PORT = Number(env('PORT', '8787'));
const evo: EvolutionConfig = { baseUrl: env('EVOLUTION_API_URL'), apiKey: env('EVOLUTION_API_KEY'), instance: env('EVOLUTION_INSTANCE', 'ibm-studio') };
const supabase = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
let groupJid = env('WHATSAPP_GROUP_JID');

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type' });
  res.end(JSON.stringify(body));
}
async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

/** Valida o JWT do usuário (Supabase Auth) e exige perfil admin/leader. */
async function requireLeader(req: IncomingMessage): Promise<boolean> {
  const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return false;
  const { data } = await supabase.auth.getUser(token);
  if (!data.user) return false;
  const { data: u } = await supabase.from('users').select('role, leader_of, status').eq('auth_user_id', data.user.id).maybeSingle();
  // Pastor/Admin ou qualquer líder de área (v0.13); cadastro precisa estar ativo.
  return !!u && (u.status ?? 'active') === 'active'
    && (['admin', 'pastor', 'leader'].includes(u.role as string) || ((u.leader_of as string[] | null) ?? []).length > 0);
}

async function ensureGroup(): Promise<string> {
  if (groupJid) return groupJid;
  const found = await findGroupByName(evo, env('WHATSAPP_GROUP_NAME', 'Escala IBM'));
  if (!found) throw new Error('Grupo "Escala IBM" não encontrado. Adicione o número do bot ao grupo como administrador.');
  groupJid = found;
  await supabase.from('whatsapp_config').upsert({ id: 'default', instance_name: evo.instance, group_jid: found, group_name: env('WHATSAPP_GROUP_NAME', 'Escala IBM'), connection_status: 'connected', updated_at: new Date().toISOString() });
  return found;
}

export async function sendEventPoll(eventId: string) {
  const { data: ev, error } = await supabase.from('events').select('id,title,date_time').eq('id', eventId).single();
  if (error || !ev) throw new Error(`Evento ${eventId} não encontrado`);
  const jid = await ensureGroup();
  const title = pollTitle({ title: ev.title as string, date_time: String(ev.date_time).slice(0, 16) });
  const messageId = await sendPoll(evo, jid, title, [...POLL_OPTIONS]);
  await supabase.from('events').update({ whatsapp_poll_id: messageId, whatsapp_group_jid: jid }).eq('id', eventId);
  return { messageId, title };
}

export async function handleWebhook(payload: unknown) {
  const votes = extractPollVotes(payload);
  const results: string[] = [];
  for (const v of votes) {
    const { data: ev } = await supabase.from('events').select('id').eq('whatsapp_poll_id', v.pollMessageId).maybeSingle();
    if (!ev) { results.push(`enquete ${v.pollMessageId} desconhecida`); continue; }
    const { data: users } = await supabase.from('users').select('id,whatsapp_phone');
    const user = (users ?? []).find((u) => phonesMatch(String(u.whatsapp_phone), v.voterJid));
    if (!user) { results.push(`telefone ${v.voterJid} não cadastrado`); continue; }
    const status = voteToStatus(v.selectedOptions);
    await supabase.from('event_availabilities').upsert(
      { event_id: ev.id, user_id: user.id, status, source: 'whatsapp_poll', updated_at: new Date().toISOString() },
      { onConflict: 'event_id,user_id' },
    );
    results.push(`${user.id} -> ${status}`);
  }
  return results;
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
    if (req.method === 'OPTIONS') return json(res, 204, {});
    if (url.pathname === '/health') return json(res, 200, { ok: true });

    const pollMatch = /^\/api\/events\/([^/]+)\/poll$/.exec(url.pathname);
    if (req.method === 'POST' && pollMatch) {
      if (!(await requireLeader(req))) return json(res, 401, { error: 'não autorizado' });
      return json(res, 200, await sendEventPoll(decodeURIComponent(pollMatch[1])));
    }

    // Database Webhook do Supabase (INSERT em events) — configurado no painel com o mesmo segredo
    if (req.method === 'POST' && url.pathname === '/hooks/event-created') {
      if (url.searchParams.get('secret') !== env('WEBHOOK_SECRET')) return json(res, 401, { error: 'segredo inválido' });
      const body = (await readBody(req)) as { record?: { id?: string; whatsapp_poll_id?: string | null; status?: string } };
      const rec = body.record;
      if (rec?.id && !rec.whatsapp_poll_id && rec.status !== 'draft') return json(res, 200, await sendEventPoll(rec.id));
      return json(res, 200, { skipped: true });
    }

    if (req.method === 'POST' && url.pathname === '/webhooks/evolution') {
      if (url.searchParams.get('secret') !== env('WEBHOOK_SECRET')) return json(res, 401, { error: 'segredo inválido' });
      const payload = await readBody(req);
      if (env('LOG_WEBHOOKS') === '1') console.log('[webhook]', JSON.stringify(payload).slice(0, 4000));
      return json(res, 200, { results: await handleWebhook(payload) });
    }

    if (req.method === 'GET' && url.pathname === '/api/whatsapp/qr') {
      if (!(await requireLeader(req))) return json(res, 401, { error: 'não autorizado' });
      return json(res, 200, await getQrCode(evo));
    }
    if (req.method === 'GET' && url.pathname === '/api/whatsapp/status') {
      return json(res, 200, { state: await connectionState(evo), groupJid });
    }
    json(res, 404, { error: 'rota não encontrada' });
  } catch (e) {
    console.error(e);
    json(res, 500, { error: (e as Error).message });
  }
});

if (process.env.VITEST !== 'true') {
  server.listen(PORT, () => console.log(`IBM Studio WhatsApp Bot ouvindo em :${PORT}`));
}
