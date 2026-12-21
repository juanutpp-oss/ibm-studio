# Revisão do IBM Studio com 10 agentes (v0.17 → v0.18)

Data: 21/12/2026. Cada agente testou ou leu o app separadamente, sem mexer no código. As correções foram feitas depois, a partir dos relatórios.

| # | Agente | O que fez | Principais achados |
|---|--------|-----------|--------------------|
| 01 | QA desktop | Testou o app no navegador, de ponta a ponta, com vários perfis (1366 e 1920 px) | 1 crítico (perfil pendente derrubava o app), 4 altos, 8 médios |
| 02 | QA celular | Testou o PWA em iPhone 13, Pixel 7 e Android 360 px | Voltar do Android perdia o que estava digitado; "Desfazer" virava "recusa"; excluir sem confirmar |
| 03 | Revisor de código | Leu o código e escreveu testes que provam os bugs | Fila de sincronização perdia ou trocava alterações; enquete "enviada" que não era enviada |
| 04 | Segurança (Supabase/RLS) | Testou ataques no Postgres local, sempre com ROLLBACK | Líder conseguia desativar o Pastor/Admin; aprovação liberava áreas de outros líderes |
| 05 | Designer visual | Fez prints nos dois temas e mediu contraste (WCAG) | Bordas quase invisíveis, textos de 8–9 px, erros em inglês |
| 06 | UX e acessibilidade | Rodou o axe-core e navegou só pelo teclado | O Esc fechava o chat **e** tirava a letra do telão |
| 07 | Personas | Pastor, líder do louvor, operador de mídia, voluntário idoso, visitante | O operador de mídia não conseguia corrigir um slide durante o culto |
| 08 | Pesquisa (internet/GitHub) | Comparou com outros apps de escala e projeção | 21 ideias (lembretes com botões, indisponibilidade, rodízio, controle remoto…) |
| 09 | Backup .hbac | Estudou o arquivo de teste sem executar nada dele | Músicas e temas vêm criptografados; só os fundos (imagens/vídeos) são aproveitáveis |
| 10 | Desempenho | Mediu memória, renders e tempos com 2.000 músicas | Sem vazamento de memória; um relógio redesenhava tudo 2×/s; listas grandes ficam lentas |

## O que foi corrigido na v0.18
A lista completa está em `docs/PENDENCIAS.md`, seção v0.18.0. Os mais importantes:
- **Sincronização confiável.** Nada se perde durante o envio, uma versão antiga não sobrescreve a nova e um erro permanente não trava mais o app.
- **Enquete pelo Telegram.** Na nuvem ela é enviada de verdade, e o aviso de "enviada" só aparece quando deu certo.
- **Projeção.**
  - O Esc não apaga mais o telão por engano.
  - O editor de slides respeita o refrão que você clicou.
  - O operador da Projeção já corrige a letra.
  - Os comentários `--...--` aparecem só no retorno.
- **Celular.**
  - O Voltar fecha só o diálogo aberto.
  - O botão "⋯" nas músicas dá acesso a editar e excluir.
  - Excluir pede confirmação.
- **Segurança (SQL 0012).**
  - O líder não desativa mais o Pastor/Admin nem aprova quem marcou outras áreas.
  - O membro não muda mais as próprias áreas nem a própria escala.
  - As cifras só podem ser lidas por membros ativos.
- **Bot.** O token nunca aparece em mensagens de erro, e um grupo que vira supergrupo continua recebendo as enquetes.

## O que você precisa fazer
1. **Rodar o SQL 0012** no SQL Editor do Supabase (`supabase/migrations/20261222000012_seguranca_telefone.sql`). Sem ele:
   - o cadastro com telefone em branco dá erro;
   - o operador da Projeção não consegue salvar a correção da letra.
2. **Republicar a função do Telegram:** colar de novo o conteúdo de `supabase/functions/telegram-painel.ts` no editor da função `telegram` e clicar em Deploy.
3. Telegram: conectar a sua conta, adicionar **@ibmstudio_escalas_bot** ao grupo e mandar **/vincular** no grupo.

## Limitações honestas
- Os testes rodaram no **modo demonstração** e num **Postgres local** que imita o Supabase. A nuvem real não foi testada com escrita, para não mexer nos dados da igreja (a conta "Estevão" não foi tocada).
- Os sites de várias referências da pesquisa estavam bloqueados nesta sessão. As ideias vieram de resumos de busca: confira antes de seguir alguma delas.
- Sobre o .hbac: não tentei quebrar a criptografia do Holyrics, por decisão. O caminho para músicas e temas é exportá-los pelo próprio Holyrics (API Server ou script interno); isso ainda não foi testado num Holyrics de verdade.
