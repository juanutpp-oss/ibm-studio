-- 0015 — Escala por setor: quem lidera a Mídia também escala a Iluminação (Projeção, Transmissão, Fotografia e Iluminação).
-- Seguro rodar mais de uma vez. Só muda a função my_leads (usada pelas regras de quem pode escalar).
create or replace function public.my_leads() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when role in ('admin','pastor') then array['min_louvor','min_midia','min_som','min_luz','min_infantil']
                else leader_of
                  || case when role = 'leader' then array['min_louvor'] else '{}'::text[] end
                  || case when 'min_midia' = any(leader_of) then array['min_luz'] else '{}'::text[] end end
    from public.users where auth_user_id = auth.uid() and status = 'active'), '{}')
$$;
revoke all on function public.my_leads() from public, anon;
grant execute on function public.my_leads() to authenticated;
notify pgrst, 'reload schema';
