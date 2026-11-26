# API do Dashboard TARS

A API usa JSON e escuta em `http://127.0.0.1:4411` por padrão. O módulo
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
`brain.mudou`, `fonte.saude`, `foco.iniciado`, `foco.pausado`, `foco.retomado`,
`foco.concluido`, `foco.descartado` e `reset`.

Erros JSON contêm `erro`. Uma transição de foco incompatível com a
sessão atual retorna 409. Ao iniciar foco,
`mover_para_em_andamento: true` pede a mudança de estado no Linear.

O início de foco retorna 201 para tarefas com a label de
`EstadoPainel.label_pessoal`, inclusive em Canais e LowTicket.
Uma tarefa sem a label recebe 403 ao tentar iniciar. Sessões
já abertas podem ser concluídas mesmo se a label mudar.
Se o usuário solicitar a mudança no
Linear, o servidor registra o pedido no SQLite e tenta aplicá-lo na
sincronização seguinte, enquanto a tarefa estiver em `Todo`.

O aceite com o Linear ao vivo depende das labels `pessoal` e
`blocked` no time OCE. A label `blocked` indica que a tarefa está
aguardando aprovação do Samuel. Para usar nomes diferentes, configure
`PAINEL_LABEL_PESSOAL` e `PAINEL_LABEL_GATE` no arquivo `.env`.
A saúde do Linear avisa quando faltam labels.

Links de perguntas de itens locais abrem o bot correspondente no
Orca. A seleção do item ocorre dentro do app. Workers associados a
bots também têm link para o bot.

Os totais `foco_hoje_s` e `Tarefa.foco_total_s` somam apenas
sessões encerradas e contabilizáveis. A interface soma o tempo
da sessão aberta para exibir o total em tempo real. Eventos da
atividade incluem os campos `dados.nome` e `dados.resumo`.

## Canais e LowTicket

`EstadoPainel.brain` carrega resumos de Canais e LowTicket após a primeira
tentativa de leitura. Cada área informa `dados` e `erro`. Uma falha preserva
a última leitura daquela área e a interface a marca como desatualizada.
`brain.mudou` dispara a atualização do snapshot pelo fluxo SSE existente.

Em Canais, o resumo do Jardim usa o manifesto do EP01, a esteira do EP02 e
a presença das sete skills do canal. A publicação exige status, URL pública
do YouTube e data no manifesto. O catálogo usa as pastas numeradas e o
cadastro de Canais. Em LowTicket, a lista vem do cadastro e os estados dos
gates vêm dos `STATUS.md` das versões documentadas. As tarefas usam os
projetos já sincronizados pelo painel.

O fluxo é de consulta. Para um smoke isolado, configure `PAINEL_PORTA` e
`PAINEL_DADOS` distintos da instância em uso, execute o build e sirva
`node dist/server/src/main.js`. Abra `/#/canais` e `/#/lowticket` no
navegador Orca, entre e volte dos detalhes e confira Home e Foco.
