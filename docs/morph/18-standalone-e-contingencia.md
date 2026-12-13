# Standalone Mode, login oficial dos CLIs e contingência com lease (OCE-54)

Produzir sem o Orca, com uma CLI de IA já autenticada (Codex, Claude Code ou Antigravity), trocar de
modo sem perder dados e cair em contingência com um único dono por etapa. Código em
`server/src/morph/standalone/`, sobre a Execution port da OCE-53.

## Login: só o fluxo oficial de cada CLI

O MORPH **nunca** pede, lê, guarda nem repassa senha, token ou arquivo de credencial: nada no git,
nada no navegador, nada no SQLite. A pessoa entra pelo comando oficial, no próprio terminal:

| CLI | Como entrar (pela pessoa) |
| --- | --- |
| Codex | `codex login` |
| Claude Code | `claude`, depois `/login` |
| Antigravity | `agy`, entrando com a conta pelo próprio Antigravity |

Detectar roda só `--version` e `--help` e devolve só o nome do arquivo, nunca o caminho completo.
O estado de login aparece como `nao_verificado`; um login vencido só é visto numa execução (mesma
régua do motor externo, `llm.py`), e a mensagem manda a pessoa para o fluxo oficial. A CLI roda com
um ambiente mínimo (sem as variáveis do Dashboard).

## O que vem do sistema do motor externo e foi preservado

- Descoberta do executável: variável de ambiente (como `codex_exe` e `claude_exe`), PATH,
  `~/.local/bin/claude` e `agy` em `LOCALAPPDATA`; o Claude Code de dentro do app desktop
  (`Claude-Data`) nunca é usado.
- Execução não interativa com o pedido pela entrada padrão:
  - Codex: `codex exec --skip-git-repo-check --ephemeral --color never --sandbox read-only -` (prompt em texto puro e saída em texto, somente leitura).
  - Claude Code: `claude --print --output-format text` (prompt em texto puro e saída em texto).
  - Antigravity: `agy --input-format stream-json --output-format stream-json` (envia `{"event":"user","message":{"content":...}}` por `stdin` e lê incrementalmente linha a linha o último evento `result` em `stdout`, exigindo `status === "SUCCESS"`).
- Detecção de login vencido pelo texto do erro.

## Adaptador Standalone

`AdaptadorStandalone` implementa a Execution port: `run` monta o prompt do handoff mínimo e roda a CLI;
`status` lê o resultado; `cancel` derruba o processo. **Executar de verdade consome a assinatura da CLI**,
então só liga com `MORPH_STANDALONE_EXECUTAR=1`; sem isso, `run` responde 403 e nada é enviado.

## Modo global

`MORPH_EXECUCAO=standalone` (só CLI) ou `roteado` (Orca e Standalone). O modo vale para todo o
Dashboard, fica no SQLite (`morph_modo`, com histórico) e troca por `POST /api/morph/execucao/modo`.
Trocar de modo só muda essa linha: canais, projetos, presets, estilos e revisões ficam intactos.

## Lease por etapa e contingência

| Regra | Como |
| --- | --- |
| Um dono por etapa de um vídeo | `morph_lease` com token crescente (fencing) |
| Dono vivo não é trocado | adquirir falha enquanto o lease está dentro do prazo (15 min). O Orca renova a cada leitura; a CLI direta renova por batida a cada 5 min enquanto roda |
| Quem perdeu o lease não conclui | `concluir` e `renovar` só valem para o token atual, dentro do prazo e uma única vez; lease vencido não ressuscita |
| Processo antigo não grava | a CLI confere o token no ponto de gravação na ordem `renovar` -> `await writeFile` -> `concluir` e remove `saida.txt` se o fencing recusar (ou se houver cancelamento); a batida que falha encerra o processo |
| Só etapas pré-autorizadas e reversíveis trocam de executor | `MORPH_ETAPAS_CONTINGENCIA` (vazia = nenhuma) |
| Toda troca fica registrada | `morph_troca` (de, para, token, motivo), `GET /api/morph/execucao/trocas` |
| Etapa concluída não roda de novo | novo lease é negado até alguém reabrir de propósito |

Fluxo: o Orca fica fora, a etapa é pré-autorizada e há CLI pronta, então o lease do Orca é liberado e a
CLI assume (`contingência: Orca indisponível`). Se o executor antigo volta, o status dele vira
`cancelada` ("perdeu o lease"), o Orca recebe o pedido de cancelar e o resultado é descartado. Quando o
Orca volta, `POST /api/morph/execucao/reconciliacao` relata ao agente central, por `orchestration send`, o que
a CLI fez, para ele ligar ao Item do vídeo sem executar a etapa de novo; sem resposta do Orca, a pendência fica.
A mensagem leva a chave idempotente `morph-reconciliacao:<vídeo>/<etapa>/<token>`, igual em todas as tentativas
(a tentativa fica contada em `morph_troca`): se o Orca aceitou mas a resposta se perdeu, o retry reenvia a mesma
chave e o agente ignora a repetição, sem criar trabalho novo.

## Testes

`morph-standalone.test.ts` (detecção, ambiente mínimo, sem login, cancelamento, modo, lease,
contingência, reconciliação e executor antigo; o contrato da volta do Orca também passa pelo
`AdaptadorOrca` real com uma CLI injetada e sintética), `morph-standalone-http.test.ts` (rotas) e
`morph-standalone-real.test.ts` (as CLIs instaladas no PC, só detecção: sem login e sem gasto).

## Checkpoint OCE-54 — continuação após PR #50

- **Implementado:** a lógica de contingência, fencing e reconciliação permanece no código integrado
  pelo PR #50. Esta continuação adiciona cobertura de contrato do `AdaptadorOrca.reconciliar` no
  percurso da `PortaRoteadora`, com IDs sintéticos e CLI injetada; não altera autenticação nem envia
  comandos à instalação Orca.
- **Automatizado:** `morph-standalone.test.ts` simula Orca indisponível, fallback pela CLI falsa local,
  perda da resposta depois do aceite sintético, retorno do Orca e retry. Verifica token de lease,
  Item e agente sintéticos, chave estável e instrução para não executar a etapa novamente. O stub
  nunca chama `orca orchestration send` e sua deduplicação representa o contrato esperado do receptor.
- **Execução real:** não comprovada nesta continuação. Não foi criado dispatch/worker descartável nem
  enviada mensagem a bot; a sessão ativa não foi tocada. O coordenador determinou não criar outro
  worker e não havia alvo de teste Orca isolado. Também não foi chamada uma CLI de modelo, pois não
  havia caminho local de custo zero verificável para executar a instrução reversível.
- **Próximo passo:** disponibilizar um dispatch Orca descartável explicitamente isolado e uma CLI
  oficial com execução local sem API paga; então rodar a prova real com IDs sintéticos e anexar os
  recibos sem usar o Item 146 como alvo da reconciliação.

## Não validado

Uma etapa executada de verdade por CLI autenticada (consome assinatura): depende da autorização do
Samuel. O efeito de `orchestration send` do servidor para o agente central segue sem prova real; a
chave idempotente foi validada só no contrato automatizado com destinatário sintético.
