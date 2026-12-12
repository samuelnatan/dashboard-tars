# Execution port e adaptador Orca (OCE-53)

## Porta

`shared/morph-execucao.ts`: `capabilities()`, `run(pedido) → referência`, `status(ref)`, `answer(ref, decisão)`, `cancel(ref)`. O modo é global (Orca ou Standalone); esta issue entrega o adaptador Orca. `MORPH_EXECUCAO` é `desligado` (padrão), `fake` (testes) ou `orca`; o agente central é `MORPH_AGENTE_CENTRAL` (padrão `TARS`).

Rotas do Dashboard (atrás da validação de Host; POST exige `x-painel`, origem e JSON): `GET /api/morph/execucao/capacidades`, `POST /api/morph/execucao/execucoes`, `GET /api/morph/execucao/execucoes/:id`, `GET .../:id/decisoes`, `POST .../:id/resposta`, `POST .../:id/cancelamento`.

## O que o Orca instalado expõe (Orca 1.4.287, conferido por `--help` em 2026-12-12)

| Uso no MORPH | Comando | Observação |
| --- | --- | --- |
| Descobrir o agente central | `orca bot list --json` | nome, `paused`; TARS por padrão |
| Achar o Item do vídeo | `orca bot item list --bot <agente> --all --limit 100` | leitura; o Item é achado pelo marcador `[morph:video=<id>]` no título |
| Ler Item, pergunta e links | `orca bot item show <n>` | `question.text`, `question.decisions[].replies[].label`, `links[kind=dispatch]` |
| Estado dos workers | `orca orchestration worker-show --dispatch <id>` | leitura |
| Handoff, decisão, cancelamento | `orca orchestration send --to bot:<agente> --type handoff --item <n> --subject --body` | aceita `--item`, `--type`, `--body` |
| Listar trabalho do bot | `orca bot work list --bot <agente>` | conferência |

Descoberta importante: `orca bot item add`, `set`, `comment` e `cancel` só funcionam dentro do chat de um bot ("Only a bot writes items, from one of its own chats"). O servidor do Dashboard não é um bot, então o MORPH não escreve Itens. O adaptador **pede ao agente central**, por `orchestration send`, que crie ou reutilize o Item principal do vídeo (título com o marcador) e inicie o worker da etapa. Os workers por etapa são iniciados pelo agente central (`worker-start --item <n>`), nunca pelo servidor. Nenhum endpoint ou comando é presumido: `capabilities()` roda `--help` de cada comando usado e marca `disponivel: false` se o comando ou as flags faltarem.

Não validado contra o Orca real (teste automatizado não cria workers nem manda mensagens): o efeito de `orchestration send --to bot:TARS` vindo do servidor do Dashboard (remetente sem sessão Orca) e o formato exato da resposta de `worker-show`. Validar na primeira execução real controlada (M05).

## Handoff mínimo

IDs, caminhos relativos (sem `..`), delta, critério de pronto, limites e destino, como no Context Router. O corpo da mensagem leva só isso mais o ID da execução, o vídeo e a etapa.

## Estado no SQLite

`morph_execucoes` (referência, Item, estado) e `morph_decisoes` (pergunta espelhada e decisão). A execução só é gravada depois de o Orca aceitar o pedido; resposta e cancelamento só alteram o estado local depois de o Orca aceitar. Orca indisponível devolve 503 com "Nada foi marcado como feito". A reserva da etapa é atômica: um índice único parcial em `morph_execucoes (video_id, etapa)` para execuções abertas é gravado **antes** do envio ao Orca. Pedidos concorrentes ou repetidos recebem a execução já reservada e só um handoff sai; se o Orca recusar, a reserva é desfeita. `cancel` leva a execução ao estado intermediário `cancelando` e a etapa continua ocupada; só vira `cancelada` quando o Orca confirma o encerramento (Item cancelado ou concluído). A busca do Item do vídeo percorre todas as páginas (`--limit`, `--cursor`) até o cursor acabar; um cursor repetido interrompe com erro explícito (nunca conclui que o Item não existe). Na inicialização, a migração do índice único marca como `falhou` as execuções abertas duplicadas de instalações anteriores (mantém a mais recente de cada etapa) antes de criá-lo, em uma transação. O cancelamento só é confirmado quando o Item fecha **e** todos os workers ligados estão encerrados (`worker-show`: `stage: settled` ou `liveness: exited`); worker ainda vivo ou ilegível mantém `cancelando`.

## Testes

`morph-execucao.test.ts` (API HTTP com a porta fake e testes do adaptador com CLI simulada) e `morph-execucao-real.test.ts` (Orca local, somente leitura: `--help`, `bot list`, `bot item list`).
