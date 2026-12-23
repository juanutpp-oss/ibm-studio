-- 0014 — Roteiro em grupos: cada item pode pertencer a um bloco (ex.: músicas dentro do "Bloco de Louvor").
-- Seguro rodar mais de uma vez. Antes dele o app continua funcionando (salva sem o agrupamento).
alter table public.service_items add column if not exists parent_id text references public.service_items(id) on delete cascade;
create index if not exists service_items_parent_idx on public.service_items (parent_id);
notify pgrst, 'reload schema';
