-- Vincula a conta do Supabase Auth ao cadastro criado pelo Administrador (mesmo e-mail).
-- Fluxo: Admin cadastra a pessoa (nome, e-mail, WhatsApp, perfil) -> a pessoa cria a conta / entra
-- com Google usando ESSE e-mail -> o app chama claim_profile() e recebe o id do cadastro.

create unique index if not exists users_email_lower_idx on public.users (lower(email));

create or replace function public.claim_profile() returns text
language plpgsql security definer set search_path = public, auth as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_id text;
begin
  if v_uid is null then
    return null;
  end if;
  -- Já vinculado
  select id into v_id from users where auth_user_id = v_uid;
  if v_id is not null then
    return v_id;
  end if;
  if v_email = '' then
    return null;
  end if;
  -- Segurança: só vincula e-mail CONFIRMADO. Sem isso, se a confirmação de e-mail estiver
  -- desligada no projeto, qualquer um poderia criar conta com o e-mail do pastor e herdar o perfil.
  if not exists (select 1 from auth.users au where au.id = v_uid and au.email_confirmed_at is not null) then
    return null;
  end if;
  -- Vincula o cadastro com o mesmo e-mail que ainda não tem conta
  update users set auth_user_id = v_uid
   where lower(email) = v_email and auth_user_id is null
  returning id into v_id;
  return v_id; -- null = e-mail não cadastrado pelo Administrador
end $$;

revoke all on function public.claim_profile() from public;
grant execute on function public.claim_profile() to authenticated;

-- Primeiro Administrador (rode UMA vez no SQL Editor, trocando os dados):
-- insert into public.users (name, email, whatsapp_phone, role)
-- values ('Nome do Pastor', 'email@dominio.com', '5522999990000', 'admin');
