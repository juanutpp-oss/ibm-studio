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

Gerar os HTML de demonstração: `pnpm demo` (saída em `apps/*/dist-demo/index.html`).

## Conectando à nuvem (Supabase)

1. Crie um projeto no Supabase e rode `supabase/migrations/0001_init.sql` e depois `supabase/seed.sql` (SQL Editor ou Supabase CLI).
2. Crie `apps/desktop/.env` e `apps/web-mobile/.env` a partir de `.env.example`:
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_BOT_URL`.
   No desktop também é possível preencher em **Configurações → Nuvem**.
3. Cadastre os usuários (com WhatsApp no formato `55DDDNUMERO`) e vincule `auth_user_id` à conta do Supabase Auth.

Sem configuração, o app funciona 100% local e acumula as alterações numa fila (outbox) que é enviada quando a nuvem for conectada.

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
.deb/.AppImage no Linux). Para gerar o .exe sem um PC Windows, use GitHub Actions (`tauri-apps/tauri-action`) — pendente.
