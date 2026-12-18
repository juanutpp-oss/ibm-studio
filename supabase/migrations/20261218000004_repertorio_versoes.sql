-- Repertório: capa, observações, pasta, versões (tom/BPM/duração/referências/cifra própria) e arquivos anexos.
alter table public.songs add column if not exists cover_url text;
alter table public.songs add column if not exists notes text not null default '';
alter table public.songs add column if not exists folder text;
alter table public.songs add column if not exists deezer_id text;
alter table public.songs add column if not exists versions jsonb not null default '[]';

-- Arquivos anexos às versões (PDF/imagem de cifra própria). Bucket privado: só quem está logado lê;
-- Administrador e Líder enviam/apagam (mesma regra de quem edita músicas).
insert into storage.buckets (id, name, public) values ('song-files', 'song-files', false)
on conflict (id) do nothing;

drop policy if exists song_files_read on storage.objects;
create policy song_files_read on storage.objects for select to authenticated
  using (bucket_id = 'song-files');

drop policy if exists song_files_insert on storage.objects;
create policy song_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'song-files' and public.my_role() in ('admin', 'leader'));

drop policy if exists song_files_delete on storage.objects;
create policy song_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'song-files' and public.my_role() in ('admin', 'leader'));
