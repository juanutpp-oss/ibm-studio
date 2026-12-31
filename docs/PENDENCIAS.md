# IBM Studio — O que foi feito e o que ficou faltando

Data: 17/12/2026 · Versão 0.2 (login real Supabase) · Use esta lista para saber **de onde continuar**.

Legenda: ✅ feito e testado · 🟡 feito, mas precisa de validação com hardware/serviço real · ❌ não feito

---

## ⚠️ Pontos de incerteza (verificar antes de confiar)

1. **Anexos recebidos:** `Holyrics-setup-64.exe`, `LumikitSHOW2027.exe`, `LightCraft.zip` e `PdfCraft.zip` são **executáveis Windows fechados**, não código-fonte. Não foram usados nem descompilados; serviram só de referência conceitual, como o blueprint prevê. Nada do código veio deles.
2. **Duonn Axios 24:** **não confirmei** que a mesa expõe uma interface web por IP, nem qual porta/caminho usa. A aba Som carrega `http://IP:PORTA/` num iframe ou numa janela separada. Se a mesa usar um app próprio ou um protocolo fechado, essa abordagem não serve: confira o manual / suporte da Duonn.
3. **Evolution API:** os endpoints (`/message/sendPoll`, `/instance/connect`, `/group/fetchAllGroups`) e, principalmente, o **formato do webhook de voto** seguem o que eu entendo da v2, **sem teste com um servidor real**. O parser (`services/whatsapp-bot/src/votes.ts`) aceita dois formatos prováveis; capture um voto real com `LOG_WEBHOOKS=1` e ajuste.
4. **TeraBox:** **não tenho uma fonte verificada** de que exista uma API pública oficial e estável para criar pastas e enviar arquivos. O upload para o TeraBox **não foi implementado** (há simulação e "baixar para o computador").
5. **9º dígito do WhatsApp:** a comparação de telefones tolera JIDs brasileiros sem o 9 adicional. Esse comportamento é conhecido, mas **confirme com os números reais** da igreja.
6. **Bíblia:** a amostra (Gn 1:1, Sl 23:1-3, Jo 3:16, Jo 14:6, Fp 4:13) foi escrita **de memória**, no estilo Almeida: confira o texto. NVI, ARA e NTLH são protegidas por direitos autorais; a igreja precisa de arquivos licenciados.
7. **Músicas de exemplo:** as letras são originais e fictícias. Ao cadastrar o repertório real, respeite os direitos autorais (ex.: licença CCLI).
8. Não acessei os sites de referência do blueprint (LouveApp, Asaph etc.). As funcionalidades seguem a descrição do documento.

---

## Fase 1 — Fundação & Auth

| Item | Status |
| --- | --- |
| Monorepo (pnpm workspaces), TypeScript estrito, testes (vitest) | ✅ (Turborepo não incluído; pnpm já basta) |
| Tipos do Core Schema (`packages/core/src/types.ts`) | ✅ |
| Schema Supabase + RLS por perfil + trigger de notificação + Realtime | ✅ validado num PostgreSQL local com stubs do Supabase |
| Shell do Desktop (4 abas + subabas Projeção/Fotografia + status de conexão) | ✅ |
| Shell do PWA (bottom tab bar, tema claro/escuro, instalável) | ✅ |
| RBAC na interface (6 perfis) | ✅ (troca de perfil simulada no modo demonstração) |
| **Login real (Supabase Auth)**: e-mail/senha, criar conta, esqueci a senha, sair, sessão persistente | 🟡 implementado; testado com um Supabase simulado (E2E no navegador) e com o SQL num PostgreSQL local. **Ainda não testado contra um projeto Supabase real** |
| Vínculo conta ↔ cadastro (`claim_profile()`, só com e-mail confirmado) | ✅ validado em PostgreSQL local (maiúsculas/minúsculas, e-mail não confirmado, conta duplicada, e-mail sem cadastro) |
| Login com Google | 🟡 PWA/navegador (precisa ativar o provedor no Supabase) · ❌ no app Tauri (falta navegador do sistema + deep link) |
| Gerenciamento de usuários no painel Admin | ✅ local / 🟡 com nuvem (e-mail obrigatório; convite automático por e-mail ❌: exigiria a service role num servidor, ex. no bot) |
| Trocar o e-mail de uma pessoa já vinculada | ❌ hoje o Admin precisa limpar `auth_user_id` no banco |

## Entrada na equipe (código de convite)

| Item | Status |
| --- | --- |
| Código de convite diário (6 caracteres, muda à meia-noite de Brasília, vale 3 dias) visto por Admin/Líder em **Minha conta**, com "Copiar" e "WhatsApp" | ✅ **precisa do SQL 0006** |
| Criar conta com nome, WhatsApp, código e funções (Louvor + Mídia/Som/Luz); cadastro criado sozinho como Voluntário(a) após confirmar o e-mail | ✅ testado no Postgres local e com servidor simulado |
| Quem já entrou sem código: tela "Falta só o código de convite" | ✅ |
| 14 funções novas no Louvor (backing vocal, piano, synth, percussão, cajón, cordas, sopros, VS…) | ✅ |
| Admin promover Voluntário a Líder etc. | já existia em Configurações |

## Fase 2 — Aba Escala + ChatBot WhatsApp

| Item | Status |
| --- | --- |
| CRUD de cultos/eventos com modelos e funções necessárias | ✅ |
| Recorrência semanal + "Gerar próximas 4" | ✅ (editar a série inteira ❌) |
| Montagem com **Disponíveis** (verde) / **(Incerto)** (âmbar) / **Indisponíveis** (seção apagada) | ✅ |
| Alerta ao escalar quem está (Incerto) | ✅ |
| Detector de conflitos (2 funções no mesmo culto / eventos sobrepostos) | ✅ |
| Ordem de culto drag-and-drop, horários calculados, notas por Mídia/Luz/Som/Banda | ✅ |
| Repertório: tom original/IBM, BPM, compasso, letra em slides, cifra com **transpositor**, metrônomo, campo harmônico, links | ✅ |
| Repertório estilo "app de louvor": busca no Deezer (capa, duração, BPM quando existe), versões (classificações, obs., tom, BPM, duração), referências com autopreenchimento (Letras, Cifra Club, Deezer/Spotify, YouTube), cifra própria, arquivos anexos, pastas, artistas, importação em lote | ✅ testado com a API real do Deezer · 🟡 envio de arquivos testado só no modo demonstração (precisa da migration 0004 no Supabase) |
| Tom automático | ❌ o Deezer não informa tom; fica manual (há botão "Ver no Cifra Club"). BPM só vem para parte das músicas (em teste: 1 de 6) |
| Links do Letras/Cifra Club | 🟡 montados pelo padrão /artista/musica/: podem não existir para toda música (o app pede para conferir) |
| Arquivos enviados e depois cancelados no formulário | 🟡 ficam no armazenamento sem uso (limpeza pendente) |
| Matriz mensal (pessoas × cultos) | ✅ |
| Confirmação/recusa de escala com motivo (PWA) | ✅ |
| Aniversariantes do mês | ✅ |
| Notificações in-app (sino + toasts) | ✅ |
| Envio de enquete ao criar evento (bot + `requestPoll`) | 🟡 código pronto, sem teste real |
| Captura de votos via webhook → `event_availabilities` | 🟡 parser hipotético (ver item 3 acima) |
| QR Code de pareamento exibido no painel Admin | ❌ endpoint `/api/whatsapp/qr` existe; a UI mostra um placeholder |
| Push notification no celular (Web Push / FCM) | ❌ |
| Lembretes automáticos antes do culto (WhatsApp/Push) | ❌ |
| Escala automática/inteligente (rodízio) | ❌ |
| Fluxo de troca entre voluntários com aprovação do líder | ❌ |
| Player Spotify/YouTube embutido na ordem do culto | ❌ (só links) |
| Hospedagem do bot + Evolution API (VPS/Docker) | ❌ |

## Fase 3 — Aba Mídia › Projeção

| Item | Status |
| --- | --- |
| Engine de 4 camadas independentes (Fundo, Mídia, Texto, Overlay/Alertas) | ✅ |
| Saídas Telão / Retorno de Palco (relógio, cronômetro, próximo slide) / Lower Third | ✅ janelas nativas no Tauri; popups no navegador |
| Playlist do culto puxada da aba Escala + acompanhamento do bloco ao vivo | ✅ |
| Busca bíblica por sigla (`jo 3 16`, `1co 13 4-7`, `sl 23`) + seletor de livro/capítulo | ✅ |
| Bíblias embutidas (domínio público): TB, ALM1911, BLIVRE (`assets/bible/`, extraídas de damarals/biblias) | ✅ |
| As 18 versões do pacote aparecem na lista; as 15 das editoras são **baixadas da fonte original** (raw.githubusercontent.com/damarals/biblias, fixado na tag v1.0.0) na 1ª vez e guardadas no aparelho | ✅ (NVI em ~2,5 s no teste). **Não** vão para o repositório. Precisa de internet só na 1ª vez de cada versão |
| Importar o `biblias-x.y.z.zip` (ou JSON) sem internet | ✅ (botão ao lado da versão) |
| "Explorar · Passagens relacionadas" do versículo **no ar** (ou selecionado), com **Abrir** / **Projetar** e "Voltar para…" | ✅ (desktop) |
| Referências cruzadas: OpenBible.info (CC BY), baixadas e convertidas no GitHub Actions (`scripts/prepare-bible.mjs --xrefs`), top 10 por versículo | ✅ código / ⚠️ conferir se o download funcionou no build (se falhar, o app avisa e aceita importar o `cross_references.txt` manualmente) |
| Títulos de seção ("O Princípio") como no bible.com | ❌ não há fonte aberta nos arquivos; as sugestões são agrupadas por versículo |
| Bíblia e passagens relacionadas no **celular** (os arquivos já vão para o site) | ❌ |
| Versículos com texto truncado na origem (ver `data/worklist/` do pacote) | ⚠️ herdado do pacote |
| Versões importadas por aparelho: cada PC/navegador precisa importar o zip uma vez | ℹ️ |
| Alertas rápidos, cronômetro regressivo, mensagem só para o palco | ✅ |
| Limpar Texto / Limpar Fundo / Tela Preta / Logo + atalhos | ✅ |
| Fundos prontos + importação de imagens/vídeos | ✅ (sessão atual apenas) |
| Arquivos de mídia via asset protocol do Tauri (`convertFileSrc`) | ❌ hoje usa blob URLs, que **podem não aparecer nas janelas de saída do Tauri**: testar e corrigir |
| Servidor local HTTP/WebSocket para Browser Source do OBS e retorno no tablet | ❌ (hoje: captura da janela Lower Third no OBS) |
| NDI | ❌ |
| PDF da pregação, câmera ao vivo | ❌ |
| Editor de temas (fonte, tamanho, peso, cores, imagem de fundo + escurecer, posição, alinhamento, maiúsculas, sombra, caixa) com prévia; tema separado para Músicas e Bíblia | ✅ desktop · **precisa da migração 0005** para salvar na nuvem |
| Temas do Retorno de palco / Lower third, transição "Slide", automação por slide | ❌ |
| Recursos inspirados no Holyrics: slide de título, **ordem dos slides** (repetir refrão, salva na música — SQL 0006), **apresentação automática** (N s, repetir), rodapé título/artista no tema, histórico do dia | ✅ |
| Do Holyrics ainda não feito: avisos automáticos em loop com agenda, controle remoto pelo celular, relatório de músicas tocadas, transmissão/stream, NDI | ❌ |
| Projeção › Músicas: pesquisa no repertório + Deezer (Enter), adiciona já com letra (LRCLIB) | ✅ |
| Música sem letra (ex.: vinda do Deezer) na escala: aviso com **Buscar letra** (LRCLIB), **Abrir no Letras** ou colar | ✅ — antes aparecia "Nada para projetar" |
| Letra tirada da **cifra própria** quando a música não tem letra cadastrada | ✅ |
| Cobertura do LRCLIB para louvor brasileiro | ⚠️ boa nos testes (Isaías Saad, Aline Barros, Gabriela Rocha), mas não é completa; a letra pode vir com marcações como "(2x)" |

## Importar de outros programas

| Item | Status |
| --- | --- |
| Arrastar arquivos para a janela / botão "Importar músicas" na Escala | ✅ |
| Músicas em `.txt` (soltas ou num `.zip`): título, "Artista:", estrofes | ✅ |
| **Backup do Holyrics** no formato próprio dele | ❌ o `Holyrics.zip` recebido é a pasta do programa: os dados dele são **criptografados** e o banco tinha só 1 música. Não vamos quebrar a criptografia; o caminho é exportar as músicas em texto pelo próprio Holyrics e arrastar para o app |
| Drive de Cifras (pasta do Google Drive embutida) no Repertório — desktop e celular | ✅ link salvo por aparelho · ⚠️ a visualização embutida do Google não pôde ser testada daqui (drive.google.com bloqueado no ambiente de teste); há o botão "Abrir no Google Drive" |

## Nuvem de fotos (TeraBox)

| Item | Status |
| --- | --- |
| Conexão com o TeraBox | ❌ **nunca foi implementada** — a tela só guarda o link e o e-mail, por isso aparece "Não autenticado". O TeraBox não tem uma API pública que eu consiga confirmar e testar daqui (o site é bloqueado neste ambiente); links compartilhados são só leitura. Alternativas: Supabase Storage (já usado nos anexos) ou Google Drive. Decisão do usuário pendente |

## Fase 4 — Aba Mídia › Fotografia

| Item | Status |
| --- | --- |
| Importação (selecionar, pasta/cartão SD, arrastar e soltar) | ✅ JPEG/PNG/WebP |
| Edição não-destrutiva em WebGL2: exposição, contraste, realces, sombras, brancos, pretos, temperatura, matiz, vibração, saturação, nitidez, redução de ruído, endireitar, recorte | ✅ |
| Antes/Depois com divisor, filmstrip, presets da igreja, copiar/colar e lote | ✅ |
| Marca d'água da IBM | ✅ |
| **Regra: `SALVAR NA NUVEM` só aparece com todas as fotos salvas** | ✅ (testado em `packages/core`) |
| Modal com nome sugerido do culto (`Culto Domingo (20-12-2026)`) | ✅ |
| Revelação em alta resolução (JPEG) com barra de progresso | ✅ (limitada ao `MAX_TEXTURE_SIZE` da GPU) |
| **Upload real para o TeraBox** (criar pasta, enviar, retomar) | ❌ ver item 4 |
| Arquivos RAW (CR2/NEF/ARW/DNG) via libraw no Rust | ❌ |
| Curva de tons | ❌ |
| Persistir a sessão de edição (fechar o app hoje perde a sessão) | ❌ |
| Salvar numa pasta local no Tauri (plugin dialog/fs) | ❌ (hoje faz download) |

## Fase 5 — Iluminação (DMX) & Som (Duonn Axios 24)

| Item | Status |
| --- | --- |
| Art-Net (ArtDmx, UDP 6454) no backend Rust | ✅ testado com `cargo test` / 🟡 sem nó Art-Net real |
| Engine de cenas a ~44 Hz: fade com easing, chases, tap tempo | ✅ |
| Master geral + masters por grupo, BLACKOUT (Espaço), FREEZE, F1–F12 | ✅ |
| Visualização do palco, programador RGB/dimmer, gravar cena | ✅ |
| Moving heads: pad X/Y e presets (Púlpito, Banda, Teto, Público) | ✅ |
| Patch: biblioteca de fixtures, mapa 1–512, detecção de sobreposição | ✅ |
| sACN, USB-DMX (Enttec/FTDI) | ❌ |
| MIDI (Launchpad/NanoKontrol) e OSC | ❌ |
| Timeline/timecode | ❌ |
| Mover a engine DMX para o Rust (não depender do timer do WebView) | ❌ recomendado |
| Editor de perfis de fixture e posição arrastável no palco | ❌ |
| Som: IP/porta, perfis (templo/eventos externos), padrão, conexão automática | ✅ |
| Ping/latência (TCP no Rust; HTTP no navegador) e badge de status | ✅ / 🟡 no navegador qualquer resposta HTTP conta como "conectado" |
| Interface da mesa em iframe + janela separada | 🟡 depende do item 2 |
| Painel lateral: ordem do culto, cronômetro, escalados, contagem de microfones, notas de som | ✅ |

## Fase 6 — Cross-tab & Polimento

| Item | Status |
| --- | --- |
| WhatsApp → Escala (classificação automática) | ✅ simulado / 🟡 real |
| Escala → Projeção (playlist automática + bloco ao vivo) | ✅ |
| Escala → Fotografia (nome da pasta) | ✅ |
| Escala → Som (ordem, escalados, notas) | ✅ |
| Projeção → Iluminação (cena por música com fade 3 s; vídeo reduz palco 70%) | ✅ |
| Cronômetro da liturgia unificado (barra superior, palco, som, luz) | ✅ |
| **Banco local SQLite** (tauri-plugin-sql) | ❌ hoje: localStorage (~5 MB) + fila de sincronização; conflitos = "última gravação vence" |
| Sincronização entre os PCs da cabine sem internet (LAN) | ❌ |
| Backup local / exportar-importar | ❌ |
| Instaladores .exe/.dmg + auto-update + assinatura de código | ❌ (o build Linux do Tauri compila; falta CI para Windows/macOS) |
| Testes E2E (Playwright) e de acessibilidade | ❌ |

---

## Sugestão de ordem para continuar

1. **Validar o hardware/serviços reais**: Axios 24 (interface web?), nó Art-Net, número do bot + Evolution API.
2. **Criar o projeto Supabase real** e testar o login de ponta a ponta (o código está pronto; falta validar no serviço real). Depois: Google no Tauri e convite por e-mail.
3. **Bot WhatsApp de ponta a ponta** com payload real e QR Code no painel.
4. **SQLite local + asset protocol** no Tauri (robustez offline e mídia nas janelas de saída).
5. **Bíblia completa** (importador + armazenamento) e **servidor local para OBS/tablet**.
6. **Decisão sobre a nuvem de fotos** (TeraBox x alternativa com API oficial) e upload real.
7. **CI**: instalador Windows e publicação do mobile já têm workflow (🟡 ainda não confirmados rodando no GitHub); falta CI de testes e assinatura digital do instalador.

## v0.7 — Visual do site mobile (19/12/2026)
Feito:
- Cada aba tem sua cor (Início azul, Eventos violeta, Repertório âmbar, Avisos rosa). O cabeçalho e o indicador da barra inferior acompanham a cor.
- Arrastar o dedo para o lado troca de aba.
- Início: cartão "Sua próxima escala" (Hoje/Amanhã/em N dias); respostas rápidas de disponibilidade; aniversariantes em carrossel com destaque no dia; escalas anteriores recolhidas.
- Eventos: agrupados por mês em linha do tempo, com filtro "Falta responder" e botão "Novo evento" com texto.
- Evento: cabeçalho com data; botões grandes Vou estar / Não posso; sub-abas com ícones.
- Avisos: divididos em Novos e Anteriores, com ícone por tipo e hora relativa; tocar abre o evento.
- Avisos rápidos (toast) e vibração curta ao confirmar ou recusar.
- Animações de entrada e de toque. Respeita "reduzir movimento".
- Controle segmentado com indicador deslizante (vale também no desktop).
- Corrigido: a data "hoje" era fixa em 01/12/2026; agora usa a data real do aparelho.

Ainda não:
- A cor do botão "+ Música" no Repertório continua a cor de destaque global.

## v0.7.0 — Visual do desktop (19/12/2026)
Feito:
- Módulos com cores (Escala azul, Mídia violeta, Iluminação âmbar, Som verde-água, Ajustes cinza). Atalhos Ctrl+1 a Ctrl+4. (Na v0.8.0 a barra voltou para o topo.)
- Cabeçalho tingido com a cor do módulo; Projeção/Fotografia viraram um seletor deslizante no cabeçalho.
- Escala: eventos agrupados por mês, com bloco de data, "Hoje/Amanhã/em N dias", contagem com ícones e barra de funções escaladas.
- Escala: cabeçalho do culto com data grande. "Importar músicas" foi para o rodapé da lista.
- Funções do culto se ajustam à largura disponível (uma ou duas colunas), sem sobrepor botões.
- Avisos (toasts) com ícone por tipo e animação de entrada.
- Peças de data compartilhadas entre o mobile e o desktop (packages/ui/src/dateBits.tsx).
- Corrigido: a Escala do desktop também usava a data fixa 01/12/2026.

Ainda não:

## v0.8.0 — Inscrição em etapas e redesenho geral (19/12/2026)
Feito:
- Inscrição em 6 etapas, uma de cada vez: código de convite (6 casas, conferido na hora), nome, WhatsApp (com máscara), funções, e-mail e senha (mostrar/esconder e força), revisão com "Alterar". Termina com a tela "Conta criada".
- Quem entra sem cadastro (tela "Falta só o código") usa as mesmas etapas, sem a de e-mail e senha.
- Tela de entrar redesenhada; "Primeira vez aqui?" virou um cartão próprio.
- Desktop: barra de módulos de volta ao topo, com pílula colorida que desliza; Ajustes no ícone de engrenagem.
- Projeção: abas com ícone, tela vazia com atalhos, slides maiores com destaque "NO AR", botões grandes de Tela preta/Logo, selo "aberto" nas saídas.
- Iluminação: cena ativa com brilho na cor dela. Som: painel da mesa com moldura. Fotografia: etapas mais visíveis. Configurações: cabeçalho e ícones por seção.
- Base: campos com halo de foco, janelas com animação de entrada, títulos de seção sem caixa-alta, estados vazios com ícone.

Ainda não testado:
- O fluxo "Falta só o código" (conta sem cadastro) com o Supabase real; o de criar conta foi testado no servidor de teste.

## v0.9.0 — Projeção com roteiro ao vivo (19/12/2026)
Feito:
- Novo layout: roteiro do culto à esquerda, slides no centro, fontes à direita (Músicas, Bíblia, Mídias, Temas, Ferramentas) e telões numa faixa embaixo.
- O card "Camadas" saiu; o que está no ar aparece como etiquetas removíveis na faixa de baixo.
- Pôr no roteiro na hora:
  - música do repertório (botão ao lado da música);
  - música do Deezer (entra no repertório e no roteiro);
  - música achada no Drive de Cifras (colar letra ou cifra; com cifra, o telão mostra só a letra);
  - leitura bíblica (botão ao lado de "Abrir") ou um versículo isolado (botão no slide);
  - mensagem ou aviso (campo no pé do roteiro);
  - mídia importada.
- Roteiro: arrastar para reordenar e X para tirar. O item novo fica selecionado e aparece na lista.
- Tauri: `dragDropEnabled: false` na janela principal, para o arrastar (HTML5) funcionar no Windows.

Limites conhecidos:
- O Drive de Cifras não lista os arquivos dentro do app: o Google exige uma chave da API (Google Cloud) para isso. Hoje a pasta abre embutida e a pessoa cola a letra.
- Mídia adicionada ao roteiro guarda só o nome; o arquivo precisa ser importado de novo depois de fechar o app.

## Supabase — SQL (conferido de novo em 19/12/2026, depois que o usuário rodou)
- 0004, 0005 e 0006 aplicados: songs.versions/arrangement/cover_url/deezer_id, projection_themes.style, public_positions (26 funções) e invite_code_valid respondem.
- Bucket `song-files`: não deu para confirmar com a chave pública (bucket privado não aparece para anônimo). Conferir em Storage no painel.
- FALHA DE SEGURANÇA encontrada: `invite_code()` devolvia o código do dia para qualquer visitante (anon). Correção: migração 0007 (revoga anon, só admin/líder vê o código). **Usuário precisa rodar 0007 no SQL Editor.**

## TeraBox — v0.10.0 (envio com a sessão da conta da igreja)
- Configurações › TeraBox: cola o "Copiar como cURL" da requisição `getinfo` (F12 › Rede); o app extrai ndus/jsToken/bdstoken, testa a conta (nome + espaço) e cria a pasta da igreja (padrão `/Fotos IBM`).
- Credenciais ficam só no computador (localStorage); nunca vão para o Supabase nem para o repositório.
- Fotografia › Salvar na nuvem › TeraBox: cria `<pasta da igreja>/<data + culto>` e envia as fotos (blocos de 4 MB, md5, precreate → superfile2 → create; repete 3x em falha de rede).
- Chamadas HTTP saem pelo backend Rust (`tb_http`, só aceita domínios do TeraBox), porque o navegador é bloqueado por CORS. No site/PWA não funciona.
- Baseado em documentação NÃO oficial (github.com/herobenhero/1024TeraBox-REST-API). Testado só contra um TeraBox simulado; **falta o primeiro teste real** com a conta da igreja.
- Se falhar no teste real: anotar a mensagem (código errno). Suspeitos: servidor de envio (trocar para dm-c-all.terabox.com em Avançado), domínio da conta (terabox.com x 1024terabox.com), sessão vencida.
- Sessão vence em alguns dias ou ao sair da conta no navegador: colar de novo.
- O link "Abrir pasta" no fim do envio é um palpite de URL (não confirmado).

## v0.11.0 — PDF, Transmissão e lacunas do Holyrics (20/12/2026)
Referências recebidas do usuário (lidas como material de consulta, sem copiar código):
- **Candeia** (app próprio do usuário, MIT, feito em "sala limpa"): a matriz de paridade dele (`docs/paridade.md`, Holyrics 2.30.0) foi usada como lista de funções.
- **ChurchPresenter** (GPL-3, Kotlin): só a lista de funções. Copiar código obrigaria o IBM Studio a virar GPL.
- **OBS Studio** (GPL-2): decidido com o usuário fazer um **estúdio próprio + controle do OBS instalado** (obs-websocket v5), sem embutir o código do OBS.
- **PdfCraft**: são executáveis; a leitura de PDF foi feita com pdf.js (Apache-2.0).
- Link do Google Drive: **não acessível** daqui (domínio bloqueado na rede desta sessão).

Feito:
- Projeção › Mídias › **PDF em slides**: cada página vira slide (1920 px), navega com as setas, entra no roteiro e fica salvo no computador (IndexedDB).
- Mídia › **Transmissão**:
  - cenas com fontes (câmera, tela do PC, letra/telão, imagem/logo, letreiro, cor) e posições prontas ou ajuste fino;
  - prévia e programa com Corte (Enter) e Esmaecer (Espaço);
  - mixer de áudio com medidor e mudo;
  - **gravação do programa direto no disco** (Vídeos › IBM Studio), que continua mesmo trocando de menu;
  - **controle do OBS**: conectar com senha, ver e trocar cenas, iniciar/parar live e gravação, e trocar a cena do OBS junto pelo mesmo nome.
- Projeção: **Congelar** (F) e **Ocultar texto** (H, mantém fundo e mídia); o palco continua ao vivo. Alerta longo no telão agora **rola**.

Testado só em navegador com aparelhos SIMULADOS e com um OBS falso (mesmo protocolo). **Falta testar no PC da igreja:**
- câmera USB ou placa de captura;
- mesa de som pela interface USB;
- captura de tela no app instalado (WebView2);
- OBS real;
- gravação longa (1 h+);
- desempenho com 2 câmeras.

Pendente (próximas etapas):
- Live direto do estúdio para YouTube/Facebook (RTMP) sem o OBS: precisa embutir o ffmpeg (executável separado, licença LGPL).
- Hoje a live vai pelo OBS.
- Arrastar fontes com o mouse na prévia; filtros (chroma key, correção de cor); áudio de vídeo/da tela no mixer; monitor de fone.
- Prévia separada do ar na Projeção (hoje clicar no slide já projeta).
- Controle remoto pelo celular na rede local, com pareamento (Candeia F8–F12).
- Saída web transparente por URL para usar como fonte de navegador no OBS (Candeia E13).
- Importar PPTX (precisa de conversor) e formatos nativos do Holyrics (proprietário, não verificado).
- Anúncios rotativos dedicados, cifras para músicos, MIDI e atalhos configuráveis.
- Quando a gravação sai em .webm (depende do WebView2), converter para .mp4 exige ffmpeg.

## ▶ Próxima sessão: TeraBox "código 2" (precisa da mensagem completa do erro) e importar backup .hbac do Holyrics (precisa de um arquivo de exemplo). Bot do Telegram: falta adicionar ao grupo e mandar /vincular.

## v0.18.0 — Revisão com 10 agentes (QA, código, segurança, design, UX, personas, pesquisa, .hbac, desempenho) (21/12/2026)

**Rodar no Supabase (necessário):** `supabase/migrations/20261222000012_seguranca_telefone.sql` (depois do 0011; pode rodar 2×).
**Republicar a função do Telegram:** colar de novo `supabase/functions/telegram-painel.ts` no editor da Edge Function `telegram` (Deploy).

Corrigido e testado:
- ✅ Sincronização: a fila não perde alterações feitas durante o envio; versão antiga não sobrescreve a nova; erro permanente
  (RLS, chave duplicada) não trava mais o app "offline" (avisa e segue). Voto do Telegram + líder marcando a mesma pessoa não dá
  mais chave duplicada. 3 testes novos.
- ✅ Enquete: na nuvem o "Novo culto" manda a enquete pelo bot do Telegram e só avisa "enviada" se foi mesmo (antes mentia).
  "Gerar próximas 4" não dispara enquete em massa e cria 4 (antes criava 7).
- ✅ Aprovar sugestão de música duas vezes não duplica no roteiro.
- ✅ Editor de slides com ordem repetida (refrão): "novo slide/duplicar" entram depois do slide clicado; apagar um refrão repetido
  tira só aquela repetição; editar o slide que está no ar atualiza o telão. Operador da **Projeção** agora corrige a letra (só a letra).
- ✅ Comentários `--Só voz--` aparecem só no retorno da equipe (opção no tema para mostrar também no telão).
- ✅ Esc para fechar chat/notificações/menu/diálogo não tira mais a letra do telão; atalhos desligados com diálogo aberto.
- ✅ Celular: botão Voltar fecha só o diálogo aberto; botão "⋯" nas músicas (editar/excluir sem botão direito);
  "Desfazer" não manda mais "escala recusada" ao líder; excluir música pede confirmação; aviso não corta em 360 px.
- ✅ Desktop: usuário "aguardando aprovação" não derruba mais o app; Projeção abre no próximo culto; membro sem liderança não mexe
  no roteiro; excluir culto só Pastor/Admin/líder do Louvor; alerta/recados antigos não voltam ao reabrir o app depois de 3 h.
- ✅ Segurança (SQL 0012, testado no Postgres local): líder não desativa mais Pastor/Admin nem aprova quem marcou áreas de outro
  líder; membro não muda as próprias áreas/e-mail nem a própria escala; cifras (`song-files`) só para membros ativos; líder da
  Luz não apaga culto; disponibilidade de outros só Pastor/Admin ou líder da área.
- ✅ Telefone opcional (SQL 0012) — os avisos vão pelo app e pelo Telegram.
- ✅ Bot: o token nunca volta numa mensagem de erro; grupo que vira supergrupo continua recebendo enquetes; código de vínculo
  só serve uma vez; não manda enquete de culto cancelado.
- ✅ Links: `javascript:`/`data:` vindos do banco não abrem mais.
- ✅ Visual: bordas com contraste real (campos com `--line-strong`), sem texto de 8–9 px nem cinza-claro ilegível; erros da
  Transmissão em português; textos que ainda falavam de WhatsApp atualizados; prévia do "Novo culto" é a do Telegram.
- ✅ Desempenho: o relógio não redesenha a tela 2×/s fora do culto ao vivo; armazenamento cheio avisa em vez de perder a alteração.

Ficou para depois (relatórios completos na pasta de agentes da sessão):
- ❌ Listas grandes (2.000 músicas) sem virtualização: Repertório lento para abrir/buscar.
- ❌ Imagem de fundo/PDF trafega a cada troca de slide (enviar por referência); mídia local some após F5.
- ❌ Iluminação redesenha 17×/s parada; reenvio periódico da fila (hoje só ao voltar a internet); carregar abas sob demanda.
- ❌ Cabeçalho apertado em 1024–1366 px; tema claro no desktop; foco preso dentro dos diálogos; menu de contexto pelo teclado.
- ❌ Alerta no telão sem prévia/confirmação; "+ Bloco" fecha a cada música; tons menores; Bíblia "AMOSTRA" com TB escolhida.
- ❌ Realtime antes do `pullAll`, gerações nos canais de chat/voz, relógio do aparelho na chamada de voz.
- ❌ Importar .hbac: músicas e temas são criptografados — só dá para trazer os fundos (imagens/vídeos). Para músicas e temas:
  exportar pelo próprio Holyrics (API Server `GetSongs`/`GetThemes` ou script interno) — protótipo pronto, falta testar num Holyrics real.
- ❌ TeraBox "código 2": aguardando a mensagem completa do erro.
- Ideias da pesquisa (top): lembrete particular do bot com botões, bloqueio de datas (indisponibilidade), escala automática por
  rodízio, controle remoto pelo celular, letra transparente para OBS, relatório CCLI.

## v0.17.0 — Pedidos do Juan após o primeiro uso (21/12/2026)
- [x] WhatsApp removido (card, painel na Escala, indicador e o serviço `services/whatsapp-bot`). Indicador agora é do bot do Telegram.
- [x] Card "Nuvem (Supabase) e serviço do bot" removido: a nuvem vem embutida no build e não pode mais ser trocada pelo app (era um risco).
- [x] Configurações: cada aba mostra só o seu conteúdo. Abas novas "Conexões" (Drive, Telegram, TeraBox) e "Aparelhos" (DMX, nuvem). Músicas, Escalas e Participação com números em destaque e rankings.
- [x] Drive de Cifras sem API do Google: lista pública da pasta + colar link de arquivo para ver no app + "Projetar PDF" com o arquivo baixado.
- [x] Alerta rápido: "No telão (igreja vê)" ou "Só no retorno (equipe)".
- [x] Menu do botão direito próprio: excluir item/limpar histórico; editar/excluir música no repertório (Projeção e Escala). O menu do navegador (Voltar/Atualizar/Imprimir) foi desligado, menos nos campos de texto.
- [x] Slides: editar texto, duplicar, inserir e apagar slide (botão direito ou lápis), mantendo a ordem de apresentação.
- [x] Tema estilo Holyrics: Google Fonts (lista + qualquer nome), itálico, espaçamento, contorno, brilho, sombra (cor/desfoque/distância), caixa (cor/opacidade/cantos/espaço), margens, comentários `--assim--` com estilo próprio.
- [ ] Fontes do Google precisam de internet na primeira vez em cada computador (não testado offline).
- [ ] TeraBox código 2 — aguardando a mensagem completa.
- [ ] Importar `.hbac` do Holyrics — aguardando um arquivo de exemplo (formato não documentado publicamente, até onde sei).

## v0.16.0 — Drive de Cifras dentro do app e bot do Telegram (21/12/2026)
- [x] SQL 0011: `app_config` (configurações da igreja na nuvem), `users.telegram_id/telegram_username` (protegidos por gatilho; desligar só pela RPC `telegram_unlink`), `telegram_link_tokens`, `telegram_polls`, `events.telegram_poll_id`, origem `telegram_poll` na disponibilidade. Testado no Postgres local (RLS e gatilho).
- [x] Drive: com chave do Google (Ajustes), lista a pasta pela Drive API v3 — pastas, busca, breadcrumbs, visualizador dentro do app e botão **Projetar** (PDF/Docs/Slides viram slides). Sem chave: visão incorporada do Google.
- [x] Edge Function `supabase/functions/telegram` (Deno): webhook com secret, `/start <token>` liga a conta, `/vincular` define o grupo (só Pastor/Admin), enquete não anônima "Vou estar / Não posso ir" → disponibilidade no app. Lógica pura em `logic.ts` com testes.
- [x] App: "Conectar/Desligar Telegram" em Minha conta; "Enquete no Telegram" na escala (desktop e celular, para quem edita a escala); cartões Drive e Telegram em Configurações. Guia: `docs/TELEGRAM.md`.
- [ ] **Não testado de verdade**: Telegram ponta a ponta (api.telegram.org bloqueado no ambiente de desenvolvimento); Drive com chave real (testado com respostas simuladas); download por `alt=media` pode esbarrar em CORS.
- [ ] Usuário: rodar SQL 0011, criar bot no @BotFather, publicar a função e salvar os secrets, criar a chave do Google (restrita à Drive API).

## v0.15.0 — Chat da equipe com chamada de voz e /música (21/12/2026)

**Rodar antes:** `supabase/migrations/20261221000010_chat_equipe.sql` (testado no Postgres 16 local: quem aguarda aprovação não lê nem
escreve; ninguém escreve no nome de outro; membro não aprova sugestão; líder do louvor aprova; Pastor apaga mensagem; sinal de voz só
chega a quem é o destinatário). Sem o SQL, o chat mostra "rode o SQL 0010".
- **Uma conversa só, separada por dia** (Hoje / Ontem / data). Desktop: botão de balão no topo (painel lateral, contador de novas).
  Celular: aba **Chat**. Apagar: a própria mensagem; Pastor/Admin apagam qualquer uma.
- **Chamada de voz** (até 10): WebRTC direto entre os aparelhos (malha), com botão de microfone, quem está falando (anel verde) e
  quem está na chamada visível mesmo de fora. Continua com o painel fechado. Sinalização pelas tabelas `voice_presence`/`voice_signals`
  com RLS (não usa canal aberto, então quem só tem a chave pública não entra). Testado no navegador com 2 janelas (áudio nos dois sentidos).
- **/música**: digitar `/` busca no repertório; manda um cartão com tom e "Ver cifra". **"Adicionar ao roteiro deste culto" só para quem
  mandou**: líder/Pastor/Admin → entra direto; membro → vira **sugestão** que o líder do louvor aprova/recusa no topo do chat.
- Inspiração de produto: Fluxer (AGPL-3.0) só como referência — nenhum código copiado.
- **Não verificado:** microfone dentro do app instalado (WebView2 do Windows pode pedir permissão ou bloquear — testar);
  chamada entre redes diferentes (sem servidor TURN, redes muito fechadas/4G de algumas operadoras podem não conectar — se acontecer,
  próximo passo é LiveKit ou um TURN); celular com a tela apagada pode cortar o áudio (limitação do navegador).
- Próximos do chat: avisar quando alguém entra na chamada, responder/citar mensagem, anexar foto, LiveKit como plano B.

## v0.14.0 — Louvor: tom por culto, cifra confiável, histórico e Painel do Pastor (21/12/2026)

**Rodar (opcional, recomendado):** `supabase/migrations/20261221000009_tom_por_culto.sql` (3 colunas em `service_items`).
Sem ele o app continua funcionando: o envio para a nuvem tira o campo que não existe e avisa no console (`packages/data/src/supabase.ts`).
- **L1** Cifra escrita num tom × tocada em outro: campo "Cifra escrita em" na versão (Detectar = linha "Tom:" ou 1º acorde);
  a tela mostra "Cifra em A (escrita em G)" com os acordes certos (`detectChordsKey`, `chordsInKey`).
  O 1º acorde é palpite — quando errar, escolha o tom à mão no editor da versão.
- **L2** Roteiro do culto guarda **tom, versão e quem puxa** cada música (editar bloco). O celular mostra esse tom e abre a cifra nele.
- **L3** Transpositor aceita Cifra Club: `[Intro] G D/F#`, `Tom: G`, `G D | Em C | (2x)`; usa F# em vez de Gb; "A E" de letra não vira acorde.
- **L4** Letra tirada da cifra não leva tablatura, "Tom:", "Capotraste", "(2x)" para o telão (rótulos [Refrão] ficam como nome do slide).
- **Histórico** na música: última vez tocada, quantas vezes em 3 meses e próxima data.
- **Painel do Pastor** (`packages/ui/src/PastorPanel.tsx`; desktop: Ajustes; celular: Avisos › Painel): visão geral, equipes e
  líderes, mais tocadas, relatório de músicas por período, panorama das próximas escalas (falta quem, sem resposta, recusas,
  indisponíveis), participação por pessoa, equipe (aprovar/editar acessos).
- Pendente do louvor: busca ao escolher música no roteiro, aviso "tocada há pouco", cultos recorrentes no panorama
  (hoje conta só cultos já criados), filtro por membro no relatório.

## v0.13.1 — Pacote "culto seguro" (21/12/2026)

- **Congelar** guarda a imagem certa (antes o telão mudava mesmo congelado) — `Stage.tsx`.
- **Atalhos seguros** (`lib/shortcuts.ts`): não disparam com Ctrl/Alt, tecla segurada, digitando, nem Espaço/Enter num botão focado.
  **Tela preta da luz agora é Shift+B** (antes Espaço apagava a igreja sem querer).
- **Luz automática**: a cena da música dispara quando o **1º slide entra no ar**, não ao clicar no item do roteiro.
- **Telão fechado**: o app confere a cada 1,5 s se as janelas (telão/retorno/OBS) estão abertas; "aberto" e "NO AR" só aparecem
  se for verdade, senão aparece "Telão fechado". **Escolha do monitor** em cada saída (quando há mais de uma tela).
- **Projeção não perde o roteiro/slide ao trocar de módulo** (`lib/sticky.ts`; fica na memória até fechar o app).
- **Vídeo com som não toca 2 vezes**: só a janela do telão tem som; miniaturas sempre mudas.
- **F5 / Ctrl+R / fechar a janela** pedem confirmação se há gravação, live ou algo no telão (permissão `core:window:allow-destroy`).
- **Contraste** dos botões cheios (azul/verde/vermelho ≥ 4,5:1) e cores de texto do tema claro.
- **Celular**: não quebra com música apagada do repertório; tela "Algo deu errado · Recarregar" no lugar de tela branca;
  **Desfazer** depois de confirmar/recusar escala; **Voltar do Android** fecha música/evento em vez de sair. Thiago na lista demo.
- Não verificado no Windows real: diálogo ao fechar a janela (Tauri) e o seletor de monitor com 2 telas — testar no PC da igreja.
- Ficou para depois: C8 (cabeçalho apertado em 1366 px), C11 (live/DMX com janela minimizada), barra "ao vivo" global.

## v0.13.0 — Acesso por área (21/12/2026)

**Rodar antes:** `supabase/migrations/20261220000008_acesso_por_area.sql` no Supabase (testado num Postgres 16 local com
os mesmos cenários: inscrito aguardando não vê nada; membro vê só a área; líder escala/aprova só a área; Pastor define líderes).
- Papel novo **Pastor**; Pastor e Administrador = acesso total. Demais: módulos pelas **funções** (Mídia por função: Projeção,
  Transmissão, Fotografia; Som; Iluminação; Louvor). Várias áreas por pessoa.
- **Líder por área** (`leader_of`, só Pastor/Admin definem): escala só as funções da área (`canAssignPosition` + RLS `sched_area`),
  aprova só quem é da área (`approve_member`), edita repertório se for do louvor.
- Inscrição: passo **Área** (Louvor, Mídia, Sonoplastia, Iluminação) + **Funções** com "Sou líder" (vira pedido para o Pastor).
  Quem entra fica **aguardando aprovação** (tela própria) e os aprovadores recebem aviso.
- **Equipe** (`packages/ui/src/TeamPanel.tsx`): aprovar/recusar, pedidos de liderança, editar acesso (papel, líder de, funções,
  tirar acesso). Desktop: Ajustes (líder vê só a Equipe). Celular: Avisos › Equipe.
- Convite visível no menu ("Convidar pessoas"); texto do convite corrigido; "Sair" pede confirmação.
- Dados das outras áreas nem chegam ao aparelho (RLS por módulo: temas, fotos, luz, som).
- Pendente: carregar o código de cada módulo só quando a pessoa tem a área (React.lazy).

## (antigo) Próxima sessão (21/12): ver `docs/ANALISE-2026-12-20.md` — análise de 5 agentes + acesso por área. Começar pelo funil por área e o pacote "culto seguro".

## v0.12.2 — Causa da tela escura corrigida (20/12/2026)

A tela de diagnóstico da 0.12.1 mostrou "Minified React error #310" (mais hooks que no render anterior).
Causa: `useBroadcast` em `App.tsx` estava DEPOIS do `return` da tela de login (entrou na v0.11). Quem já estava logado,
ou acabava de entrar, quebrava; meus testes nunca faziam login real. Hook movido para antes do return; reproduzido e
confirmado (antigo quebra, corrigido não). Dica: rodar `react-hooks/rules-of-hooks` (eslint) antes de publicar.

## v0.12.1 — Tela escura ao abrir em PC novo (20/12/2026)

Relato: em um PC novo (Win 11, Ryzen 5 3600, GTX 1650) o app abria só com a tela escura. Não consegui reproduzir aqui
(build de produção, APIs novas removidas, escala 125%, alto contraste: tudo abre o login).
- Tela de diagnóstico em `index.html`: se o app quebrar ao iniciar (ou #root ficar vazio por 12 s) aparece a mensagem
  com os erros + versão do WebView2, botões "Recarregar" e "Limpar dados deste PC e recarregar".
- Error boundary em `main.tsx` mostra o erro no lugar da tela vazia.
- Conexão com a nuvem com tempo-limite (sessão 20 s, perfil 25 s, sincronização 45 s) e mensagem clara.
- pdf.js carregado só quando importa PDF (build "legacy", mais compatível).
- **Pendente:** usuário instalar 0.12.1 no PC novo e mandar print se a tela de diagnóstico aparecer.

## v0.12.0 — Live direto sem OBS (20/12/2026)
- Mídia › Transmissão › **Live direto (sem OBS)**:
  - destinos: YouTube (RTMP ou RTMPS), Facebook (RTMPS) ou outro servidor;
  - basta a chave de transmissão, que fica salva só neste computador;
  - 3 qualidades em 720p (2,5 / 4,5 / 6 Mbps);
  - painel com tempo, envio (kb/s) e ritmo, e aviso de "internet não está dando conta";
  - a live continua rodando se você trocar de menu, e fechar o app encerra a live sem deixar o ffmpeg rodando escondido.
- Como funciona:
  - o programa do estúdio vira pedaços WebM de 0,5 s, que vão ao backend Rust (`live_start` / `live_write` / `live_stop`, crate `ibm-native::live`);
  - o **ffmpeg** converte para H.264 + AAC e envia em FLV para o servidor RTMP.
- Codificador escolhido sozinho, testando de verdade na 1ª live: NVIDIA (nvenc) › Intel (qsv) › AMD (amf) › Windows (Media Foundation) › openh264. Quadro-chave a cada 2 s.
- ffmpeg: build **LGPL** do BtbN (github.com/BtbN/FFmpeg-Builds), baixado pelo build do Windows e embutido no instalador (pasta `ffmpeg/`, com LICENSE.txt e LEIA-ME). O instalador fica maior (o ffmpeg.exe tem ~139 MB antes de comprimir).
- Corrigido: sem microfone no mixer, a gravação/live não gerava nada (a saída de áudio vazia não produz amostras). Agora há uma fonte de silêncio sempre ligada.
- Testado aqui:
  - pedaços gerados pelo próprio app › pipeline Rust › servidor RTMP local: chegou H.264 + AAC (7 s);
  - a tela da live com o backend simulado.
- **Não testado:** YouTube/Facebook de verdade, internet da igreja e os codificadores de placa de vídeo (aqui só existe libx264, que NÃO vem no build LGPL).
- Os endereços dos servidores RTMP do YouTube e do Facebook vêm da documentação pública: conferir no painel de live de cada um.
- Próximos passos da live:
  - escolher a resolução (1080p) e o codificador manualmente;
  - transmitir para dois destinos ao mesmo tempo;
  - reconectar sozinho se a internet cair;
  - áudio de vídeos/da tela entrando no mixer.

---

## v0.30.0 — YouTube na aba Estudos + "Para estudo" no Repertório (SQL 0018)

**Estudos: baixar do YouTube (só no app do computador)**
- Cole o link e clique em "Baixar e separar". O app baixa o áudio, guarda e já separa as faixas.
- Também dá para clicar em "Usar o vídeo cadastrado da música".
- Por baixo, usa o yt-dlp (domínio público). O app baixa o yt-dlp das Releases oficiais na 1ª vez e confere o SHA-256 publicado lá.
  - Ele fica na pasta de dados do app e é baixado de novo depois de 14 dias.
  - Se um download falhar, o app atualiza o yt-dlp e tenta mais uma vez.
- Pede o áudio M4A/WebM direto, sem conversão, então não precisa de ffmpeg.
- O app de exemplo enviado pelo usuário (YoutubeMP3Downloader, MIT) foi só lido, não copiado. Ele é uma janela em Python em volta do yt-dlp.
- Não testado de verdade: este ambiente não acessa o youtube.com. Conferido só o arquivo de assinaturas (SHA2-256SUMS) e os nomes dos arquivos.

**Todo áudio adicionado fica para a equipe**
- Vale para o MP3 aberto e para o áudio baixado do YouTube.
- O Líder do louvor, o Pastor ou o Admin guardam para todos: `song-files/audio/<música>/` + tabela `song_audio` (SQL 0018).
- Os demais guardam só no aparelho.
- Ao abrir a música no Estudos, sem faixas, o áudio guardado abre sozinho.
- Repertório: nova aba **"Para estudo"** com as músicas que têm áudio ou faixas, e ícones em cada linha.

**Falta / atenção**
- Rodar o SQL 0018 no Supabase.
- Baixar do YouTube vai contra os termos de uso do YouTube. A responsabilidade pelo uso é da igreja (ver a resposta no chat).

## v0.29.0

**Estudos**
- A separação usa a placa de vídeo (WebGPU) quando o computador tem uma. Se a placa falhar, cai no processador.
- O progresso diz o que está sendo usado e mostra "parte X de Y" (os pedaços do áudio não são faixas).
- Agora é um botão só:
  - o líder clica em "Separar e guardar para a equipe";
  - os outros clicam em "Separar faixas".
  - Antes dava para separar duas vezes.
- O resultado sempre fica salvo no aparelho, na memória do navegador. Ao voltar à música, as faixas abrem sozinhas.
- Se o envio para a equipe falhar:
  - aparece o motivo (SQL 0016 ou permissão);
  - o botão "Guardar para a equipe" envia de novo sem separar outra vez;
  - o botão "Apagar deste aparelho" remove as faixas locais.
- Não feito: COOP/COEP para usar vários núcleos do processador. Isso quebraria o vídeo do YouTube embutido.
- Não feito: baixar música pelo link do YouTube. Os termos do YouTube proíbem.

**Celular**
- Botões com pelo menos 44px e letras de apoio maiores.
- Botão "A / A+ / A++" para aumentar a letra.
- Rótulo "Claro/Escuro" ao lado do ícone de tema.
- A barra de baixo corta o texto em vez de grudar as palavras.
- A fileira de cultos mostra que dá para deslizar para o lado.
- A música abre na Letra para quem só canta e na Cifra para quem toca.
- O campo harmônico fica em "Ver os acordes do tom".
- "Estudar" só fica destacado quando já há faixas da equipe.
- Quem só canta (Vocal/Ministro) não recebe os recados da Banda.
- Aba Culto: linha "Você está na escala como ...".
- Pastor e líderes: cartão "Visão da igreja" no Início, com as vagas do próximo culto e as pessoas esperando aprovação.
- Textos mais claros para o microfone e para a chamada de voz vazia.
- O botão "Blocos" virou "Adicionar bloco".

**PC**
- Botão de tema claro/escuro.
- Números do DMX em 10px.
- O erro da Transmissão diz o que fazer.

**Falta**
- "Exportar backup".
- Itens grandes: lembretes no Telegram, escala automática + troca, "quem veio".
- Confirmar com o usuário:
  - os SQL 0015, 0016 e 0017;
  - a velocidade real com WebGPU no PC da igreja (não deu para medir aqui, porque não há placa de vídeo).

## v0.28.0 — Recados por área, app simples para a banda, vídeo interno que volta sozinho, TeraBox sem F12, tempos reais das músicas (31/12/2026)

| Item | Status |
| --- | --- |
| **Recados por área** (Mídia, Luz, Som, Banda) agora chegam a todos: painel "Recados para …" na Iluminação, na Mídia (Projeção), na aba Ao vivo e no celular. Durante o culto mostra AGORA e PRÓXIMO (vem junto com o andamento publicado na nuvem); fora do culto, os recados do roteiro. Antes, no celular, quem não era líder via só os recados da Banda. | ✅ testado (demonstração) |
| **Celular, app simples** para quem não é líder: aba "Culto" (próximo culto, escolher entre os próximos, músicas e "Como vai ser"), sem escalas nem confirmações; aba Eventos escondida. Líderes, Pastor e Admin continuam com tudo. | ✅ testado (Juliana, demonstração) |
| **Vídeo interno travado em "Conectando…"**: a causa provável era o app do PC da Transmissão ser recarregado/fechado com o vídeo ligado (o endereço antigo ficava gravado). Agora: religa sozinho ao abrir de novo, avisa ao fechar, procura a câmera pelo nome se o Windows trocar o identificador (senão usa a padrão e avisa), tenta religar se a câmera desconectar, e quem assiste vê "O PC da Transmissão não está respondendo" em vez de ficar preso. | ✅ testado com câmera simulada (recarregar + identificador trocado) · 🟡 confirmar no PC da igreja (permissão de câmera do WebView2 ao religar sem clique) |
| **Configurações › Músicas**: "Não tocadas no período" fechada por padrão, com busca, ordem alfabética e "Ver mais" (24 por vez). | ✅ compila · sem print (a demonstração tem só 3 músicas) |
| **TeraBox sem F12**: botão "Entrar no TeraBox" abre o site numa janela do próprio app; a pessoa entra na conta e o app lê o cookie `ndus` (API de cookies do Tauri 2.13) e procura jsToken/bdstoken na página (plano B: baixa /main com o cookie). O jeito antigo (colar do F12) ficou como opção. | 🟡 **não testado com a conta real** (formato da página do TeraBox não é oficial; se não achar os tokens, a tela avisa) |
| **Tempos reais das músicas**: botão "Buscar tempos no Deezer" no Repertório (só quem edita músicas), devagar para respeitar o limite do Deezer, salva aos poucos, pode parar. Só aceita quando título (e artista, se houver) batem; sem artista e com gravações de tempos muito diferentes, não chuta. Músicas novas no roteiro entram com a duração real; o Bloco de Louvor soma. Itens dos próximos roteiros ainda em 5:00 são atualizados. | ✅ testes + consulta real ao Deezer (4 de 6 achadas; as 2 restantes eram artistas errados de propósito) |

**Ficou faltando / próximos passos**
- Rodar o "Buscar tempos no Deezer" no repertório real (1638 músicas ≈ 7–10 min) e revisar as não encontradas.
- Testar o "Entrar no TeraBox" no app instalado com a conta da igreja.
- Confirmar no PC da Transmissão que o vídeo interno religa sozinho após reabrir o app.
- Os testes de login (auth.test.ts) às vezes estouram o tempo nesta máquina, também na versão anterior (instabilidade antiga, não desta versão).

---

## v0.27.0 — Aba Estudos (músicos) + teste de carga e reforço de estabilidade (23/12/2026)

**SQL novos: 0016 (`20261223000016_estudos_faixas.sql`) e 0017 (`20261223000017_sincronia_leve.sql`)** — rodar na ordem.

### Aba Estudos (só músicos: área Música + Pastor/Admin)
- ✅ Botão "Estudar" em qualquer música (Repertório, música do culto, chat) abre a aba Estudos.
- ✅ Separação de faixas NO COMPUTADOR, grátis: modelo SCNet (pesos MIT, pacote @audio/neural-separate MIT), arquivo do modelo conferido por SHA-256, baixado do Hugging Face na 1ª vez (~13 MB). Faixas: Voz, Bateria, Baixo, Harmonia (guitarra/violão/teclado juntos — o modelo grátis não separa esses três).
- ✅ Faixas viram Opus/Ogg (~2 MB cada, 96 kbps) e ficam no Storage privado (`song-files/stems/<música>/`) + tabela `song_stems`. Só Líder do louvor/Pastor/Admin guardam para a equipe; músicos podem separar "só para mim".
- ✅ Player: tocar/pausar, ±5 s, repetir trecho A–B, tom ±7 semitons e velocidade 50–125% independentes (Signalsmith Stretch, MIT), volume/mudo/solo por faixa; cifra transposta junto com o tom.
- ✅ "Abrir meu arquivo" (MP3/WAV/M4A/OGG) em qualquer aparelho; separar só no computador.
- ✅ Link do YouTube da música: tocado embutido, só como referência (o app NÃO baixa áudio do YouTube — os termos do YouTube proíbem).
- 🟡 Velocidade medida aqui (4 núcleos, sem placa de vídeo): ~4× a duração da música (uma música de 4 min ≈ 15 min). Num PC mais novo deve ser mais rápido — não medido.
- 🟡 Ideias para depois: usar a placa de vídeo (WebGPU) para separar mais rápido; acordes detectados automaticamente do áudio (hoje mostra a cifra cadastrada).
- 🟡 Instalador ficou ~43 MB maior (arquivos .wasm do onnxruntime).

### Teste de carga (simulado, banco local idêntico; produção NÃO foi tocada)
- Ferramenta: Postgres 16 + PostgREST 13 (o mesmo servidor de API do Supabase) com todas as migrações, 1638 músicas reais, 60 pessoas, 120 cultos, 2000 mensagens; simulador em Node fazendo o que o app faz.
- Antes: cada abertura baixava ~3,7 MB e consultava 14 tabelas juntas; cada aparelho parado consultava a chamada a cada 1,5 s e a presença a cada 4 s.
  - 100 pessoas abrindo em 30 s: 31 erros, abertura p95 7,9 s. 200: 2271 erros.
- ✅ Reforços:
  - músicas: só as mudadas desde a última abertura (SQL 0017, coluna updated_at);
  - tabelas baixadas 3 por vez;
  - tentar de novo com espera crescente quando o servidor está ocupado;
  - avisos: só os 200 mais recentes;
  - recados da chamada só são consultados durante a chamada;
  - presença a cada 20 s fora da chamada (nada com o app escondido);
  - índices novos.
- Depois: 100 pessoas → 0 erros, abertura p95 1,0 s, ~5× menos dados. 200 abrindo em 30 s ainda satura a máquina de teste (4 núcleos rodando banco + API + simulador juntos).
- 🟡 Limites do plano do Supabase (conexões de tempo real, transferência mensal) não foram medidos: dependem do plano contratado.
- 🟡 Próximo passo possível: abrir o app baixando só cultos recentes/futuros (roteiros e disponibilidades crescem com o tempo).
- ✅ Corrigido antes de publicar: a aba nova quebrava o app do celular depois do login (hook do React depois de um return).

---

## v0.26.0 — Ao vivo/chamada presos no modo demonstração, escala por setor, ordem das abas (23/12/2026)

**SQL novo: 0015 (`20261223000015_setores_escala.sql`)** — `my_leads()`: quem lidera a Mídia também escala a Iluminação.

- ✅ Causa real de "Sem culto ao vivo" no celular e da chamada que não conectava: o app começava a acompanhar o ao vivo (MobileApp) e a chamada (botão do chat) ANTES de terminar o login. Nesse instante não havia nuvem, e ficava preso no modo demonstração para sempre. Agora, quando o login termina, recomeça na nuvem. Teste `live.test.ts` (falha no código antigo, passa no novo).
- ✅ Escala por setor: Música (só músicos), Mídia (Projeção, Transmissão, Fotografia e Iluminação), Som (Sonoplasta), Ministério Infantil (Professor(a), Auxiliar).
  - "Novo culto": funções agrupadas por setor; o líder vê só o seu setor.
  - Montar Escala: funções agrupadas por setor; o líder vê só o seu setor, mais um aviso com quantas funções são de outros setores. Pastor/Admin veem tudo.
- ✅ Abas do topo (desktop): Escala, Mídia, Som, Iluminação, Transmissão, Ao vivo.
- 🟡 Fotografia ficou no setor Mídia (é do ministério Mídia). Confirmar com o usuário.

---

## v0.25.0 — Vídeo interno e chamada entre contas, histórico de cultos, roteiro em blocos (23/12/2026)

**SQL novo: 0014 (`20261223000014_roteiro_grupos.sql`)** — coluna `parent_id` em `service_items`. ✅ Rodado pelo usuário no Supabase em 23/12/2026 (não precisa rodar de novo).

- ✅ Vídeo interno (Ministério Infantil):
  - o PC que manda o vídeo agora vê a própria câmera na aba Ao vivo (antes ficava "Conectando…" para sempre, tentando ligar para si mesmo);
  - quem atualiza o andamento grava só os campos que mudou. Antes, o PC da liturgia apagava o aviso de vídeo do PC da Transmissão a cada 30 s;
  - ICE guardado até a oferta ser gravada; recados tratados um de cada vez.
- ✅ Chamada de voz e vídeo: sinalização com tempo real + conferência a cada 1,5 s (recados) e 4 s (quem está na chamada), para quando o tempo real do Supabase não entrega. Canais com nome único.
- 🟡 Sem servidor TURN: entre redes muito fechadas (ex.: celular no 4G de algumas operadoras × PC atrás de firewall) a conexão direta pode falhar. Na mesma rede Wi-Fi deve funcionar. Para garantir em qualquer rede: contratar/instalar um TURN (ex.: coturn) e pôr o endereço no app.
- ✅ Culto encerrado ("Encerrar ao vivo") vira status `done`: sai da lista e do roteiro em todos os aparelhos e vai para **Histórico** (Mídia › Roteiro). Cada culto é uma pasta que abre o roteiro (blocos e itens) e o que passou no telão neste PC. Botões "Ver na Escala" e "Reabrir".
- ✅ Ordem de Culto em blocos:
  - "+ Blocos" escolhe vários de uma vez (e um com outro nome);
  - clicando no bloco, abre e dá para pôr Louvor (busca por nome), Versículo, Imagem/vídeo (no desktop, escolhe o arquivo e guarda na biblioteca) e Anotação;
  - acabou a lista com todas as músicas do repertório;
  - item antigo pode ir para dentro de um bloco em Editar › "Dentro do bloco".
- ✅ Repertório: "Ordem de culto" (botão ao lado de Editar e no menu ⋮) escolhe o culto e o momento (ex.: Bloco de Louvor).

---

## v0.24.0 — Repertório mesclado: Holyrics + cifras do Jardel + Deezer (23/12/2026)

**Nenhum SQL novo.**

- ✅ O importador do Holyrics (.json) lê o campo extra `ibm` de cada música: versões prontas, capa, artista e id do Deezer. Tudo é validado antes de salvar (tom, compasso, links só https, tamanhos).
- ✅ "Atualizar as que já existem" agora troca as versões pelas do arquivo (antes zerava).
- ✅ Arquivo `ibm-studio-holyrics-mesclado.json` (gerado fora do repositório, entregue ao usuário):
  - letra sempre a do Holyrics;
  - Versão 1 "Jardel": cifra do Drive (tom da cifra, BPM, compasso, capo e nome do arquivo na observação); tons diferentes viram "Jardel G" etc.;
  - Versão 2 "Original (Deezer)": artista, capa, duração, BPM (quando o Deezer informa) e link; tom = o do Holyrics (o Deezer não informa tom);
  - cifras do Jardel sem música no Holyrics entram como músicas novas (pasta "Cifras do Jardel");
  - ligação automática só com título igual ou letra parecida; medleys/repertórios e títulos só parecidos ficam na lista de dúvidas.
- 🟡 Revisar a lista de dúvidas e as ligações pela letra (ex.: "Em Espírito e Em Verdade" ⇐ "Meu prazer").

---

## v0.23.1 — Importação do Holyrics mais segura na nuvem (23/12/2026)

**Nenhum SQL novo.**

- ✅ Conferido o `ibm-studio-holyrics.json` (1.584 músicas, 21 temas): convertidas e gravadas num banco de teste com o mesmo esquema do Supabase sem nenhuma recusa. Só "eis me aqui" fica de fora (não tem nenhum slide com texto).
- ✅ Campo obrigatório nulo (ex.: `notes`) vira o padrão antes de enviar — o erro "null value in column notes" não volta nem com dados antigos na fila.
- ✅ Envio em lote: se uma música for recusada, as outras do bloco de 200 sobem e o aviso diz qual falhou e por quê.

---

## v0.23.0 — Comentários na letra só para a equipe (23/12/2026)

**Nenhum SQL novo.**

- Antes: só `--assim--` virava comentário.
- ✅ Agora também viram comentário (aparecem no retorno da equipe e nas miniaturas do operador, em amarelo; **não** aparecem no telão da igreja nem na letra da transmissão):
  - linha começando com `//` (ex.: `// Só voz e violão`, ou `//Refrão 2x//`);
  - texto depois de ` // ` no fim da linha (`Grande é o Senhor // segura o tempo`); links `https://` não são afetados;
  - linhas só de acordes (`C   G/B   Am`), caso uma letra venha com cifra.
- ✅ Importar cifras: observações da banda (• ➢, "ENTRA A BANDA...", "segue para...", "(só voz)") viram `// comentário` no slide, em vez de sumir. Cifra toda em MAIÚSCULAS não é mais confundida com instrução.
- 🟡 Quando o mesmo trecho volta com outra observação (ex.: "Banda em apoteose"), o slide é reaproveitado e fica só a 1ª observação.
- Opção "Mostrar também no telão da igreja" (tema) continua valendo para quem quiser exibir os comentários.

---

## v0.22.0 — Importar cifras ajustado com as cifras reais da igreja (23/12/2026)

**Nenhum SQL novo.** (O `0013` da v0.20.0 continua valendo, se ainda não rodou.)

- ✅ Testado com as cifras da pasta do Drive: 250 PDF/DOCX → 233 com cifra no formato dos modelos (A Bênção, 154 CC Firme nas Promessas), 9 só letra, 6 PDFs escaneados, 1 PDF corrompido, 326 .doc antigos (não lidos).
- ✅ Leitor ajustado para o formato do Ministério de Música:
  - título na mesma linha da intro ("A BENÇÃO - Intro: | F#m7 | ...") e capo ("capo na 1ª casa");
  - rodapé (e-mail, telefone, "Ministério de Música –") e links fora da cifra;
  - compassos com letra ("|F#m | D | A | E | Amém...") viram slide próprio; vozes "Bar >", "Sop >", "Todos >" sem repetir;
  - observações da banda (• ➢, "ENTRA A BANDA...", "1ª vez...", "segue para...") não vão para o telão;
  - hinos com estrofes intercaladas ("1A -", "1a)") viram Estrofe 1, 2, 3 + Refrão na ordem certa; "154 CC"/"HCC 433" vira "Cantor Cristão 154"/"Hinário para o Culto Cristão 433";
  - acordes com espaço perdido no PDF ("A 9", "C #m/B", "E7(4/9)", "C7M/9"); tom pelo campo harmônico (com peso no 1º e último acorde) quando não há "Tom:";
  - sem rótulo de parte: o trecho que mais volta vira Refrão, os outros Verso 1, 2...;
  - letras espaçadas ("G R A Ç A") e ritmo ("____", "U_sa") limpos; título em maiúsculas vira "Título Normal" (siglas ficam).
- ✅ Importador:
  - aceita **.zip** (pasta do Drive baixada inteira);
  - pula sozinho: só letra, cópia igual (PDF + DOCX da mesma música), já importado antes, .doc antigo — com "Importar mesmo assim";
  - mesma música em outro tom/arranjo vira **versão** dela ("Tom G", "Base harmônica"...);
  - teste no navegador: .zip com 251 arquivos lido em ~85 s, "Salvar todas" gravou 160 (141 músicas + 19 versões) em ~5 s, sem erros.
- 🟡 Revisar no app: medleys e "repertórios" (várias músicas num arquivo) entram como uma música só; letras espaçadas no meio de frase podem grudar ("Grandeéo"); PDFs em duas colunas (ex.: Agradeço – PC Baruk) saem embaralhados.
- ❌ Não feito: OCR de PDF escaneado; .doc antigo (salvar como .docx/PDF).

---

## v0.21.0 — Importar cifras (PDF/DOCX) no lugar do Drive de Cifras (23/12/2026)

**Nenhum SQL novo.** Continua valendo rodar o `20261223000013_infantil_ao_vivo.sql` (da v0.20.0), se ainda não rodou.

- ✅ **Drive de Cifras removido** (Repertório, Projeção, celular e Configurações).
- ✅ **Importar cifras** (Escala › Repertório › "Importar cifras (PDF)" no desktop; Repertório › "Importar cifras" na web/celular), só para quem edita o repertório (Pastor/Admin/líder do Louvor):
  - Vários arquivos de uma vez (PDF digital, Word .docx, TXT/ChordPro). Lido no próprio aparelho, nada vai para fora.
  - Descobre título, artista, tom ("Tom:" ou 1º acorde), BPM, compasso; separa a letra em slides por parte (Verso/Refrão/Ponte...), entende "(2x)" e o refrão chamado de novo, e não repete slide igual.
  - Procura música parecida no repertório (título e letra) e sugere "Versão de X". Também dá para procurar outra música, adicionar como nova versão ou trocar a cifra de uma versão existente. Arquivo repetido é reconhecido (impressão digital SHA-256 na versão).
  - Revisão: cifra editável com prévia no tom da versão (−½/+½), letra/slides e ordem editáveis, prévia do telão (setas). Ctrl+Enter salva e vai para a próxima; Alt+↑/↓ troca de arquivo; "Salvar todas as prontas" para lote.
  - Motor em TypeScript (`packages/core/src/cifra.ts`), inspirado no protótipo do Codex (Rust), para funcionar também na web. Testes: 7 do motor + 1 de salvar; teste no navegador com PDFs gerados (fonte monoespaçada e comum), DOCX, desktop e celular (390 px).
  - 🟡 Validar com os PDFs reais da igreja: layouts de duas colunas, cabeçalhos repetidos por página e PDFs escaneados (imagem) não são lidos — escaneado precisa digitar/colar.
  - 🟡 Em PDF com fonte comum (não monoespaçada) o alinhamento dos acordes sobre a letra fica aproximado; a letra e os slides não são afetados.
  - ❌ Não feito: OCR de PDF escaneado, separar coletânea (várias músicas num PDF) automaticamente, .doc antigo (salvar como .docx).

---

## v0.20.0 — Ao vivo (Ministério Infantil), Transmissão como aba, notificações e culto sem internet (22/12/2026)

**SQL 0013 rodado no Supabase em 23/12/2026 ✅** (`supabase/migrations/20261223000013_infantil_ao_vivo.sql`). Não rode o 0007 de novo.

- ✅ **Notificações:** "marcar como lidas" e "apagar" agora valem também na nuvem; a sincronização não traz mais de volta as lidas/apagadas. Botão de apagar (uma ou todas) no desktop e no celular. Teste automatizado.
- ✅ **Transmissão** virou aba própria no topo (saiu de Mídia). A Projeção continua com o retorno "Transmissão (OBS)".
- ✅ **Ministério Infantil:** área nova com as funções Professor(a) e Auxiliar (só escala). SQL 0013 + seed + inscrição + painel de equipe.
- ✅ **Aba "Ao vivo"** (desktop e celular): 75% vídeo interno + 25% liturgia em tempo real (item atual, tempo, próximos, previsão de término), aviso de encerramento (automático no penúltimo bloco ou pelo botão da equipe), status da conexão e "PC do culto parou de atualizar". Só visualização. Se o vídeo cair, a liturgia continua.
  - Andamento: tabela `live_status` (uma linha) com RLS: lê todo membro ativo, escreve Projeção/Transmissão/líder do Louvor/Pastor/Admin. Testado no Postgres local (membro não escreve, não se passa por outro, anon não lê).
  - Vídeo interno: WebRTC direto do PC da Transmissão (cartão "Vídeo interno" na aba Transmissão; escolher câmera ou "OBS Virtual Camera"), até 8 aparelhos, ~0,9 Mbit/s cada. Usa a sinalização da chamada (SQL 0010). Testado entre duas janelas com câmera falsa.
  - 🟡 **Sem servidor TURN:** na mesma rede Wi-Fi da igreja deve funcionar; entre redes diferentes (4G) pode não conectar. Validar no culto real (celular no Wi-Fi da igreja).
  - 🟡 Áudio vai junto (o espectador liga o som). Validar se a câmera escolhida tem o áudio certo ou se é melhor sem áudio.
- ✅ **Culto sem internet (estudo do PDF, pontos 01, 02 e 05):**
  - Entrar sem internet só para quem já entrou neste aparelho (até 30 dias); "Modo offline" na barra; alterações ficam na fila; ao voltar a rede, revalida em silêncio (conta removida/desligada → sai). Erro que não é de rede não usa a sessão offline. Teste automatizado.
  - Botão **Checar** no Roteiro da Projeção: músicas sem letra/fora do repertório, mídias que não estão no computador, links que dependem da internet, itens sem duração.
  - Reiniciar o app restaura o andamento da liturgia, mas não dispara nada sozinho (telão, luz, live).
- **Análise do PDF (resumo):** a estrutura proposta é boa e coerente. Já existiam: dados e mídias locais, fila de alterações, módulos locais (Art-Net, OBS, mesa) que não dependem da internet e que só mandam comandos na hora em que alguém aciona. Faltava: entrar offline e a checagem antes do culto (feitos). ❌ Ficou para depois: central de diagnóstico completa (aparelhos, cache, fila em uma tela só) e o teste de 2 horas desligando a internet no meio (precisa ser feito no PC da igreja).

---

## v0.19.0 — Importação do backup do Holyrics (.hbac) da igreja (22/12/2026)

Testado com o backup real da igreja: 12 GB, 827 arquivos, ZIP64, CRC de todos os arquivos conferido. **O arquivo não está no repositório:** é grande e é da igreja.

**O que o backup tem e o que entra**

| Conteúdo | Quantidade | Entra no IBM Studio? |
|---|---|---|
| Fundos dos temas (vídeos/imagens + miniaturas) | 98 (233 MB) | ✅ Biblioteca deste computador (Projeção › Mídias e Temas) |
| Imagens da igreja (`files/media/image`) | 105 (33 MB) | ✅ Biblioteca (Mostrar / Fundo / Roteiro) |
| Vídeos da igreja (`files/media/video`) | 73 (10,1 GB) | ✅ O usuário escolhe quais; o espaço é conferido antes |
| PDFs (`files/media/file`) | 4 | ✅ Viram slides (48, 11, 9 e 33 páginas) |
| **Músicas** (`database.db`) | **1584** | 🟡 **Criptografadas pelo Holyrics.** Entram pelo `.json` que o próprio Holyrics exporta (script "Copiar script de exportação" na tela de importação). Não quebramos a proteção. |
| **Temas** (`themes.hly`) | — | 🟡 Criptografados. Vêm no mesmo `.json`, já ligados aos fundos do .hbac |
| Apresentações PowerPoint | 93 .pptx + 1 .pps | ❌ O app ainda não abre .pptx. Por enquanto: salvar como PDF no PowerPoint e importar |
| Áudios | 4 | ❌ Ainda sem player de áudio na Projeção |
| Bíblias `.bib`, `ffmpeg.exe`, plugin `.tmp`/`.jar`, backups internos | — | Nunca: direitos autorais e executáveis. Não são extraídos |

**Feito**
- ✅ `packages/core/src/holyrics.ts`:
  - classifica o .hbac e confere os magic bytes;
  - converte o JSON oficial (Lyrics/Theme) em Song/ProjectionTheme;
  - traz o script de exportação. São 4 testes.
- ✅ `apps/desktop/src/lib/zipStream.ts`: lê ZIP gigante **aos pedaços** (`File.slice` + `DecompressionStream`) e suporta ZIP64. O índice de 12 GB é lido em cerca de 90 ms.
- ✅ Biblioteca de mídia local em IndexedDB (`mediaLibrary.ts`):
  - refs `media:video:id`;
  - o telão, o retorno e o tema tocam vídeo de fundo;
  - os arquivos enviados em "Imagens / vídeos" agora também ficam guardados.
- ✅ Tela de importação:
  - checkboxes por grupo e por vídeo, total escolhido, aviso do que fica de fora;
  - passo a passo para exportar as músicas do Holyrics.
- ✅ Escala (1584 músicas):
  - gravação em lote (`upsertMany`): 26 s → 0,4 s;
  - envio à nuvem em blocos de 200;
  - leitura da nuvem paginada (o Supabase devolve no máximo 1000 linhas por consulta);
  - armazenamento local compactado acima de 1 MB e gravação agrupada (400 ms);
  - listas desenham 150 músicas por vez ("Mostrar mais").

**Falta / a validar**
- 🟡 Rodar o script de exportação num Holyrics real. Não há Holyrics aqui: o nome do menu de JavaScript e se `GetSongs` traz os slides **não foram confirmados**.
- 🟡 Importar os 10 GB de vídeos no PC da igreja: depende do espaço livre e da cota do WebView2 (não confirmada). O app avisa antes se não couber.
- 🟡 A biblioteca de mídia fica **só no computador onde foi importada**. Temas sincronizados apontando para `media:` aparecem pretos em outro PC até importar lá também.
- ❌ Abrir .pptx (converter em slides) e tocar áudio na Projeção.
