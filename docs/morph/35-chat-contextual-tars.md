# Chat contextual TARS (OCE-62)

Gaveta recolhível (desktop) e folha de tela cheia (celular) do MORPH, sem chat paralelo do motor (doc 33). Reaproveita a Execution port
(`Execucao.contextualizar`, a mesma do pedido contextual da timeline, doc 34) e os presets de Conexões (doc 21); não cria endpoint de
provedor nem conexão nova.

## UI

`web/src/componentes/ChatTars.tsx` (montado no shell MORPH): alça "Chat TARS" (`aria-expanded`), gaveta lateral `complementary` em
desktop, `dialog` modal em tela cheia com `max-width: 720px`; Esc fecha e devolve o foco à alça. As telas **oferecem** referências por
`web/src/lib/chatContexto.ts` (hoje a timeline: canal, vídeo, Item, clipe, cena, bloco e timecode de início do clipe). Nada vai por
padrão: só as caixas marcadas entram no corpo do envio. Histórico e referências da última mensagem voltam ao reabrir a conversa.

## API (`server/src/morph/chat*.ts`, contrato em `shared/morph-chat.ts`)

`GET /api/morph/chat/estado | /conversas | /conversas/<id>`; `POST /conversas {titulo?}`, `POST /conversas/<id>/mensagens
{texto, referencias[], confirmado: true}` e `POST /conversas/<id>/sincronizar` (lê de volta as respostas pendentes; só leitura, idempotente).
SQLite: `morph_chat_conversas`, `morph_chat_mensagens` (texto, referências, Item, execução, cursor, estado) e `morph_chat_respostas`.

- **Referências estritas:** tipos permitidos `canal, video, item, etapa, revisao, bloco, cena, clipe, timecode, estilo`; tipo fora da lista,
  valor inválido ou mais de 20 → 400 e nada é enviado. O contexto enviado nasce só de `referencias`; outros campos do corpo (`contexto`,
  `canal`, `modelo`...) são ignorados.
- **Orca Mode, envio:** exige referência de vídeo com Item TARS já vinculado (409 `SEM_VIDEO`/`SEM_ITEM`; nunca cria Item) e, se houver
  referência `item`, ela deve ser o Item do vídeo (409 `ITEM_DIVERGENTE`). Envia por `execucao.contextualizar` (sem worker nem alteração de
  arquivos), levando o pedido de que o TARS responda com um comentário no Item iniciando por `[morph-chat:<id da mensagem>]`.
- **Orca Mode, resposta:** `sincronizar` chama `bot item show <n> --after <cursor>` (o `lastEventId` do Item lido *antes* do envio) e
  aceita só eventos `commented` do bot dono do Item cujo texto começa com o marcador daquela mensagem. Comentário sem marcador, de outro
  bot, de pessoa ou de outro pedido nunca é atribuído à conversa. A mensagem vira `respondida`; nova leitura não duplica (índice único
  por mensagem+evento). Orca fora do ar na leitura → 503 e a mensagem segue `enviada`.
- **Standalone, envio:** o modelo vem só do preset configurado (`Conexoes.resolver`; canal/etapa das referências, senão `global`/`engenharia`);
  o corpo não escolhe modelo e o alternativo nunca é usado. **Preset não verificado** (provedor não testado, modelo fora da última
  descoberta) → 409 `PRESET_NAO_VERIFICADO`, mensagem `nao_enviada`, nenhuma CLI lançada. Com preset verificado, o pedido segue pelo mesmo
  caminho das etapas: `Execucao.run` (etapa `chat`, lease por vídeo ou `chat-<conversa>`, handoff somente leitura com modelo e esforço no campo
  `limites`) e o `AdaptadorStandalone`; sem fila ou executor paralelos. Execução real desligada (`MORPH_STANDALONE_EXECUTAR`) → 403 e `falhou`.
  Uma mensagem enquanto outra resposta está em andamento no mesmo vídeo/conversa → 409 `RESPOSTA_EM_ANDAMENTO`.
- **Standalone, resposta:** `sincronizar` consulta o status da execução e, ao concluir, grava como resposta o texto completo da CLI
  (`PortaExecucao.resultado`, lendo o `saida.txt` já gravado pelo adaptador); falha/cancelamento vira `falhou` com o motivo.

## Limitações explícitas

1. **Modelo no Standalone:** as CLIs rodam com os argumentos fixos do adaptador; o modelo e o esforço do preset vão no handoff (como na
   OCE-55) e ficam registrados em `morph_execucao_modelos`, mas não são passados como flag da CLI.
2. **Atribuição da resposta no Orca** depende de o TARS iniciar o comentário com o marcador pedido; sem ele, a mensagem fica `enviada`
   (nada é inferido por ordem ou horário).
3. O chat não grava no TARS-BRAIN; a memória do TARS é usada pelo próprio TARS ao responder.
4. Não houve execução real de CLI nem envio real ao TARS na verificação: os testes usam porta falsa, CLI sintética e leitor do Orca simulado.

## Testes

`server/test/morph-chat-http.test.ts`: Orca via HTTP real com a porta falsa (validação, Item, só referências selecionadas, persistência,
resposta enviada, resposta recebida só com o marcador, idempotência, 503 no envio e na leitura); Standalone com `PortaRoteadora` e
`AdaptadorStandalone` reais sobre CLI sintética (preset ausente, resposta recebida, execução desligada, falha da CLI, resposta em
andamento); `AdaptadorOrca` lendo eventos de Item simulados. `web/src/componentes/ChatTars.test.tsx`: abrir/recolher, folha mobile,
só marcadas no corpo, resposta recebida, falha/503, preset ausente e resposta da CLI direta.
