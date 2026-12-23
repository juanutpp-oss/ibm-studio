-- 0016 — Aba Estudos: faixas separadas (voz, bateria, baixo, harmonia) de cada música.
-- Seguro rodar mais de uma vez. Os arquivos ficam no bucket privado song-files (pasta stems/),
-- que já só aceita envio de Pastor/Admin/Líder do louvor (migração 0008).
create table if not exists public.song_stems (
  song_id text primary key references public.songs(id) on delete cascade,
  model text not null default 'scnet',
  duration_sec integer not null default 0 check (duration_sec between 0 and 3600),
  files jsonb not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
alter table public.song_stems enable row level security;

-- Ler: quem tem conta ativa (a aba só aparece para músicos; o áudio em si exige link assinado do Storage).
drop policy if exists stems_read on public.song_stems;
create policy stems_read on public.song_stems for select to authenticated
  using (exists (select 1 from public.users u where u.auth_user_id = auth.uid() and u.status = 'active'));

-- Gravar/trocar/apagar: Pastor/Admin ou Líder do louvor.
drop policy if exists stems_write on public.song_stems;
create policy stems_write on public.song_stems for all to authenticated
  using ('min_louvor' = any(public.my_leads())) with check ('min_louvor' = any(public.my_leads()));

-- Os caminhos precisam apontar para a pasta da própria música (ninguém aponta para arquivo alheio).
create or replace function public.song_stems_check() returns trigger language plpgsql as $$
declare v text;
begin
  for v in select value from jsonb_each_text(new.files) loop
    if v not like 'stems/' || new.song_id || '/%' then raise exception 'caminho de faixa inválido'; end if;
  end loop;
  return new;
end $$;
drop trigger if exists song_stems_check on public.song_stems;
create trigger song_stems_check before insert or update on public.song_stems for each row execute function public.song_stems_check();

notify pgrst, 'reload schema';
