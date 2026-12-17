// Extração de votos de enquete a partir do webhook da Evolution API.
// O formato exato do payload de voto VARIA entre versões da Evolution API / Baileys e NÃO foi
// validado contra um servidor real. Este parser aceita os formatos que esperamos encontrar;
// rode com LOG_WEBHOOKS=1, capture um voto real e ajuste/adicione testes em test/votes.test.ts.

export interface PollVote {
  pollMessageId: string;
  voterJid: string;
  selectedOptions: string[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const get = (o: unknown, path: string): unknown => path.split('.').reduce<unknown>((acc, k) => (isObj(acc) ? acc[k] : undefined), o);

function optionNames(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => (typeof x === 'string' ? x : isObj(x) ? String(x.name ?? x.optionName ?? '') : '')).filter(Boolean);
}

export function extractPollVotes(payload: unknown): PollVote[] {
  const out: PollVote[] = [];
  const event = String(get(payload, 'event') ?? '').toLowerCase();
  const items = Array.isArray(get(payload, 'data')) ? (get(payload, 'data') as unknown[]) : [get(payload, 'data')];

  for (const d of items) {
    if (!isObj(d)) continue;
    // Formato A (esperado): messages.update com pollUpdates já agregados/decifrados
    const pollUpdates = get(d, 'update.pollUpdates') ?? get(d, 'pollUpdates');
    if (Array.isArray(pollUpdates)) {
      for (const pu of pollUpdates) {
        const voter = String(get(pu, 'pollUpdateMessageKey.participant') ?? get(pu, 'voter') ?? get(d, 'key.participant') ?? '');
        const pollId = String(get(d, 'key.id') ?? get(pu, 'pollCreationMessageKey.id') ?? '');
        const selected = optionNames(get(pu, 'vote.selectedOptions') ?? get(pu, 'selectedOptions'));
        if (voter && pollId) out.push({ pollMessageId: pollId, voterJid: voter, selectedOptions: selected });
      }
      continue;
    }
    // Formato B (esperado): messages.upsert com pollUpdateMessage e voto decifrado em "pollVote"/"vote"
    const pum = get(d, 'message.pollUpdateMessage');
    if (isObj(pum) || event.includes('poll')) {
      const pollId = String(get(pum, 'pollCreationMessageKey.id') ?? get(d, 'pollId') ?? '');
      const voter = String(get(d, 'key.participant') ?? get(d, 'participant') ?? get(d, 'key.remoteJid') ?? '');
      const selected = optionNames(get(d, 'pollVote.selectedOptions') ?? get(d, 'vote.selectedOptions') ?? get(pum, 'vote.selectedOptions') ?? get(d, 'selectedOptions'));
      if (voter && pollId) out.push({ pollMessageId: pollId, voterJid: voter, selectedOptions: selected });
    }
  }
  return out;
}
