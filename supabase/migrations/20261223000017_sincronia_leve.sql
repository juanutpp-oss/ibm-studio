-- 0017 — Abrir o app mais leve: as músicas ganham "updated_at" e o app passa a baixar só as que mudaram
-- desde a última vez (antes baixava o repertório inteiro, ~3 MB, a cada abertura). Seguro rodar mais de uma vez.
alter table public.songs add column if not exists updated_at timestamptz not null default now();
create index if not exists songs_updated_at_idx on public.songs (updated_at);

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists songs_touch on public.songs;
create trigger songs_touch before insert or update on public.songs for each row execute function public.touch_updated_at();

-- A consulta de recados da chamada/vídeo filtra por destinatário: índice próprio para ela.
create index if not exists voice_signals_to_peer_idx on public.voice_signals (to_peer, id);

-- Avisos: o app busca só os 200 mais recentes de cada pessoa.
create index if not exists notifications_user_created_idx on public.notifications (user_id, created_at desc);

notify pgrst, 'reload schema';
