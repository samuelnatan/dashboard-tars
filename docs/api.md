# API da Home (v0.1.0)

A API usa JSON e escuta em `http://127.0.0.1:4411`. O módulo
`shared/contrato.ts` define os tipos e caminhos. Datas usam ISO 8601 e
durações usam segundos. Cada escrita usa `POST`, `X-Painel: 1`,
`Content-Type: application/json` e a origem do painel.

| Método | Rota | Resultado |
| --- | --- | --- |
| GET | `/api/saude` | Saúde por fonte |
| GET | `/api/estado` | Snapshot `EstadoPainel` com cursor `evento_id` |
| GET | `/api/eventos` | SSE. Aceita `Last-Event-ID` ou `?desde=<evento_id>` |
| GET | `/api/atividade` | Eventos recentes |
| GET | `/api/foco` | Sessão ativa ou `null` |
| POST | `/api/foco/iniciar` | Corpo `IniciarFoco`, retorna `SessaoFoco` |
| POST | `/api/foco/{pausar,retomar,concluir,descartar}` | Corpo com `id` da sessão, retorna `SessaoFoco` |
| POST | `/api/tarefas/pessoal` | Corpo com `titulo` e `descricao` opcional, retorna `Tarefa` |

A Home carrega o snapshot e abre o SSE com seu cursor. Mensagens usam
o nome em `event:` e um `Evento` em `data:`. Ao receber um evento,
a Home pode buscar um snapshot atualizado. `reset` solicita uma nova
leitura do snapshot. Heartbeats SSE são comentários. Os tipos são
`tarefa.mudou`, `agent.estado`, `agent.pergunta`, `decisao.mudou`,
`fonte.saude`, `foco.iniciado`, `foco.pausado`, `foco.retomado`,
`foco.concluido`, `foco.descartado` e `reset`.

Erros JSON contêm `erro`. Uma transição de foco incompatível com a
sessão atual retorna 409. Ao iniciar foco,
`mover_para_em_andamento: true` pede a mudança de estado no Linear.

O primeiro PR implementa saúde e snapshot inicial. As demais rotas
são parte do contrato da versão e chegam nos PRs seguintes.
