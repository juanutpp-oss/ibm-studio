-- IBM Studio — schema inicial (Supabase / PostgreSQL)
-- Nomes de colunas iguais aos tipos de packages/core/src/types.ts.
-- Diferenças em relação ao blueprint: colunas *_json viraram jsonb sem o sufixo
-- (lyrics_slides, channel_map, channel_values, adjustments) e "values" virou channel_values (palavra reservada).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- usuários
create table public.ministries (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  description text
);

create table public.roles_positions (
  id text primary key default gen_random_uuid()::text,
  ministry_id text not null references public.ministries(id) on delete cascade,
  name text not null
);

create table public.users (
  id text primary key default gen_random_uuid()::text,
  auth_user_id uuid unique references auth.users(id) on delete set null,
  name text not null,
  email text not null,
  whatsapp_phone text not null check (whatsapp_phone ~ '^[0-9]{12,15}$'), -- E.164 sem '+', obrigatório p/ o bot
  birthday date,
  avatar_url text,
  role text not null default 'volunteer' check (role in ('admin','leader','media','lighting','audio','volunteer')),
  ministry_ids text[] not null default '{}',
  position_ids text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index users_phone_idx on public.users (whatsapp_phone);

-- Papel do usuário logado (usado nas políticas RLS)
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.users where auth_user_id = auth.uid()
$$;
create or replace function public.my_user_id() returns text
language sql stable security definer set search_path = public as $$
  select id from public.users where auth_user_id = auth.uid()
$$;

-- ---------------------------------------------------------------- escala
create table public.events (
  id text primary key default gen_random_uuid()::text,
  title text not null,
  date_time timestamp not null,               -- horário local de Nova Friburgo (sem fuso)
  duration_min int not null default 120,
  recurrence_rule text,
  status text not null default 'published' check (status in ('draft','published','done','cancelled')),
  location text,
  whatsapp_poll_id text,
  whatsapp_group_jid text,
  required_position_ids text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index events_poll_idx on public.events (whatsapp_poll_id);

create table public.event_availabilities (
  id text primary key default gen_random_uuid()::text,
  event_id text not null references public.events(id) on delete cascade,
  user_id text not null references public.users(id) on delete cascade,
  status text not null check (status in ('available','unavailable','uncertain')),
  source text not null default 'app' check (source in ('whatsapp_poll','app')),
  updated_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create table public.event_schedules (
  id text primary key default gen_random_uuid()::text,
  event_id text not null references public.events(id) on delete cascade,
  user_id text not null references public.users(id) on delete cascade,
  position_id text not null references public.roles_positions(id),
  status text not null default 'pending' check (status in ('pending','confirmed','declined')),
  decline_reason text
);

create table public.service_items (
  id text primary key default gen_random_uuid()::text,
  event_id text not null references public.events(id) on delete cascade,
  order_index int not null,
  type text not null check (type in ('song','media','bible','note')),
  title text not null,
  duration_sec int not null default 0,
  song_id text,
  bible_ref text,
  media_url text,
  notes_projection text,
  notes_lighting text,
  notes_audio text,
  notes_band text
);

create table public.whatsapp_config (
  id text primary key default 'default',
  instance_name text not null,
  group_jid text,
  group_name text not null default 'Escala IBM',
  connection_status text not null default 'disconnected' check (connection_status in ('connected','disconnected')),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- repertório / projeção
create table public.songs (
  id text primary key default gen_random_uuid()::text,
  title text not null,
  artist text not null default '',
  original_key text not null default 'C',
  ibm_key text not null default 'C',
  bpm int not null default 72,
  time_signature text not null default '4/4',
  lyrics_slides jsonb not null default '[]',
  chords_text text not null default '',
  youtube_url text,
  spotify_url text,
  default_light_scene_id text
);

create table public.projection_themes (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  font_family text not null,
  font_size int not null,
  text_color text not null,
  bg_media_url text,
  bg_color text not null default '#000000',
  alignment text not null default 'center',
  layout_type text not null check (layout_type in ('main','stage','lower_third'))
);

-- ---------------------------------------------------------------- fotografia
create table public.photo_presets (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  adjustments jsonb not null,
  created_by text references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.photo_sessions (
  id text primary key default gen_random_uuid()::text,
  event_id text references public.events(id) on delete set null,
  folder_name text not null,
  total_photos int not null default 0,
  edited_photos int not null default 0,
  status text not null default 'editing' check (status in ('editing','ready_for_cloud','uploading','uploaded')),
  terabox_folder_url text,
  uploaded_at timestamptz
);

-- Token deve ser guardado no Supabase Vault (pendente); aqui fica apenas a referência.
create table public.terabox_config (
  id text primary key default 'default',
  root_share_url text not null,
  account_email text,
  auth_token_encrypted text,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- iluminação / som
create table public.dmx_fixtures (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  type text not null,
  universe int not null default 0,
  start_channel int not null check (start_channel between 1 and 512),
  channel_map jsonb not null,
  "group" text,
  stage_x real,
  stage_y real
);

create table public.dmx_scenes (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  category text not null default 'scene' check (category in ('scene','subscene','chase')),
  fade_in_ms int not null default 0,
  channel_values jsonb not null default '{}',
  steps jsonb,
  shortcut_key text,
  color_tag text not null default '#8b5cf6'
);

create table public.audio_console_profiles (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  model text not null default 'Duonn Axios 24',
  ip_address inet not null,
  port int,
  path text,
  is_default boolean not null default false,
  last_connected_at timestamptz
);

-- ---------------------------------------------------------------- notificações
create table public.notifications (
  id text primary key default gen_random_uuid()::text,
  user_id text references public.users(id) on delete cascade,
  title text not null,
  body text not null,
  event_id text references public.events(id) on delete cascade,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

-- Notifica líderes/admins quando a disponibilidade muda (voto no WhatsApp ou no app)
create or replace function public.notify_availability() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_user text; v_event text; v_label text;
begin
  if tg_op = 'UPDATE' and new.status = old.status then return new; end if;
  select name into v_user from users where id = new.user_id;
  select title || ' (' || to_char(date_time, 'DD/MM') || ')' into v_event from events where id = new.event_id;
  v_label := case new.status when 'available' then 'Vou estar' when 'unavailable' then 'Não posso ir' else '(Incerto)' end;
  insert into notifications (user_id, title, body, event_id)
  select u.id, 'Disponibilidade atualizada', v_user || ': ' || v_label || ' — ' || v_event, new.event_id
  from users u where u.role in ('admin','leader');
  return new;
end $$;
create trigger trg_notify_availability after insert or update on public.event_availabilities
for each row execute function public.notify_availability();

-- ---------------------------------------------------------------- RLS
alter table public.ministries enable row level security;
alter table public.roles_positions enable row level security;
alter table public.users enable row level security;
alter table public.events enable row level security;
alter table public.event_availabilities enable row level security;
alter table public.event_schedules enable row level security;
alter table public.service_items enable row level security;
alter table public.whatsapp_config enable row level security;
alter table public.songs enable row level security;
alter table public.projection_themes enable row level security;
alter table public.photo_presets enable row level security;
alter table public.photo_sessions enable row level security;
alter table public.terabox_config enable row level security;
alter table public.dmx_fixtures enable row level security;
alter table public.dmx_scenes enable row level security;
alter table public.audio_console_profiles enable row level security;
alter table public.notifications enable row level security;

-- Leitura: qualquer membro autenticado cadastrado
do $$
declare t text;
begin
  foreach t in array array['ministries','roles_positions','users','events','event_availabilities','event_schedules','service_items',
                           'songs','projection_themes','photo_presets','photo_sessions','dmx_fixtures','dmx_scenes','audio_console_profiles']
  loop
    execute format('create policy "%1$s_read" on public.%1$I for select to authenticated using (public.my_role() is not null)', t);
  end loop;
end $$;

-- Escrita por perfil
create policy users_admin on public.users for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy users_self on public.users for update to authenticated using (auth_user_id = auth.uid()) with check (auth_user_id = auth.uid() and role = public.my_role());

create policy events_write on public.events for all to authenticated using (public.my_role() in ('admin','leader')) with check (public.my_role() in ('admin','leader'));
create policy items_write on public.service_items for all to authenticated using (public.my_role() in ('admin','leader')) with check (public.my_role() in ('admin','leader'));
create policy songs_write on public.songs for all to authenticated using (public.my_role() in ('admin','leader')) with check (public.my_role() in ('admin','leader'));

create policy sched_leader on public.event_schedules for all to authenticated using (public.my_role() in ('admin','leader')) with check (public.my_role() in ('admin','leader'));
create policy sched_self on public.event_schedules for update to authenticated using (user_id = public.my_user_id()) with check (user_id = public.my_user_id());

create policy avail_leader on public.event_availabilities for all to authenticated using (public.my_role() in ('admin','leader')) with check (public.my_role() in ('admin','leader'));
create policy avail_self on public.event_availabilities for all to authenticated using (user_id = public.my_user_id()) with check (user_id = public.my_user_id());

create policy themes_write on public.projection_themes for all to authenticated using (public.my_role() in ('admin','media')) with check (public.my_role() in ('admin','media'));
create policy presets_write on public.photo_presets for all to authenticated using (public.my_role() in ('admin','media')) with check (public.my_role() in ('admin','media'));
create policy photo_sessions_write on public.photo_sessions for all to authenticated using (public.my_role() in ('admin','media')) with check (public.my_role() in ('admin','media'));
create policy fixtures_write on public.dmx_fixtures for all to authenticated using (public.my_role() in ('admin','lighting')) with check (public.my_role() in ('admin','lighting'));
create policy scenes_write on public.dmx_scenes for all to authenticated using (public.my_role() in ('admin','lighting')) with check (public.my_role() in ('admin','lighting'));
create policy audio_write on public.audio_console_profiles for all to authenticated using (public.my_role() in ('admin','audio')) with check (public.my_role() in ('admin','audio'));

create policy wa_admin on public.whatsapp_config for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy tb_admin on public.terabox_config for all to authenticated using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

create policy notif_own on public.notifications for all to authenticated using (user_id = public.my_user_id()) with check (user_id = public.my_user_id());
-- O serviço do bot usa a service_role key, que ignora RLS.

-- ---------------------------------------------------------------- Realtime
alter publication supabase_realtime add table public.events, public.event_availabilities, public.event_schedules,
  public.service_items, public.songs, public.notifications;
