import { describe, expect, it } from 'vitest';
import {
  SEED_AVAILABILITIES, SEED_EVENTS, SEED_SCHEDULES, SEED_USERS, SEED_SCENES, SEED_FIXTURES, SAMPLE_BIBLE,
  buildArtDmxPacket, canSaveToCloud, classifyVolunteers, createEngine, detectConflicts, expandRecurrence, findPatchOverlaps,
  goScene, harmonicField, lookupVerses, normalizePhone, parseBibleRef, phonesMatch, pollTitle, renderUniverses, reorder,
  semitonesBetween, suggestFolderName, tapTempo, tickEngine, transposeChord, transposeChordSheet, voteToStatus, wouldConflict,
  setFreeze, canWrite, formatDuration,
} from '../src';

describe('escala / disponibilidade', () => {
  it('classifica Disponível, (Incerto) e Indisponível', () => {
    const g = classifyVolunteers(SEED_USERS, SEED_AVAILABILITIES, 'evt_dom20');
    expect(g.available.map((v) => v.user.id)).toContain('usr_ana');
    expect(g.unavailable.map((v) => v.user.id)).toEqual(expect.arrayContaining(['usr_camila', 'usr_daniel']));
    expect(g.uncertain.map((v) => v.user.id)).toContain('usr_mariana');
    expect(g.available.length + g.uncertain.length + g.unavailable.length).toBe(SEED_USERS.length);
  });

  it('detecta mesma pessoa em duas funções no mesmo culto', () => {
    const c = wouldConflict('evt_dom20', 'usr_ana', 'pos_vocal', SEED_SCHEDULES, SEED_EVENTS);
    expect(c[0]?.kind).toBe('same_event_multiple_positions');
  });

  it('detecta eventos sobrepostos', () => {
    const events = [...SEED_EVENTS, { ...SEED_EVENTS[1], id: 'evt_x', title: 'Ensaio', date_time: '2026-12-20T19:00' }];
    const sched = [...SEED_SCHEDULES, { id: 's', event_id: 'evt_x', user_id: 'usr_lucas', position_id: 'pos_projecao', status: 'pending' as const }];
    const c = detectConflicts('evt_dom20', sched, events);
    expect(c.some((x) => x.kind === 'overlapping_event' && x.user_id === 'usr_lucas')).toBe(true);
  });

  it('recorrência semanal', () => {
    expect(expandRecurrence('2026-12-20T18:00', 'FREQ=WEEKLY;COUNT=3')).toEqual(['2026-12-20T18:00', '2026-12-27T18:00', '2027-01-03T18:00']);
  });

  it('reordena a liturgia', () => {
    const r = reorder([{ order_index: 0, n: 'a' }, { order_index: 1, n: 'b' }, { order_index: 2, n: 'c' }], 2, 0);
    expect(r.map((x) => x.n)).toEqual(['c', 'a', 'b']);
    expect(r.map((x) => x.order_index)).toEqual([0, 1, 2]);
  });

  it('RBAC', () => {
    expect(canWrite('lighting', 'iluminacao')).toBe(true);
    expect(canWrite('lighting', 'som')).toBe(false);
    expect(canWrite('volunteer', 'escala')).toBe(false);
  });
});

describe('whatsapp', () => {
  it('título da enquete', () => {
    expect(pollTitle({ title: 'Culto Domingo', date_time: '2026-12-20T18:00' })).toBe('Culto Domingo (20/12)');
    expect(pollTitle({ title: 'Cantata em Barão de Aquino', date_time: '2026-12-18T19:30' })).toBe('Cantata em Barão de Aquino (18/12)');
  });
  it('voto -> status', () => {
    expect(voteToStatus(['Vou estar'])).toBe('available');
    expect(voteToStatus(['Não posso ir'])).toBe('unavailable');
    expect(voteToStatus([])).toBe('uncertain');
  });
  it('telefones', () => {
    expect(normalizePhone('(22) 99901-0001')).toBe('5522999010001');
    expect(normalizePhone('5522999010001@s.whatsapp.net')).toBe('5522999010001');
    expect(phonesMatch('552299010001', '5522999010001')).toBe(true);
  });
});

describe('música', () => {
  it('transpõe acordes', () => {
    expect(semitonesBetween('G', 'A')).toBe(2);
    expect(transposeChord('D/F#', 2)).toBe('E/G#');
    expect(transposeChord('Em7', 2)).toBe('F#m7');
    expect(transposeChord('C#m', 1, true)).toBe('Dm');
  });
  it('transpõe folha de cifra sem mexer na letra', () => {
    const out = transposeChordSheet('G   D\nGraça que alcança\n[C]Amor', 2, 'A');
    expect(out).toBe('A   E\nGraça que alcança\n[D]Amor');
  });
  it('campo harmônico', () => {
    expect(harmonicField('G').map((d) => d.chord)).toEqual(['G', 'Am', 'Bm', 'C', 'D', 'Em', 'F#°']);
    expect(harmonicField('Am').map((d) => d.chord)).toEqual(['Am', 'B°', 'C', 'Dm', 'Em', 'F', 'G']);
  });
});

describe('bíblia', () => {
  it('interpreta siglas', () => {
    expect(parseBibleRef('jo 3 16')).toMatchObject({ book: 'João', chapter: 3, verseStart: 16 });
    expect(parseBibleRef('jó 1 1')).toMatchObject({ book: 'Jó' });
    expect(parseBibleRef('1co 13 4-7')).toMatchObject({ book: '1 Coríntios', chapter: 13, verseStart: 4, verseEnd: 7 });
    expect(parseBibleRef('Salmos 23')).toMatchObject({ book: 'Salmos', chapter: 23 });
    expect(parseBibleRef('gn 1.1')).toMatchObject({ book: 'Gênesis', verseStart: 1 });
    expect(parseBibleRef('xyz 1')).toBeNull();
  });
  it('busca versículos na amostra', () => {
    const v = lookupVerses(SAMPLE_BIBLE, parseBibleRef('jo 3 16')!);
    expect(v[0].text).toMatch(/^Porque Deus amou o mundo/);
    expect(lookupVerses(SAMPLE_BIBLE, parseBibleRef('sl 23')!)).toHaveLength(3);
  });
});

describe('dmx', () => {
  it('monta pacote ArtDmx', () => {
    const data = new Uint8Array(512); data[0] = 255;
    const p = buildArtDmxPacket(1, data, 7);
    expect(new TextDecoder().decode(p.subarray(0, 7))).toBe('Art-Net');
    expect(p[7]).toBe(0);
    expect([p[8], p[9]]).toEqual([0x00, 0x50]);
    expect(p[11]).toBe(14);
    expect(p[12]).toBe(7);
    expect(p[14]).toBe(1);
    expect((p[16] << 8) | p[17]).toBe(512);
    expect(p[18]).toBe(255);
    expect(p.length).toBe(530);
  });
  it('patch sem sobreposições no seed', () => {
    expect(findPatchOverlaps(SEED_FIXTURES)).toEqual([]);
  });
  it('fade, master, blackout e freeze', () => {
    const e = createEngine();
    const scene = SEED_SCENES.find((s) => s.id === 'scn_palavra')!;
    goScene(e, scene, 0);
    const mid = tickEngine(e, 1500);
    expect(mid.fx_f1.dimmer!).toBeGreaterThan(0);
    expect(mid.fx_f1.dimmer!).toBeLessThan(255);
    const end = tickEngine(e, 3000);
    expect(end.fx_f1.dimmer).toBe(255);
    const u = renderUniverses(SEED_FIXTURES, end, { master: 0.5 }).get(0)!;
    expect(u[0]).toBe(128); // dimmer da Frente 1 com master 50%
    expect(u[1]).toBe(255); // vermelho não é escalado (fixture tem dimmer)
    expect(renderUniverses(SEED_FIXTURES, end, { master: 1, blackout: true }).get(0)![0]).toBe(0);
    setFreeze(e, true);
    goScene(e, SEED_SCENES[0], 3000);
    expect(tickEngine(e, 9000).fx_f1.dimmer).toBe(255);
  });
  it('tap tempo', () => {
    expect(tapTempo([0, 500, 1000, 1500])).toBe(120);
  });
});

describe('fotografia', () => {
  it('SALVAR NA NUVEM só com todas finalizadas', () => {
    expect(canSaveToCloud([])).toBe(false);
    expect(canSaveToCloud([{ finalized: true }, { finalized: false }])).toBe(false);
    expect(canSaveToCloud([{ finalized: true }, { finalized: true }])).toBe(true);
  });
  it('sugere nome de pasta', () => {
    expect(suggestFolderName({ title: 'Culto Domingo', date_time: '2026-12-20T18:00' })).toBe('Culto Domingo (20-12-2026)');
    expect(suggestFolderName({ title: 'Cantata em Barão de Aquino', date_time: '2026-12-18T19:30' })).toBe('Cantata em Barão de Aquino (18-12-2026)');
  });
  it('formata duração', () => {
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(-65)).toBe('-01:05');
  });
});
