-- 0018 — Aba Estudos: o áudio original de cada música (MP3 aberto ou baixado do YouTube),
-- para a equipe estudar e separar as faixas. Aparece no Repertório em "Para estudo".
-- Seguro rodar mais de uma vez. Os arquivos ficam no bucket privado song-files (pasta audio/),
-- que já só aceita envio de Pastor/Admin/Líder do louvor (migração 0008).
create table if not exists public.song_audio (
  song_id text primary key references public.songs(id) on delete cascade,
  path text not null,
  mime text not null default 'audio/mpeg' check (mime like 'audio/%'),
  source text not null default 'file' check (source in ('file', 'youtube')),
  source_url text check (source_url is null or length(source_url) <= 300),
  duration_sec integer not null default 0 check (duration_sec between 0 and 3600),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.song_audio enable row level security;

-- Ler: quem tem conta ativa (o arquivo em si exige link assinado do Storage).
drop policy if exists audio_read on public.song_audio;
create policy audio_read on public.song_audio for select to authenticated
  using (exists (select 1 from public.users u where u.auth_user_id = auth.uid() and u.status = 'active'));

-- Gravar/trocar/apagar: Pastor/Admin ou Líder do louvor.
drop policy if exists audio_write on public.song_audio;
create policy audio_write on public.song_audio for all to authenticated
  using ('min_louvor' = any(public.my_leads())) with check ('min_louvor' = any(public.my_leads()));

-- O caminho precisa ficar na pasta da própria música.
create or replace function public.song_audio_check() returns trigger language plpgsql as $$
begin
  if new.path not like 'audio/' || new.song_id || '/%' then raise exception 'caminho de áudio inválido'; end if;
  return new;
end $$;
drop trigger if exists song_audio_check on public.song_audio;
create trigger song_audio_check before insert or update on public.song_audio for each row execute function public.song_audio_check();

notify pgrst, 'reload schema';
