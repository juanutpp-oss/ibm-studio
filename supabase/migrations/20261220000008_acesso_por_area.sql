-- 0008 · Acesso por área (v0.13): Pastor, líder por área, várias áreas por pessoa e aprovação de entrada.
-- Seguro para rodar mais de uma vez. NÃO altera os cadastros que já existem (todos continuam ativos, com o mesmo papel).
--
-- Regras:
--  * Pastor e Administrador geral: acesso total (únicos "supremos").
--  * Os outros veem só as áreas das funções que marcaram (Louvor, Mídia por função, Som, Iluminação).
--  * Líder é por área (coluna leader_of, só Pastor/Admin definem): escala só as funções da área dele e aprova quem é da área.
--  * Quem se inscreve com o código entra como "aguardando aprovação" (status = 'pending') e não vê nada até ser aprovado.

-- ---------------------------------------------------------------- colunas
alter table public.users drop constraint if exists users_role_check;
alter table public.users add constraint users_role_check
  check (role in ('admin','pastor','leader','media','lighting','audio','volunteer'));
alter table public.users add column if not exists leader_of text[] not null default '{}';
alter table public.users add column if not exists requested_leader_of text[] not null default '{}';
alter table public.users add column if not exists status text not null default 'active';
alter table public.users drop constraint if exists users_status_check;
alter table public.users add constraint users_status_check check (status in ('pending','active','inactive'));

-- ---------------------------------------------------------------- funções de apoio (usadas nas políticas)
-- my_role(): agora só para cadastro ATIVO (aguardando aprovação = sem papel = não lê nada).
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.users where auth_user_id = auth.uid() and status = 'active'
$$;

create or replace function public.is_supreme() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('admin','pastor') from public.users where auth_user_id = auth.uid() and status = 'active'), false)
$$;

-- Áreas que a pessoa lidera (supremos: todas; papel antigo 'leader' = louvor).
create or replace function public.my_leads() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when role in ('admin','pastor') then array['min_louvor','min_midia','min_som','min_luz']
                else leader_of || case when role = 'leader' then array['min_louvor'] else '{}'::text[] end end
    from public.users where auth_user_id = auth.uid() and status = 'active'), '{}')
$$;

-- Pode usar o módulo? (espelha packages/core/src/rbac.ts)
create or replace function public.can_use(p_tab text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select u.role in ('admin','pastor')
      or (p_tab = 'projecao'    and ('pos_projecao'    = any(u.position_ids) or 'min_midia' = any(u.leader_of) or u.role = 'media'))
      or (p_tab = 'transmissao' and ('pos_transmissao' = any(u.position_ids) or 'min_midia' = any(u.leader_of) or u.role = 'media'))
      or (p_tab = 'fotografia'  and ('pos_foto'        = any(u.position_ids) or 'min_midia' = any(u.leader_of) or u.role = 'media'))
      or (p_tab = 'som' and ('min_som' = any(u.leader_of) or u.role = 'audio'
            or exists (select 1 from public.roles_positions p where p.id = any(u.position_ids) and p.ministry_id = 'min_som')))
      or (p_tab = 'iluminacao' and ('min_luz' = any(u.leader_of) or u.role = 'lighting'
            or exists (select 1 from public.roles_positions p where p.id = any(u.position_ids) and p.ministry_id = 'min_luz')))
    from public.users u where u.auth_user_id = auth.uid() and u.status = 'active'), false)
$$;

revoke all on function public.is_supreme() from public, anon;
revoke all on function public.my_leads() from public, anon;
revoke all on function public.can_use(text) from public, anon;
grant execute on function public.is_supreme() to authenticated;
grant execute on function public.my_leads() to authenticated;
grant execute on function public.can_use(text) to authenticated;

-- ---------------------------------------------------------------- proteção dos campos de permissão
-- Ninguém muda o próprio papel, liderança, situação ou funções pela API; só Pastor/Admin (ou as funções abaixo).
create or replace function public.guard_user_privileges() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('ibm.bypass', true), '') = 'on' or public.is_supreme() then return new; end if;
  if new.role is distinct from old.role or new.leader_of is distinct from old.leader_of
     or new.status is distinct from old.status or new.position_ids is distinct from old.position_ids then
    raise exception 'Só o Pastor ou o Administrador pode mudar funções, liderança ou acesso.';
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_user_privileges on public.users;
create trigger trg_guard_user_privileges before update on public.users
for each row execute function public.guard_user_privileges();

-- ---------------------------------------------------------------- políticas (RLS)
-- Pessoas: membros ativos leem a equipe; quem aguarda aprovação lê só o próprio cadastro.
drop policy if exists users_read on public.users;
create policy users_read on public.users for select to authenticated
  using (public.my_role() is not null or auth_user_id = auth.uid());
drop policy if exists users_admin on public.users;
drop policy if exists users_supreme on public.users;
create policy users_supreme on public.users for all to authenticated using (public.is_supreme()) with check (public.is_supreme());

-- Cultos e roteiro: Pastor/Admin ou qualquer líder.
drop policy if exists events_write on public.events;
create policy events_write on public.events for all to authenticated
  using (public.is_supreme() or cardinality(public.my_leads()) > 0) with check (public.is_supreme() or cardinality(public.my_leads()) > 0);
drop policy if exists items_write on public.service_items;
create policy items_write on public.service_items for all to authenticated
  using (public.is_supreme() or cardinality(public.my_leads()) > 0) with check (public.is_supreme() or cardinality(public.my_leads()) > 0);

-- Repertório: Pastor/Admin ou líder do louvor.
drop policy if exists songs_write on public.songs;
create policy songs_write on public.songs for all to authenticated
  using ('min_louvor' = any(public.my_leads())) with check ('min_louvor' = any(public.my_leads()));
drop policy if exists song_files_insert on storage.objects;
create policy song_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'song-files' and 'min_louvor' = any(public.my_leads()));
drop policy if exists song_files_delete on storage.objects;
create policy song_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'song-files' and 'min_louvor' = any(public.my_leads()));

-- Escala: líder só escala funções da área dele (Pastor/Admin: todas). A própria pessoa confirma/recusa (sched_self, já existe).
drop policy if exists sched_leader on public.event_schedules;
drop policy if exists sched_area on public.event_schedules;
create policy sched_area on public.event_schedules for all to authenticated
  using (exists (select 1 from public.roles_positions p where p.id = position_id and p.ministry_id = any(public.my_leads())))
  with check (exists (select 1 from public.roles_positions p where p.id = position_id and p.ministry_id = any(public.my_leads())));

drop policy if exists avail_leader on public.event_availabilities;
create policy avail_leader on public.event_availabilities for all to authenticated
  using (cardinality(public.my_leads()) > 0) with check (cardinality(public.my_leads()) > 0);

-- Módulos por área: os dados das outras áreas nem chegam ao aparelho.
drop policy if exists projection_themes_read on public.projection_themes;
create policy projection_themes_read on public.projection_themes for select to authenticated
  using (public.can_use('projecao') or public.can_use('transmissao'));
drop policy if exists themes_write on public.projection_themes;
create policy themes_write on public.projection_themes for all to authenticated
  using (public.can_use('projecao')) with check (public.can_use('projecao'));

drop policy if exists photo_presets_read on public.photo_presets;
create policy photo_presets_read on public.photo_presets for select to authenticated using (public.can_use('fotografia'));
drop policy if exists presets_write on public.photo_presets;
create policy presets_write on public.photo_presets for all to authenticated using (public.can_use('fotografia')) with check (public.can_use('fotografia'));
drop policy if exists photo_sessions_read on public.photo_sessions;
create policy photo_sessions_read on public.photo_sessions for select to authenticated using (public.can_use('fotografia'));
drop policy if exists photo_sessions_write on public.photo_sessions;
create policy photo_sessions_write on public.photo_sessions for all to authenticated using (public.can_use('fotografia')) with check (public.can_use('fotografia'));

-- Luz: a Projeção também lê as cenas/aparelhos (a música dispara a cena de luz), mas só a Iluminação altera.
drop policy if exists dmx_fixtures_read on public.dmx_fixtures;
create policy dmx_fixtures_read on public.dmx_fixtures for select to authenticated using (public.can_use('iluminacao') or public.can_use('projecao'));
drop policy if exists fixtures_write on public.dmx_fixtures;
create policy fixtures_write on public.dmx_fixtures for all to authenticated using (public.can_use('iluminacao')) with check (public.can_use('iluminacao'));
drop policy if exists dmx_scenes_read on public.dmx_scenes;
create policy dmx_scenes_read on public.dmx_scenes for select to authenticated using (public.can_use('iluminacao') or public.can_use('projecao'));
drop policy if exists scenes_write on public.dmx_scenes;
create policy scenes_write on public.dmx_scenes for all to authenticated using (public.can_use('iluminacao')) with check (public.can_use('iluminacao'));

drop policy if exists audio_console_profiles_read on public.audio_console_profiles;
create policy audio_console_profiles_read on public.audio_console_profiles for select to authenticated using (public.can_use('som'));
drop policy if exists audio_write on public.audio_console_profiles;
create policy audio_write on public.audio_console_profiles for all to authenticated using (public.can_use('som')) with check (public.can_use('som'));

drop policy if exists wa_admin on public.whatsapp_config;
create policy wa_admin on public.whatsapp_config for all to authenticated using (public.is_supreme()) with check (public.is_supreme());
drop policy if exists tb_admin on public.terabox_config;
create policy tb_admin on public.terabox_config for all to authenticated using (public.is_supreme()) with check (public.is_supreme());
drop policy if exists tb_read on public.terabox_config;
create policy tb_read on public.terabox_config for select to authenticated using (public.can_use('fotografia'));

-- Avisos de disponibilidade: para Pastor/Admin e líderes.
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
  from users u where u.status = 'active' and (u.role in ('admin','pastor','leader') or cardinality(u.leader_of) > 0);
  return new;
end $$;

-- ---------------------------------------------------------------- convite e inscrição
create or replace function public.invite_code() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_supreme() or cardinality(public.my_leads()) > 0) then
    raise exception 'Só o Pastor, o Administrador e os líderes veem o código de convite.';
  end if;
  return json_build_object('code', public.invite_code_for(public.invite_today()), 'date', public.invite_today());
end $$;
revoke all on function public.invite_code() from public, anon;
grant execute on function public.invite_code() to authenticated;

drop function if exists public.join_with_code(text, text, text, text[]);
create or replace function public.join_with_code(p_code text, p_name text, p_phone text, p_position_ids text[], p_leader_of text[] default '{}')
returns text
language plpgsql security definer set search_path = public, auth as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_id text;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_pos text[];
  v_min text[];
  v_lead text[];
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  select id into v_id from users where auth_user_id = v_uid;
  if v_id is not null then return v_id; end if;
  select lower(email) into v_email from auth.users where id = v_uid and email_confirmed_at is not null;
  if v_email is null then raise exception 'Confirme o seu e-mail (link enviado) antes de continuar.'; end if;
  if not public.invite_code_valid(p_code) then raise exception 'Código de convite inválido ou vencido. Peça o código de hoje ao líder.'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Informe o seu nome.'; end if;
  if length(v_phone) between 10 and 11 then v_phone := '55' || v_phone; end if;
  if v_phone !~ '^[0-9]{12,15}$' then raise exception 'WhatsApp inválido. Use DDD + número, ex.: 22 99999-0000.'; end if;
  select coalesce(array_agg(p.id), '{}'), coalesce(array_agg(distinct p.ministry_id), '{}') into v_pos, v_min
    from roles_positions p where p.id = any(coalesce(p_position_ids, '{}'));
  select coalesce(array_agg(m.id), '{}') into v_lead from ministries m where m.id = any(coalesce(p_leader_of, '{}'));
  if cardinality(v_pos) = 0 and cardinality(v_lead) = 0 then raise exception 'Escolha pelo menos uma área e uma função.'; end if;
  v_min := array(select distinct unnest(v_min || v_lead));
  -- Já existe cadastro com este e-mail (feito pelo Pastor/Admin): só vincula (continua ativo)
  update users set auth_user_id = v_uid where lower(email) = v_email and auth_user_id is null returning id into v_id;
  if v_id is not null then return v_id; end if;
  if exists (select 1 from users where lower(email) = v_email) then raise exception 'Este e-mail já está vinculado a outra conta.'; end if;
  insert into users (auth_user_id, name, email, whatsapp_phone, role, ministry_ids, position_ids, requested_leader_of, status)
  values (v_uid, trim(p_name), v_email, v_phone, 'volunteer', v_min, v_pos, v_lead, 'pending')
  returning id into v_id;
  -- Avisa quem pode aprovar: Pastor/Admin e os líderes das áreas da pessoa
  insert into notifications (user_id, title, body)
  select u.id, 'Novo membro aguardando aprovação', trim(p_name) || ' pediu para entrar na equipe. Abra Ajustes › Equipe para aprovar.'
  from users u
  where u.status = 'active' and u.id <> v_id
    and (u.role in ('admin','pastor') or u.leader_of && v_min or (u.role = 'leader' and 'min_louvor' = any(v_min)));
  return v_id;
end $$;
revoke all on function public.join_with_code(text, text, text, text[], text[]) from public, anon;
grant execute on function public.join_with_code(text, text, text, text[], text[]) to authenticated;

create or replace function public.claim_profile() returns text
language plpgsql security definer set search_path = public, auth as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_id text;
  v_meta jsonb;
begin
  if v_uid is null then return null; end if;
  select id into v_id from users where auth_user_id = v_uid;
  if v_id is not null then return v_id; end if;
  if v_email = '' then return null; end if;
  if not exists (select 1 from auth.users au where au.id = v_uid and au.email_confirmed_at is not null) then return null; end if;
  update users set auth_user_id = v_uid where lower(email) = v_email and auth_user_id is null returning id into v_id;
  if v_id is not null then return v_id; end if;
  select raw_user_meta_data into v_meta from auth.users where id = v_uid;
  if coalesce(v_meta ->> 'invite_code', '') <> '' then
    begin
      return public.join_with_code(v_meta ->> 'invite_code', v_meta ->> 'name', v_meta ->> 'phone',
        array(select jsonb_array_elements_text(coalesce(v_meta -> 'position_ids', '[]'::jsonb))),
        array(select jsonb_array_elements_text(coalesce(v_meta -> 'leader_of', '[]'::jsonb))));
    exception when others then
      return null;
    end;
  end if;
  return null;
end $$;
revoke all on function public.claim_profile() from public, anon;
grant execute on function public.claim_profile() to authenticated;

-- ---------------------------------------------------------------- aprovação e gestão da equipe
-- Aprovar/recusar a entrada: Pastor/Admin qualquer pessoa; líder só quem é da área dele.
create or replace function public.approve_member(p_user_id text, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_areas text[];
begin
  select array(select distinct unnest(ministry_ids || requested_leader_of)) into v_areas from users where id = p_user_id;
  if v_areas is null then raise exception 'Pessoa não encontrada.'; end if;
  if not (public.is_supreme() or public.my_leads() && v_areas) then
    raise exception 'Você só pode aprovar pessoas da sua área.';
  end if;
  perform set_config('ibm.bypass', 'on', true);
  update users set status = case when p_approve then 'active' else 'inactive' end where id = p_user_id;
  insert into notifications (user_id, title, body)
  values (p_user_id, case when p_approve then 'Bem-vindo(a) à equipe!' else 'Cadastro não aprovado' end,
          case when p_approve then 'Seu acesso foi liberado. Abra o IBM Studio de novo para ver a sua área.'
               else 'Seu pedido de entrada não foi aprovado. Fale com o líder da sua área.' end);
end $$;
revoke all on function public.approve_member(text, boolean) from public, anon;
grant execute on function public.approve_member(text, boolean) to authenticated;

-- Só Pastor/Admin: papel, liderança, funções e situação de qualquer pessoa.
create or replace function public.set_member_access(p_user_id text, p_role text, p_leader_of text[], p_position_ids text[], p_status text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_me text := public.my_user_id();
begin
  if not public.is_supreme() then raise exception 'Só o Pastor ou o Administrador pode mudar acessos.'; end if;
  if p_user_id = v_me and p_role is distinct from (select role from users where id = v_me) then
    raise exception 'Você não pode mudar o seu próprio papel.';
  end if;
  if p_role not in ('admin','pastor','leader','media','lighting','audio','volunteer') then raise exception 'Papel inválido.'; end if;
  if p_status not in ('pending','active','inactive') then raise exception 'Situação inválida.'; end if;
  perform set_config('ibm.bypass', 'on', true);
  update users set
    role = p_role,
    leader_of = array(select m.id from ministries m where m.id = any(coalesce(p_leader_of, '{}'))),
    requested_leader_of = array(select x from unnest(requested_leader_of) x where not x = any(coalesce(p_leader_of, '{}'))),
    position_ids = array(select p.id from roles_positions p where p.id = any(coalesce(p_position_ids, '{}'))),
    ministry_ids = array(select distinct p.ministry_id from roles_positions p where p.id = any(coalesce(p_position_ids, '{}'))
                         union select m.id from ministries m where m.id = any(coalesce(p_leader_of, '{}'))),
    status = p_status
  where id = p_user_id;
end $$;
revoke all on function public.set_member_access(text, text, text[], text[], text) from public, anon;
grant execute on function public.set_member_access(text, text, text[], text[], text) to authenticated;
