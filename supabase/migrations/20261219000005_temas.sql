-- 0005 · Editor de temas da projeção: ajustes extras (maiúsculas, peso, sombra, alinhamento, caixa, escurecer fundo).
-- Seguro para rodar mais de uma vez.
alter table public.projection_themes add column if not exists style jsonb not null default '{}'::jsonb;
-- Quem edita temas: admin e mídia (política themes_write já existente na 0001).
