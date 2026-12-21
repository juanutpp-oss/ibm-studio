-- v0.15: chat da equipe (texto por dia + chamada de voz) e sugestões de música para o roteiro.
-- Seguro rodar mais de uma vez. Precisa do SQL 0008 (my_role só para cadastro ativo, is_supreme, my_leads).

-- ---------------------------------------------------------------- mensagens
create table if not exists public.chat_messages (
  id text primary key default gen_random_uuid()::text,
  user_id text not null references public.users(id) on delete cascade,
  body text not null default '' check (length(body) <= 2000),
  song_id text,           -- mensagem com música (/música)
  song_key text,
  event_id text references public.events(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_created_idx on public.chat_messages (created_at desc);
alter table public.chat_messages enable row level security;

drop policy if exists chat_read on public.chat_messages;
create policy chat_read on public.chat_messages for select to authenticated using (public.my_role() is not null);
drop policy if exists chat_insert on public.chat_messages;
create policy chat_insert on public.chat_messages for insert to authenticated
  with check (public.my_role() is not null and user_id = public.my_user_id());
drop policy if exists chat_delete on public.chat_messages;
create policy chat_delete on public.chat_messages for delete to authenticated
  using (user_id = public.my_user_id() or public.is_supreme());

-- ---------------------------------------------------------------- sugestões de música (membro sugere, líder do louvor aprova)
create table if not exists public.song_suggestions (
  id text primary key default gen_random_uuid()::text,
  event_id text not null references public.events(id) on delete cascade,
  song_id text not null,
  song_key text,
  suggested_by text not null references public.users(id) on delete cascade,
  message_id text references public.chat_messages(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_by text references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.song_suggestions enable row level security;

drop policy if exists sugg_read on public.song_suggestions;
create policy sugg_read on public.song_suggestions for select to authenticated using (public.my_role() is not null);
drop policy if exists sugg_insert on public.song_suggestions;
create policy sugg_insert on public.song_suggestions for insert to authenticated
  with check (public.my_role() is not null and suggested_by = public.my_user_id() and status = 'pending');
drop policy if exists sugg_decide on public.song_suggestions;
create policy sugg_decide on public.song_suggestions for update to authenticated
  using ('min_louvor' = any(public.my_leads())) with check ('min_louvor' = any(public.my_leads()));
drop policy if exists sugg_delete on public.song_suggestions;
create policy sugg_delete on public.song_suggestions for delete to authenticated
  using ((suggested_by = public.my_user_id() and status = 'pending') or 'min_louvor' = any(public.my_leads()));

-- ---------------------------------------------------------------- chamada de voz (sinalização WebRTC)
-- Quem está na chamada (cada aparelho atualiza a cada ~10 s; some depois de ~25 s sem sinal).
create table if not exists public.voice_presence (
  peer_id text primary key,
  user_id text not null references public.users(id) on delete cascade,
  muted boolean not null default false,
  last_seen timestamptz not null default now()
);
alter table public.voice_presence enable row level security;
drop policy if exists voice_presence_read on public.voice_presence;
create policy voice_presence_read on public.voice_presence for select to authenticated using (public.my_role() is not null);
drop policy if exists voice_presence_own on public.voice_presence;
create policy voice_presence_own on public.voice_presence for all to authenticated
  using (user_id = public.my_user_id()) with check (public.my_role() is not null and user_id = public.my_user_id());

-- Recados entre dois aparelhos (oferta/resposta/ICE). Cada um só lê o que foi mandado para ele.
create table if not exists public.voice_signals (
  id bigint generated always as identity primary key,
  from_peer text not null,
  to_peer text not null,
  from_user text not null references public.users(id) on delete cascade,
  to_user text not null references public.users(id) on delete cascade,
  kind text not null check (kind in ('offer','answer','ice')),
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists voice_signals_created_idx on public.voice_signals (created_at);
alter table public.voice_signals enable row level security;
drop policy if exists voice_signals_read on public.voice_signals;
create policy voice_signals_read on public.voice_signals for select to authenticated
  using (to_user = public.my_user_id() and public.my_role() is not null);
drop policy if exists voice_signals_send on public.voice_signals;
create policy voice_signals_send on public.voice_signals for insert to authenticated
  with check (from_user = public.my_user_id() and public.my_role() is not null);

-- Limpeza automática: recados com mais de 10 min e presenças paradas há mais de 1 h.
create or replace function public.voice_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.voice_signals where created_at < now() - interval '10 minutes';
  delete from public.voice_presence where last_seen < now() - interval '1 hour';
  return new;
end $$;
drop trigger if exists voice_cleanup_trg on public.voice_signals;
create trigger voice_cleanup_trg after insert on public.voice_signals for each statement execute function public.voice_cleanup();

-- ---------------------------------------------------------------- tempo real
do $$
declare t text;
begin
  foreach t in array array['chat_messages','song_suggestions','voice_presence','voice_signals'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; when undefined_object then raise notice 'publicação supabase_realtime não existe (ok fora do Supabase)';
    end;
  end loop;
end $$;

notify pgrst, 'reload schema';
