import { describe, expect, it } from 'vitest';
import { createStudioStore } from '../src/store';
import type { Remote } from '../src/remote';

describe('store', () => {
  it('cria evento e gera notificação de enquete (demo)', () => {
    const s = createStudioStore();
    const ev = s.getState().createEvent({ title: 'Culto Jovem', date_time: '2026-12-26T19:00', duration_min: 90, required_position_ids: [] });
    expect(s.getState().events.find((e) => e.id === ev.id)?.whatsapp_poll_id).toBeTruthy();
    expect(s.getState().notifications[0].body).toContain('Culto Jovem (26/12)');
    expect(s.getState().outbox.length).toBeGreaterThan(0);
  });

  it('voto no WhatsApp atualiza disponibilidade e notifica', () => {
    const s = createStudioStore();
    s.getState().setAvailability('evt_dom20', 'usr_mariana', 'available', 'whatsapp_poll');
    expect(s.getState().availabilities.find((a) => a.user_id === 'usr_mariana' && a.event_id === 'evt_dom20')?.status).toBe('available');
    expect(s.getState().notifications[0].body).toContain('Mariana Santos');
  });

  it('esvazia a outbox quando o remoto volta', async () => {
    const calls: string[] = [];
    const remote: Remote = {
      kind: 'fake',
      upsert: async (t) => { calls.push(t); },
      remove: async () => {},
      pullAll: async () => ({}),
      subscribe: () => () => {},
    };
    const s = createStudioStore();
    s.getState().assign('evt_dom20', 'pos_bateria', 'usr_gabriel');
    expect(s.getState().outbox).toHaveLength(1);
    await s.getState().attachRemote(remote);
    expect(calls).toEqual(['event_schedules']);
    expect(s.getState().outbox).toHaveLength(0);
    await s.getState().attachRemote(null);
  });

  it('reordena a ordem de culto', () => {
    const s = createStudioStore();
    s.getState().moveServiceItem('evt_dom20', 0, 2);
    const items = s.getState().serviceItems.filter((i) => i.event_id === 'evt_dom20').sort((a, b) => a.order_index - b.order_index);
    expect(items[2].title).toBe('Abertura e Boas-vindas');
  });
});
