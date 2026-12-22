// Dados de DEMONSTRAÇÃO (fictícios). Músicas com letras originais de exemplo —
// cadastre o repertório real da igreja respeitando direitos autorais (ex.: licença CCLI).
import type {
  AudioConsoleProfile, ChurchEvent, DmxFixture, DmxScene, EventAvailability, EventSchedule, Ministry, PhotoPreset,
  Position, ProjectionTheme, SceneValues, ServiceItem, Song, User,
} from './types';
import type { BibleTranslation } from './bible';
import { FIXTURE_LIBRARY } from './dmx';

const now = '2026-12-15T10:00';

export const SEED_MINISTRIES: Ministry[] = [
  { id: 'min_louvor', name: 'Louvor' },
  { id: 'min_midia', name: 'Mídia' },
  { id: 'min_som', name: 'Som' },
  { id: 'min_luz', name: 'Iluminação' },
  { id: 'min_infantil', name: 'Ministério Infantil' },
];

export const SEED_POSITIONS: Position[] = [
  { id: 'pos_ministro', ministry_id: 'min_louvor', name: 'Ministro(a)' },
  { id: 'pos_vocal', ministry_id: 'min_louvor', name: 'Vocal' },
  { id: 'pos_violao', ministry_id: 'min_louvor', name: 'Violão' },
  { id: 'pos_guitarra', ministry_id: 'min_louvor', name: 'Guitarra' },
  { id: 'pos_teclado', ministry_id: 'min_louvor', name: 'Teclado' },
  { id: 'pos_baixo', ministry_id: 'min_louvor', name: 'Baixo' },
  { id: 'pos_bateria', ministry_id: 'min_louvor', name: 'Bateria' },
  { id: 'pos_backvocal', ministry_id: 'min_louvor', name: 'Backing vocal' },
  { id: 'pos_piano', ministry_id: 'min_louvor', name: 'Piano' },
  { id: 'pos_synth', ministry_id: 'min_louvor', name: 'Teclado 2 / Synth' },
  { id: 'pos_guitarra2', ministry_id: 'min_louvor', name: 'Guitarra base' },
  { id: 'pos_percussao', ministry_id: 'min_louvor', name: 'Percussão' },
  { id: 'pos_cajon', ministry_id: 'min_louvor', name: 'Cajón' },
  { id: 'pos_violino', ministry_id: 'min_louvor', name: 'Violino' },
  { id: 'pos_violoncelo', ministry_id: 'min_louvor', name: 'Violoncelo' },
  { id: 'pos_sax', ministry_id: 'min_louvor', name: 'Saxofone' },
  { id: 'pos_trompete', ministry_id: 'min_louvor', name: 'Trompete' },
  { id: 'pos_trombone', ministry_id: 'min_louvor', name: 'Trombone' },
  { id: 'pos_flauta', ministry_id: 'min_louvor', name: 'Flauta' },
  { id: 'pos_gaita', ministry_id: 'min_louvor', name: 'Gaita' },
  { id: 'pos_vs', ministry_id: 'min_louvor', name: 'Playback / VS' },
  { id: 'pos_projecao', ministry_id: 'min_midia', name: 'Projeção' },
  { id: 'pos_foto', ministry_id: 'min_midia', name: 'Fotografia' },
  { id: 'pos_transmissao', ministry_id: 'min_midia', name: 'Transmissão' },
  { id: 'pos_som', ministry_id: 'min_som', name: 'Sonoplasta' },
  { id: 'pos_inf_professor', ministry_id: 'min_infantil', name: 'Professor(a)' },
  { id: 'pos_inf_auxiliar', ministry_id: 'min_infantil', name: 'Auxiliar' },
  { id: 'pos_luz', ministry_id: 'min_luz', name: 'Iluminação' },
];

function u(id: string, name: string, role: User['role'], phone: string, ministries: string[], positions: string[], birthday?: string, extra: Partial<User> = {}): User {
  return {
    id, name, role, whatsapp_phone: phone, ministry_ids: ministries, position_ids: positions, birthday, ...extra,
    email: `${id.replace('usr_', '')}@exemplo.org`, created_at: now,
  };
}

export const SEED_USERS: User[] = [
  u('usr_marcos', 'Pr. Marcos Vieira', 'pastor', '5522999010001', ['min_louvor', 'min_midia'], ['pos_ministro'], '1975-03-02'),
  u('usr_ana', 'Ana Paula Ribeiro', 'volunteer', '5522999010002', ['min_louvor'], ['pos_ministro', 'pos_vocal'], '1990-12-19', { leader_of: ['min_louvor'] }),
  u('usr_lucas', 'Lucas Ferreira', 'volunteer', '5522999010003', ['min_midia'], ['pos_projecao', 'pos_transmissao'], undefined, { leader_of: ['min_midia'] }),
  u('usr_beatriz', 'Beatriz Costa', 'volunteer', '5522999010004', ['min_midia'], ['pos_foto', 'pos_projecao']),
  u('usr_rafael', 'Rafael Lima', 'volunteer', '5522999010005', ['min_luz'], ['pos_luz']),
  u('usr_thiago', 'Thiago Souza', 'volunteer', '5522999010006', ['min_som'], ['pos_som'], undefined, { leader_of: ['min_som'] }),
  u('usr_juliana', 'Juliana Alves', 'volunteer', '5522999010007', ['min_louvor'], ['pos_vocal']),
  u('usr_pedro', 'Pedro Henrique', 'volunteer', '5522999010008', ['min_louvor'], ['pos_violao', 'pos_guitarra']),
  u('usr_camila', 'Camila Rocha', 'volunteer', '5522999010009', ['min_louvor'], ['pos_teclado', 'pos_vocal'], '1998-12-22'),
  u('usr_gabriel', 'Gabriel Martins', 'volunteer', '5522999010010', ['min_louvor'], ['pos_bateria']),
  u('usr_mariana', 'Mariana Santos', 'volunteer', '5522999010011', ['min_louvor'], ['pos_vocal']),
  u('usr_daniel', 'Daniel Oliveira', 'volunteer', '5522999010012', ['min_louvor'], ['pos_baixo']),
  u('usr_larissa', 'Larissa Mendes', 'volunteer', '5522999010013', ['min_louvor', 'min_midia'], ['pos_vocal', 'pos_foto']),
  u('usr_felipe', 'Felipe Araújo', 'volunteer', '5522999010014', ['min_louvor', 'min_som'], ['pos_guitarra', 'pos_som']),
  u('usr_novo', 'Samuel Teixeira', 'volunteer', '5522999010015', ['min_louvor'], ['pos_violao'], undefined, { status: 'pending', requested_leader_of: [] }),
  u('usr_joao', 'João Pedro Lima', 'volunteer', '5522999010016', ['min_midia'], ['pos_foto'], undefined, { status: 'pending', requested_leader_of: ['min_midia'] }),
];

const BAND: string[] = ['pos_ministro', 'pos_vocal', 'pos_violao', 'pos_teclado', 'pos_baixo', 'pos_bateria', 'pos_projecao', 'pos_som', 'pos_luz', 'pos_foto'];

export const SEED_EVENTS: ChurchEvent[] = [
  { id: 'evt_cantata', title: 'Cantata em Barão de Aquino', date_time: '2026-12-18T19:30', duration_min: 120, status: 'published', location: 'Barão de Aquino', whatsapp_poll_id: 'poll_demo_1', required_position_ids: [...BAND, 'pos_guitarra'] },
  { id: 'evt_dom20', title: 'Culto Domingo', date_time: '2026-12-20T18:00', duration_min: 120, status: 'published', recurrence_rule: 'FREQ=WEEKLY;BYDAY=SU;COUNT=8', whatsapp_poll_id: 'poll_demo_2', required_position_ids: [...BAND, 'pos_transmissao'] },
  { id: 'evt_oracao', title: 'Culto de Oração', date_time: '2026-12-23T19:30', duration_min: 90, status: 'published', whatsapp_poll_id: 'poll_demo_3', required_position_ids: ['pos_ministro', 'pos_violao', 'pos_projecao', 'pos_som'] },
  { id: 'evt_natal', title: 'Culto de Natal', date_time: '2026-12-24T20:00', duration_min: 120, status: 'draft', required_position_ids: BAND },
];

function av(event_id: string, user_id: string, status: EventAvailability['status']): EventAvailability {
  return { id: `av_${event_id}_${user_id}`, event_id, user_id, status, source: 'whatsapp_poll', updated_at: '2026-12-16T21:14' };
}

export const SEED_AVAILABILITIES: EventAvailability[] = [
  av('evt_dom20', 'usr_ana', 'available'), av('evt_dom20', 'usr_lucas', 'available'), av('evt_dom20', 'usr_thiago', 'available'),
  av('evt_dom20', 'usr_juliana', 'available'), av('evt_dom20', 'usr_pedro', 'available'), av('evt_dom20', 'usr_gabriel', 'available'),
  av('evt_dom20', 'usr_rafael', 'available'), av('evt_dom20', 'usr_beatriz', 'available'),
  av('evt_dom20', 'usr_camila', 'unavailable'), av('evt_dom20', 'usr_daniel', 'unavailable'),
  av('evt_cantata', 'usr_ana', 'available'), av('evt_cantata', 'usr_camila', 'available'), av('evt_cantata', 'usr_mariana', 'available'),
  av('evt_cantata', 'usr_felipe', 'available'), av('evt_cantata', 'usr_gabriel', 'unavailable'), av('evt_cantata', 'usr_thiago', 'available'),
];

export const SEED_SCHEDULES: EventSchedule[] = [
  { id: 'sch_1', event_id: 'evt_dom20', user_id: 'usr_ana', position_id: 'pos_ministro', status: 'confirmed' },
  { id: 'sch_2', event_id: 'evt_dom20', user_id: 'usr_lucas', position_id: 'pos_projecao', status: 'confirmed' },
  { id: 'sch_3', event_id: 'evt_dom20', user_id: 'usr_thiago', position_id: 'pos_som', status: 'pending' },
  { id: 'sch_4', event_id: 'evt_dom20', user_id: 'usr_pedro', position_id: 'pos_violao', status: 'confirmed' },
  { id: 'sch_5', event_id: 'evt_cantata', user_id: 'usr_ana', position_id: 'pos_ministro', status: 'confirmed' },
  { id: 'sch_6', event_id: 'evt_cantata', user_id: 'usr_thiago', position_id: 'pos_som', status: 'confirmed' },
];

export const SEED_SONGS: Song[] = [
  {
    id: 'song_graca', title: 'Graça Que Alcança (exemplo)', artist: 'Ministério IBM (demo)', original_key: 'G', ibm_key: 'A', bpm: 72, time_signature: '4/4',
    lyrics_slides: [
      { label: 'Verso 1', text: 'Quando eu me perdi no caminho\nTua voz me chamou pelo nome' },
      { label: 'Verso 2', text: 'Nas noites em que eu não via\nTua luz foi a minha manhã' },
      { label: 'Refrão', text: 'Graça que alcança, amor que não cansa\nEm Ti eu encontro a paz' },
      { label: 'Refrão 2', text: 'Graça que alcança, amor que não cansa\nPra sempre eu vou Te adorar' },
      { label: 'Ponte', text: 'Santo, Santo\nDigno de toda honra' },
    ],
    chords_text: 'G        D/F#      Em7\nQuando eu me perdi no caminho\nC              G/B     D\nTua voz me chamou pelo nome\n\n[Refrão]\nC        G/B       D      Em\nGraça que alcança, amor que não cansa\nC          D          G\nEm Ti eu encontro a paz',
    youtube_url: 'https://www.youtube.com/', default_light_scene_id: 'scn_azul_ambar',
  },
  {
    id: 'song_exaltarei', title: 'Teu Nome Exaltarei (exemplo)', artist: 'Ministério IBM (demo)', original_key: 'D', ibm_key: 'D', bpm: 128, time_signature: '4/4',
    lyrics_slides: [
      { label: 'Verso 1', text: 'Levanto as mãos, levanto a voz\nCelebro o Rei que vive em nós' },
      { label: 'Pré-refrão', text: 'Toda a terra vai cantar\nToda língua confessar' },
      { label: 'Refrão', text: 'Teu nome exaltarei\nÉs Senhor, és o Rei' },
    ],
    chords_text: 'D          A\nLevanto as mãos, levanto a voz\nBm         G\nCelebro o Rei que vive em nós\n\n[Refrão]\nG     A      Bm\nTeu nome exaltarei\nG       A       D\nÉs Senhor, és o Rei',
    spotify_url: 'https://open.spotify.com/', default_light_scene_id: 'scn_agitado',
  },
  {
    id: 'song_luz', title: 'Luz da Manhã (exemplo)', artist: 'Ministério IBM (demo)', original_key: 'E', ibm_key: 'D', bpm: 64, time_signature: '6/8',
    lyrics_slides: [
      { label: 'Verso', text: 'Como a luz da manhã\nTeu amor vem me encontrar' },
      { label: 'Refrão', text: 'Aqui estou, Senhor\nMeu coração é Teu' },
    ],
    chords_text: 'E        B/D#\nComo a luz da manhã\nC#m      A\nTeu amor vem me encontrar\n\n[Refrão]\nA    B    C#m\nAqui estou, Senhor\nA     B      E\nMeu coração é Teu',
    default_light_scene_id: 'scn_intimista',
  },
];

function item(event_id: string, order_index: number, type: ServiceItem['type'], title: string, duration_sec: number, extra: Partial<ServiceItem> = {}): ServiceItem {
  return { id: `si_${event_id}_${order_index}`, event_id, order_index, type, title, duration_sec, ...extra };
}

export const SEED_SERVICE_ITEMS: ServiceItem[] = [
  item('evt_dom20', 0, 'note', 'Abertura e Boas-vindas', 300, { notes_audio: 'Mic 1 (sem fio) para o Pastor', notes_lighting: 'Cena Entrada/Recepção', notes_projection: 'Logo IBM + contagem regressiva' }),
  item('evt_dom20', 1, 'note', 'Oração', 180, { notes_audio: 'Pad de teclado baixo', notes_lighting: 'Reduzir para 40%' }),
  item('evt_dom20', 2, 'song', 'Teu Nome Exaltarei (exemplo)', 300, { song_id: 'song_exaltarei', notes_band: 'Começa só bateria + baixo', notes_audio: 'Atenção ao vocal 2 no refrão' }),
  item('evt_dom20', 3, 'song', 'Graça Que Alcança (exemplo)', 360, { song_id: 'song_graca', notes_lighting: 'Adoração Azul/Âmbar fade 3s' }),
  item('evt_dom20', 4, 'song', 'Luz da Manhã (exemplo)', 300, { song_id: 'song_luz' }),
  item('evt_dom20', 5, 'media', 'Avisos (vídeo)', 240, { notes_audio: 'Entrada de vídeo com áudio no telão', notes_lighting: 'Reduzir palco em 70%' }),
  item('evt_dom20', 6, 'note', 'Oferta', 300, { notes_band: 'Instrumental suave' }),
  item('evt_dom20', 7, 'bible', 'Leitura: João 3:16', 120, { bible_ref: 'jo 3 16', notes_audio: 'Microfone 3 para o Pastor na leitura' }),
  item('evt_dom20', 8, 'note', 'Mensagem', 2400, { notes_lighting: 'Palavra/Pregação', notes_audio: 'Headset do pregador' }),
  item('evt_dom20', 9, 'note', 'Encerramento e Bênção', 180),
  item('evt_cantata', 0, 'note', 'Abertura da Cantata', 300),
  item('evt_cantata', 1, 'song', 'Luz da Manhã (exemplo)', 300, { song_id: 'song_luz' }),
  item('evt_cantata', 2, 'song', 'Graça Que Alcança (exemplo)', 360, { song_id: 'song_graca' }),
];

export const SEED_THEMES: ProjectionTheme[] = [
  { id: 'th_main', name: 'Telão — Padrão IBM', font_family: 'Inter, system-ui, sans-serif', font_size: 64, text_color: '#ffffff', bg_color: '#0b1d3a', alignment: 'center', layout_type: 'main' },
  { id: 'th_stage', name: 'Retorno de Palco', font_family: 'Inter, system-ui, sans-serif', font_size: 56, text_color: '#ffffff', bg_color: '#000000', alignment: 'top', layout_type: 'stage' },
  { id: 'th_lower', name: 'Lower Third (OBS)', font_family: 'Inter, system-ui, sans-serif', font_size: 40, text_color: '#ffffff', bg_color: 'transparent', alignment: 'bottom', layout_type: 'lower_third' },
];

// ---------------------- Iluminação ----------------------
function fx(id: string, name: string, type: DmxFixture['type'], start: number, group: string, x: number, y: number): DmxFixture {
  return { id, name, type, universe: 0, start_channel: start, channel_map: FIXTURE_LIBRARY[type].channels, group, stage_x: x, stage_y: y };
}

export const SEED_FIXTURES: DmxFixture[] = [
  fx('fx_f1', 'Frente 1', 'par_rgbw', 1, 'Frente', 0.15, 0.82),
  fx('fx_f2', 'Frente 2', 'par_rgbw', 6, 'Frente', 0.32, 0.86),
  fx('fx_f3', 'Frente 3', 'par_rgbw', 11, 'Frente', 0.5, 0.88),
  fx('fx_f4', 'Frente 4', 'par_rgbw', 16, 'Frente', 0.68, 0.86),
  fx('fx_f5', 'Frente 5', 'par_rgbw', 21, 'Frente', 0.85, 0.82),
  fx('fx_c1', 'Contra 1', 'par_rgbwauv', 26, 'Contra', 0.2, 0.18),
  fx('fx_c2', 'Contra 2', 'par_rgbwauv', 33, 'Contra', 0.4, 0.14),
  fx('fx_c3', 'Contra 3', 'par_rgbwauv', 40, 'Contra', 0.6, 0.14),
  fx('fx_c4', 'Contra 4', 'par_rgbwauv', 47, 'Contra', 0.8, 0.18),
  fx('fx_mh1', 'Moving 1', 'moving_head', 54, 'Moving', 0.3, 0.38),
  fx('fx_mh2', 'Moving 2', 'moving_head', 63, 'Moving', 0.7, 0.38),
  fx('fx_rib', 'Ribalta', 'ribalta', 72, 'Ribalta', 0.5, 0.62),
];

function group(ids: string[], v: Partial<Record<string, number>>): SceneValues {
  return Object.fromEntries(ids.map((id) => [id, { ...v }]));
}
const FRONT = ['fx_f1', 'fx_f2', 'fx_f3', 'fx_f4', 'fx_f5'];
const BACK = ['fx_c1', 'fx_c2', 'fx_c3', 'fx_c4'];
const MH = ['fx_mh1', 'fx_mh2'];

export const SEED_SCENES: DmxScene[] = [
  { id: 'scn_entrada', name: 'Entrada/Recepção', category: 'scene', fade_in_ms: 2000, shortcut_key: 'F1', color_tag: '#f59e0b',
    channel_values: { ...group(FRONT, { dimmer: 200, red: 255, green: 180, blue: 90, white: 120 }), ...group(BACK, { dimmer: 180, red: 255, green: 120, blue: 0, amber: 200 }), fx_rib: { dimmer: 150, red: 255, green: 140, blue: 40 } } },
  { id: 'scn_agitado', name: 'Louvor Agitado', category: 'scene', fade_in_ms: 800, shortcut_key: 'F2', color_tag: '#ef4444',
    channel_values: { ...group(FRONT, { dimmer: 230, red: 255, green: 255, blue: 255, white: 200 }), ...group(BACK, { dimmer: 255, red: 255, green: 0, blue: 120, uv: 80 }), ...group(MH, { dimmer: 255, pan: 90, tilt: 60, speed: 0 }) } },
  { id: 'scn_intimista', name: 'Adoração Intimista', category: 'scene', fade_in_ms: 4000, shortcut_key: 'F3', color_tag: '#6366f1',
    channel_values: { ...group(FRONT, { dimmer: 90, red: 120, green: 100, blue: 255, white: 30 }), ...group(BACK, { dimmer: 200, red: 40, green: 0, blue: 255, uv: 160 }), fx_rib: { dimmer: 60, red: 0, green: 0, blue: 255 } } },
  { id: 'scn_azul_ambar', name: 'Adoração Azul/Âmbar', category: 'scene', fade_in_ms: 3000, shortcut_key: 'F4', color_tag: '#0ea5e9',
    channel_values: { ...group(FRONT, { dimmer: 140, red: 255, green: 150, blue: 40, white: 60 }), ...group(BACK, { dimmer: 230, red: 0, green: 60, blue: 255, amber: 0 }), ...group(MH, { dimmer: 140, pan: 128, tilt: 100 }) } },
  { id: 'scn_palavra', name: 'Palavra/Pregação', category: 'scene', fade_in_ms: 3000, shortcut_key: 'F5', color_tag: '#e5e7eb',
    channel_values: { ...group(FRONT, { dimmer: 255, red: 255, green: 230, blue: 200, white: 255 }), ...group(BACK, { dimmer: 60, red: 255, green: 160, blue: 60, amber: 120 }) } },
  { id: 'scn_celebra', name: 'Chase Celebração', category: 'chase', fade_in_ms: 0, shortcut_key: 'F6', color_tag: '#22c55e', channel_values: {},
    steps: [
      { ...group(BACK, { dimmer: 255, red: 255, green: 0, blue: 0 }), ...group(FRONT, { dimmer: 160, white: 200 }) },
      { ...group(BACK, { dimmer: 255, red: 0, green: 255, blue: 0 }), ...group(FRONT, { dimmer: 160, white: 200 }) },
      { ...group(BACK, { dimmer: 255, red: 0, green: 0, blue: 255 }), ...group(FRONT, { dimmer: 160, white: 200 }) },
      { ...group(BACK, { dimmer: 255, red: 255, green: 0, blue: 255 }), ...group(FRONT, { dimmer: 160, white: 200 }) },
    ] },
];

export const MH_POSITION_PRESETS = [
  { name: 'Púlpito', pan: 128, tilt: 150 },
  { name: 'Banda', pan: 100, tilt: 120 },
  { name: 'Teto', pan: 128, tilt: 10 },
  { name: 'Público', pan: 128, tilt: 220 },
];

export const SEED_AUDIO_PROFILES: AudioConsoleProfile[] = [
  { id: 'aud_ibm', name: 'IBM — Templo', model: 'Duonn Axios 24', ip_address: '192.168.1.100', port: 80, is_default: true },
  { id: 'aud_ext', name: 'Eventos externos (roteador portátil)', model: 'Duonn Axios 24', ip_address: '10.0.0.50', port: 80, is_default: false },
];

export const SEED_PRESETS: PhotoPreset[] = [
  { id: 'pp_quente', name: 'Culto Noite — Luz Quente', created_at: now, adjustments: { exposure: 0.35, contrast: 12, highlights: -30, shadows: 25, temperature: -18, vibrance: 15, noise_reduction: 20 } },
  { id: 'pp_cantata', name: 'Cantata', created_at: now, adjustments: { exposure: 0.2, contrast: 20, shadows: 15, blacks: -10, vibrance: 25, saturation: 5, sharpness: 25 } },
  { id: 'pp_pb', name: 'P&B Clássico', created_at: now, adjustments: { saturation: -100, contrast: 25, blacks: -15, sharpness: 20 } },
];

/**
 * AMOSTRA de Bíblia para demonstração (poucos versículos, texto no estilo Almeida).
 * Confira o texto e importe o arquivo completo de uma tradução que a igreja tenha licença para usar.
 */
function sparse(entries: Record<number, string>): string[] {
  const max = Math.max(...Object.keys(entries).map(Number));
  return Array.from({ length: max }, (_, i) => entries[i + 1] ?? '');
}
function bookWith(chapters: Record<number, Record<number, string>>): { chapters: string[][] } {
  const max = Math.max(...Object.keys(chapters).map(Number));
  return { chapters: Array.from({ length: max }, (_, i) => (chapters[i + 1] ? sparse(chapters[i + 1]) : [])) };
}
const EMPTY = { chapters: [] as string[][] };
export const SAMPLE_BIBLE: BibleTranslation = {
  id: 'AMOSTRA',
  name: 'Amostra (demonstração)',
  books: Array.from({ length: 66 }, (_, i) => {
    if (i === 0) return bookWith({ 1: { 1: 'No princípio, criou Deus os céus e a terra.' } });
    if (i === 18) return bookWith({ 23: {
      1: 'O Senhor é o meu pastor; nada me faltará.',
      2: 'Deitar-me faz em verdes pastos, guia-me mansamente a águas tranquilas.',
      3: 'Refrigera a minha alma; guia-me pelas veredas da justiça, por amor do seu nome.',
    } });
    if (i === 42) return bookWith({
      3: { 16: 'Porque Deus amou o mundo de tal maneira que deu o seu Filho unigênito, para que todo aquele que nele crê não pereça, mas tenha a vida eterna.' },
      14: { 6: 'Disse-lhe Jesus: Eu sou o caminho, e a verdade, e a vida. Ninguém vem ao Pai senão por mim.' },
    });
    if (i === 49) return bookWith({ 4: { 13: 'Posso todas as coisas naquele que me fortalece.' } });
    return EMPTY;
  }),
};
