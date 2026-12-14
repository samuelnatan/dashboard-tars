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

`GET /api/morph/chat/estado | /conversas | /conversas/<id>`; `POST /conversas {titulo?}` e `POST /conversas/<id>/mensagens
{texto, referencias[], confirmado: true}`. SQLite: `morph_chat_conversas` e `morph_chat_mensagens` (texto, referências, Item, estado).

- **Referências estritas:** tipos permitidos `canal, video, item, etapa, revisao, bloco, cena, clipe, timecode, estilo`; tipo fora da lista,
  valor inválido ou mais de 20 → 400 e nada é enviado. O contexto enviado ao TARS é montado só de `referencias`; outros campos do corpo
  (`contexto`, `canal`, `modelo`...) são ignorados.
- **Orca Mode:** exige referência de vídeo com Item TARS já vinculado (409 `SEM_VIDEO`/`SEM_ITEM`; nunca cria Item) e, se houver
  referência `item`, ela deve ser o Item do vídeo (409 `ITEM_DIVERGENTE`). Envia por `execucao.contextualizar` (sem worker nem
  alteração de arquivos). Falha da porta fica no histórico como `falhou`.
- **Standalone:** o modelo vem só do preset configurado (`Conexoes.resolver`, canal/etapa das referências, senão `global`/`engenharia`),
  o corpo não escolhe modelo e o alternativo nunca é usado. Não passa pelo TARS.

## Limitações explícitas

1. **Standalone sem executor de chat:** os contratos atuais só têm execução de *etapa* (com lease) para as CLIs; não há porta de chat.
   Por isso a mensagem é gravada como `nao_enviada` com o modelo configurado e a rota responde 503 `STANDALONE_SEM_EXECUTOR_DE_CHAT`.
   `OpcoesChat.executorStandalone` é o ponto de ligação (testado com executor injetado); nenhuma CLI é chamada.
2. **Resposta do TARS não é lida de volta:** a porta só envia (`orchestration send`); a resposta fica no Item/Orca. O histórico guarda o
   que foi enviado.
3. O chat não grava no TARS-BRAIN; a memória do TARS é usada pelo próprio TARS ao responder.

## Testes

`server/test/morph-chat-http.test.ts` (Orca via HTTP real com a porta falsa: validação, Item, só referências selecionadas, persistência e
falha; Standalone: preset, 503 sem executor, executor injetado) e `web/src/componentes/ChatTars.test.tsx` (abrir/recolher, folha mobile,
só marcadas no corpo).
