-- 0013 — Ministério Infantil + "Culto ao vivo" (andamento da liturgia e vídeo interno para quem acompanha de fora).
-- Pode rodar mais de uma vez. Rode DEPOIS do 0012.

-- ---------------------------------------------------------------- área e funções
insert into public.ministries (id, name) values ('min_infantil', 'Ministério Infantil') on conflict (id) do nothing;
insert into public.roles_positions (id, ministry_id, name) values
  ('pos_inf_professor', 'min_infantil', 'Professor(a)'),
  ('pos_inf_auxiliar', 'min_infantil', 'Auxiliar')
on conflict (id) do nothing;

-- Supremos lideram também o Infantil (o resto igual ao 0008).
create or replace function public.my_leads() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when role in ('admin','pastor') then array['min_louvor','min_midia','min_som','min_luz','min_infantil']
                else leader_of || case when role = 'leader' then array['min_louvor'] else '{}'::text[] end end
    from public.users where auth_user_id = auth.uid() and status = 'active'), '{}')
$$;
revoke all on function public.my_leads() from public, anon;
grant execute on function public.my_leads() to authenticated;

-- ---------------------------------------------------------------- culto ao vivo
-- Uma linha só ('igreja'): em que parte da liturgia o culto está agora, quem está mandando o vídeo interno
-- e se o aviso de encerramento já foi dado. Quem opera o culto escreve; todo membro ativo lê.
create table if not exists public.live_status (
  id text primary key default 'igreja' check (id = 'igreja'),
  event_id text references public.events(id) on delete set null,
  event_title text not null default '',
  item_index int not null default 0,
  item_started_at bigint,           -- epoch ms
  service_started_at bigint,        -- epoch ms
  items jsonb not null default '[]', -- [{title, type, duration_sec}] (cópia leve do roteiro)
  video_peer text,                  -- aparelho que está mandando o vídeo interno (null = sem vídeo)
  video_user text references public.users(id) on delete set null,
  ending_at bigint,                 -- aviso de encerramento (epoch ms) ou null
  updated_by text references public.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.live_status enable row level security;

drop policy if exists live_status_read on public.live_status;
create policy live_status_read on public.live_status for select to authenticated using (public.my_role() is not null);

-- Escreve: Pastor/Admin, Projeção, Transmissão ou líder do Louvor (espelha canPublishLive em rbac.ts).
drop policy if exists live_status_write on public.live_status;
create policy live_status_write on public.live_status for all to authenticated
  using (public.is_supreme() or public.can_use('projecao') or public.can_use('transmissao') or 'min_louvor' = any(public.my_leads()))
  with check ((public.is_supreme() or public.can_use('projecao') or public.can_use('transmissao') or 'min_louvor' = any(public.my_leads()))
    and updated_by = public.my_user_id());

revoke all on public.live_status from anon;
grant select, insert, update on public.live_status to authenticated;

do $$
begin
  begin
    execute 'alter publication supabase_realtime add table public.live_status';
  exception when duplicate_object then null; when undefined_object then raise notice 'publicação supabase_realtime não existe (ok fora do Supabase)';
  end;
end $$;

notify pgrst, 'reload schema';
