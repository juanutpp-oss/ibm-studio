-- v0.16: configuração compartilhada (Drive de Cifras), bot do Telegram (enquetes de escala) e vínculo de contas.
-- Seguro rodar mais de uma vez. Precisa do SQL 0008.
-- O TOKEN DO BOT NÃO FICA AQUI: vai nos "Secrets" da Edge Function (TELEGRAM_BOT_TOKEN), no painel do Supabase.

-- ---------------------------------------------------------------- configuração do app (vale para todos os aparelhos)
create table if not exists public.app_config (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.app_config enable row level security;
drop policy if exists config_read on public.app_config;
create policy config_read on public.app_config for select to authenticated using (public.my_role() is not null);
drop policy if exists config_write on public.app_config;
create policy config_write on public.app_config for all to authenticated using (public.is_supreme()) with check (public.is_supreme());

-- ---------------------------------------------------------------- Telegram
alter table public.users add column if not exists telegram_id bigint;
alter table public.users add column if not exists telegram_username text;
create unique index if not exists users_telegram_id_key on public.users (telegram_id) where telegram_id is not null;

-- O vínculo da conta é gravado só pela Edge Function (chave de serviço). Pela API normal o campo é mantido como está
-- (o app grava o cadastro inteiro; uma cópia antiga não pode apagar nem trocar o vínculo). Desvincular: telegram_unlink().
create or replace function public.users_guard_telegram() returns trigger
language plpgsql as $$
begin
  if coalesce(current_setting('ibm.bypass', true), '') = 'on' or current_user in ('service_role', 'postgres', 'supabase_admin') then return new; end if;
  new.telegram_id := old.telegram_id;
  new.telegram_username := old.telegram_username;
  return new;
end $$;
drop trigger if exists users_guard_telegram_trg on public.users;
create trigger users_guard_telegram_trg before update on public.users for each row execute function public.users_guard_telegram();

create or replace function public.telegram_unlink() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform set_config('ibm.bypass', 'on', true);
  update public.users set telegram_id = null, telegram_username = null where id = public.my_user_id();
end $$;
revoke all on function public.telegram_unlink() from public, anon;
grant execute on function public.telegram_unlink() to authenticated;

-- Código de uso único (vale 30 min) para ligar a conta do app ao Telegram (t.me/<bot>?start=<código>).
create table if not exists public.telegram_link_tokens (
  token text primary key,
  user_id text not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.telegram_link_tokens enable row level security;
drop policy if exists tg_token_own on public.telegram_link_tokens;
create policy tg_token_own on public.telegram_link_tokens for insert to authenticated
  with check (user_id = public.my_user_id() and public.my_role() is not null and length(token) >= 16);

-- Enquetes enviadas ao grupo (para saber de qual culto é cada voto).
create table if not exists public.telegram_polls (
  poll_id text primary key,
  event_id text not null references public.events(id) on delete cascade,
  chat_id bigint not null,
  message_id bigint,
  sent_by text references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.telegram_polls enable row level security;
drop policy if exists tg_polls_read on public.telegram_polls;
create policy tg_polls_read on public.telegram_polls for select to authenticated using (public.my_role() is not null);

alter table public.events add column if not exists telegram_poll_id text;

-- Disponibilidade também pode vir do Telegram.
alter table public.event_availabilities drop constraint if exists event_availabilities_source_check;
alter table public.event_availabilities add constraint event_availabilities_source_check check (source in ('whatsapp_poll','telegram_poll','app'));

do $$
begin
  begin execute 'alter publication supabase_realtime add table public.app_config';
  exception when duplicate_object then null; when undefined_object then null; end;
end $$;

notify pgrst, 'reload schema';
