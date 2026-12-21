-- ATENÇÃO: NÃO rode este arquivo depois do 0008. O 0008 já inclui esta correção, e rodar o 0007 de novo voltaria o invite_code() para a regra antiga (sem o Pastor e sem líderes por área).
-- Correção de segurança do 0006: sem login, invite_code() devolvia o código do dia.
-- Causa 1: my_role() é NULL para quem não entrou, e "NULL not in (...)" não dispara o erro.
-- Causa 2: o Supabase dá EXECUTE ao papel anon por padrão; "revoke ... from public" não tira isso.
create or replace function public.invite_code() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(public.my_role(), '') not in ('admin', 'leader') then
    raise exception 'Somente Administrador ou Líder veem o código de convite.';
  end if;
  return json_build_object('code', public.invite_code_for(public.invite_today()), 'date', public.invite_today());
end $$;
revoke all on function public.invite_code() from public, anon;
grant execute on function public.invite_code() to authenticated;

-- Só quem está logado usa estas (elas já recusam sem login; aqui fecha também a porta do anon).
revoke all on function public.join_with_code(text, text, text, text[]) from public, anon;
grant execute on function public.join_with_code(text, text, text, text[]) to authenticated;
revoke all on function public.claim_profile() from public, anon;
grant execute on function public.claim_profile() to authenticated;

notify pgrst, 'reload schema';
