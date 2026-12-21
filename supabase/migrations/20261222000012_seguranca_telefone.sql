-- 0012 · Telefone opcional + correções de segurança (auditoria v0.17).
-- Rode DEPOIS do 0011. Pode rodar mais de uma vez sem problema.
-- NÃO rode de novo o 0007 depois deste (ele desfaz correções do 0008/0012).

-- Telefone deixa de ser obrigatório (os avisos agora vão pelo app e pelo Telegram).
alter table public.users alter column whatsapp_phone drop not null;
alter table public.users drop constraint if exists users_whatsapp_phone_check;
alter table public.users add constraint users_whatsapp_phone_check
  check (whatsapp_phone is null or whatsapp_phone = '' or whatsapp_phone ~ '^[0-9]{12,15}$');

-- Inscrição com código: telefone opcional (mesma função do 0008, só muda a validação do telefone).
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
  if v_phone <> '' and v_phone !~ '^[0-9]{12,15}$' then raise exception 'Telefone inválido. Use DDD + número, ex.: 22 99999-0000 (ou deixe em branco).'; end if;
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

-- 1 e 2: aprovação só de pendentes, nunca supremos, e só se todas as áreas forem do líder
create or replace function public.approve_member(p_user_id text, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_areas text[]; v_status text; v_role text;
begin
  select array(select distinct unnest(ministry_ids || requested_leader_of)), status, role
    into v_areas, v_status, v_role from users where id = p_user_id;
  if v_status is null then raise exception 'Pessoa não encontrada.'; end if;
  if not public.is_supreme() then
    if v_status <> 'pending' or v_role in ('admin','pastor') then
      raise exception 'Só o Pastor ou o Administrador muda quem já foi avaliado.';
    end if;
    if cardinality(v_areas) = 0 or not (public.my_leads() @> v_areas) then
      raise exception 'Esta pessoa marcou áreas que não são suas. Peça ao Pastor/Admin para aprovar.';
    end if;
  end if;
  perform set_config('ibm.bypass', 'on', true);
  update users set status = case when p_approve then 'active' else 'inactive' end where id = p_user_id;
  perform set_config('ibm.bypass', 'off', true);
  insert into notifications (user_id, title, body) values (p_user_id,
    case when p_approve then 'Bem-vindo(a) à equipe!' else 'Cadastro não aprovado' end,
    case when p_approve then 'Seu acesso foi liberado. Abra o IBM Studio de novo para ver a sua área.'
         else 'Seu pedido de entrada não foi aprovado. Fale com o líder da sua área.' end);
end $$;
revoke all on function public.approve_member(text, boolean) from public, anon;
grant execute on function public.approve_member(text, boolean) to authenticated;

-- 5: campos de permissão e identidade protegidos
create or replace function public.guard_user_privileges() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('ibm.bypass', true), '') = 'on' or public.is_supreme() then return new; end if;
  if new.role is distinct from old.role or new.leader_of is distinct from old.leader_of
     or new.status is distinct from old.status or new.position_ids is distinct from old.position_ids
     or new.ministry_ids is distinct from old.ministry_ids or new.auth_user_id is distinct from old.auth_user_id
     or lower(new.email) is distinct from lower(old.email) then
    raise exception 'Só o Pastor ou o Administrador pode mudar funções, áreas, e-mail ou acesso.';
  end if;
  return new;
end $$;

-- 3: cifras só para membros ativos
drop policy if exists song_files_read on storage.objects;
create policy song_files_read on storage.objects for select to authenticated
  using (bucket_id = 'song-files' and public.my_role() is not null);

-- 4: apagar culto só supremo/líder do louvor; disponibilidade de terceiros só supremo
drop policy if exists events_write on public.events;
drop policy if exists events_insert on public.events;
drop policy if exists events_update on public.events;
drop policy if exists events_delete on public.events;
create policy events_insert on public.events for insert to authenticated
  with check (public.is_supreme() or cardinality(public.my_leads()) > 0);
create policy events_update on public.events for update to authenticated
  using (public.is_supreme() or cardinality(public.my_leads()) > 0)
  with check (public.is_supreme() or cardinality(public.my_leads()) > 0);
create policy events_delete on public.events for delete to authenticated
  using (public.is_supreme() or 'min_louvor' = any(public.my_leads()));
drop policy if exists avail_leader on public.event_availabilities;
drop policy if exists avail_supreme on public.event_availabilities;
-- Pastor/Admin, ou líder de uma área da pessoa (não de qualquer área).
create policy avail_supreme on public.event_availabilities for all to authenticated
  using (public.is_supreme() or exists (select 1 from users u where u.id = user_id and u.ministry_ids && public.my_leads()))
  with check (public.is_supreme() or exists (select 1 from users u where u.id = user_id and u.ministry_ids && public.my_leads()));

-- 11: origem da disponibilidade pelo app
drop policy if exists avail_self on public.event_availabilities;
create policy avail_self on public.event_availabilities for all to authenticated
  using (user_id = public.my_user_id())
  with check (user_id = public.my_user_id() and public.my_role() is not null and source = 'app');

-- 8: membro só confirma/recusa a própria escala
create or replace function public.guard_schedule_self() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_supreme() or exists (select 1 from roles_positions p
       where p.id = old.position_id and p.ministry_id = any(public.my_leads())) then return new; end if;
  if new.event_id is distinct from old.event_id or new.position_id is distinct from old.position_id
     or new.user_id is distinct from old.user_id then
    raise exception 'Você só pode confirmar ou recusar a sua escala.';
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_schedule_self on public.event_schedules;
create trigger trg_guard_schedule_self before update on public.event_schedules
  for each row execute function public.guard_schedule_self();

-- 9: limpeza de tokens de vínculo vencidos
create or replace function public.tg_token_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
begin delete from public.telegram_link_tokens where created_at < now() - interval '1 hour'; return null; end $$;
drop trigger if exists tg_token_cleanup_trg on public.telegram_link_tokens;
create trigger tg_token_cleanup_trg after insert on public.telegram_link_tokens
  for each statement execute function public.tg_token_cleanup();

-- funções de gatilho não precisam de EXECUTE para anon/authenticated
revoke all on function public.guard_user_privileges() from public, anon, authenticated;
revoke all on function public.guard_schedule_self() from public, anon, authenticated;
revoke all on function public.notify_availability() from public, anon, authenticated;
revoke all on function public.voice_cleanup() from public, anon, authenticated;
revoke all on function public.tg_token_cleanup() from public, anon, authenticated;


-- Operador da Projeção corrige a LETRA na hora do culto (só slides e ordem; o resto da música continua
-- com o Pastor/Admin e o líder do Louvor).
create or replace function public.edit_song_slides(p_song_id text, p_slides jsonb, p_arrangement jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.can_use('projecao') or public.is_supreme() or 'min_louvor' = any(public.my_leads())) then
    raise exception 'Só quem opera a Projeção (ou o líder do Louvor) corrige a letra.';
  end if;
  if jsonb_typeof(p_slides) <> 'array' then raise exception 'Slides inválidos.'; end if;
  update songs set lyrics_slides = p_slides,
    arrangement = case when p_arrangement is null or jsonb_typeof(p_arrangement) = 'array' then p_arrangement else arrangement end
  where id = p_song_id;
  if not found then raise exception 'Música não encontrada.'; end if;
end $$;
revoke all on function public.edit_song_slides(text, jsonb, jsonb) from public, anon;
grant execute on function public.edit_song_slides(text, jsonb, jsonb) to authenticated;

notify pgrst, 'reload schema';
