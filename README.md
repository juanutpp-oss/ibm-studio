# IBM Studio

Ecossistema do Ministério de Mídia, Som e Louvor da **Igreja Batista Memorial em Nova Friburgo**:
Escala (com ChatBot WhatsApp), Mídia (Projeção + Fotografia), Iluminação DMX e Som (Duonn Axios 24).

> Versão **0.1 (fundação + protótipo funcional)**. Veja o que falta em [`docs/PENDENCIAS.md`](docs/PENDENCIAS.md).

## Modelo de teste (sem instalar nada)

- `demo/ibm-studio-desktop.html` — app Desktop completo rodando no navegador (dados de demonstração).
- `demo/ibm-studio-mobile.html` — PWA de Escala (abra no celular ou com a janela estreita).

Os dados ficam salvos no navegador (localStorage). Use o menu do usuário (canto superior direito) para trocar de perfil e testar as permissões.
Em **Configurações → Restaurar** os dados de demonstração voltam ao início.

## Estrutura (monorepo pnpm)

```
apps/desktop          Vite + React + Tailwind (frontend) e src-tauri/ (Tauri v2, Rust)
apps/web-mobile       PWA (Vite + React + vite-plugin-pwa) — só a aba Escala
packages/core         Tipos do schema + lógica pura (escala, conflitos, cifras, Bíblia, DMX/Art-Net, foto, WhatsApp)
assets/bible          Bíblias de domínio público (TB, ALM1911, BLIVRE) — copiadas para public/bible no build
scripts/prepare-bible.mjs  Copia as Bíblias e (no CI) baixa as referências cruzadas do OpenBible.info (CC BY)
packages/data         Estado compartilhado (zustand) offline-first, fila de sincronização, adaptador Supabase
packages/ui           Design System (tema dark-first/claro) e componentes compartilhados
services/whatsapp-bot Microsserviço Node: enquetes via Evolution API + webhook de votos -> Supabase
crates/ibm-native     Rust puro: Art-Net (UDP 6454) e ping TCP (testável com cargo test)
supabase/             migrations (schema + RLS + trigger de notificação + realtime) e seed
```

## Rodando em desenvolvimento

Pré-requisitos: Node 20+ e pnpm 10; para o desktop nativo, Rust estável e os
[pré-requisitos do Tauri v2](https://v2.tauri.app/start/prerequisites/) do seu sistema.

```bash
pnpm install
```

```bash
pnpm dev:desktop        # frontend do desktop no navegador: http://localhost:1420
```

```bash
cd apps/desktop && pnpm tauri dev    # app nativo (janelas de saída, Art-Net, ping TCP)
```

```bash
pnpm dev:mobile         # PWA: http://localhost:5174
```

```bash
pnpm test && pnpm typecheck
```

```bash
cd crates/ibm-native && cargo test
```

Gerar os HTML de demonstração: `pnpm demo` (gera `apps/*/dist-demo/index.html` e copia para `demo/`).

## Conectando à nuvem (Supabase) e login

1. Crie um projeto no Supabase e rode, no SQL Editor (ou com a Supabase CLI), nesta ordem:
   os arquivos de `supabase/migrations/` (`…0001_init`, `…0002_auth_profiles`, `…0003_dados_basicos`).
   **Com a integração Supabase ↔ GitHub ligada** (e "Deploy to production" ativo), isso acontece sozinho a cada push na `main`.
   Não rode os arquivos à mão **e** pela integração: a integração registra o que já aplicou; o que foi aplicado à mão ela tenta aplicar de novo e falha.
2. Cadastre o **primeiro Administrador** (rode uma vez, com os dados reais):
   ```sql
   insert into public.users (name, email, whatsapp_phone, role)
   values ('Nome do Pastor', 'email@dominio.com', '5522999990000', 'admin');
   ```
3. Crie `apps/desktop/.env` e `apps/web-mobile/.env` a partir de `.env.example`
   (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_BOT_URL`). No desktop também dá para preencher em **Configurações → Nuvem**; o app recarrega e mostra a tela de login.
4. No painel do Supabase, em Authentication (os nomes dos menus podem ter mudado, confira):
   - **Mantenha a confirmação de e-mail ligada** (provedor Email). O vínculo do perfil só acontece com e-mail confirmado.
   - **URL Configuration**: coloque o endereço publicado do PWA (e `http://localhost:5173`/`1420` em desenvolvimento) em Site URL / Redirect URLs. Os links de confirmação, de nova senha e o retorno do Google usam esse endereço.
   - **Google** (opcional): ative o provedor com Client ID/Secret criados no Google Cloud.

> **Atualizações do banco:** a integração GitHub ↔ Supabase deste projeto não aplica as migrations sozinha.
> A cada migration nova em `supabase/migrations/`, rode o arquivo no SQL Editor (ex.: `20261218000004_repertorio_versoes.sql`, do repertório com versões e arquivos).

### Como funciona o acesso

- O Administrador cadastra a pessoa no app (**Configurações → Usuários**) com nome, **e-mail**, WhatsApp e perfil.
- A pessoa toca em “Primeiro acesso? Criar conta” (ou “Entrar com Google”) usando **o mesmo e-mail**.
- Ao entrar, o app chama `claim_profile()`, que vincula a conta ao cadastro (`auth_user_id`) e devolve o perfil. E-mail não cadastrado ou não confirmado mostra “Acesso ainda não liberado”, sem nenhum dado.
- Também há “Esqueci minha senha” (o link abre a tela de nova senha) e “Sair” no menu do usuário.
- Ao entrar na nuvem, os **dados de demonstração são descartados** e nunca são enviados ao banco.

Sem configuração, o app continua no modo demonstração, 100% local (troca de perfil simulada).

> O botão Google aparece só no PWA/navegador. No app Tauri ele fica oculto: o login com Google lá exige abrir o navegador do sistema e um deep link de retorno, o que ainda está pendente.

## ChatBot WhatsApp

Ver `services/whatsapp-bot/.env.example`. Fluxo:
1. Suba uma instância da Evolution API e pareie o número do bot (QR Code).
2. Adicione o número ao grupo **Escala IBM** como administrador (grupo em "somente administradores enviam mensagens").
3. Configure na Evolution API o webhook `POST https://SEU-BOT/webhooks/evolution?secret=...`.
4. Ao criar um culto/evento, o app chama `POST /api/events/:id/poll` (ou configure um Database Webhook do Supabase para `/hooks/event-created`).
5. Cada voto vira um registro em `event_availabilities`; o trigger notifica líderes e o Realtime atualiza os painéis.

> A API oficial do WhatsApp Business Cloud não envia enquetes em grupos; por isso Evolution API (Baileys).
> O formato do payload de voto **precisa ser validado** com a versão instalada (`LOG_WEBHOOKS=1`).

## Atalhos principais

| Aba | Atalho | Ação |
| --- | --- | --- |
| Projeção | `→` / `Espaço` / `PageDown` | próximo slide |
| Projeção | `←` / `PageUp` | slide anterior |
| Projeção | `Esc` / `Shift+Esc` | limpar texto / limpar fundo |
| Projeção | `B` / `L` / `M` | tela preta / logo IBM / limpar mídia |
| Iluminação | `Espaço` | BLACKOUT |
| Iluminação | `Z` | FREEZE |
| Iluminação | `F1`–`F12` | disparar cenas |
| Janelas de saída | `F` / `F11` | tela cheia |

## Instaladores

`cd apps/desktop && pnpm tauri build` gera o instalador **do sistema em que roda** (.msi/.exe no Windows, .dmg no macOS,
.deb/.AppImage no Linux).

**Windows pelo GitHub Actions:** o workflow `.github/workflows/desktop-windows.yml` roda num Windows do GitHub quando a versão em
`apps/desktop/src-tauri/tauri.conf.json` muda na `main` (ou com uma tag `desktop-vX.Y.Z`, ou manualmente em Actions → "Desktop (instalador Windows)") e publica o `.exe`/`.msi` em **Releases**.
O instalador não é assinado digitalmente: o Windows SmartScreen deve avisar "editor desconhecido" (clique em "Mais informações" → "Executar assim mesmo").

## App mobile publicado (GitHub Pages)

O workflow `.github/workflows/mobile-pages.yml` publica o PWA em `https://juanutpp-oss.github.io/ibm-studio/` a cada push na `main`.
Pré-requisitos: **Settings → Pages → Source: GitHub Actions**. Em repositório **privado** o Pages exige plano pago (GitHub Pro);
em repositório público é gratuito. A URL e a chave pública (anon) do Supabase vêm das *Variables* do repositório
(`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) ou de `apps/web-mobile/.env.production`. Sem elas, o site abre em modo demonstração.
Lembre de colocar a URL do site em Authentication → URL Configuration no Supabase.

## Bíblia

- Já vêm no app (domínio público): **TB**, **ALM1911**, **BLIVRE** — extraídas de [damarals/biblias](https://github.com/damarals/biblias) (MIT).
- As demais versões (ARA, NAA, NTLH, NVI, NVT, ACF, ARC…) pertencem às editoras: importe o `biblias-x.y.z.zip`
  em **Projeção → Bíblia → botão de importar**. Elas ficam só no aparelho (IndexedDB), nunca no repositório.
- **Passagens relacionadas**: referências cruzadas do [OpenBible.info](https://www.openbible.info/labs/cross-references/)
  (licença CC BY), convertidas no build pelo `scripts/prepare-bible.mjs --xrefs`.
