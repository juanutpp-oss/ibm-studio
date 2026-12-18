-- Dados básicos obrigatórios (ministérios, funções e configurações iniciais).
-- Ficam numa migration porque a integração Supabase + GitHub não roda o seed.sql em produção.
-- Idempotente: pode rodar mais de uma vez.
insert into public.ministries (id, name) values
  ('min_louvor','Louvor'), ('min_midia','Mídia'), ('min_som','Som'), ('min_luz','Iluminação')
on conflict do nothing;
insert into public.roles_positions (id, ministry_id, name) values
  ('pos_ministro','min_louvor','Ministro(a)'), ('pos_vocal','min_louvor','Vocal'), ('pos_violao','min_louvor','Violão'),
  ('pos_guitarra','min_louvor','Guitarra'), ('pos_teclado','min_louvor','Teclado'), ('pos_baixo','min_louvor','Baixo'),
  ('pos_bateria','min_louvor','Bateria'), ('pos_projecao','min_midia','Projeção'), ('pos_foto','min_midia','Fotografia'),
  ('pos_transmissao','min_midia','Transmissão'), ('pos_som','min_som','Sonoplasta'), ('pos_luz','min_luz','Iluminação')
on conflict do nothing;
insert into public.whatsapp_config (id, instance_name, group_name) values ('default','ibm-studio','Escala IBM') on conflict do nothing;
insert into public.terabox_config (id, root_share_url) values ('default','https://1024terabox.com/s/17us0RjyZc-mhHmB-cD8btg') on conflict do nothing;
