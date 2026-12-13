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

O runner manual `node scripts/morph-standalone-real-contingencia.mjs --confirm-real-cli` faz uma
execução Codex real e isolada em pasta temporária, usando a assinatura existente; exige confirmação
explícita porque consome cota da CLI.

## Checkpoint OCE-54 — continuação após PR #50

- **Implementado:** a lógica de contingência, fencing e reconciliação permanece no código integrado
  pelo PR #50. Esta continuação adiciona cobertura de contrato do `AdaptadorOrca.reconciliar` no
  percurso da `PortaRoteadora`, com IDs sintéticos e CLI injetada; não altera autenticação nem envia
  comandos à instalação Orca.
- **Automatizado:** `morph-standalone.test.ts` simula Orca indisponível, fallback pela CLI falsa local,
  perda da resposta depois do aceite sintético, retorno do Orca e retry. Verifica token de lease,
  Item e agente sintéticos, chave estável e instrução para não executar a etapa novamente. O stub
  nunca chama `orca orchestration send` e sua deduplicação representa o contrato esperado do receptor.
- **Execução real parcial:** `node scripts/morph-standalone-real-contingencia.mjs --confirm-real-cli`
  executou Codex `0.173.0` autenticado com assinatura existente, em SQLite em memória e pasta
  temporária. Para o vídeo sintético `synthetic-oce54-2203af6e-8d4a-4d65-9ee2-9ef914587227`, a
  contingência concluiu com executor `codex`, lease token `2` e saída
  `VALIDADO_FALLBACK_LOCAL_OCE54`; a reconciliação fake retornou `1/0` e a repetição `0/0`.
- **Limite real restante:** indisponibilidade/retorno do Orca foram simulados e `orca orchestration
  send` não foi chamado. Não foi criado dispatch/worker descartável porque o coordenador determinou
  não iniciar outro worker; nenhuma sessão ativa, bot ou Item de produção foi tocado.
- **Item 146:** o vínculo do PR foi tentado, mas o Orca recusou a escrita porque este worker não é
  o bot proprietário do Item; o vínculo fica pendente para o dono do Item.
- **Próximo passo:** disponibilizar um dispatch Orca descartável explicitamente isolado e executar
  a prova do envio/reconciliação com IDs sintéticos, sem usar o Item 146 como alvo.

## Não validado

O fallback por Codex autenticado foi executado com um prompt sintético reversível e assinatura
existente. O envio real de `orchestration send` para reconciliar ao voltar o Orca segue sem prova;
a indisponibilidade/retorno e a deduplicação do receptor ainda estão cobertos por simulações e
contrato automatizado com destinatário sintético.
