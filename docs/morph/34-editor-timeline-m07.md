# Editor MORPH — OCE-66 / M07

Este registro cobre a entrega vertical do editor MORPH. O spec OCE-43, a issue OCE-66, `docs/morph/06-decomposicao-e-rastreabilidade.md` e `docs/morph/33-fronteira-ui-telas.md` continuam sendo as fontes de escopo e fronteira.

## Proveniência e reaproveitamento

O Motor MORPH importado permanece sob `engine/motor-morph/`, commit de origem `8ea525b62651d3cd618de88edeed20f969befdf6`. A pasta é gerada; nenhum arquivo do motor foi editado nesta entrega. O manifesto registra a proveniência dos contratos reutilizados:

| Arquivo de origem | Destino importado | Ação | SHA-256 no manifesto |
| --- | --- | --- | --- |
| `pandora/nucleo/producao/linha.py` | `motor_morph/nucleo/producao/linha.py` | renomeado | origem `959f2f1601a5eb6c3cde0972a2c7521af01dd90bde9143d19a53b8a50ef47ef7`; destino `4ef805d3099bad3ae2ca6cb299606f214756c820d577c004eaac3d6552db4269` |
| `pandora/estudios/longo/rotas_linha.py` | `motor_morph/estudios/longo/rotas_linha.py` | renomeado | origem `30e51da17a456ef35926fbcf5a83107cc71ed7e9a85696e934228d66ed29cad7`; destino `ea5df45f5d2c86f0c9ea95ee8f1eb89663a5f8f58f41036ec09a732b33be2ddc` |
| `pandora/nucleo/producao/blocos.py` | `motor_morph/nucleo/producao/blocos.py` | remendado na importação | origem `b30a2bb08f798968c0d7e40aa80bdb7b8c7f7fe5aaf4d430008902b58c95d416`; destino `b79f3652c698af071cdf704e7ca89f79f7188d7228c9cd271878847f5a51245b` |
| `pandora/estudios/longo/rotas_blocos.py` | `motor_morph/estudios/longo/rotas_blocos.py` | renomeado | origem `6c6898cde0e3430d5b0fe180de4d08e6409cf60ea0a3c3d81ab3e7be3273c162`; destino `afe9205a348797015a8909684ad4b7e3358dfc3f39796614c4d6d3f1d9028a29` |

O manifesto completo e `engine/PROVENIENCIA.md` continuam autoritativos para reproduzir a importação.

O editor original não é copiado para o bundle: `interface/` e a interface compilada foram excluídas na importação conforme `engine/PROVENIENCIA.md`. A UI desta entrega é React + TypeScript do Dashboard, usa os tokens MORPH/TARS e fala apenas com `/api/morph/timeline/*`. Os módulos `linha.py`, `rotas_linha.py`, `blocos.py` e `rotas_blocos.py` continuam sendo a origem das regras, do documento `linha_do_tempo.json`, do histórico e das rotas de edição/regeneração do motor.

## Integração M07

- O manifesto do episódio resolve `motor.project_id`; o servidor valida canal/episódio e encaminha ao motor pela `PortaMotor` local autenticada. O navegador não recebe nem chama a porta HTTP do motor.
- Storyboard, blocos e timeline são renderizados a partir do mesmo `documento.sequencias[].clipes`; uma edição relê o documento persistido antes de atualizar a interface.
- A API responde `Cache-Control: no-store`. Toda edição atualiza as três projeções; montagem é marcada pendente apenas quando a operação afeta a saída. Ajustes apenas de rótulo não invalidam a montagem.
- Regeneração encaminha a cena/bloco ao contrato original e responde `202` com dependências pendentes. Isso não afirma que o render terminou. As rotas existentes continuam responsáveis por refazer apenas a cena ou o bloco solicitado e suas etapas seguintes.
- As provas automatizadas usam `MORPH_MOTOR=fake` e dados sintéticos para verificar contrato HTTP, leitura posterior da mesma versão, corte no quadro 3, propriedades, undo/redo e projeções. Elas não substituem validação com um Motor MORPH real configurado.

## Contexto carregado

| Fonte | Versão / revisão | Hash SHA-256 | Uso |
| --- | --- | --- | --- |
| `T:\TARS-BRAIN\02-projetos\TARS-ENGENHARIA\TARS-CONTEXT-ROUTER.md` | Context Router v2; seção 2 | `0155c122f5f907e223ce500732296abd878aac0109da26fb8a6347046eab0353` | Rota CANAIS/MORPH Studio |
| `T:\TARS-BRAIN\03-recursos\SKILLS\tars-context-router\SKILL.md` | índice canônico verificado em 2026-12-08 | `ca5fd441b9c03beabd7037eba944455e7aadc3197feb4a5ed8210f832a737e5a` | Procedimento obrigatório de entrada |
| `T:\TARS-BRAIN\02-projetos\CANAIS\README.md` | arquivo atual lido em 2026-12-13 | `b52c54e1e00f8776d874403bdc117519673e4844831ea3a273c6d6abd531b1bb` | Entrypoint CANAIS; sem produção de episódio real |
| `T:\TARS-BRAIN\02-projetos\TARS-ENGENHARIA\TARS-CONTEXT-ROUTER.md` | seções 5 e 6 | mesmo hash acima | Handoff mínimo, registro e retomada |

## Checkpoint de implementação

- Base: `origin/main` em `62ce40450118ac13cd5bcc6ca9c070d00ab78d8b`; branch isolada `samuelnatan/morph-oce66-timeline`.
- Entrega: editor MORPH nativo ligado ao documento persistido do motor, com projeções sincronizadas, edição, corte, histórico e pedidos de regeneração encaminhados aos contratos originais.
- Evidência local: `npm run test` (180 testes; 175 passaram, 5 condicionais foram ignorados, nenhum falhou); `npm run check --workspace dashboard-tars-web` (lint, TypeScript e 52 testes passaram); `npm run build` passou.
- Lacuna de validação: não havia Motor MORPH real configurado para este workspace. Os testes sintéticos não comprovam execução de render/regeneração nem providers, que ficam pendentes de ambiente real.
- Próxima etapa: revisão independente do PR; não fazer merge nem aprovação neste checkpoint.

## Correções da revisão COMMENTED (2026-12-13)

- Regeneração no motor real: cena consulta `/api/linha/:projeto/miniaturas` e só permite a rota `peca` quando `pode_regerar` é verdadeiro; bloco consulta `/api/blocos/:projeto` e só chama `reprovar` quando o bloco está `pronto`, usando os valores de `blocos.DESDE`. O contrato de `reprovar` é uma decisão de produção ao vivo; blocos já aprovados/montados recebem `409`, pois o motor importado não oferece uma rota genérica de refação por bloco nesse estado. Nenhum sucesso é simulado.
- Pedido contextual da história 73: o servidor resolve o clipe no documento atual, cria um contexto com cena/bloco/quadros/mídia e usa `PortaExecucao`/Orca para enviar uma mensagem ao TARS no Item já ligado ao vídeo. A mensagem pede resposta contextual, sem criar etapa ou worker; sem Item existente a API responde `409`.
- Invalidação: o estado por canal/episódio é salvo na tabela local SQLite `morph_timeline_invalidacoes`, retornado por GET, exibido com dependências e estado e pode ser marcado como visto sem apagar a pendência. Operações sem dependências novas preservam pendências anteriores; invalidações em escopos diferentes são agregadas sem descartar dependências. Essa tabela não escreve no TARS-BRAIN nem na fila/render.
- Inspector: inputs são controlados por rascunhos locais; somente a resposta de persistência atualiza o documento. Em recusa/erro, o rascunho é descartado, o documento é relido e o alerta fica visível com ação de recarga; campos e operações são desabilitados em documento somente leitura.
- Evidências da revisão: `morph-timeline.test.ts` cobre invalidação HTTP persistida, reabertura/consumo, regeneração confirmada, cena/bloco recusados sem contrato válido e contexto ligado a Item sintético; `morph-execucao.test.ts` confere o envio da pergunta pelo adaptador Orca; `TimelineMorph.test.tsx` cobre rascunho controlado, rollback em 409, recuperação, invalidação visível e contexto contextual.
- Verificação local desta correção: servidor compilado e testes HTTP/adaptador focados passaram (6/6); `npm run check --workspace dashboard-tars-web` passou (lint, TypeScript e 53/53 testes); `npm run build` passou. CI do PR será conferida após o fast-forward.
- Limite operacional: Motor MORPH real segue sem validação nesta execução; OCE-64 está usando o executor SamPC para preflight. Esta branch não concorreu pelo executor, não acionou render, serviço pago, Fish nem fila/artefato de produção. Retomar a prova real somente após liberação do coordenador.
