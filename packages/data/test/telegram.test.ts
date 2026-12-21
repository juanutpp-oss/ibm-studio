import { describe, expect, it } from 'vitest';
import { handleUpdate, pollQuestion, sendEventPoll, voteStatus, type AppUser, type Deps } from '../../../supabase/functions/telegram/logic';

function fake() {
  const users: AppUser[] = [
    { id: 'P', name: 'Pr. Marcos', role: 'pastor', status: 'active', leader_of: [] },
    { id: 'M', name: 'Felipe Araújo', role: 'volunteer', status: 'active', leader_of: [] },
    { id: 'N', name: 'Novo', role: 'volunteer', status: 'pending', leader_of: [] },
  ];
  const tokens: Record<string, { user_id: string; created_at: string }> = {
    tokP: { user_id: 'P', created_at: new Date().toISOString() },
    tokM: { user_id: 'M', created_at: new Date().toISOString() },
    old: { user_id: 'M', created_at: new Date(Date.now() - 3600_000).toISOString() },
  };
  const cfg: Record<string, string> = {};
  const polls: Record<string, string> = {};
  const avail: Record<string, string | null> = {};
  const replies: string[] = [];
  const d: Deps = {
    takeLinkToken: async (t) => { const r = tokens[t] ?? null; delete tokens[t]; return r; },
    userById: async (id) => users.find((u) => u.id === id) ?? null,
    userByTelegram: async (tg) => users.find((u) => u.telegram_id === tg) ?? null,
    linkTelegram: async (id, tg) => { users.find((u) => u.id === id)!.telegram_id = tg; },
    pollEvent: async (p) => polls[p] ?? null,
    setAvailability: async (e, u, s) => { avail[`${e}/${u}`] = s; },
    setConfig: async (k, v) => { cfg[k] = v; },
    getConfig: async (k) => cfg[k] ?? null,
    eventById: async (id) => (id === 'E' ? { id: 'E', title: 'Culto Domingo', date_time: '2026-12-27T18:00' } : null),
    savePoll: async (p) => { polls[p.poll_id] = p.event_id; },
    reply: async (_c, t) => { replies.push(t); },
    sendPoll: async () => ({ poll_id: 'poll1', message_id: 9 }),
    now: () => new Date(),
  };
  return { d, users, cfg, avail, replies };
}
const msg = (text: string, from: number, chat: { id: number; type: 'private' | 'group' | 'supergroup'; title?: string }) => ({ message: { message_id: 1, from: { id: from, username: 'x' }, chat, text } });

describe('bot do Telegram', () => {
  it('liga conta, define grupo, manda enquete e grava votos', async () => {
    const f = fake();
    await handleUpdate(msg('/start old', 200, { id: 200, type: 'private' }), f.d);
    expect(f.replies.at(-1)).toMatch(/expirou/);
    await handleUpdate(msg('/start tokM', 200, { id: 200, type: 'private' }), f.d);
    expect(f.users[1].telegram_id).toBe(200);
    await handleUpdate(msg('/start tokM', 201, { id: 201, type: 'private' }), f.d); // reuso
    expect(f.replies.at(-1)).toMatch(/expirou ou já foi usado/);
    // membro não define o grupo
    await handleUpdate(msg('/vincular', 200, { id: -5, type: 'supergroup', title: 'Escala IBM' }), f.d);
    expect(f.cfg.telegram_group_chat_id).toBeUndefined();
    await handleUpdate(msg('/start tokP', 100, { id: 100, type: 'private' }), f.d);
    await handleUpdate(msg('/vincular@IBMStudioBot', 100, { id: -5, type: 'supergroup', title: 'Escala IBM' }), f.d);
    expect(f.cfg.telegram_group_chat_id).toBe('-5');
    expect((await sendEventPoll('M', 'E', f.d)).ok).toBe(false); // membro não manda enquete
    const r = await sendEventPoll('P', 'E', f.d);
    expect(r).toEqual({ ok: true, message: 'Enquete "Culto Domingo (27/12) · 18h" enviada ao grupo.' });
    await handleUpdate({ poll_answer: { poll_id: 'poll1', user: { id: 200 }, option_ids: [1] } }, f.d);
    expect(f.avail['E/M']).toBe('unavailable');
    await handleUpdate({ poll_answer: { poll_id: 'poll1', user: { id: 200 }, option_ids: [] } }, f.d);
    expect(f.avail['E/M']).toBeNull();
    await handleUpdate({ poll_answer: { poll_id: 'poll1', user: { id: 999 }, option_ids: [0] } }, f.d); // sem conta ligada
    expect(Object.keys(f.avail)).toEqual(['E/M']);
  });
  it('conta pendente não liga; título e votos', async () => {
    const f = fake();
    f.users[2].telegram_id = undefined;
    (f.d as unknown as { takeLinkToken: Deps['takeLinkToken'] }).takeLinkToken = async () => ({ user_id: 'N', created_at: new Date().toISOString() });
    await handleUpdate(msg('/start abc', 300, { id: 300, type: 'private' }), f.d);
    expect(f.replies.at(-1)).toMatch(/não foi aprovada/);
    expect(pollQuestion({ id: 'x', title: 'Ensaio', date_time: '2026-12-26T16:30' })).toBe('Ensaio (26/12) · 16h30');
    expect([voteStatus([0]), voteStatus([1]), voteStatus([])]).toEqual(['available', 'unavailable', null]);
  });
});
