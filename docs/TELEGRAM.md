# Drive de Cifras e bot do Telegram — como ativar

Rode antes o SQL **0011** (`supabase/migrations/20261221000011_drive_telegram.sql`) no SQL Editor do Supabase.
Ele cria `app_config`, os campos `telegram_*` em `users`, as tabelas de link/enquete e a coluna `events.telegram_poll_id`.

> Segredos: o **token do bot** vai **só** nos *secrets* das Edge Functions do Supabase.
> Nunca no app, no chat, no GitHub ou no grupo.
> A chave do Google é diferente: é uma chave de navegador, colada em Ajustes. Restrinja-a à Drive API.

## 1. Drive de Cifras dentro do app

1. Deixe a pasta do Drive como **"Qualquer pessoa com o link — Leitor"**.
2. No Google Cloud Console, crie (ou use) um projeto e ative a **Google Drive API**.
3. Em *APIs e serviços › Credenciais*, crie uma **chave de API**.
   - Em *Restrições de API*, marque só **Google Drive API**.
   - Opcional: restrinja por site (`https://juanutpp-oss.github.io/*`). Isso pode bloquear o app de desktop, então teste antes.
4. No app, abra **Configurações › Drive de Cifras** (Pastor/Admin). Cole o link da pasta e a chave e clique em **Salvar**.

Sem a chave, o app mostra a visão incorporada do Google. Ela pode não abrir os arquivos para todo mundo.
Com a chave, os arquivos abrem num visualizador dentro do app. Pelo botão **Projetar**, PDFs, Docs e Slides vão para a Projeção como slides.

## 2. Bot do Telegram (enquete de escala)

### 2.1 Criar o bot
No Telegram, fale com **@BotFather**, mande `/newbot`, escolha nome e usuário e **guarde o token** com cuidado.

### 2.2 Publicar a função `telegram` no Supabase (pelo painel, sem instalar nada)
1. No painel do Supabase, abra **Edge Functions** e crie uma função nova pelo editor (*Deploy a new function › Via Editor*; os nomes podem variar).
2. O nome tem que ser exatamente **`telegram`**.
3. Apague o exemplo e cole **todo** o conteúdo de `supabase/functions/telegram-painel.ts` (arquivo único, já testado). Publique (*Deploy*).
4. Nas configurações da função, **desligue a verificação de JWT** ("Verify JWT" / "Enforce JWT verification").
   O Telegram não manda JWT; a função confere sozinha o secret do webhook e o login de quem usa o app.

Pela linha de comando (alternativa, Supabase CLI na pasta do repositório):

```bash
supabase functions deploy telegram --no-verify-jwt --project-ref sycovumxafleazgyrhxj
```

### 2.3 Secrets
Para gerar o `TELEGRAM_WEBHOOK_SECRET` sem que ele passe por chat, rode no **SQL Editor** do Supabase e copie o resultado:

```sql
select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
```

Em *Edge Functions › Secrets* (ou `supabase secrets set ...`), crie:

| Nome | Valor |
|---|---|
| `TELEGRAM_BOT_TOKEN` | o token do @BotFather |
| `TELEGRAM_WEBHOOK_SECRET` | o código gerado acima |

`SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` já existem por padrão nas funções.

### 2.4 Ativar e vincular o grupo
1. No app: **Configurações › Bot do Telegram › Ativar bot**.
   - Isso registra o webhook com o secret e salva o @ do bot.
2. Abra o seu nome (canto superior) › **Conectar Telegram** e toque em *Iniciar* na conversa com o bot.
3. Adicione o bot ao grupo das escalas e mande **`/vincular`** no grupo.
   - Só Pastor/Admin com Telegram conectado conseguem.
4. Cada membro faz o passo 2 uma vez.
   - Quem não conectar ainda pode votar no grupo, mas o voto não entra no app.

### 2.5 Uso
Na escala de um culto, líderes, Pastor e Admin veem **"Enquete no Telegram"**.
O bot manda no grupo uma enquete **não anônima** com as opções **"Vou estar" / "Não posso ir"**.
Cada voto de quem está conectado vira a disponibilidade da pessoa no app. Tirar o voto volta para "sem resposta".

## Limites conhecidos
- A função não foi testada contra o Telegram real a partir do ambiente de desenvolvimento, porque o acesso ao api.telegram.org estava bloqueado. Faça o primeiro teste num grupo pequeno.
- O link "Conectar Telegram" vale 30 minutos e funciona uma vez.
- O download de arquivos do Drive pela chave pode ser bloqueado pelo navegador (CORS) em alguns tipos de arquivo. Nesse caso use "Abrir no Drive".
