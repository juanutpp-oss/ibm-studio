-- v0.14: tom, versão e quem puxa cada música NO CULTO (antes só existia o tom geral da música).
-- Seguro rodar mais de uma vez. O app funciona sem este SQL (só não salva esses 3 campos na nuvem).
alter table public.service_items add column if not exists song_key text;
alter table public.service_items add column if not exists version_id text;
alter table public.service_items add column if not exists lead_user_id text references public.users(id) on delete set null;

-- Faz o PostgREST enxergar as colunas novas na hora.
notify pgrst, 'reload schema';
