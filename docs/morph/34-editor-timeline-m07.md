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

## Validação real OCE-66 — tentativa de retomada (2026-12-13)

- Autorização do proprietário registrada: Samuel confirma que todos os assets dentro da pasta Jardim Vertical estão aprovados. A seleção planejada permanece EP04 por ser o candidato não-EP03 com narração real existente e assets de cena Pexels identificados; EP05 usa imagens ilustrativas geradas e EP06 não apresenta fixture de mídia no inventário já lido. Nenhum asset foi copiado ou usado nesta tentativa.
- Preflight desta sessão: `ssh sampc` respondeu `SamPC`; porém o drive `T:` não está montado no Samnote (os caminhos `T:\TARS-BRAIN\02-projetos\CANAIS\Jardim Vertical` e `T:\morph-oce64-validation-20261213\data\painel.db` não existem nesta sessão). No SamPC, `C:\Users\Sam-PC\morph-trabalho\render-farm\oce64-validation-20261213\data\painel.db` também não existe. Assim não foi possível localizar o DB canônico isolado, fazer backup consistente/clone, ler hashes atuais dos arquivos de origem, nem confirmar executor/render ativo nesta retomada.
- Nenhum DB, projeto, asset, render recebido, instalação oficial ou arquivo de produção foi alterado; nenhum render, chamada paga, provider ou voz foi acionado. Nenhum teste de editor foi executado e não há evidência de resultado persistido, revisão, invalidação, regeneração ou preview nesta tentativa.
- Próximo requisito para retomar: restaurar no Samnote a montagem/leitura de `T:` para as pastas de canal e validação autorizadas, ou informar os caminhos atuais equivalentes somente leitura; localizar o DB OCE-64 canônico intacto no SamPC/compartilhamento e comprovar ambos os caminhos antes de prosseguir. O caminho remoto anotado no checkpoint anterior está ausente agora. Item 146 não foi editado por este worker; o registro segue aqui para espelhamento pelo proprietário/coordenador.

## Validação real OCE-66 — preflight fixture EP05 (2026-12-14)

- A fixture aprovada fornecida pelo coordenador está em `C:\Users\Sam\AppData\Local\Temp\morph-oce66-fixture-20261214`. O vídeo recebido `EP05_PREVIA_SOUND.mp4` confere com SHA-256 `4E6F9319873DFC73CE507E65995ED98D1399AC31212D9C5425FBB2F4BD7E4A11`; `ffprobe` leu H.264, 854×480, 25 fps e AAC LC estéreo 44,1 kHz, duração 552 s (9m12s). `ffmpeg -v error` decodificou vídeo + áudio até null sem erro; as 29 partes MP3 também decodificaram 29/29 sem erro. O hash e os 29 hashes de destino estão em `OCE66-preflight.json` dentro do scratch; os hashes fonte/destino haviam sido conferidos pelo coordenador, não foram relidos da fonte nesta sessão.
- Preflight SamPC por SSH: host respondeu `SamPC`; a instalação existente está em `C:\Users\Sam-PC\morph-trabalho\ctr_motor\motor-morph`, com runner `C:\Users\Sam-PC\morph-trabalho\ctr_motor\iniciar-motor.py`. A pasta existente OCE-64 contém dados, token e projetos de validação anteriores; permaneceu intocada. Nenhum processo correspondente a render/Motor/executor foi encontrado na checagem remota; nenhum executor foi iniciado.
- Bloqueio de integração: `server/src/morph/motor-http.ts` faz as chamadas de editor para `http://127.0.0.1:<porta>`; `server/src/morph/supervisor.ts` escolhe a porta local e executa `spawn(exe,args)` local; `server/src/morph/index.ts` usa `MORPH_COMANDO` somente como substituição de comando, sem transporte SSH ou encaminhamento de porta. A instalação SamPC e o executor OCE-64 são processos remotos separados; não há nesta configuração um backend de editor que acesse a API real pela conexão SSH. Iniciar o servidor do motor no SamPC não atenderia o endpoint loopback do backend local; a opção `MORPH_COMANDO` também não provisiona a porta/token remotos nem túnel. Não foi criada ponte, wrapper ou mudança de código para simular esse suporte.
- Nenhum projeto/DB novo foi criado, pois a rota do editor real não consegue alcançar o motor remoto sem configuração/adaptador SSH que falta. Nenhuma edição, revisão/restauração, invalidação, regeneração ou preview foi executada; nenhuma mudança foi feita no DB canônico, produção, motor instalado ou render recebido. Nenhum fake, API paga, Fish, Google, voz ou provider foi usado.
- Para desbloquear a validação: fornecer/autorizar uma configuração de backend remoto que faça o tunnel/provisionamento da porta e credencial efêmera de validação para o Motor SamPC, ou uma instalação isolada do Dashboard no SamPC ligada ao motor/dados scratch; manter o renderer serial e o DB exclusivo scratch. O scratch da fixture e `OCE66-preflight.json` foram preservados para continuação. Item 146 não foi editado por este worker; o coordenador/proprietário deve espelhar o checkpoint.

## Decisão de transporte OCE-66 / OCE-68 (2026-12-14)

A retomada solicitou reaproveitar a Render Farm SSH para operações do editor. Inspeção do contrato existente confirmou que ele não pode transportar essas operações com segurança sem uma extensão de protocolo:

- `server/src/morph/fila.ts` aceita somente as etapas `render` e `amostra`; os schemas de entrada e chave idempotente foram definidos para jobs de arquivo.
- `server/src/morph/executor.ts` copia projeto remoto para uma pasta de trabalho por job/cerca, executa `rodarEtapa` para `render` ou um fluxo fechado de amostra, valida mídia por ffprobe/áudio/hash e conclui devolvendo apenas o relatório do arquivo. A cópia do projeto não é reconciliada como documento editado.
- `server/src/morph/fila-http.ts` e `docs/morph/14-render-farm.md` expõem reivindicação, heartbeat, log, concluir arquivo e falhar; lease/cerca/idempotência/cancelamento são controles de render, não um RPC de API MORPH.
- `server/src/morph/motor-http.ts` implementa `lerLinha`, editar, undo/redo e regen como chamadas JSON síncronas ao Motor. `timeline-rotas.ts` espera resposta do motor para reler o documento e depois gravar invalidação local.

Menor contrato que falta: uma operação de editor tipada e allowlisted, executada pelo executor SSH serial sob o lease/cerca existentes, com correlação/idempotência e cancelamento; deve retornar estado JSON de timeline/revisão (ou artefato de saída com SHA-256) pelo canal autenticado e somente ser aplicado ao modelo de validação local se a cerca ainda for válida. Para preview pode retornar arquivo com o validador/recebedor atuais. Para edição/regeneração, precisa definir commit/readback e recuperação após perda do lease; o render executor atual apaga sua cópia bem-sucedida e não transporta diff de projeto. Sem esse contrato, chamar endpoints privados do Motor por túnel paralelo, usar uma fila distinta ou tratar render como operação de edição ignoraria os controles existentes.

Conforme a condição de parada da tarefa, não foi implementado adaptador nem alterado o código de fila; não foram criados testes novos, executados checks para mudança de transporte ou aberto/atualizado PR. Nenhuma tentativa de engine foi feita nesta fase. Permanecem preservados o checkpoint/preflight anterior e os dados canônicos; a fixture scratch segue intacta. Retomar após definição/aprovação do contrato de job de editor na fila existente e sua resposta/commit sob fencing.

## OCE-66 remoto — reconciliação com a decisão de transporte (2026-12-14)

A `origin/main` foi reconciliada por merge normal, preservando o preflight e os checkpoints OCE-66 existentes. O mapeamento do pedido para o contrato atual é:

| Requisito | Contrato atual | Limite encontrado |
| --- | --- | --- |
| snapshot imutável + operationId/hash/assets | `JobRender` (`etapa`, `entradas`) e `FilaRender.enfileirar`; entradas canônicas limitadas a 20.000 caracteres e chave idempotente derivada de `{etapa, entradas}` | não há tipo editor, schema do snapshot, upload de assets nem limite/hash de bytes de entrada |
| lease/heartbeats/fencing | rotas executor em `fila-http.ts`; `FilaRender.reivindicar/heartbeat/registrar/concluir/falhar` | implementação existente cobre lease do job, não valida revisionId/inputHash contra o documento atual |
| executor SSH único e offline | `Despachante.verificar` consulta `temTrabalho`, testa `lancador.disponivel` antes de lançar; a fila só consome tentativa em `reivindicar` | reutilizável para o novo job tipado |
| execução | `ExecutorRender.executarJob` aceita `render` (cópia de projeto remota + etapas Motor MORPH) e `amostra` (fluxo fechado); outros valores falham definitivamente | não consome snapshot de timeline, scene IDs ou asset manifest |
| artifact/receive | `SaidaRender`/`RelatorioArquivo`, `Recebedor.receber`, `TransferidorSsh`, manifesto/hash e prefixo de saída | flow recebe arquivo validado, mas metadata de job/revisão não entra no registro da prévia do editor |
| editor local/staleness | `TimelinePersistencia` persiste invalidações; `timeline-rotas.ts` chama `MotorHttp` e relê o documento | não existe store local de snapshot/revisões/job de editor; não há gate de stale result no commit |
| cancelamento | `FilaRender.cancelar` remove executor/lease; `ExecutorRender` consulta heartbeat, cancela Motor na perda do lease e o processo remoto encerra ao fechar SSH | precisa preservar isso quando adicionar a nova operação |

O requisito novo é executável como extensão da fila canônica, mas não existe ainda como contrato implementado no código integrado. Para fechar de ponta a ponta são necessárias novas peças acopladas: schema pequeno e validado de job editor; canal autenticado/streaming para staging dos assets exatos do Samnote sem colocar bytes grandes em `JobRender.entradas`; branch executor que materialize snapshot+assets em cópia descartável, invoque o Motor MORPH e devolva um artifact; e tabela/API local que vincule job a revisionId/inputHash e marque stale sob comparação atômica com a revisão atual. Os tipos/rotas existentes não oferecem esse canal de assets ou a fonte local do snapshot, portanto ainda não é seguro marcar essa implementação como pronta nem iniciar render real.

Nesta retomada não houve alteração de aplicação, testes novos, checks, PR ou chamada ao Motor; a mudança funcional de infraestrutura não foi implementada. A fixture EP05 e o preflight anterior permanecem intactos. A revisão do mapeamento está registrada para orientar a extensão autorizada no mesmo queue/SSH/receiver, sem duplicar fila ou migrar armazenamento canônico.

## OCE-66 Render Farm adapter (2026-12-14)

Implementação de retomada: o servidor local agora aceita jobs tipados `editor` na mesma `FilaRender`, vinculando operationId, projectId, revisionId/hash e inputHash a uma revisão OCE-67 imutável; o snapshot tem limite de 2 MB e os assets são admitidos apenas por ID/SHA presentes naquela revisão e no blob store local OCE-67. O SamPC baixa cada asset através da rota autenticada já usada pelo executor, sob lease+cerca, para uma cópia descartável do projeto; cancelamento usa a fila existente e seu heartbeat interrompe o processo remoto. A recepção usa o fluxo OCE-69 existente, exige 854x480 e áudio quando presente; o status relê a cabeça OCE-67 e omite resultado se revisionId/hash ficaram obsoletos. A API nova fica sob `/api/morph/timeline/<canal>/<episodio>/editor-jobs`; o documento do Motor e as revisões continuam persistidos pelo Samnote e não são gravados pelo executor.

Testes focados cobrem schema/hash/allowlist, deduplicação, revision stale, rejeição de artifact com SHA divergente, fencing/cancelamento, espera offline sem consumir tentativa e fluxo existente de recebimento. Durante o primeiro teste de empacotamento foi encontrado e corrigido import transitivo de SQLite no executor; validação final ainda está em andamento. O pacote remoto executa preview/regeneração somente se o projectId já existir no diretório isolado do Motor MORPH; isso e o material OCE-67 allowlisted precisam ser montados no scratch antes do render real. A tela React atual ainda não fornece um fluxo de captura/envio de revisão OCE-67; a rota tipada está pronta, mas não se declara UI end-to-end validada.

Esta alteração não autoriza merge. O PR de integração deve permanecer draft até CI verde e revisão independente do head exato; a prova EP05 real continua pendente até existir projeto scratch SamPC/OCE-67 com os hashes permitidos, sem tocar no canal oficial.

### Check final do adaptador

`npm run typecheck` e `npm run build` passaram. O pacote de executor foi conferido sem dependência de SQLite; testes focados de fila/editor/HTTP passaram (editor: schema/hash/allowlist, idempotência, revision stale, SHA divergente, API create/status/cancel e offline sem tentativa; Render Farm HTTP: 15/15, incluindo bloqueio de enqueue editor genérico). O build mantém apenas os avisos de bundle grande e dynamic import ineficaz já existentes. CI hospedado e revisão independente do head permanecem pendentes do draft PR.

## OCE-66 UI do editor e fixes do review — PR #62

Em resposta ao review do head `8effc695b71e30ea0f8d3dfb44a4a7ad8cd3e197`, foram endereçados os dois P2: fetch de artefato agora chama o gate de status OCE-67 no momento da requisição, revalida head/hash e devolve 409 `PREVIEW_STALE` antes de abrir/streamar arquivo; staging calcula tamanho de cada asset e agregado antes da rota do executor retornar bytes que serão codificados em base64, com rechecagem de tamanho/SHA. Limites: 64.000.000 bytes por asset e 96.000.000 no manifesto, inferiores ao teto da requisição de assets do executor.

A UI React agora prepara snapshot do estado atual e manifesto por ID/SHA OCE-67, preserva o draft ao criar revisão, submete ao job editor da fila canônica, consulta status/progresso, cancela e só monta o preview recebido enquanto o status/revisão continuarem atuais. Um registro de retry em `sessionStorage` reaproveita revisão, operationId e inputHash após falha de transporte para evitar nova renderização. A timeline integra o algoritmo original de snap, aparo e resolução de colisão adaptado de `engine/motor-morph/interface/src/telas/linha/regras.js` (import commit `8f5ee83`, origem fixada `8ea525b62651d3cd618de88edeed20f969befdf6`); copyright/SPDX permanecem no adaptador. A estrutura `Editor.jsx`/`Pistas.jsx` existe, mas chama `useLinha`, `linhaApi` e o modelo `pecas` do engine; ela não foi transplantada diretamente porque isso contornaria a persistência/revisão OCE-67. As vistas React TARS storyboard/blocos e o inspetor MORPH permanecem como componentes do Dashboard com adapter ao documento compartilhado. Não foi incorporada marca, asset, pacote pago ou OmniVoice.

Testes adicionados/corrigidos cobrem fetch stale, limites por arquivo/agregado, preservação de draft, offline sem tentativa/idempotência e fluxo UI de criação de snapshot, preview e regeneração. Neste checkpoint não foi feita chamada ao Motor real; EP05 permanece apenas fixture scratch preparada. Dependem do push desta revisão, CI verde e review independente do head exato, além de um DB/projeto OCE-67 descartável com os assets EP05 para executar o preview serial. PR #62 fica draft e não deve ser mergeado antes desses gates.

Tentativa de retomada real (2026-12-14): o diretório scratch local confirmado contém `EP05_PREVIA_SOUND.mp4` e `voice-parts/`; o preflight/hash informado anteriormente foi preservado e não repetido. SSH não autenticou: `ssh -o BatchMode=yes -o ConnectTimeout=5 SamPC ...` terminou com `sam@sampc: Permission denied (publickey,password,keyboard-interactive).` Não foram lidos `.env`/segredos nem alterados arquivos originais, DBs, canal ou render recebido; por isso não foram criados DB scratch/projeto nem houve fila, job, preview, ffprobe/decode ou QA visual real nesta retomada. Próximo passo estritamente mecânico: tornar disponível a identidade SSH autorizada da sessão Samnote para o alias já resolvido `SamPC`, então confirmar host/executor sem job concorrente e executar o ciclo no DB scratch descartável depois de CI verde e review independente final.

Revalidação de transporte a pedido do coordenador (2026-12-14): `ssh -G sampc` saiu com código 0; saída permitida/sanitizada: `user Sam-PC`, `hostname sampc`, `port 22`, `batchmode no`, `identitiesonly yes`, `connecttimeout 8`. `IdentityFile` foi omitido da saída. `ssh -o BatchMode=yes -o ConnectTimeout=8 sampc hostname` saiu com código 0 e imprimiu `SamPC`. Portanto o alias operacional autentica e alcança o host; não executei processo de render, preflight de DB nem Motor porque a lista GitHub ainda só mostra review do head anterior `8effc695`, e a orientação exige revisão independente do head final primeiro. O PR #62 segue draft.
