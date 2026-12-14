# Chat contextual TARS (OCE-62)

Gaveta recolhível (desktop) e folha de tela cheia (celular) do MORPH, sem chat paralelo do motor (doc 33). Reaproveita a Execution port
(`Execucao.contextualizar`, a mesma do pedido contextual da timeline, doc 34) e os presets de Conexões (doc 21); não cria endpoint de
provedor nem conexão nova.

## UI

`web/src/componentes/ChatTars.tsx` (montado no shell MORPH): alça "Chat TARS" (`aria-expanded`), gaveta lateral `complementary` em
desktop, `dialog` modal em tela cheia com `max-width: 720px`; Esc fecha e devolve o foco à alça. As telas **oferecem** referências por
`web/src/lib/chatContexto.ts` (hoje a timeline: canal, vídeo, Item, clipe, cena, bloco e timecode de início do clipe). Nada vai por
padrão: só as caixas marcadas entram no corpo do envio. Histórico e referências da última mensagem voltam ao reabrir a conversa.

## Gate de identidade e aprovação (server-side)

- **Toda** rota `/api/morph/chat/*` (leitura e escrita) exige a identidade autenticada do Tailscale Serve (`identidadeAutenticada`, a mesma do
  Review Center/Lab) **dentro de `MORPH_APROVADORES`**. Sem identidade (inclusive cabeçalho forjado em origem local): 403
  `IDENTIDADE_NAO_AUTENTICADA`; fora da lista: 403 `APROVADOR_NAO_AUTORIZADO`; lista vazia: 503 `SEM_APROVADOR_CONFIGURADO` (falha fechada).
- **Escrever é em dois passos.** `POST /conversas/<id>/mensagens` só grava um **rascunho** (`aguardando_aprovacao`, com `hash` do texto +
  referências). `POST /conversas/<id>/mensagens/<mid>/aprovacao {hash, confirmado: true}` é o que despacha ao TARS ou à CLI, e só vale com o
  aprovador autenticado, o hash exato do rascunho e `confirmado: true`; `aprovadoPor` no corpo, se vier, tem de ser a identidade
  autenticada. O `confirmado` da UI nunca é a autoridade: sem a identidade/lista no servidor, ele não faz nada.
- **Envio único:** a aprovação reivindica a mensagem atomicamente e persiste `estadoDespacho=claimed` antes do transporte. O retorno do Orca
  persiste `sent` e, quando chega um comentário correlacionado, `acknowledged`; qualquer exceção no handoff ou reinício durante `claimed`
  persiste `ambiguous`/estado visível `incerta`. `incerta` exige reconciliação explícita e nunca é reenviada automaticamente. Aprovações
  concorrentes/repetidas não fazem outro envio. O rascunho aceita `operationId`, que identifica a mensagem persistida, e o pedido inclui
  `morph-chat:<id>` para ajudar o TARS a detectar repetição. O Orca não fornece aqui recibo idempotente do receptor; isso é at-most-once no
  emissor, não exactly-once ponta a ponta. Uma mensagem aceita cuja resposta de transporte se perdeu pode precisar de conferência manual.

## API (`server/src/morph/chat*.ts`, contrato em `shared/morph-chat.ts`)

`GET /api/morph/chat/estado | /conversas | /conversas/<id>`; `POST /conversas {titulo?}`, `POST /conversas/<id>/mensagens` (rascunho),
`POST /conversas/<id>/mensagens/<mid>/aprovacao` e `POST /conversas/<id>/sincronizar` (lê de volta as respostas pendentes; só leitura,
idempotente). SQLite: `morph_chat_conversas`, `morph_chat_mensagens` e `morph_chat_respostas`.

- **Referências estritas:** tipos permitidos `canal, video, item, etapa, revisao, bloco, cena, clipe, timecode, estilo`; tipo fora da lista,
  valor inválido ou mais de 20 → 400. O contexto nasce só de `referencias`; outros campos do corpo (`contexto`, `canal`, `modelo`...) são ignorados.
- **Orca Mode, envio:** na aprovação, exige referência de vídeo com Item TARS já vinculado (409 `SEM_VIDEO`/`SEM_ITEM`; nunca cria Item) e, se
  houver referência `item`, ela deve ser o Item do vídeo (409 `ITEM_DIVERGENTE`). Pedido contextual sem worker nem alteração de arquivos, com o
  marcador `[morph-chat:<id da mensagem>]` que o TARS deve repetir no comentário de resposta.
- **Orca Mode, resposta:** `sincronizar` chama `bot item show --after <cursor>` (o `lastEventId` anterior ao envio) e aceita só eventos
  `commented` do bot dono do Item que comecem com o marcador daquela mensagem. Idempotente; Orca fora do ar → 503 e a mensagem segue `enviada`.
- **Standalone, preset manda no executor:** o modelo vem só do preset configurado (`Conexoes.resolver`). Codex usa `--sandbox read-only`;
  Claude Code usa `--permission-mode plan --permission-prompts none` (somente quando `--help` declara todos os gates); Antigravity usa
  `--mode plan` junto a `--settings` session-only que nega write_file, command, unsandboxed, URL actions e MCP. CLI sem o modo seguro ou sem
  as flags/valores exigidos falha fechada e não pode ser escolhida. Preset não verificado → 409
  `PRESET_NAO_VERIFICADO`; provedor sem CLI direta → 409 `PROVEDOR_SEM_CLI`; porta que não limita a CLI → 503 `EXECUTOR_NAO_HONRA_PRESET`
  (todas deixam a mensagem `nao_enviada`, sem lançar nada). O pedido leva `executorAutorizado` (`provedor`, `modelo`, `esforco`) por código
  interno (o HTTP `execucoes` não o aceita) e o `AdaptadorStandalone` o **honra ou rejeita**: só a CLI do provedor autorizado, nunca
  "a primeira pronta" nem `MORPH_STANDALONE_CLI` divergente (409); sem as flags de modelo/esforço na `--help` da CLI → 422; e o argv leva
  `--model/--effort` (Claude e Antigravity) ou `--model` + `-c model_reasoning_effort` (Codex). Rejeição = 409/422/503 `EXECUTOR_REJEITADO`,
  nenhum processo, nenhum sucesso registrado. O modo Orca com `executorAutorizado` também é recusado. Execução real desligada
  (`MORPH_STANDALONE_EXECUTAR`) → 403.
- **Standalone, resposta:** mesmo caminho das etapas (`Execucao.run`, etapa `chat`, lease); `sincronizar` grava o texto completo da CLI
  (`PortaExecucao.resultado`); falha/cancelamento vira `falhou`. Outra mensagem durante a resposta → 409 `RESPOSTA_EM_ANDAMENTO`.

## Gates que ainda dependem de configuração externa

1. `PAINEL_PUBLIC_URL` (Tailscale Serve) e `MORPH_APROVADORES` configurados no servidor; sem eles o chat fica fechado.
2. Orca Mode: agente central ativo, Item TARS vinculado ao vídeo e o TARS repetindo o marcador `[morph-chat:<id>]` na resposta.
3. Standalone: `MORPH_EXECUCAO=standalone|roteado`, `MORPH_STANDALONE_EXECUTAR=1`, CLI do provedor do preset instalada e logada pela pessoa,
   e preset testado em Conexões (`morph_conexoes_teste`) para o canal/etapa; `MORPH_STANDALONE_CLI`, se definido, tem de coincidir com o preset.

## Limitações explícitas

1. A atribuição da resposta do TARS depende de ele iniciar o comentário com o marcador; sem ele a mensagem fica `enviada` (nada é inferido).
2. O chat não grava no TARS-BRAIN; a memória do TARS é usada pelo próprio TARS ao responder.
3. Não houve execução real de CLI nem envio real ao TARS: os testes usam porta falsa, CLI sintética e leitor do Orca simulado. As flags de
   modelo/esforço foram conferidas só em `--help` das CLIs instaladas, sem executar.

## Testes

`server/test/morph-chat-http.test.ts`: Orca via HTTP real (identidade ausente/forjada/fora da lista/sem aprovadores em todas as rotas;
rascunho sem despacho; aprovação ausente, hash errado e identidade divergente; retry concorrente com despacho único; resposta recebida só
com marcador; 503 sem reenvio automático); Standalone com `PortaRoteadora` e `AdaptadorStandalone` reais sobre CLI sintética (sem
identidade, preset ausente e correção, argv com modelo/esforço do preset, provedor incompatível, `MORPH_STANDALONE_CLI` divergente, CLI sem
flags de modelo, porta que não honra, execução desligada, CLI quebrada, resposta em andamento); `AdaptadorOrca` com eventos simulados.
`web/src/componentes/ChatTars.test.tsx`: abrir/recolher, folha mobile, dois passos sem `confirmado` no rascunho, duplo clique = um pedido,
identidade ausente, aprovação negada, resposta recebida, 503, preset ausente, provedor incompatível e CLI direta.
