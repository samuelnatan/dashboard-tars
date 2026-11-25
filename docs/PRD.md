# PRD v1: Dashboard TARS

| Campo | Valor |
| --- | --- |
| Documento | PRD v1 (product requirements document) |
| Issue | Linear OCE-21 · épico OCE-19 |
| Autor | agente (Claude) a partir das palavras do Samuel, revisão do TARS |
| Data | 2026-11-25 |
| Estado | rascunho para aprovação do Samuel (rev. 2: P-01 e P-04 decididas; Hermes fora do painel) |
| Base | MVP `T:\TARS-BRAIN\03-recursos\FERRAMENTAS\PAINEL` (2026-11-10) |

> **Em uma frase:** a primeira tela do dia do Samuel. Mostra tudo o que ele e os agents estão fazendo, separado por área, e deixa claro o que fazer agora e o que espera decisão dele. O Linear guarda o registro, o Orca executa, o painel mostra e dispara.

---

## Sumário

1. [Problema, objetivo e métricas de sucesso](#1-problema-objetivo-e-métricas-de-sucesso)
2. [Personas e uso](#2-personas-e-uso)
3. [Mapa de telas e wireframes](#3-mapa-de-telas-e-wireframes)
4. [Modelo de dados e fonte de verdade](#4-modelo-de-dados-e-fonte-de-verdade)
5. [Integrações](#5-integrações)
6. [Arquitetura e realtime](#6-arquitetura-e-realtime)
7. [Requisitos não funcionais](#7-requisitos-não-funcionais)
8. [Roadmap por versão](#8-roadmap-por-versão)
9. [Issues propostas para o Linear](#9-issues-propostas-para-o-linear)
10. [Perguntas abertas](#10-perguntas-abertas)
11. [Referências visuais (pendente)](#11-referências-visuais-pendente)
12. [Anexo A: o que existe hoje (pesquisa)](#anexo-a-o-que-existe-hoje-pesquisa)

---

## 1. Problema, objetivo e métricas de sucesso

### 1.1 Problema

Hoje o estado da operação do Samuel está espalhado em vários lugares, e nenhum deles responde "o que eu faço agora?":

- **Linear (time OCE):** task oficial e status técnico, com projetos `YT | Beth`, `YT | Max Runs Ads`, `LT | 04 — Remédios da Roça`, `LT | 06 — Canetas GLP-1`, `TARS | Engenharia e automações` e outros.
- **Orca:** onde os agents rodam (bots TARS, HAL e STUDIO, workspaces por canal, workers). O que cada agent está fazendo só aparece abrindo o Orca.
- **Kanban Hermes (abandonado):** era o ledger de roteamento e portões (`kanban.db`). Em 2026-11-25 o Samuel decidiu abandoná-lo (31 cards arquivados). O Hermes continua só como agent de contexto e canal do Telegram; **o painel não lê nem escreve no kanban**.
- **TARS-BRAIN (share `T:`):** pastas de canais e ofertas, `_projeto.md` com o estado de cada projeto, renders, roteiros e filas de post.
- **Fora de tudo:** números do YouTube, vendas do GGCheckout, seguidores do Instagram, tempo de foco do Samuel.

O MVP `PAINEL` (2026-11-10) provou que juntar Canais, Studio, LowTicket e o kanban numa tela local funciona. Faltam a visão pessoal (tarefas, agenda, foco), o Linear como registro, o Orca como executor, métricas com histórico e atualização em tempo real.

### 1.2 Objetivo

Construir um painel local que:

1. Seja aberto como **primeira tela do dia** e mostre, em menos de 30 segundos de leitura, o que está a fazer, em andamento (inclusive agents), em espera e feito.
2. Registre **tempo real de foco por tarefa** (sessões tipo pomodoro) e mostre o histórico.
3. Dê uma **visão por área** (Canais YouTube, LowTicket, Engenharia/TARS) com KPIs e gráficos de evolução cruzando canal com vendas.
4. Trate o **Linear como registro**: tudo o que aparece como tarefa existe no Linear, e o que o painel cria vai para o Linear.
5. **Dispare os workflows validados** do Orca (pesquisa, criação de canal, vídeo, produto, publicação) com poucos cliques, sem furar os portões do Samuel (publicar, gastar, preço).
6. Atualize **em tempo real** (push para o navegador), sem o Samuel precisar recarregar.

### 1.3 Fora de escopo (v1)

- Publicar, gastar ou mudar preço direto pelo painel. O painel só pede; o portão continua com o Samuel, dentro do fluxo TARS/HAL.
- Substituir o Linear como editor completo de issues (o painel cria, muda status, comenta e mede foco; edição rica continua no Linear).
- Acesso pela internet ou multiusuário. O painel é local, para uma pessoa.
- App mobile. Pode vir depois via Tailscale (ver [P-10](#10-perguntas-abertas)).

### 1.4 Métricas de sucesso

| Métrica | Meta | Como medir |
| --- | --- | --- |
| Painel é a primeira tela | aberto antes de qualquer outra ferramenta de trabalho em ≥ 5 dias por semana | log local de abertura (`evento: painel.aberto`) |
| Decidir o que fazer agora | ≤ 30 s da abertura até iniciar uma sessão de foco | diferença entre `painel.aberto` e `foco.iniciado` no mesmo dia |
| Foco registrado | ≥ 80% das horas de trabalho declaradas com sessão de foco ligada a uma tarefa | soma de `SessaoFoco` / horas declaradas pelo Samuel na revisão semanal |
| Linear como registro | 100% das tarefas exibidas têm `linear_id`; 0 tarefas "só no painel" | checagem automática na sincronização |
| Fila de decisão zerada | nenhum item "precisa de você" com mais de 48 h | idade dos itens da fila de decisão |
| Latência de atualização | agents Orca ≤ 5 s; Linear ≤ 60 s; métricas externas ≤ 24 h | carimbo da fonte vs. carimbo do evento SSE |
| Disparo de workflow | 100% dos pedidos viram issue Linear no envio; ≥ 90% são assumidos pelo TARS (issue em `Todo`) em ≤ 15 min | `pedido.criado` → `pedido.roteado` com o mesmo `pedido_id` |

---

## 2. Personas e uso

### 2.1 Samuel (dono, único usuário humano)

Toca vários negócios ao mesmo tempo (canais de YouTube, ofertas LowTicket, automações) com agents trabalhando em paralelo. Decide direção e aprova portões. Perde tempo descobrindo onde cada coisa está e o que espera por ele.

**Um dia típico com o painel:**

1. **Manhã:** abre o painel (autostart no logon). Vê a agenda do dia, a fila "precisa de você" (issues do Linear esperando decisão dele, PRs para revisar, perguntas dos bots no Orca) e as três tarefas sugeridas para agora.
2. **Decide e foca:** clica em "Focar" numa tarefa. Começa um pomodoro de 25 min ligado à issue do Linear; a issue passa para `In Progress` se estava em `Todo`.
3. **Durante o dia:** vê na coluna "em andamento" o que os agents estão fazendo (STUDIO renderizando, HAL auditando). Quando um agent termina ou bloqueia, o card muda na hora.
4. **Pede trabalho novo:** na tela de um canal, clica em "Produzir vídeo". Escreve o pedido em duas linhas. O painel cria a issue no Linear e entrega o pedido ao TARS no Orca, que acha a rota.
5. **Fim do dia:** vê quanto tempo focou em cada coisa, o que ficou para trás e o que foi feito.
6. **Semanal:** abre Canais e LowTicket para ver evolução de views, inscritos e vendas.

### 2.2 Agents (consumidores e produtores de estado)

| Agent | Onde roda | O que o painel lê dele | O que o painel pede a ele |
| --- | --- | --- | --- |
| **TARS** | bot Orca (runtime hermes) | itens de trabalho e perguntas (`bot item list`), workers que iniciou (`bot work list`) | todos os pedidos do painel entram por ele (handoff com a issue Linear já criada); ele acha a rota em `roteamento.md` |
| **HAL** | bot Orca (codex) | auditorias em andamento, vereditos | nada direto; o TARS encaminha |
| **STUDIO** | bot Orca (claude) | produção audiovisual em andamento | nada direto; o TARS encaminha |
| **Workers Orca** | worktrees/terminais | estado (`working`, `done`, `blocked`), issue Linear vinculada | nada |
| **Hermes** | agent de contexto e Telegram | nada (o kanban foi abandonado) | nada |

Os agents também podem **ler** o painel: a API local (`GET /api/estado`) devolve o mesmo resumo que a Home mostra, para o TARS usar no briefing diário.

---

## 3. Mapa de telas e wireframes

### 3.1 Mapa

```text
Home / Foco  (/)
├── Canais  (/canais)
│   └── Canal detalhe  (/canais/:id)
├── LowTicket  (/lowticket)
│   └── Produto detalhe  (/lowticket/:id)
├── Engenharia / TARS  (/engenharia)        ← v0.5, só KPIs e lista Linear
└── Histórico de foco  (/foco/historico)

Sempre visível: barra superior (áreas, relógio do foco ativo, indicador de conexão SSE)
               + painel lateral "Agents ao vivo" (recolhível)
```

Navegação por teclado: `g h` Home, `g c` Canais, `g l` LowTicket, `f` focar na tarefa selecionada, `espaço` pausa/retoma o foco.

### 3.2 Home / Foco (`/`)

```text
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ ● TARS   Home  Canais  LowTicket  Engenharia        ⏱ 18:42  OCE-31 Roteiro Beth ep4 │
│                                                       [pausar] [concluir]   ● ao vivo │
├──────────────────────────────────────────────────────────────┬───────────────────────┤
│ Quarta, 25 nov · 3 decisões esperando · 2h10 de foco hoje    │ AGENTS AO VIVO        │
│                                                              │ ● STUDIO  renderizando│
│ ┌ PRECISA DE VOCÊ (3) ─────────────────────────────────────┐ │   Beth ep3 · 12 min   │
│ │ ⛔ OCE-11 gate-samuel Beth: gate HAL + workspace   [abrir]│ │ ● HAL   auditando     │
│ │ ❓ TARS pergunta: "usar voz v2 no Max?"          [responder]│ │   BETH-AUDITORIA     │
│ │ 🔀 PR #3 dashboard-tars: chore repo setup        [revisar]│ │ ○ TARS  ocioso        │
│ └───────────────────────────────────────────────────────────┘ │ ● worker prd-v1       │
│                                                              │   OCE-21 · claude     │
│ ┌ AGENDA HOJE ───────────┐ ┌ FOCAR AGORA (sugestão) ───────┐ │                       │
│ │ 10:00 Call fornecedor  │ │ 1 OCE-31 Roteiro Beth ep4 [▶] │ │ Orca: 4 rodando       │
│ │ 14:30 Gravação Max     │ │ 2 OCE-12 Gate Colmeia     [▶] │ │      2 bloqueados     │
│ │ livre 15:30–18:00      │ │ 3 OCE-21 Revisar PRD      [▶] │ │                       │
│ └────────────────────────┘ └───────────────────────────────┘ │                       │
│                                                              │                       │
│ ┌ A FAZER ──────┐┌ EM ANDAMENTO ─┐┌ EM ESPERA ────┐┌ FEITO ─┐│                       │
│ │ OCE-31 Beth   ││ OCE-21 PRD    ││ OCE-11 Beth   ││ OCE-20 ││                       │
│ │ ▣ YT · 1h05   ││ 🤖 worker     ││ bloq. adapter ││ repo ✓ ││                       │
│ │ OCE-14 Max    ││ OCE-13 Jardim ││ OCE-12 Colmeia││        ││                       │
│ │ ▣ YT          ││ 🤖 STUDIO     ││ parado 6 dias ││        ││                       │
│ └───────────────┘└───────────────┘└───────────────┘└────────┘│                       │
│                                                              │                       │
│ ┌ ÁREAS ───────────────────────────────────────────────────┐ │                       │
│ │ CANAIS YT        │ LOWTICKET          │ ENGENHARIA        │ │                       │
│ │ 5 canais · 2 ativ│ 2 ofertas ativas   │ 3 PRs abertos     │ │                       │
│ │ views 7d  +12%   │ vendas 7d  R$ —    │ 4 issues abertas  │ │                       │
│ │ inscr. 7d +38    │ ⚠ vendas sem fonte │ 1 worker rodando  │ │                       │
│ │ 1 decisão        │ 1 decisão          │                   │ │                       │
│ └──────────────────────────────────────────────────────────┘ │                       │
└──────────────────────────────────────────────────────────────┴───────────────────────┘
```

| Bloco | Conteúdo | Fonte |
| --- | --- | --- |
| Barra de foco | tarefa em foco, cronômetro, pausar/concluir/descartar; some quando não há foco | `SessaoFoco` local |
| Cabeçalho do dia | data, nº de decisões pendentes, foco acumulado hoje | derivado |
| **Precisa de você** | (1) issues Linear com label `gate-samuel` (portões: publicar, gastar, preço, conta, MATA/AVANÇA) ou atribuídas ao Samuel e bloqueadas por ele; (2) perguntas de bots/workers Orca (`question` em `bot item list`, workers em `blocked`); (3) PRs abertos aguardando revisão do Samuel. Ordenado por idade. Cada item tem uma ação primária (abrir no Linear, responder no Orca, revisar PR). | Linear, Orca, GitHub (`gh`) |
| Agenda hoje | eventos de hoje e blocos livres | Google Calendar via `orca calendar list --json` ([P-03](#10-perguntas-abertas)) |
| Focar agora | 3 sugestões: prioridade Linear + prazo + desbloqueadas + não feitas por agent. Botão ▶ inicia foco. | Linear + regra local |
| Kanban pessoal | **A fazer** = Linear `Todo`/`Backlog` atribuídas ao Samuel com prioridade ≥ média; **Em andamento** = `In Progress` (do Samuel e de agents, com selo 🤖 e nome do agent); **Em espera** = bloqueadas, com relação `blocked by`, ou paradas há > 5 dias ("deixei de fazer"); **Feito** = `Done` nos últimos 7 dias. Cada cartão mostra área (cor), projeto e foco acumulado. | Linear + Orca (`worktree ps`: `linkedLinearIssue` + estado do agent) |
| Áreas | um card por área com 3–4 KPIs e nº de decisões; clique abre a área | agregados (seção 4) |
| Agents ao vivo (lateral) | bots e workers com estado (`working`, `blocked`, `done`, ocioso), tarefa, tempo no estado; contadores por estado | Orca `worktree ps --json`, `bot item list`, `bot work list` |

### 3.3 Canais (`/canais`)

Prioridade atual. Mostra todos os canais e o pipeline de cada um.

```text
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ Canais YouTube                         [Pesquisar canais novos] [Criar canal]        │
│ 5 canais · views 30d 182k (+12%) · inscritos 30d +410 · vendas ligadas 30d R$ —      │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ PIPELINE                                                                             │
│  Pesquisa (2)      │ Criação do canal (1) │ Produção (2)        │ Publicado (1)      │
│  ─────────────────  │ ────────────────────  │ ──────────────────── │ ────────────────── │
│  Peru/Chile prep.  │ 05 GTA 6             │ 02 Beth  ep3 ▓▓▓░ │ 01 Max Runs Ads    │
│  Europa prep.      │  identidade ✓ marca ░│ 04 Jardim ep1 ▓░░░ │  12 vídeos         │
│                    │                      │                     │                    │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ ┌ 01 Max Runs Ads ─────────┐ ┌ 02 Beth ──────────────────┐ ┌ 04 Jardim Vertical ──┐ │
│ │ [capa]  EN · apresentador│ │ [capa]  EN · feltro-narr.  │ │ [capa]  PT · ...     │ │
│ │ inscr. 1.2k  ▁▂▃▅▆ +8%   │ │ inscr. —   (sem canal YT)  │ │ inscr. 310 ▁▁▂▃ +20% │ │
│ │ views 30d 45k            │ │ fila: 3 · renders: 9       │ │ views 30d 4k         │ │
│ │ vendas 30d R$ 0 (1 prod.)│ │ ⛔ bloqueado: adapter       │ │ prod.: Jardim (LT 08)│ │
│ │ Linear: 4 abertas        │ │ Linear: OCE-11             │ │ Linear: OCE-13 🤖    │ │
│ └──────────────────────────┘ └────────────────────────────┘ └──────────────────────┘ │
│                                                                                      │
│ ┌ Evolução (todos os canais) ──────────────────────────────────────────────────────┐ │
│ │ inscritos  ─── Max  ─── Jardim  ─── ...       [views | inscritos | vendas]  [30d] │ │
│ │   ╱‾‾‾╲__╱‾‾‾                                                                     │ │
│ └───────────────────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

| Bloco | Conteúdo | Fonte |
| --- | --- | --- |
| Resumo | nº de canais, views 30d, inscritos 30d, vendas ligadas 30d, com variação | `MetricaCanal`, `Venda` |
| Botões da área | **Pesquisar canais novos** (workflow PESQUISA-CANAIS), **Criar canal** (CANAL-NOVO). Abrem o modal de pedido (3.8). | Orca → TARS |
| Pipeline | colunas por etapa: Pesquisa → Criação do canal → Produção → Publicado. Um canal está na etapa mais avançada concluída; um item de pesquisa ainda não é canal. Barra de progresso = vídeos da etapa. | `Canal.etapa` (seção 4.3) |
| Cards de canal | capa, idioma, estilo Studio, sparkline de inscritos, views 30d, vendas 30d dos produtos vinculados, fila de posts, renders, bloqueio atual, issues Linear abertas, selo 🤖 se há agent trabalhando | TARS-BRAIN, YouTube, Linear, Orca |
| Evolução | gráfico de linhas multi-canal com seletor de métrica (views, inscritos, vendas) e período (7d/30d/90d/tudo) | `MetricaCanal`, `Venda` |

### 3.4 Canal detalhe (`/canais/:id`)

```text
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ ← Canais   01 · Max Runs Ads   @maxrunsads · EN · apresentador-ia@v1                 │
│ Etapa: Publicado · Linear: YT | Max Runs Ads · Orca: 01 MAX RUNS ADS                 │
│ [Produzir vídeo] [Conferir números] [Publicar…🔒]  [abrir pasta] [abrir no Linear]   │
├──────────────────────────────────────────┬───────────────────────────────────────────┤
│ EVOLUÇÃO  [views | inscritos]  [90d]     │ VENDAS DOS PRODUTOS VINCULADOS             │
│ inscr.                                   │ Produto 08 Jardim  R$ 1.240 (30d) · 41 un. │
│  1.2k ┤             ╭──╮  ╭──            │ por origem: utm_source=yt_maxruns  62%     │
│  0.8k ┤      ╭──────╯  ╰──╯              │  ▁▂▂▃▅▃▆  (vendas/dia)                     │
│  0.4k ┤╭─────╯     ▲ vídeo 07            │ ⚠ vínculo por UTM: confirmar (P-07)        │
│       └────────────────────────          │                                            │
│ marcadores = datas de publicação          │                                            │
├──────────────────────────────────────────┴───────────────────────────────────────────┤
│ VÍDEOS                                                                               │
│ #   título              etapa          publicado   views   Δ7d   issue    agent      │
│ 08  Hook test v2         produção ▓▓░  —           —       —     OCE-40   🤖 STUDIO  │
│ 07  Ads que vendem       publicado     18/11       12.4k   +3k   OCE-33   —          │
│ 06  ...                                                                              │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ TAREFAS (Linear: YT | Max Runs Ads)        │ ATIVIDADE (eventos)                     │
│ Todo 3 · In Progress 1 · Done 12           │ 10:02 HAL aprovou BETH-AUDITORIA t_...  │
│ OCE-40 [▶ focar]  OCE-41 [▶ focar]         │ 09:40 STUDIO iniciou render ep8          │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

| Bloco | Conteúdo | Fonte |
| --- | --- | --- |
| Cabeçalho | nome, handle, idioma, estilo, etapa, links para pasta, Linear e workspace Orca | `_projeto.md`, README do canal, `ORCA-WORKSPACE-MAP.md` |
| Ações | **Produzir vídeo** (VIDEO), **Conferir números** (NUMEROS-CANAL), **Publicar…** (abre pedido com portão explícito; o painel nunca publica, só pede ao TARS, que pede o OK do Samuel) | Orca → TARS |
| Evolução | série diária de views e inscritos, com marcadores de publicação de vídeo | `MetricaCanal`, `Video.publicado_em` |
| Vendas vinculadas | vendas dos produtos ligados ao canal, por dia; quebra por UTM quando houver | `Venda`, `VinculoCanalProduto` |
| Vídeos | lista com etapa (roteiro → narração → montagem → auditoria → publicado), views, Δ7d, issue Linear, agent ativo | TARS-BRAIN (`ROTEIROS/`, `RENDERS/`, `FILA_POSTS.md`), YouTube, Linear, Orca |
| Tarefas | issues do projeto Linear do canal por estado, com ▶ focar | Linear |
| Atividade | últimos eventos do canal (agents, Linear, métricas) | `Evento` |

### 3.5 LowTicket (`/lowticket`)

```text
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ LowTicket                                     [Nova oferta] [Pedir próximo passo]    │
│ 2 ofertas ativas · vendas 30d R$ — · ticket médio R$ — · ⚠ GGCheckout não ligado     │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ OFERTAS ATIVAS                                                                       │
│ ┌ 04 Remédios da Colmeia v3 ──────────┐ ┌ 06 Canetas GLP-1 v1 ──────────────────────┐ │
│ │ estado: piloto técnico · BLOQUEADO  │ │ estado: planejamento                      │ │
│ │ etapa G3/G9 ▓▓▓░░░░░░               │ │ etapa G0/G9 ░░░░░░░░░                     │ │
│ │ vendas 30d —  · views pág. —        │ │ Linear: LT | 06 (sem issues)              │ │
│ │ Linear: OCE-12 · gate-samuel        │ │ canais vinculados: —                      │ │
│ │ demanda: gate HAL + workspace       │ │ demanda: estruturar G0–G9                 │ │
│ └─────────────────────────────────────┘ └───────────────────────────────────────────┘ │
│ ┌ Vendas por oferta (30d) ───────────────────┐ ┌ Demandas abertas (Linear) ─────────┐ │
│ │ ▇▇▇▇ 04   ▇ 06   (sem fonte até v0.4)      │ │ OCE-12 Gate Colmeia   Todo  [▶]    │ │
│ └────────────────────────────────────────────┘ └────────────────────────────────────┘ │
│ ▸ Histórico de ofertas (11)                                                          │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

| Bloco | Conteúdo | Fonte |
| --- | --- | --- |
| Resumo | ofertas ativas, vendas 30d, ticket médio, aviso de ponto cego | `_projeto.md`, `Venda` |
| Ofertas ativas | estado, etapa G0–G9 da Máquina LowTicket, vendas e visualizações de página 30d, issue, canais vinculados, próxima demanda | `LOWTICKET/_projeto.md`, `STATUS.md` da versão, Linear, vendas |
| Vendas por oferta | barras por oferta no período | `Venda` |
| Demandas | issues abertas dos projetos `LT \| *` com ▶ focar | Linear |
| Histórico | ofertas 01–13 fora da direção atual (o MVP já lista) | pastas `LOWTICKET/NN-*` |

### 3.6 Produto detalhe (`/lowticket/:id`)

```text
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ ← LowTicket   04 · Remédios da Colmeia  v3     estado: piloto técnico · BLOQUEADO    │
│ [Pedir próximo passo] [Criativo novo] [Mudar preço…🔒] [abrir pasta] [Linear]        │
├─────────────────────────────────────────┬────────────────────────────────────────────┤
│ FUNIL 30d                               │ ETAPAS (Máquina LowTicket G0–G9)           │
│ visitas pág.  —   (ponto cego)          │ G0 concepção ✓  G1 conteúdo ✓  G2 capas ✓  │
│ checkouts     —                         │ G3 app/pág. ▓  G4 checkout ░ ... G9 ░      │
│ vendas        —   ticket —              │ evidência: v3/STATUS.md                    │
│ PIX abandonado —  (regra 1: recuperar)  │                                            │
├─────────────────────────────────────────┼────────────────────────────────────────────┤
│ VENDAS POR ORIGEM (UTM)                 │ CANAIS VINCULADOS                          │
│ yt_maxruns 62% · ig_jardim 20% · ...    │ 04 Jardim Vertical (utm_source=yt_jardim)  │
├─────────────────────────────────────────┴────────────────────────────────────────────┤
│ TAREFAS · Linear LT | 04            │ ATIVIDADE                                       │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

| Bloco | Conteúdo | Fonte |
| --- | --- | --- |
| Funil | visitas de página, checkouts iniciados, vendas, ticket, PIX abandonado | GGCheckout (se a API expuser), senão ponto cego |
| Etapas | G0–G9 com evidência (`STATUS.md` da versão atual) | TARS-BRAIN |
| Vendas por origem | quebra por `utm_source`/`utm_campaign` (depende da issue LowTicket `001-utm-ggcheckout`) | `Venda.utm_*` |
| Canais vinculados | canais que levam a este produto e a regra de vínculo | `VinculoCanalProduto` |
| Ações | **Pedir próximo passo** (OFERTA), **Criativo novo** (CRIATIVO), **Mudar preço…** (pedido com portão; o painel nunca muda preço) | Orca → TARS |

### 3.7 Histórico de foco (`/foco/historico`)

Tabela e gráfico: tempo focado por dia, por área, por projeto e por tarefa; sessões interrompidas; média de pomodoros por dia. Exporta CSV.

### 3.8 Modal de pedido (comum a todos os botões de workflow)

```text
┌ Produzir vídeo · 01 Max Runs Ads ─────────────────────────────┐
│ Título  [ Vídeo sobre hooks de anúncio                     ]  │
│ Pedido, nas suas palavras                                     │
│ [ quero um vídeo de 60 s mostrando 3 hooks que ...         ]  │
│ Contexto anexado: canal=01-max-runs-ads · estilo=apresentador │
│ Rota provável: VIDEO (roteamento.md) · portões: publicar      │
│ ⓘ Vira issue no Linear e vai para o TARS no Orca.             │
│   Nada é publicado, gasto ou precificado sem o seu OK.        │
│                                  [Cancelar] [Enviar ao TARS]  │
└───────────────────────────────────────────────────────────────┘
```

O pedido ganha um `pedido_id`, é gravado em `dados/pedidos/` (como o MVP já faz) e cria na hora a issue no Linear (fluxo da seção 5.2) e aparece na Home como "aguardando rota" até o TARS movê-la para `Todo`.

---

## 4. Modelo de dados e fonte de verdade

### 4.1 Princípios

- **O painel não é dono de quase nada.** Ele é dono só de `SessaoFoco`, `MetricaCanal`/`Venda` (snapshots históricos que a fonte não guarda), `VinculoCanalProduto`, `Pedido` e `Evento`. Todo o resto é cache de uma fonte externa e pode ser apagado e reconstruído.
- **Cada campo tem uma fonte.** Quando duas fontes discordam (ex.: estado no `_projeto.md` vs. Linear), vale o Linear para estado de tarefa e o TARS-BRAIN para identidade de projeto/canal; o painel mostra o conflito com ⚠.
- **Armazenamento local:** SQLite (`dados/painel.db`) via `node:sqlite`, no disco local do SAMNOTE (não no share).

### 4.2 Entidades

Legenda de fonte: **L** Linear · **O** Orca · **B** TARS-BRAIN (share) · **Y** YouTube · **V** vendas (GGCheckout) · **G** Google Calendar · **P** painel (dono) · **D** derivado.

#### Área

| Campo | Tipo | Fonte |
| --- | --- | --- |
| id | `canais`, `lowticket`, `engenharia`, `pessoal` | P (config) |
| nome, cor, ícone | texto | P (config) |
| projetos_linear | lista de prefixos de nome de projeto: `YT`, `LT`, `TARS` | P (config) |
| pasta_brain | caminho (`02-projetos/CANAIS`) | B |
| kpis | calculados | D |

#### Projeto

| Campo | Tipo | Fonte |
| --- | --- | --- |
| id | uuid do projeto Linear | L |
| nome | `YT \| Beth` | L |
| area_id | por prefixo do nome | D |
| estado, proximo_passo, rotas | do frontmatter `_projeto.md` (o campo `card_hermes` é ignorado) | B |
| pasta | `02-projetos/CANAIS/02-beth` | B (`_projeto.md`, `ORCA-WORKSPACE-MAP.md`) |
| orca_workspace | id/nome do workspace (`02 BETH`) | O + B (mapa) |
| canal_id / produto_id | vínculo 1:1 quando aplicável | D |

#### Canal

| Campo | Tipo | Fonte |
| --- | --- | --- |
| id | `01-max-runs-ads` (pasta) | B |
| nome, handle, idioma, estilo | README, `estilo.json`, `IDENTIDADE.md` | B |
| plataformas | `youtube`, `instagram`… | B ([P-06](#10-perguntas-abertas)) |
| youtube_channel_id | `UC…` | P (config; não está no BRAIN hoje) |
| etapa | `pesquisa`, `criacao`, `producao`, `publicado`, `pausado`, `encerrado` | D: regra abaixo, sobrescrevível em `_projeto.md` |
| projeto_linear_id | uuid | B (`_projeto.md`) |
| bloqueio | texto | B (`_projeto.md` `estado`) + L (issue bloqueada ou `gate-samuel`) |
| inscritos, views (atuais) | número | Y (último snapshot) |

Regra de `etapa`: tem vídeo publicado com URL → `publicado`; tem `ROTEIROS/` ou `RENDERS/` com arquivo → `producao`; tem `IDENTIDADE.md`/`marca/` → `criacao`; só pesquisa → `pesquisa`. Um campo `etapa:` no `_projeto.md` sobrescreve.

#### Vídeo

| Campo | Tipo | Fonte |
| --- | --- | --- |
| id | `<canal>/<slug>` | B |
| titulo | roteiro ou fila | B (`ROTEIROS/`, `FILA_POSTS.md`) |
| etapa | `roteiro`, `narracao`, `montagem`, `auditoria`, `pronto`, `publicado` | D (arquivos + issue Linear da rota `BETH-*` etc.) |
| render | caminho do MP4 mais recente | B (`RENDERS/`) |
| issue_linear | `OCE-NN` | L (link na issue ou título) |
| youtube_video_id, publicado_em, url | | B (`FILA_POSTS.md` "Já publicados") + Y |
| views, likes, comentarios | série diária | Y (`MetricaVideo`) |

#### Produto (oferta LowTicket)

| Campo | Tipo | Fonte |
| --- | --- | --- |
| id | `04-remedios-da-colmeia` | B |
| nome, versao_atual, estado, proximo_passo, rotas | frontmatter `LOWTICKET/_projeto.md` | B |
| etapa_g | G0–G9 | B (`STATUS.md` da versão) |
| preco | número | V (somente leitura; mudança é portão do Samuel) |
| ggcheckout_product_id | | P (config) |
| projeto_linear_id | | B |

#### VinculoCanalProduto

| Campo | Tipo | Fonte |
| --- | --- | --- |
| canal_id, produto_id | | P (editado no painel) |
| regra | `utm_source=<valor>`, `manual` | P |
| desde | data | P |

#### Tarefa

| Campo | Tipo | Fonte |
| --- | --- | --- |
| id, identificador (`OCE-21`), titulo, descricao, url | | L |
| estado | `Backlog`, `Todo`, `In Progress`, `Done`, `Canceled`, `Duplicate` (estados do time OCE) | L |
| projeto_id, prioridade, prazo, labels, responsavel, relacoes (`blocked by`) | | L |
| coluna_painel | `a_fazer`, `em_andamento`, `em_espera`, `feito` | D (regra da seção 3.2) |
| agent_ativo | bot/worker trabalhando nela agora | O (`worktree ps` → `linkedLinearIssue`, `agents[].state`) |
| foco_total_s | soma das sessões | D (`SessaoFoco`) |

#### SessaoFoco (dono: painel)

| Campo | Tipo | Fonte |
| --- | --- | --- |
| id | uuid | P |
| tarefa_id | issue Linear (obrigatório; tarefa pessoal avulsa vira issue com label `pessoal` antes, decisão P-04) | P |
| tipo | `pomodoro`, `livre` | P |
| duracao_planejada_s | padrão 1500 (25 min) | P |
| inicio, fim | timestamp | P |
| pausas | lista `{inicio, fim}` | P |
| foco_liquido_s | fim − início − pausas | D |
| resultado | `concluida`, `interrompida`, `descartada` | P |
| nota | texto curto opcional | P |

Ao fechar uma sessão concluída, o painel pode comentar na issue Linear "Foco: 25 min (total 1h40)" ([P-05](#10-perguntas-abertas)).

#### MetricaCanal / MetricaVideo (snapshots, dono: painel)

| Campo | Tipo | Fonte |
| --- | --- | --- |
| canal_id / video_id, data | | P |
| inscritos, views_total, videos_total | | Y (`channels.list` `statistics`) |
| views (vídeo) | | Y (`videos.list` `statistics`) |
| origem | `api`, `manual`, `agente` | P |

#### Venda (snapshot, dono: painel)

| Campo | Tipo | Fonte |
| --- | --- | --- |
| id_externo, produto_id, valor, status (`pago`, `pix_pendente`, `reembolso`), data | | V |
| utm_source, utm_campaign | | V (depende de UTM no checkout) |
| origem | `api`, `csv`, `manual` | P |

#### Pedido (dono: painel)

| Campo | Tipo | Fonte |
| --- | --- | --- |
| id, tipo (`VIDEO`, `CANAL-NOVO`, …), titulo, texto, contexto, criado_em | | P |
| destino | `bot:TARS` (Orca) | P |
| estado | `pendente` (na fila de saída), `issue_criada`, `enviado` (handoff ao TARS), `roteado` (TARS assumiu), `falhou` | D |
| issue_linear | `OCE-NN` | L (criada pelo painel no envio) |

#### Evento (dono: painel)

Log append-only que alimenta o realtime e a "Atividade".

| Campo | Tipo | Fonte |
| --- | --- | --- |
| id | sequencial (usado como `Last-Event-ID` no SSE) | P |
| em | timestamp | P |
| fonte | `linear`, `orca`, `brain`, `youtube`, `vendas`, `painel` | P |
| tipo | `tarefa.mudou`, `agent.estado`, `agent.pergunta`, `foco.iniciado`, `metrica.snapshot`, `pedido.criado`, … | P |
| entidade, entidade_id | | P |
| dados | JSON com o diff | P |

---

## 5. Integrações

Resumo do que é automático e do que é ponto cego:

| Fonte | Leitura | Escrita | Push nativo? | Situação |
| --- | --- | --- | --- | --- |
| Linear | ✅ via `orca linear` | ✅ via `orca linear` | não (webhook exige URL pública) | automático, polling |
| Orca (agents, bots, workers) | ✅ CLI `--json` | ✅ `orchestration send` | não encontrado no CLI | automático, polling |
| Hermes kanban | ❌ | ❌ | — | **fora do escopo** (abandonado em 2026-11-25) |
| TARS-BRAIN | ✅ arquivos | ❌ (só `dados/` do painel) | não confiável em SMB | automático, polling por `mtime` |
| Google Calendar | ✅ `orca calendar list --json` | ❌ | não | a confirmar ([P-03](#10-perguntas-abertas)) |
| GitHub (PRs) | ✅ `gh pr list --json` | ❌ | não | automático, polling |
| YouTube | ✅ Data API v3 (chave) | ❌ | não | automático diário, precisa de chave e IDs |
| GGCheckout | ⚠ endpoint não confirmado | ❌ | webhook exigiria URL pública | **ponto cego** até confirmar |
| Instagram (seguidores) | ❌ | — | — | **ponto cego** (manual, como no MVP) |
| Tempo de foco | ✅ | ✅ | — | dono: painel |

### 5.1 Linear (registro)

- **Acesso:** sempre pelo CLI do Orca (`orca linear …`), que já tem a conexão do workspace Oceandigi. O painel **não guarda chave do Linear**.
- **Time:** `OCE`. Estados: `Backlog` (backlog), `Todo` (unstarted), `In Progress` (started), `Done` (completed), `Canceled`, `Duplicate`.
- **Projetos hoje:** `YT | Max Runs Ads`, `YT | Beth`, `LT | 04 — Remédios da Roça`, `LT | 06 — Canetas GLP-1`, `TARS | Engenharia e automações`, `TARS — Sandbox Linear + Orca`. A área sai do prefixo do nome.
- **Leitura:** carga inicial com `orca linear list-issues --team OCE --state open --json` e depois incremental a cada 30–60 s com `--updated-at <último carimbo>` e `--order-by updatedAt`. Projetos: `orca linear project list` a cada 10 min.
- **Escrita (só estas ações):**
  - mudar estado: `orca linear status set` (ex.: iniciar foco numa issue `Todo` move para `In Progress`, com confirmação na primeira vez);
  - comentar: `orca linear comment add` (resumo de foco, resposta a pergunta);
  - criar issue: `orca linear create` para tarefa pessoal rápida (label `pessoal`, decisão P-04) e para cada pedido de workflow (contrato de `WORKFLOW-TASK.md`, seção 5.2);
  - prioridade e prazo: `orca linear priority set` / `due-date set`.
- **Não faz:** apagar, arquivar, mover entre projetos, editar descrição.
- **Rate limit:** a API do Linear permite milhares de requisições por hora com chave pessoal; o polling incremental fica bem abaixo disso. Medir o custo por chamada do CLI (cada chamada é um processo) na v0.1.

### 5.2 Orca (execução e estado dos agents)

O que dá para ler hoje (testado em 2026-11-25):

| Comando | O que traz | Uso no painel |
| --- | --- | --- |
| `orca worktree ps --json` | todos os workspaces: nome, `bot`, `workspaceStatus`, `status` (`working`/`active`/`inactive`), `agents[]` com `state`, `agentType`, `stateStartedAt`, `mainAgent.outcome`, `linkedLinearIssue` (ex.: `03 JARDIM VERTICAL` → `OCE-13`) | lateral "Agents ao vivo", selo 🤖 nas tarefas |
| `orca bot list` | bots TARS (hermes), HAL (codex), STUDIO (claude) | cadastro de bots |
| `orca bot item list --bot <nome> --json` | itens de trabalho do bot: título, `doneMeans`, `status`, `question`, chat | "Em andamento" e "Precisa de você" (quando `question` não é nulo) |
| `orca bot work list --bot <nome> [--json]` | workers que o bot iniciou: estado, PR, idade, origem | "Agents ao vivo" |
| `orca automations list` / `runs` | automações agendadas e histórico | KPI de Engenharia (v0.5) |
| `orca orchestration inbox` | mensagens entre agents | opcional, auditoria |

**Stream de eventos:** não encontrei comando de stream/subscribe no schema do CLI (`orca agent-context --json`, 419 comandos, schema v1). Os únicos "wait" são `terminal wait`, `orchestration check --wait` (caixa de um agent específico) e `wait` (navegador). Conclusão: **polling do `worktree ps --json` a cada 3–5 s** com diff no servidor. Se o Orca expuser eventos no futuro (ex.: plugin com hook de ciclo de vida do agent, `orca agent hooks`), troca-se o adaptador sem mexer no resto ([P-09](#10-perguntas-abertas)).

**Disparo de workflows (decisão P-01, 2026-11-25):** os botões mandam o pedido ao **bot TARS no Orca** e criam a **issue no Linear**. O Hermes não participa. Fluxo:

1. O painel grava o `Pedido` localmente (`pendente`).
2. Cria a issue no Linear com `orca linear create` no projeto da área (ex.: `YT | Max Runs Ads`), estado `Backlog`, título `[TIPO] título` e descrição no contrato de `WORKFLOW-TASK.md` (pedido original entre aspas, contexto do painel, portões). O `Pedido` passa a `issue_criada` com o `OCE-NN`.
3. Faz o handoff ao TARS: `orca orchestration send --to bot:TARS --type handoff --subject "[TIPO] título (OCE-NN)" --body "<pedido + contexto + link da issue>"`. O `Pedido` passa a `enviado`.
4. O TARS acha a rota em `04-memoria/processos/roteamento.md`, completa a issue (owner, rota, critério de pronto) e a move para `Todo`; o painel vê isso pelo adaptador Linear e marca `roteado`.
5. Se o Orca não estiver rodando, o pedido fica na fila de saída e é reenviado quando o Orca voltar (o painel mostra "pendente"). Não há fallback por outro canal.

Como a issue nasce no painel, o vínculo pedido → issue é direto, sem adivinhar pela resposta do TARS. Workflows mapeados aos botões:

| Botão | Tipo | Rota provável (`roteamento.md`) | Portão |
| --- | --- | --- | --- |
| Pesquisar canais novos | `PESQUISA-CANAIS` | pesquisa/MINERACAO | nenhum |
| Criar canal | `CANAL-NOVO` | rota nova se não houver (HAL desenha) | identidade, conta |
| Produzir vídeo | `VIDEO` | `VIDEO-ESTILO` / `BETH-*` por canal | gasto (Whisk/Fish), publicação |
| Conferir números | `NUMEROS-CANAL` | N1 | nenhum |
| Publicar… | `PUBLICAR` | TARS publica só com pedido | **Samuel** |
| Nova oferta / Pedir próximo passo | `OFERTA` | `OFERTA` | preço, gasto |
| Criativo novo | `CRIATIVO` | `CRIATIVO` | gasto |
| Pedido livre | `LIVRE` | TARS decide | — |

### 5.3 Hermes (fora do escopo)

- O kanban do Hermes foi abandonado em 2026-11-25 (31 cards arquivados). O painel **não lê** o `kanban.db` e **não chama** o CLI `hermes kanban`.
- O Hermes continua como agent de contexto e canal do Telegram, fora do painel. O bot TARS do Orca roda no runtime hermes, mas isso é transparente: o painel fala com ele pelo Orca.
- Divergência a corrigir fora deste repo: `roteamento.md`, `WORKFLOW-TASK.md` e os `_projeto.md` ainda descrevem o kanban como ledger obrigatório e têm campos `card_hermes`. O painel ignora esses campos.

### 5.4 TARS-BRAIN

- **Raiz:** `T:\TARS-BRAIN` = `\\100.121.140.3\t\TARS-BRAIN` (share pela rede Tailscale). Configurável por `BRAIN_ROOT`.
- **Lido:** `02-projetos/CANAIS/_projeto.md`, `ORCA-WORKSPACE-MAP.md`, `NN-*/README.md`, `estilo.json`, `IDENTIDADE.md`, `RENDERS/`, `ROTEIROS/`, `FILA_POSTS.md`; `02-projetos/LOWTICKET/_projeto.md`, `NN-*/vX/STATUS.md`; `03-recursos/FERRAMENTAS/STUDIO/estilos/ESTILOS.md`; `04-memoria/processos/roteamento.md` (para mostrar a rota provável).
- **Realtime:** `fs.watch` em SMB é pouco confiável no Windows. Usar **polling de `mtime`** dos arquivos-chave a cada 30 s e varredura completa a cada 5 min.
- **Escrita:** nenhuma fora de `FERRAMENTAS/PAINEL/dados/` (durante a transição) ou do diretório de dados do novo painel.
- **Mídia:** servir capas e MP4 do share por rota protegida (como o `/arquivo` do MVP: só dentro da raiz, com range para vídeo).

### 5.5 YouTube

- **Automático:** YouTube Data API v3 `channels.list?part=statistics` (inscritos, views totais, nº de vídeos) e `videos.list?part=statistics` (views, likes, comentários) com **chave de API** (sem OAuth). Cota gratuita de 10.000 unidades/dia; cada chamada custa 1 unidade; um snapshot diário de 5 canais e algumas centenas de vídeos fica abaixo de 50 unidades.
- **Limitações:** `subscriberCount` vem arredondado para 3 algarismos significativos; canal com inscritos ocultos não retorna o número. Watch time, CTR, receita e origem de tráfego exigem **YouTube Analytics API com OAuth** do dono do canal (v0.6+, [P-08](#10-perguntas-abertas)).
- **Pré-requisitos:** `youtube_channel_id` de cada canal (não existe no BRAIN hoje) e uma chave `YOUTUBE_API_KEY` em `.env` local fora do repo.
- **Histórico:** a API não dá série histórica de inscritos; o painel guarda o snapshot diário em `MetricaCanal`. O histórico começa no dia em que o coletor liga. Para o passado, dá para importar os CSV que já existem (`metricas-canais-2026-11-11-*.csv`).
- **Fallback:** botão "Conferir números" (agent olha o canal) e entrada manual, como no MVP.

### 5.6 Vendas (GGCheckout)

- **Existe:** a chave `GGCHECKOUT_API_KEY` em `02-projetos/LOWTICKET/.env` (registrado em `PAINEL-OPERACIONAL.md`). **Não foi lida nem copiada.**
- **Ponto cego:** o endpoint da API não foi confirmado (o MVP também parou aqui). Sem endpoint, não há vendas automáticas.
- **Plano:**
  1. v0.4: issue para confirmar documentação da API GGCheckout (listar pedidos por período, status, produto, UTM).
  2. Se houver API de listagem: polling a cada 15 min, só leitura, chave lida em tempo de execução do `.env` do LowTicket ou copiada pelo Samuel para o `.env` do painel ([P-07](#10-perguntas-abertas)).
  3. Se só houver webhook: exige URL pública. Alternativa: importar CSV exportado (botão "Importar vendas") até decidir.
- **Vínculo canal ↔ produto:** por `utm_source` no checkout (depende da issue LowTicket `001-utm-ggcheckout`) ou manual. Sem UTM, o cruzamento com canal é só por período (correlação, não atribuição), e o painel avisa.

### 5.7 Google Calendar (agenda)

- Via Orca: `orca calendar list --json` (hoje e amanhã por padrão), usando a conexão Google do Orca. Polling a cada 5 min. Somente leitura.
- Se a conta Google não estiver conectada no Orca, o bloco "Agenda" mostra o atalho para conectar e some do resto.

### 5.8 GitHub

- `gh pr list --search "review-requested:@me" --json` e PRs abertos dos repos do Samuel, a cada 2 min, para a fila "Precisa de você".

---

## 6. Arquitetura e realtime

### 6.1 Visão geral

```text
                         SAMNOTE (máquina do Samuel, Windows)
┌──────────────────────────────────────────────────────────────────────────────┐
│                                                                              │
│  Navegador ──HTTP/SSE──▶ painel (Node 22+, 127.0.0.1:4411)                    │
│  (aba fixa)              ├─ API REST  /api/*   (leitura + ações)              │
│                          ├─ SSE       /api/eventos (stream único)             │
│                          ├─ estáticos /  (front buildado)                     │
│                          │                                                   │
│                          ├─ Barramento de eventos (in-process)               │
│                          │    ▲  adaptadores (um por fonte, com diff)         │
│                          │    ├─ linear   ── orca linear … --json   (30–60 s) │
│                          │    ├─ orca     ── orca worktree ps / bot … (3–5 s) │
│                          │    ├─ brain    ── polling mtime no share (30 s)    │
│                          │    ├─ calendar ── orca calendar list (5 min)       │
│                          │    ├─ github   ── gh pr list (2 min)               │
│                          │    ├─ youtube  ── Data API v3 (1x/dia + manual)    │
│                          │    └─ vendas   ── GGCheckout (15 min, se houver)   │
│                          │                                                   │
│                          └─ SQLite local  dados/painel.db                     │
│                               (foco, snapshots, eventos, cache, pedidos)      │
│                                                                              │
│  Orca app/runtime · gh  (já instalados)                                        
└──────────────────────────────┬───────────────────────────────────────────────┘
                               │ SMB via Tailscale
                     \\100.121.140.3\t\TARS-BRAIN  (share)
```

### 6.2 Decisões e alternativas

**D1. Onde roda:** processo Node local no SAMNOTE, escutando só em `127.0.0.1`: porta 4411 durante a transição e 4410 (a porta do MVP) a partir da v1.0.0, quando o MVP for aposentado.

| Alternativa | Por que não |
| --- | --- |
| Rodar no servidor do share (100.121.140.3) | o Orca e o `gh` rodam no SAMNOTE; o painel precisa chamar os CLIs locais |
| Hospedar na nuvem | expõe dados privados, exige autenticação, e as fontes são locais |
| Plugin dentro do Orca | prende a UI ao Orca e ao tamanho de um painel; pode virar um atalho no futuro ([P-09](#10-perguntas-abertas)) |

**D2. Stack:**

- **Servidor:** Node.js 22 LTS + TypeScript, `node:http` com um roteador mínimo (ou Hono), `node:sqlite` (já usado pelo MVP; sem dependência nativa para compilar). Sem framework pesado.
- **Front:** Vite + React + TypeScript, CSS próprio com tokens (claro/escuro). Gráficos com uma biblioteca leve (uPlot ou ECharts; decidir na v0.3 depois das referências visuais).
- **Por que sair do "Node puro sem dependência" do MVP:** o MVP tinha 3 abas e um feed; o novo painel tem 6 telas, estado compartilhado, realtime e gráficos. Build com Vite mantém o runtime simples (serve arquivos estáticos) e dá tipagem e componentes. O custo é um `npm install` e um `npm run build`.

**D3. Realtime: SSE + adaptadores com diff.**

| Alternativa | Prós | Contras | Veredito |
| --- | --- | --- | --- |
| **SSE** (`EventSource`) | unidirecional (servidor → navegador), que é o caso; reconexão automática com `Last-Event-ID`; HTTP puro; zero dependência | só servidor → cliente (ações vão por POST, o que já é o desenho) | **escolhido** |
| WebSocket | bidirecional | dependência (`ws`), reconexão manual, nada a ganhar: o cliente só manda ações pontuais | não |
| Polling no navegador (MVP, 10 s) | simplíssimo | cada aba refaz todas as leituras; latência alta; desperdiça chamadas de CLI | não |
| Webhooks (Linear, GGCheckout) | push real | exigem URL pública (túnel), o que fere "só local" | futuro, opcional |

Como funciona:

1. Cada **adaptador** lê a sua fonte no intervalo dele (ou no watcher), compara com o último estado em memória e emite **eventos de diff** (`tarefa.mudou`, `agent.estado`…).
2. O **barramento** grava o evento na tabela `evento` (id sequencial) e o empurra para todos os clientes SSE.
3. O navegador abre `GET /api/eventos`. Ao reconectar, manda `Last-Event-ID` e recebe o que perdeu (replay das últimas 24 h; se o id for mais velho, recebe `reset` e recarrega o estado por `GET /api/estado`).
4. Heartbeat a cada 15 s (`:ping`) para o indicador "● ao vivo" e para detectar queda.
5. **Polling adaptativo:** sem cliente conectado, os intervalos rápidos (Orca, Linear) caem para 1/5 da frequência; com a aba em foco, voltam ao normal.
6. Ações do usuário (focar, comentar, pedir) vão por `POST` com o cabeçalho `X-Painel: 1` e voltam como eventos pelo mesmo SSE, então várias abas ficam em sincronia.

**D4. Como inicia:**

- `npm start` (produção: serve o build) ou `npm run dev` (Vite + servidor com reload).
- `INICIAR-PAINEL.bat` na raiz do repo (como o MVP), que roda o servidor e abre `http://127.0.0.1:4410`.
- **Autostart:** atalho na pasta Inicializar do Windows ou tarefa no Agendador de Tarefas "ao fazer logon" ([P-11](#10-perguntas-abertas)). Uma única instância: se a porta estiver ocupada, só abre o navegador.
- `GET /api/saude` responde o estado de cada adaptador (ok, atrasado, erro, desligado) para a barra superior e para o TARS.

**D5. Onde ficam os dados:** `%LOCALAPPDATA%\dashboard-tars\painel.db` (configurável por `PAINEL_DADOS`). Fora do repo e fora do share (SQLite em SMB corrompe com acesso concorrente). Backup diário (`VACUUM INTO`) para o share em `03-recursos/FERRAMENTAS/PAINEL/backup/` ([P-12](#10-perguntas-abertas)).

### 6.3 O que reaproveitar do MVP

| Do MVP (`PAINEL/server.js`, `public/`) | Destino |
| --- | --- |
| Leitura de canais (`lerCanais`: README, `estilo.json`, `RENDERS/`, `ROTEIROS/`, `FILA_POSTS.md`) | **reaproveitar** a lógica no adaptador `brain`, com testes para os parsers de markdown |
| Leitura de estilos do Studio (`lerEstilos`, `acharImagem`) | reaproveitar (Studio vira aba do Canal detalhe/“estilos” na v0.2) |
| Leitura de ofertas (`lerOfertas`, `_projeto.md` em tabela) | **reescrever**: o `_projeto.md` agora tem frontmatter YAML (2026-11-16); ler o YAML |
| Hermes por SQLite read-only + `conserta()` | **descartar** (kanban abandonado); `conserta()` só se aparecer texto com encoding quebrado em outra fonte |
| `criarPedido` (grava `.md` + `hermes kanban create`) | reaproveitar só a montagem do corpo do pedido; o envio passa a ser issue Linear + handoff Orca |
| Segurança: `127.0.0.1`, `X-Painel: 1`, `/arquivo` restrito à raiz, range de vídeo | **reaproveitar** |
| `seguidores.json` (entrada manual) | migrar para `MetricaCanal` com `origem=manual`; importar o histórico |
| `pedidos.log` e `dados/pedidos/` | importar como `Pedido` |
| Lateral "Hermes ao vivo" e polling do navegador a cada 10 s | **descartar** a lateral (vira "Agents ao vivo" do Orca); polling **substituído** por SSE |
| `public/` (HTML/CSS/JS sem build) | **substituir** pelo front novo; manter tokens de cor que o Samuel aprovar |

O MVP continua funcionando até a v1.0.0; os dois não rodam ao mesmo tempo na porta 4410 (o novo usa 4411 até substituir, [P-11](#10-perguntas-abertas)).

---

## 7. Requisitos não funcionais

### 7.1 Segurança

- **Só local por padrão:** servidor escuta em `127.0.0.1`. Acesso remoto (ex.: celular via Tailscale) só com flag explícita `PAINEL_HOST` + token, numa versão futura.
- **CSRF:** toda escrita exige `X-Painel: 1` e `Origin` igual ao do próprio painel; `Content-Type: application/json`.
- **Sem segredos no repo:** chaves (`YOUTUBE_API_KEY`, GGCheckout) só em `.env` local, ignorado pelo git (`.gitignore` já cobre `.env` e `.env.*`). O repo traz `.env.example` sem valores. Linear e Google usam as conexões do Orca, sem chave no painel.
- **Segredos nunca vão para o navegador nem para logs.** A rota `/api/saude` diz só "configurado: sim/não".
- **Arquivos:** a rota de mídia só serve arquivos dentro de `BRAIN_ROOT` (checagem com `path.resolve` + prefixo, como o MVP), e só extensões de mídia/markdown.
- **Execução de comandos:** CLIs chamados com `execFile` e argumentos em lista (nunca shell com string montada); texto do usuário vai por arquivo (`--body-file`) ou argumento, nunca interpolado.
- **Portões:** nenhuma rota do painel publica, gasta ou muda preço. Botões com 🔒 só criam pedido para o TARS com o portão explícito no corpo.
- **Texto vindo de fontes é dado, não instrução:** descrições de issue, cards e mensagens de agent são exibidos escapados (sem HTML cru).

### 7.2 Desempenho

- Home pronta (primeira pintura com dados do cache) em **≤ 1,5 s** com o servidor já rodando.
- Evento de mudança no navegador em **≤ 5 s** para Orca, **≤ 60 s** para Linear.
- Servidor em repouso: **≤ 150 MB** de RAM e **< 2%** de CPU média (medir o custo de chamar `orca` a cada 3–5 s; se for caro, subir o intervalo e registrar).
- Chamadas de CLI com timeout (padrão 30 s) e no máximo uma chamada em voo por adaptador.
- O front carrega só a tela aberta (code splitting por rota).

### 7.3 Offline e rede do share

- O share `T:` depende da rede Tailscale. **Se o share cair, o painel continua** com o último estado do cache (SQLite) e mostra "TARS-BRAIN offline desde HH:MM" no bloco afetado. Nada trava esperando SMB: leituras no share têm timeout de 5 s e rodam fora do caminho da requisição.
- Linear, YouTube, GGCheckout e Calendar sem internet: idem, cache + aviso por fonte.
- Orca fechado: Agents ao vivo mostra "Orca não está rodando" com botão que roda `orca open`; pedidos ficam na fila de saída até o Orca voltar.
- Foco funciona 100% offline (dono: painel).
- Ações de escrita que falharem por rede ficam numa **fila de saída** e são reenviadas; o usuário vê "pendente".

### 7.4 Qualidade e operação

- Testes unitários dos parsers (markdown/YAML do BRAIN, diff de adaptadores) com fixtures copiados do BRAIN, sem tocar no share nos testes.
- Logs em arquivo rotativo em `%LOCALAPPDATA%\dashboard-tars\logs`, sem segredos.
- Acessibilidade: navegação por teclado, contraste AA, `aria-live` para avisos, `prefers-reduced-motion`.
- Idioma: português do Brasil; datas `dd/mm`, números `1.234`, moeda `R$`.

---

## 8. Roadmap por versão

SemVer: `0.x` enquanto o MVP antigo ainda existir; `1.0.0` quando o novo substituir o MVP. Cada versão termina com tag, CHANGELOG e PR revisado.

### v0.1.0: Home / Foco (MVP do painel novo)

Escopo: servidor + SSE + adaptadores Linear e Orca; Home com kanban pessoal (inclui tarefas pessoais com label `pessoal`), Precisa de você (Linear + itens e perguntas dos bots Orca), Agents ao vivo e Foco. Sem Hermes.

Critérios de aceite:

- [ ] `npm start` sobe em `127.0.0.1:4411` e `INICIAR-PAINEL.bat` abre o navegador.
- [ ] Home lista as issues do time OCE nas 4 colunas pela regra da seção 3.2; toda tarefa exibida tem `OCE-NN` e link para o Linear.
- [ ] Mudar o estado de uma issue no Linear aparece no painel em ≤ 60 s sem recarregar.
- [ ] Agents ao vivo mostra os workspaces/bots do `orca worktree ps --json` e muda de estado em ≤ 5 s.
- [ ] Issue com label `gate-samuel` aparece em "Precisa de você" em ≤ 60 s; pergunta de bot Orca (`bot item list` com `question`) ou worker `blocked` aparece em ≤ 5 s, com link para responder no Orca.
- [ ] Tarefa pessoal criada no painel vira issue no Linear com label `pessoal` e aparece em "A fazer".
- [ ] Nenhuma leitura ou escrita no Hermes (teste garante que o código não referencia `kanban.db` nem `hermes kanban`).
- [ ] Iniciar, pausar, retomar, concluir e descartar uma sessão de foco; a sessão sobrevive a recarregar a página e a reiniciar o servidor.
- [ ] Iniciar foco numa issue `Todo` oferece movê-la para `In Progress`.
- [ ] Foco acumulado por tarefa aparece no cartão e no cabeçalho do dia.
- [ ] Derrubar o share ou o Orca não derruba a Home; o bloco afetado mostra o aviso.
- [ ] Nenhum segredo no repo (checagem no CI).

### v0.2.0: Canais (pipeline e workflows)

- [ ] Tela Canais com pipeline Pesquisa → Criação → Produção → Publicado, a partir do BRAIN + Linear.
- [ ] Canal detalhe com vídeos (etapa, render, issue, agent), tarefas e atividade.
- [ ] Botões Pesquisar canais, Criar canal, Produzir vídeo, Conferir números, Publicar… criam a issue no Linear e fazem handoff ao bot TARS no Orca; o pedido aparece como "aguardando rota" até o TARS mover a issue para `Todo`. Com o Orca fechado, o pedido fica "pendente" e é reenviado.
- [ ] Pedido nunca publica, gasta ou precifica: teste automatizado garante que nenhuma rota chama comandos de publicação.

### v0.3.0: Métricas do YouTube

- [ ] Coletor diário (Data API v3) grava `MetricaCanal` e `MetricaVideo`; botão "atualizar agora".
- [ ] Gráficos de evolução por canal (views, inscritos) com marcadores de publicação; comparação multi-canal.
- [ ] Importação do histórico existente (CSV de 2026-11-11 e `seguidores.json` do MVP).
- [ ] Canal sem `youtube_channel_id` mostra "configurar" em vez de quebrar.

### v0.4.0: LowTicket e vendas

- [ ] Tela LowTicket e Produto detalhe com estado, etapa G0–G9, demandas Linear e histórico.
- [ ] Vendas: integração GGCheckout se o endpoint for confirmado; senão importação CSV.
- [ ] Vínculo canal ↔ produto editável; vendas cruzadas com o canal (por UTM quando houver, por período com aviso quando não).
- [ ] Botões Nova oferta, Pedir próximo passo, Criativo novo, Mudar preço… (pedido com portão).

### v0.5.0: Visão geral e histórico

- [ ] Cards de Área na Home com KPIs (Canais, LowTicket, Engenharia).
- [ ] Agenda (Google Calendar via Orca) e PRs (GitHub) em "Precisa de você".
- [ ] Histórico de foco (`/foco/historico`) com gráficos e CSV.
- [ ] Sugestão "Focar agora".
- [ ] Referências visuais aplicadas (seção 11) e tema claro/escuro.

### v1.0.0: Substitui o MVP

- [ ] Paridade com o que o MVP faz, exceto "Hermes ao vivo" (abandonado): Canais, Studio, LowTicket, pedidos e seguidores manuais.
- [ ] Porta 4410, autostart no logon, MVP marcado como aposentado no README dele.
- [ ] Backup diário do banco e teste de restauração.
- [ ] Métricas de sucesso (seção 1.4) medidas por 2 semanas.

Depois da 1.0 (sem versão): YouTube Analytics com OAuth, acesso pelo celular via Tailscale, webhooks via túnel, plugin/atalho no Orca, Instagram.

---

## 9. Issues propostas para o Linear

Não criadas; só listadas. Projeto sugerido: `TARS | Engenharia e automações` (ou um projeto novo `TARS | Dashboard`, [P-13](#10-perguntas-abertas)), filhas do épico OCE-19.

| # | Título | Descrição curta | Versão |
| --- | --- | --- | --- |
| 1 | Esqueleto do servidor, build e scripts de início | Node 22 + TS, Vite + React, `npm start`/`dev`, `INICIAR-PAINEL.bat`, `/api/saude`, porta 4411, `.env.example` | v0.1.0 |
| 2 | Barramento de eventos + SSE com replay | tabela `evento`, `/api/eventos` com `Last-Event-ID`, heartbeat, reset, polling adaptativo | v0.1.0 |
| 3 | Adaptador Linear (leitura incremental) | `orca linear list-issues --updated-at`, projetos, cache SQLite, eventos `tarefa.*` | v0.1.0 |
| 4 | Adaptador Orca (agents e bots) | `worktree ps --json`, `bot item list`, `bot work list`; diff de estados; medir custo da chamada | v0.1.0 |
| 5 | Fila de decisão: Linear + perguntas do Orca | issues `gate-samuel`, `bot item list` com `question`, workers `blocked`; ação de abrir/responder | v0.1.0 |
| 6 | Home: kanban pessoal | 4 colunas pela regra do PRD, selo de agent, criar tarefa pessoal (label `pessoal`) | v0.1.0 |
| 7 | Foco: sessões pomodoro ligadas a issues | cronômetro persistente, pausas, `SessaoFoco`, mover issue para In Progress | v0.1.0 |
| 8 | CI: lint, testes e checagem de segredos | GitHub Actions com typecheck, testes, gitleaks | v0.1.0 |
| 9 | Adaptador TARS-BRAIN (canais, ofertas, estilos) | portar parsers do MVP, ler frontmatter YAML do `_projeto.md`, polling de mtime, testes com fixtures | v0.2.0 |
| 10 | Telas Canais e Canal detalhe | pipeline, cards, vídeos, tarefas, atividade | v0.2.0 |
| 11 | Pedidos ao TARS (issue Linear + handoff Orca) | modal de pedido, `Pedido`, criação da issue, handoff, fila de saída | v0.2.0 |
| 12 | Cadastro de IDs do YouTube por canal | config de `youtube_channel_id`; registrar no `_projeto.md` ou config do painel | v0.3.0 |
| 13 | Coletor YouTube Data API v3 | snapshot diário de canais e vídeos, importação dos CSV/`seguidores.json` | v0.3.0 |
| 14 | Gráficos de evolução por canal | views/inscritos com marcadores, multi-canal, período | v0.3.0 |
| 15 | Confirmar API do GGCheckout | documentação de listagem de pedidos, status, UTM; sem ler a chave no repo | v0.4.0 |
| 16 | Adaptador de vendas (API ou CSV) | `Venda`, polling 15 min ou importação CSV | v0.4.0 |
| 17 | Telas LowTicket e Produto detalhe + vínculo canal ↔ produto | ofertas, G0–G9, funil, vendas por origem, `VinculoCanalProduto` | v0.4.0 |
| 18 | Agenda e PRs na Home | `orca calendar list`, `gh pr list` na fila de decisão | v0.5.0 |
| 19 | Cards de Área e Histórico de foco | KPIs por área, `/foco/historico`, CSV | v0.5.0 |
| 20 | Aplicar referências visuais e tema | tokens de design a partir dos links do Samuel; claro/escuro | v0.5.0 |
| 21 | Autostart, backup e aposentadoria do MVP | Agendador de Tarefas, `VACUUM INTO` diário, porta 4410, README do MVP | v1.0.0 |

---

## 10. Perguntas abertas

| # | Pergunta | Por que importa | Proposta padrão |
| --- | --- | --- | --- |
| P-01 | ~~Botões: bot TARS no Orca ou card no Hermes?~~ | **Decidida (2026-11-25):** pedido ao TARS no Orca + issue no Linear, sem Hermes (seção 5.2) | — |
| P-02 | O task diz "STUDIO produz", o `roteamento.md` diz "NEXUS produz" (perfil Hermes). Quem é o produtor oficial hoje? | rótulos e filtros de "quem está fazendo" | STUDIO (bot Orca) para audiovisual; NEXUS só aparece se virar bot ou worker do Orca |
| P-03 | A agenda vem do **Google Calendar** (via conexão Google do Orca)? Qual conta/calendário? | bloco Agenda | Google Calendar principal, só leitura |
| P-04 | ~~Tarefas pessoais no Linear ou no ClickUp?~~ | **Decidida (2026-11-25):** no Linear (time OCE, label `pessoal`); ClickUp fica fora do painel | — |
| P-05 | Ao fechar uma sessão de foco, comentar o tempo na issue do Linear? | ruído vs. registro | não comentar por sessão; resumo diário opcional |
| P-06 | Os canais são só YouTube ou também Instagram/TikTok? O MVP marca `plataforma: Instagram`. | métricas e pontos cegos | YouTube primeiro; Instagram manual |
| P-07 | Para vendas: a chave do GGCheckout pode ser lida do `LOWTICKET/.env` pelo painel, ou você prefere copiá-la para o `.env` do painel? E existe UTM no checkout hoje? | segurança e atribuição canal → venda | você copia para o `.env` local do painel; UTM depende da issue `001-utm-ggcheckout` |
| P-08 | Quer watch time, CTR e receita (YouTube Analytics com OAuth) ou views e inscritos bastam por enquanto? | complexidade de login | só Data API v3 até a 1.0 |
| P-09 | O painel deve ser também um painel/plugin dentro do Orca, ou só no navegador? | onde o Samuel olha | navegador; atalho no Orca depois |
| P-10 | Precisa ver pelo celular? | segurança (sair do `127.0.0.1`) | não na v1 |
| P-11 | Autostart no logon do Windows? O novo painel pode usar 4411 até aposentar o MVP? | início e conflito de porta | sim e sim |
| P-12 | Backup do banco do painel no share (`FERRAMENTAS/PAINEL/backup/`)? | perda do histórico de foco e métricas | sim, diário |
| P-13 | Issues do painel em `TARS \| Engenharia e automações` ou num projeto novo `TARS \| Dashboard`? | organização do Linear | projeto novo, filho do épico OCE-19 |
| P-14 | Qual o pomodoro padrão (25/5? 50/10?) e quer som/notificação do Windows ao fim? | Foco | 25/5 com notificação do navegador |
| P-15 | Quais são os KPIs que você quer ver primeiro em cada área? | cards de Área | Canais: views 7d, inscritos 7d, vídeos na fila; LowTicket: vendas 7d, ofertas ativas, PIX pendente; Engenharia: PRs, issues abertas, agents rodando |

---

## 11. Referências visuais (pendente)

> O Samuel vai mandar links de dashboards de referência. Esta seção será preenchida com: link, o que gostamos (layout, densidade, tipografia, gráficos, cores), o que não queremos e como isso vira tokens de design (cores, espaçamento, raio, fontes) aplicados na v0.5.0.

| Referência | Link | O que aproveitar | O que evitar |
| --- | --- | --- | --- |
| _(pendente)_ | | | |

Princípios provisórios até lá: denso mas calmo; uma cor por área; vermelho só para "precisa de você"; números grandes só nos KPIs; tema escuro e claro.

---

## Anexo A: o que existe hoje (pesquisa)

Levantamento de 2026-11-25, só leitura.

**MVP `PAINEL`** (`T:\TARS-BRAIN\03-recursos\FERRAMENTAS\PAINEL`, 2026-11-10): Node puro sem dependências (`server.js`, ~400 linhas), `public/` com HTML/CSS/JS, porta 4410 em `127.0.0.1`, abas Canais/Studio/LowTicket e lateral "Hermes ao vivo" com polling de 10 s. Lê o `kanban.db` por `node:sqlite` read-only; escreve no Hermes pelo CLI (caminho abandonado em 2026-11-25); grava pedidos em `dados/pedidos/`. Pontos cegos declarados: seguidores do Instagram (manual) e vendas GGCheckout (endpoint não confirmado).

**TARS-BRAIN:**

- `02-projetos/CANAIS/`: canais `01-max-runs-ads`, `02-beth`, `03-prevenidos-peru`, `04-jardim-vertical-em-casa`, `05-gta-6`; `_projeto.md` com frontmatter YAML (estado, próximo passo, projeto Linear, card Hermes (legado), rotas); `ORCA-WORKSPACE-MAP.md` (workspaces Orca `YT | …` ↔ pastas ↔ Linear); `WORKFLOW.md`; vários estudos de pesquisa e métricas (CSV/JSON de 2026-11-10 a 13, coletados sem API paga).
- `02-projetos/LOWTICKET/`: ofertas `01`–`13`; `_projeto.md` com frontmatter (ativas: 04 Remédios da Colmeia v3, 06 Canetas GLP-1 v1); `PAINEL-OPERACIONAL.md`; `issues/001-utm-ggcheckout.md`, `002-recuperacao-pix.md`; `.env` existe (não lido).
- `04-memoria/processos/`: `roteamento.md` (agentes TARS/HAL/NEXUS/Arquivista, fluxo produção → auditoria → portão, níveis de modelo N0–N3), `WORKFLOW-TASK.md` (contrato da issue Linear e estados), `registro-de-rotas.md` (custo por card).
- `03-recursos/FERRAMENTAS/STUDIO/`: estilos reutilizáveis (`estilos/ESTILOS.md`), núcleo de scripts, playbooks.

**Orca (CLI):** bots TARS (hermes), HAL (codex), STUDIO (claude); `worktree ps --json` traz estado de agents e `linkedLinearIssue`; `bot item list`/`bot work list` exigem `--bot`; automações agendadas (NLC); sem comando de stream de eventos no schema v1 (419 comandos).

**Linear:** time `OCE` (Oceandigi), estados Backlog/Todo/In Progress/Done/Canceled/Duplicate; 6 projetos (`YT | Max Runs Ads`, `YT | Beth`, `LT | 04 — Remédios da Roça`, `LT | 06 — Canetas GLP-1`, `TARS | Engenharia e automações`, `TARS — Sandbox Linear + Orca`).

**Hermes:** `%LOCALAPPDATA%\hermes\kanban.db` presente (≈2,8 MB), mas o kanban foi abandonado em 2026-11-25 (31 cards arquivados) e fica fora do painel.
