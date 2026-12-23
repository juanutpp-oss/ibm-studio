// Tipos espelhando o Core Schema (Seção 7 do blueprint) — mantenha em sincronia com supabase/migrations.

export type ID = string;

export type Role =
  | 'admin' // Administrador Geral (dono do app) — acesso total
  | 'pastor' // Pastor — autoridade máxima, acesso total
  | 'leader' // (antigo) Líder de Louvor — hoje use leader_of
  | 'media' // Operador de Mídia (Projeção / Fotografia)
  | 'lighting' // Operador de Iluminação
  | 'audio' // Operador de Som (Sonoplasta)
  | 'volunteer'; // Membro (áreas pelas funções)

export type MemberStatus = 'pending' | 'active' | 'inactive';

export interface User {
  id: ID;
  name: string;
  email: string;
  whatsapp_phone: string; // E.164 sem '+', ex: 5522999990000
  birthday?: string; // YYYY-MM-DD
  avatar_url?: string;
  role: Role;
  ministry_ids: ID[];
  position_ids: ID[]; // funções que a pessoa sabe exercer
  /** Áreas (ministérios) que a pessoa LIDERA — só Pastor/Admin definem. */
  leader_of?: ID[];
  /** Áreas em que a pessoa pediu para ser líder no cadastro (aguardando o Pastor/Admin). */
  requested_leader_of?: ID[];
  /** pending = aguardando aprovação; inactive = recusado/removido. Sem valor = ativo. */
  status?: MemberStatus;
  /** Conta do Telegram ligada pelo bot (só leitura no app). */
  telegram_id?: number | null;
  telegram_username?: string | null;
  created_at: string;
}

export interface Ministry {
  id: ID;
  name: string;
  description?: string;
}

export interface Position {
  id: ID;
  ministry_id: ID;
  name: string;
}

export type EventStatus = 'draft' | 'published' | 'done' | 'cancelled';

export interface ChurchEvent {
  id: ID;
  title: string;
  date_time: string; // ISO local, ex: 2026-12-20T18:00
  duration_min: number;
  recurrence_rule?: string; // RRULE simplificada: FREQ=WEEKLY;BYDAY=SU
  status: EventStatus;
  location?: string;
  whatsapp_poll_id?: string;
  whatsapp_group_jid?: string;
  telegram_poll_id?: string | null;
  required_position_ids: ID[];
}

export type AvailabilityStatus = 'available' | 'unavailable' | 'uncertain';

export interface EventAvailability {
  id: ID;
  event_id: ID;
  user_id: ID;
  status: AvailabilityStatus;
  source: 'whatsapp_poll' | 'app';
  updated_at: string;
}

export type ScheduleStatus = 'pending' | 'confirmed' | 'declined';

export interface EventSchedule {
  id: ID;
  event_id: ID;
  user_id: ID;
  position_id: ID;
  status: ScheduleStatus;
  decline_reason?: string;
}

export type ServiceItemType = 'song' | 'media' | 'bible' | 'note';

export interface ServiceItem {
  id: ID;
  event_id: ID;
  order_index: number;
  /** Bloco ao qual este item pertence (ex.: música dentro de "Bloco de Louvor"). Vazio = é um bloco. */
  parent_id?: ID | null;
  type: ServiceItemType;
  title: string;
  duration_sec: number;
  song_id?: ID;
  /** Tom em que a música será tocada NESTE culto (vazio = tom da versão). */
  song_key?: string;
  /** Versão da música escolhida para este culto (vazio = 1ª versão). */
  version_id?: ID;
  /** Quem puxa/ministra a música neste culto. */
  lead_user_id?: ID;
  bible_ref?: string;
  media_url?: string;
  notes_projection?: string;
  notes_lighting?: string;
  notes_audio?: string;
  notes_band?: string;
}

export interface WhatsappConfig {
  id: ID;
  instance_name: string;
  group_jid: string;
  group_name: string;
  connection_status: 'connected' | 'disconnected';
  updated_at: string;
}

export interface LyricSlide {
  label: string; // "Verso 1", "Refrão"...
  text: string;
}

export interface Song {
  id: ID;
  title: string;
  artist: string;
  original_key: string;
  ibm_key: string;
  bpm: number;
  time_signature: string; // "4/4"
  lyrics_slides: LyricSlide[];
  chords_text: string;
  /** Ordem de apresentação: índices de lyrics_slides (pode repetir o refrão). Vazio = ordem normal. */
  arrangement?: number[] | null;
  youtube_url?: string;
  spotify_url?: string;
  default_light_scene_id?: ID;
  /** Capa (URL do Deezer, arquivo enviado ou data URL no modo demonstração). */
  cover_url?: string;
  /** Observações gerais (até 150 caracteres). */
  notes?: string;
  /** Pasta do repertório (ex.: "Natal", "Ceia"). */
  folder?: string;
  deezer_id?: string;
  /** Versões (Original, Acústico, Tom da Ana...). Vazio = uma "Original" derivada dos campos acima. */
  versions?: SongVersion[];
}

export interface SongReference { label: string; url: string }

export interface SongAttachment {
  name: string;
  /** Caminho no Storage do Supabase (bucket song-files) ou data URL no modo demonstração. */
  path: string;
  size?: number;
  mime?: string;
}

export interface SongVersion {
  id: ID;
  name: string; // até 20 caracteres
  tags: string[]; // classificações: Louvor, Adoração...
  notes: string; // até 150 caracteres
  key: string;
  bpm: number;
  time_signature?: string;
  duration_sec: number;
  refs: { lyrics?: string; chords?: string; audio?: string; video?: string };
  extra_refs: SongReference[];
  /** Cifra própria (acordes acima da letra ou [C] inline). */
  chords_text?: string;
  /** Tom em que a CIFRA está escrita (pode ser diferente de `key`, o tom de execução). Vazio = detectar. */
  chords_key?: string;
  /** SHA-256 do arquivo de cifra importado (evita importar o mesmo arquivo duas vezes). */
  source_hash?: string;
  attachments: SongAttachment[];
}

export interface ProjectionTheme {
  id: ID;
  name: string;
  font_family: string;
  font_size: number;
  text_color: string;
  bg_media_url?: string;
  bg_color: string;
  alignment: 'center' | 'bottom' | 'top';
  layout_type: 'main' | 'stage' | 'lower_third';
  /** Ajustes extras do editor de temas (coluna jsonb "style", migração 0005). */
  style?: ThemeStyle;
}

export interface ThemeStyle {
  uppercase?: boolean;
  weight?: number; // 400–900
  shadow?: boolean;
  text_align?: 'left' | 'center' | 'right';
  line_height?: number; // 1.0–1.8
  ref_scale?: number; // tamanho da referência bíblica (0.3–1)
  /** Escurece a imagem de fundo (0–0.8) para dar leitura. */
  bg_dim?: number;
  /** Caixa atrás do texto (cor com transparência), ex.: "rgba(0,0,0,.45)". */
  box?: string;
  /** Rodapé com "Título — Artista" nas letras. */
  footer?: boolean;
  /** Fonte do Google Fonts (nome da família); carregada sob demanda. */
  google_font?: string;
  italic?: boolean;
  letter_spacing?: number; // px no telão 1920×1080
  /** Contorno das letras. */
  outline_width?: number; // 0–12 px
  outline_color?: string;
  /** Sombra (cor, desfoque e deslocamento). */
  shadow_color?: string;
  shadow_blur?: number;
  shadow_offset?: number;
  /** Brilho em volta das letras. */
  glow_color?: string;
  glow_size?: number;
  /** Margens da área do texto (px no telão 1920×1080). */
  margin?: { top: number; right: number; bottom: number; left: number };
  /** Caixa de fundo atrás do texto. */
  box_radius?: number;
  box_padding?: number;
  /** Estilo dos comentários (linhas "--assim--" na letra). */
  comment_color?: string;
  comment_scale?: number; // 0.4–1
  comment_italic?: boolean;
  comment_bold?: boolean;
  /** Comentários ("--Só voz--") também no telão da igreja. Padrão: só no retorno de palco. */
  comment_on_main?: boolean;
}

export interface PhotoAdjustments {
  exposure: number; // -3..3 EV
  contrast: number; // -100..100
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  temperature: number; // -100..100 (frio..quente)
  tint: number; // -100..100 (verde..magenta)
  vibrance: number;
  saturation: number;
  sharpness: number; // 0..100
  noise_reduction: number; // 0..100
  rotation: number; // -45..45 graus (endireitar)
  crop_aspect: 'free' | 'original' | '1:1' | '4:5' | '16:9' | '3:2';
  crop_zoom: number; // 1..3
  watermark: boolean;
}

export interface PhotoPreset {
  id: ID;
  name: string;
  adjustments: Partial<PhotoAdjustments>;
  created_by?: ID;
  created_at: string;
}

export type PhotoSessionStatus = 'editing' | 'ready_for_cloud' | 'uploading' | 'uploaded';

export interface PhotoSession {
  id: ID;
  event_id?: ID;
  folder_name: string;
  total_photos: number;
  edited_photos: number;
  status: PhotoSessionStatus;
  terabox_folder_url?: string;
  uploaded_at?: string;
}

export type FixtureType = 'par_rgb' | 'par_rgbw' | 'par_rgbwauv' | 'moving_head' | 'ribalta' | 'strobo' | 'dimmer';

export type ChannelFunction =
  | 'dimmer' | 'red' | 'green' | 'blue' | 'white' | 'amber' | 'uv'
  | 'pan' | 'pan_fine' | 'tilt' | 'tilt_fine' | 'speed' | 'strobe' | 'color_wheel' | 'gobo' | 'other';

export interface DmxFixture {
  id: ID;
  name: string;
  type: FixtureType;
  universe: number;
  start_channel: number; // 1..512
  channel_map: ChannelFunction[];
  group?: string; // "Frente", "Contra", "Ribalta"...
  stage_x?: number; // 0..1 para o preview do palco
  stage_y?: number;
}

/** Valores de uma cena: fixtureId -> função -> 0..255 */
export type SceneValues = Record<ID, Partial<Record<ChannelFunction, number>>>;

export interface DmxScene {
  id: ID;
  name: string;
  category: 'scene' | 'subscene' | 'chase';
  fade_in_ms: number;
  channel_values: SceneValues;
  /** Para chases: sequência de passos */
  steps?: SceneValues[];
  shortcut_key?: string; // "F1", "q"...
  color_tag: string;
}

export interface AudioConsoleProfile {
  id: ID;
  name: string;
  model: 'Duonn Axios 24';
  ip_address: string;
  port?: number;
  path?: string;
  is_default: boolean;
  last_connected_at?: string;
}

export interface AppNotification {
  id: ID;
  title: string;
  body: string;
  created_at: string;
  read: boolean;
  event_id?: ID;
}
