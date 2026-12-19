-- 0006 · Código de convite diário + inscrição escolhendo as funções + ordem dos slides das músicas.
-- Seguro para rodar mais de uma vez.
--
-- Como funciona o convite:
--  * Todo dia (fuso de Brasília) existe um código de 6 caracteres, derivado de um segredo que fica só no banco.
--  * Admin e Líder veem o código no app (Minha conta → Código de convite) e passam para a pessoa.
--  * A pessoa cria a conta com nome, WhatsApp, código e funções. Depois de confirmar o e-mail e entrar,
--    o cadastro dela é criado sozinho como Voluntário(a) — ninguém precisa cadastrar o e-mail antes.
--  * O código vale no dia e nos 2 dias seguintes (para dar tempo de confirmar o e-mail).

-- Mais funções no Ministério de Louvor (as que já existem não mudam)
insert into public.roles_positions (id, ministry_id, name) values
  ('pos_backvocal','min_louvor','Backing vocal'), ('pos_piano','min_louvor','Piano'), ('pos_synth','min_louvor','Teclado 2 / Synth'),
  ('pos_guitarra2','min_louvor','Guitarra base'), ('pos_percussao','min_louvor','Percussão'), ('pos_cajon','min_louvor','Cajón'),
  ('pos_violino','min_louvor','Violino'), ('pos_violoncelo','min_louvor','Violoncelo'), ('pos_sax','min_louvor','Saxofone'),
  ('pos_trompete','min_louvor','Trompete'), ('pos_trombone','min_louvor','Trombone'), ('pos_flauta','min_louvor','Flauta'),
  ('pos_gaita','min_louvor','Gaita'), ('pos_vs','min_louvor','Playback / VS')
on conflict do nothing;

-- Segredo do convite: tabela sem políticas (RLS ligado) = ninguém lê pela API; só as funções abaixo.
create table if not exists public.app_secrets (id text primary key, value text not null);
alter table public.app_secrets enable row level security;
insert into public.app_secrets (id, value)
values ('invite_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict do nothing;

create or replace function public.invite_code_for(d date) returns text
language sql stable security definer set search_path = public as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', (get_byte(decode(md5(s.value || ':' || d::text), 'hex'), i) % 32) + 1, 1), '' order by i)
  from public.app_secrets s, generate_series(0, 5) i
  where s.id = 'invite_secret'
$$;
revoke all on function public.invite_code_for(date) from public, anon, authenticated;

create or replace function public.invite_today() returns date
language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

create or replace function public.invite_code_valid(p_code text) returns boolean
language sql stable security definer set search_path = public as $$
  select upper(trim(coalesce(p_code, ''))) in (
    public.invite_code_for(public.invite_today()),
    public.invite_code_for(public.invite_today() - 1),
    public.invite_code_for(public.invite_today() - 2))
$$;
revoke all on function public.invite_code_valid(text) from public;
grant execute on function public.invite_code_valid(text) to anon, authenticated;

-- Código de hoje: só Admin e Líder
create or replace function public.invite_code() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(public.my_role(), '') not in ('admin', 'leader') then
    raise exception 'Somente Administrador ou Líder veem o código de convite.';
  end if;
  return json_build_object('code', public.invite_code_for(public.invite_today()), 'date', public.invite_today());
end $$;
revoke all on function public.invite_code() from public;
grant execute on function public.invite_code() to authenticated;

-- Funções disponíveis (a tela de inscrição mostra antes de a pessoa ter cadastro)
create or replace function public.public_positions() returns table (id text, name text, ministry_id text, ministry_name text)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.ministry_id, m.name from public.roles_positions p join public.ministries m on m.id = p.ministry_id order by m.name, p.name
$$;
revoke all on function public.public_positions() from public;
grant execute on function public.public_positions() to anon, authenticated;

-- Entrar na igreja com o código (pessoa logada, e-mail confirmado, ainda sem cadastro)
create or replace function public.join_with_code(p_code text, p_name text, p_phone text, p_position_ids text[]) returns text
language plpgsql security definer set search_path = public, auth as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_id text;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_pos text[];
  v_min text[];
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
  -- Já existe cadastro com este e-mail (feito pelo Admin): só vincula
  update users set auth_user_id = v_uid where lower(email) = v_email and auth_user_id is null returning id into v_id;
  if v_id is not null then return v_id; end if;
  if exists (select 1 from users where lower(email) = v_email) then raise exception 'Este e-mail já está vinculado a outra conta.'; end if;
  insert into users (auth_user_id, name, email, whatsapp_phone, role, ministry_ids, position_ids)
  values (v_uid, trim(p_name), v_email, v_phone, 'volunteer', v_min, v_pos)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.join_with_code(text, text, text, text[]) from public;
grant execute on function public.join_with_code(text, text, text, text[]) to authenticated;

-- claim_profile: além do vínculo por e-mail, usa os dados que a pessoa preencheu na inscrição
-- (nome, WhatsApp, código e funções ficam no user_metadata do Supabase Auth).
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
  -- Inscrição com código de convite
  select raw_user_meta_data into v_meta from auth.users where id = v_uid;
  if coalesce(v_meta ->> 'invite_code', '') <> '' then
    begin
      return public.join_with_code(v_meta ->> 'invite_code', v_meta ->> 'name', v_meta ->> 'phone',
        array(select jsonb_array_elements_text(coalesce(v_meta -> 'position_ids', '[]'::jsonb))));
    exception when others then
      return null; -- código vencido/dados inválidos: o app mostra a tela para informar o código de novo
    end;
  end if;
  return null;
end $$;
revoke all on function public.claim_profile() from public;
grant execute on function public.claim_profile() to authenticated;

-- Ordem dos slides da música (repetir refrão etc.), como "Configurar ordem" de outros programas
alter table public.songs add column if not exists arrangement jsonb;
