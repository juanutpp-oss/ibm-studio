import { describe, expect, it } from 'vitest';
import {
  SEED_AVAILABILITIES, SEED_EVENTS, SEED_SCHEDULES, SEED_USERS, SEED_SCENES, SEED_FIXTURES, SAMPLE_BIBLE,
  buildArtDmxPacket, canSaveToCloud, classifyVolunteers, createEngine, detectConflicts, expandRecurrence, findPatchOverlaps,
  goScene, harmonicField, lookupVerses, normalizePhone, parseBibleRef, phonesMatch, pollTitle, renderUniverses, reorder,
  semitonesBetween, suggestFolderName, tapTempo, tickEngine, transposeChord, transposeChordSheet, voteToStatus, wouldConflict,
  setFreeze, canWrite, canRead, computeAccess, canAssignPosition, canApprove, canEditSongs, formatDuration, SEED_POSITIONS,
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

  it('RBAC: acesso afunilado por área', () => {
    const P = SEED_POSITIONS;
    const base = { id: 'x', name: 'X', email: '', whatsapp_phone: '', ministry_ids: [], created_at: '' };
    const pastor = computeAccess({ ...base, role: 'pastor', position_ids: [] }, P);
    expect(canWrite(pastor, 'iluminacao') && canWrite(pastor, 'admin') && canWrite(pastor, 'transmissao')).toBe(true);
    // Músico + som (ex.: bateria e mesa de som), não líder: só Escala (ver) e Som
    const musicoSom = computeAccess({ ...base, role: 'volunteer', position_ids: ['pos_bateria', 'pos_som'] }, P);
    expect(canRead(musicoSom, 'escala') && !canWrite(musicoSom, 'escala')).toBe(true);
    expect(canWrite(musicoSom, 'som')).toBe(true);
    expect(canRead(musicoSom, 'projecao') || canRead(musicoSom, 'iluminacao') || canRead(musicoSom, 'admin')).toBe(false);
    // Mídia: só Fotografia marcada → só Fotografia
    const foto = computeAccess({ ...base, role: 'volunteer', position_ids: ['pos_foto'] }, P);
    expect(canRead(foto, 'fotografia') && !canRead(foto, 'projecao') && !canRead(foto, 'transmissao')).toBe(true);
    // Líder do louvor: escala só do louvor, edita repertório, aprova só quem é do louvor
    const lider = computeAccess({ ...base, role: 'volunteer', position_ids: ['pos_ministro'], leader_of: ['min_louvor'] }, P);
    expect(canWrite(lider, 'escala') && canEditSongs(lider)).toBe(true);
    expect(canAssignPosition(lider, 'pos_violao', P)).toBe(true);
    expect(canAssignPosition(lider, 'pos_som', P)).toBe(false);
    expect(canApprove(lider, { ...base, role: 'volunteer', position_ids: ['pos_vocal'] }, P)).toBe(true);
    expect(canApprove(lider, { ...base, role: 'volunteer', position_ids: ['pos_luz'] }, P)).toBe(false);
    expect(canRead(lider, 'projecao')).toBe(false);
    // Aguardando aprovação: nada
    const pend = computeAccess({ ...base, role: 'volunteer', position_ids: ['pos_som'], status: 'pending' }, P);
    expect(canRead(pend, 'escala') || canRead(pend, 'som')).toBe(false);
    // Papéis antigos continuam
    expect(canWrite(computeAccess({ ...base, role: 'lighting', position_ids: [] }, P), 'iluminacao')).toBe(true);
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

import { SEED_SONGS } from '../src/seed';
import { isSameSong, parseSongTxt, projectionSlides } from '../src/songs';
import { baseTitle, parseImportLines, slugify, songVersions, suggestReferences, syncLegacyFields, newVersion, formatClock } from '../src/songs';
import { bibleFromJson, formatPassage, parseOpenBibleXrefs, passageVerses, relatedPassages } from '../src/bible';

describe('repertório: versões e referências', () => {
  it('slug no padrão Letras / Cifra Club', () => {
    expect(slugify('Isaías Saad')).toBe('isaias-saad');
    expect(slugify('Bondade de Deus')).toBe('bondade-de-deus');
    expect(slugify('Alfa e Ômega')).toBe('alfa-e-omega');
    expect(baseTitle('A Alegria do Senhor (Ao Vivo)')).toBe('A Alegria do Senhor');
  });
  it('autopreenchimento monta os links', () => {
    const r = suggestReferences('Bondade de Deus (Ao Vivo)', 'Isaías Saad', 'https://www.deezer.com/track/1');
    expect(r.lyrics).toBe('https://www.letras.mus.br/isaias-saad/bondade-de-deus/');
    expect(r.chords).toBe('https://www.cifraclub.com.br/isaias-saad/bondade-de-deus/');
    expect(r.audio).toBe('https://www.deezer.com/track/1');
    expect(r.video).toContain('youtube.com/results?search_query=Bondade%20de%20Deus%20Isa');
  });
  it('música antiga ganha versão Original; 1ª versão atualiza campos legados', () => {
    const song = SEED_SONGS[0];
    const vs = songVersions(song);
    expect(vs).toHaveLength(1);
    expect(vs[0].key).toBe(song.ibm_key);
    const synced = syncLegacyFields({ ...song, versions: [newVersion({ key: 'D', bpm: 136 })] });
    expect(synced.ibm_key).toBe('D');
    expect(synced.bpm).toBe(136);
  });
  it('importação por linhas e relógio', () => {
    expect(parseImportLines('Bondade de Deus - Isaías Saad\nAo Único\n\nAmor do Pai; Aline Barros')).toEqual([
      { title: 'Bondade de Deus', artist: 'Isaías Saad' }, { title: 'Ao Único', artist: '' }, { title: 'Amor do Pai', artist: 'Aline Barros' },
    ]);
    expect(formatClock(375)).toBe('6:15');
    expect(formatClock(3725)).toBe('1:02:05');
  });
});

describe('importação: só aceita o resultado certo', () => {
  it('compara título e artista', () => {
    expect(isSameSong({ title: 'Amor do Pai', artist: 'Aline Barros' }, { title: 'Amor do Pai', artist: 'Aline Barros' })).toBe(true);
    expect(isSameSong({ title: 'Bondade de Deus', artist: '' }, { title: 'Bondade de Deus (Ao Vivo)', artist: 'Isaías Saad' })).toBe(true);
    expect(isSameSong({ title: 'Música Que Não Existe XYZ', artist: 'Ninguém' }, { title: 'Yesterday', artist: 'The Beatles' })).toBe(false);
    expect(isSameSong({ title: 'Ao Único', artist: 'Aline Barros' }, { title: 'Ao Único', artist: 'Outro Cantor' })).toBe(false);
  });
});

describe('Bíblia: arquivos e referências cruzadas', () => {
  const sample = [
    'From Verse\tTo Verse\tVotes\t#www.openbible.info CC-BY',
    'John.1.1\tGen.1.1\t300',
    'John.1.1\t1John.1.1-1John.1.2\t250',
    'John.1.1\tRev.19.13\t120',
    'John.1.1\tProv.8.22-Prov.9.1\t90',
    'John.1.1\tPs.33.6\t-3',
    'John.1.1\tXyz.1.1\t50',
    'John.3.16\tRom.5.8\t400',
  ].join('\n');

  it('converte o arquivo do OpenBible.info mantendo os mais votados', () => {
    const idx = parseOpenBibleXrefs(sample, 3);
    expect(idx.refs['43.1.1']).toBe('1.1.1;62.1.1-2;66.19.13');
    expect(idx.refs['43.3.16']).toBe('45.5.8');
    const all = parseOpenBibleXrefs(sample);
    expect(all.refs['43.1.1'].split(';')).toHaveLength(4); // voto negativo e livro desconhecido saem
    const rel = relatedPassages(all, 42, 1, 1);
    expect(rel.map(formatPassage)).toEqual(['Gênesis 1:1', '1 João 1:1-2', 'Apocalipse 19:13', 'Provérbios 8:22–9:1']);
    expect(relatedPassages(all, 42, 1, 2)).toEqual([]);
  });

  it('lê o JSON das releases (66 livros) e o formato próprio', () => {
    const legacy = Array.from({ length: 66 }, (_, i) => ({ abbrev: 'x', name: 'L' + i, chapters: i === 0 ? [['No princípio', 'E a terra']] : [['a']] }));
    const t = bibleFromJson(legacy, 'tb', 'Tradução Brasileira');
    expect(t.id).toBe('TB');
    expect(lookupVerses(t, { bookIndex: 0, book: 'Gênesis', chapter: 1, verseStart: 2 })[0].text).toBe('E a terra');
    const own = bibleFromJson({ id: 'X', name: 'Y', license: 'public-domain', books: legacy });
    expect(own.license).toBe('public-domain');
    expect(() => bibleFromJson([{ chapters: [] }])).toThrow();
    const p = { bookIndex: 0, book: 'Gênesis', chapter: 1, verseStart: 1, endChapter: 1, verseEnd: 2 };
    expect(passageVerses(t, p).map((v) => v.ref)).toEqual(['Gênesis 1:1', 'Gênesis 1:2']);
  });
});

describe('importar música em texto', () => {
  it('lê título, artista e estrofes', () => {
    const r = parseSongTxt('Bondade de Deus - Isaias Saad.txt', 'Bondade de Deus\n\nTe amo, Deus\nTua graça nunca falha\n\nEu cantarei da bondade de Deus');
    expect(r.title).toBe('Bondade de Deus');
    expect(r.artist).toBe('Isaias Saad');
    expect(r.slides.map((s) => s.text)).toEqual(['Te amo, Deus\nTua graça nunca falha', 'Eu cantarei da bondade de Deus']);
    const r2 = parseSongTxt('x.txt', '\uFEFFTítulo: Ao Único\nArtista: Aline Barros\n\n[Refrão]\nAo único');
    expect([r2.title, r2.artist, r2.slides[0].label]).toEqual(['Ao Único', 'Aline Barros', 'Refrão']);
  });
});

describe('ordem dos slides (arranjo)', () => {
  it('repete o refrão conforme o arranjo e ignora índices inválidos', () => {
    const song = { lyrics_slides: [{ label: 'V1', text: 'a' }, { label: 'Refrão', text: 'r' }], chords_text: '', arrangement: [0, 1, 1, 9] } as never;
    expect(projectionSlides(song).map((s: { label: string }) => s.label)).toEqual(['V1', 'Refrão', 'Refrão']);
  });
});

describe('transpositor com cifras do Cifra Club (L3)', () => {
  const sheet = 'Tom: G\n[Intro] G  D/F#  Em  C\nG  D | Em  C | (2x)\n\nG           D/F#\n  Tua graça me alcançou\nA E\n[Refrão]\nC  G/B  Am7  D4  D';
  it('transpõe rótulo + acordes, Tom:, barras e (2x), sem tocar na letra', () => {
    const out = transposeChordSheet(sheet, 2, 'A').split('\n');
    expect(out[0]).toBe('Tom: A');
    expect(out[1]).toBe('[Intro] A  E/G#  F#m  D');
    expect(out[2]).toBe('A  E | F#m  D | (2x)');
    expect(out[4]).toBe('A           E/G#');
    expect(out[5]).toBe('  Tua graça me alcançou');
    expect(out[6]).toBe('A E'); // letra "A E", não acorde
    expect(out[7]).toBe('[Refrão]');
    expect(out[8]).toBe('D  A/C#  Bm7  E4  E');
  });
  it('usa F# (não Gb) ao descer de G', () => {
    const out = transposeChordSheet(sheet, -1).split('\n');
    expect(out[0]).toBe('Tom: F#');
    expect(out[1]).toBe('[Intro] F#  C#/F  D#m  B');
  });
});

describe('letra tirada da cifra (L4)', () => {
  it('não leva acordes, tablatura, rótulos nem "Tom:" para o telão', async () => {
    const { lyricsFromChords } = await import('../src/songs');
    const cifra = 'Tom: G\nCapotraste na 2ª casa\n[Intro] G  D/F#  Em  C\ne|--3--2--0--|\nB|--------3--|\n\n[Primeira Parte]\nG           D/F#\n  Tua graça me alcançou\nEm        C\n  E me fez renascer\n(2x)\n\n[Refrão]\nC  G\nSanto, santo';
    const out = lyricsFromChords(cifra);
    // [Rótulo] fica: vira o nome do slide (Refrão, Ponte...)
    expect(out).toBe('[Primeira Parte]\nTua graça me alcançou\nE me fez renascer\n\n[Refrão]\nSanto, santo');
  });
});

describe('tom da cifra × tom de execução (L1)', () => {
  it('detecta o tom escrito e mostra no tom pedido', async () => {
    const { detectChordsKey, chordsInKey } = await import('../src/music');
    expect(detectChordsKey('Tom: G\nG D\nletra', 'A')).toBe('G');
    expect(detectChordsKey('[Intro] Em  C  G  D\nletra', 'A')).toBe('Em');
    expect(detectChordsKey('Cmaj7  F\nletra', 'D')).toBe('C');
    expect(detectChordsKey('só letra', 'A')).toBe('A');
    expect(chordsInKey('G  D/F#\nGraça', 'G', 'A')).toBe('A  E/G#\nGraça');
  });
});

describe('relatórios do Painel do Pastor', () => {
  it('conta músicas, participação e panorama', async () => {
    const r = await import('../src/reports');
    const ev = [
      { id: 'e1', title: 'Culto 1', date_time: '2026-11-01T18:00', duration_min: 90, status: 'done', required_position_ids: ['p1', 'p2'] },
      { id: 'e2', title: 'Culto 2', date_time: '2026-12-01T18:00', duration_min: 90, status: 'done', required_position_ids: ['p1'] },
      { id: 'e3', title: 'Culto 3', date_time: '2026-12-27T18:00', duration_min: 90, status: 'published', required_position_ids: ['p1', 'p2'] },
      { id: 'e4', title: 'Cancelado', date_time: '2026-12-05T18:00', duration_min: 90, status: 'cancelled', required_position_ids: [] },
    ] as never[];
    const it = (id: string, event_id: string, song_id: string) => ({ id, event_id, order_index: 0, type: 'song', title: song_id, duration_sec: 0, song_id });
    const items = [it('i1', 'e1', 's1'), it('i2', 'e2', 's1'), it('i3', 'e2', 's2'), it('i4', 'e3', 's2'), it('i5', 'e4', 's2'), it('i6', 'e2', 's1')] as never[];
    const songs = [{ id: 's1', title: 'A', artist: 'x' }, { id: 's2', title: 'B', artist: 'y' }] as never[];
    const rep = r.songReport(ev, items, songs, { to: '2026-12-20T00:00' });
    expect(rep.map((x) => [x.song_id, x.count])).toEqual([['s1', 2], ['s2', 1]]); // repetido no mesmo culto conta 1; cancelado não conta
    const h = r.songHistory('s2', ev, items, new Date('2026-12-20T12:00'), 90);
    expect(h).toEqual({ last: '2026-12-01T18:00', count: 1, next: '2026-12-27T18:00' });
    const sch = [
      { id: 'a', event_id: 'e1', user_id: 'u1', position_id: 'p1', status: 'confirmed' },
      { id: 'b', event_id: 'e3', user_id: 'u1', position_id: 'p1', status: 'declined' },
      { id: 'c', event_id: 'e3', user_id: 'u2', position_id: 'p2', status: 'pending' },
    ] as never[];
    const users = [{ id: 'u1', name: 'Ana' }, { id: 'u2', name: 'Beto' }] as never[];
    const part = r.participationReport(ev, sch, [], users, {});
    expect(part[0]).toMatchObject({ name: 'Ana', scheduled: 2, confirmed: 1, declined: 1 });
    const pan = r.schedulePanorama(ev, sch, [], [{ id: 'p1', ministry_id: 'm', name: 'Bateria' }, { id: 'p2', ministry_id: 'm', name: 'Som' }], '2026-12-20T00:00');
    expect(pan).toHaveLength(1);
    expect(pan[0]).toMatchObject({ required: 2, filled: 1, pending: 1, declined: 1 });
    expect(pan[0].missing.map((p) => p.name)).toEqual(['Bateria']);
  });
});
