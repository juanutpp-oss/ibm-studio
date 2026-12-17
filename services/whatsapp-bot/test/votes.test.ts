import { describe, expect, it } from 'vitest';
import { voteToStatus } from '@ibm/core';
import { extractPollVotes } from '../src/votes';

// Payloads HIPOTÉTICOS (ver aviso em src/votes.ts). Substitua por payloads reais capturados com LOG_WEBHOOKS=1.
describe('extractPollVotes', () => {
  it('formato messages.update com pollUpdates', () => {
    const v = extractPollVotes({
      event: 'messages.update',
      data: { key: { id: 'POLL123', remoteJid: '1203@g.us' }, update: { pollUpdates: [{ pollUpdateMessageKey: { participant: '5522999010011@s.whatsapp.net' }, vote: { selectedOptions: ['Vou estar'] } }] } },
    });
    expect(v).toEqual([{ pollMessageId: 'POLL123', voterJid: '5522999010011@s.whatsapp.net', selectedOptions: ['Vou estar'] }]);
    expect(voteToStatus(v[0].selectedOptions)).toBe('available');
  });

  it('formato messages.upsert com pollUpdateMessage', () => {
    const v = extractPollVotes({
      event: 'messages.upsert',
      data: { key: { participant: '552299010012@s.whatsapp.net' }, message: { pollUpdateMessage: { pollCreationMessageKey: { id: 'POLL9' } } }, pollVote: { selectedOptions: [{ name: 'Não posso ir' }] } },
    });
    expect(v[0]).toMatchObject({ pollMessageId: 'POLL9', selectedOptions: ['Não posso ir'] });
  });

  it('ignora mensagens comuns', () => {
    expect(extractPollVotes({ event: 'messages.upsert', data: { key: { id: 'x' }, message: { conversation: 'oi' } } })).toEqual([]);
  });
});
