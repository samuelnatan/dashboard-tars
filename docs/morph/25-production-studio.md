# 25 — Production Studio (OCE-58)

Esteira de produção por canal e formato, execução por etapa e por bloco com retomada por hash de entrada, modos Manual, Copilot e Autopilot, portões que só uma pessoa abre e manifesto único por vídeo. Especificação: OCE-43 (histórias 61, 62, 63, 66, 67, 68). Código: `server/src/morph/producao*.ts`; tipos e catálogo em `shared/morph-producao.ts`.

Reaproveita, sem duplicar: Engine port (doc 11), Execution port (doc 13), Channel DNA (doc 22), Arquivos e manifestos (doc 12) e Channel Manager (doc 17).

## Modelo da esteira

Catálogo padrão (história 62), em ordem. Cada passo depende do anterior ativo.

| Passo | Executor | Portão padrão |
| --- | --- | --- |
| briefing, titulos | agente (Execution port) | não |
| roteiro | agente | sim |
| storyboard | agente | não |
| miniaturas | motor (`miniatura`) | sim |
| narracao, sincronia, direcao_visual, ativos | motor (`voz`, `tempos`, `direcao`, `midia`) | não |
| folha_contato | agente | não |
| montagem | motor (`montagem`) | não |
| trilha_mix | agente | não |
| legendas | motor (`legenda`) | não |
| previa_480p, master | render (Render Farm) | sim |
| qa | qa (QA técnico e criativo, doc 28) | não |
| publicacao | humano | sim, fixo |

- Configuração por canal e formato (`16:9`, `9:16`) no TARS-BRAIN, em `canal/esteira-16x9.json` e `canal/esteira-9x16.json` (`contract: morph-esteira`, com `versao`). Sem arquivo, vale a esteira padrão. A gravação exige `autor`, `confirmado: true` e a versão atual (conflito 409); canal legado é somente leitura.
- Cada passo pode ser desativado, ganhar ou perder portão e ter modo próprio. A publicação não sai da esteira, termina a lista, mantém o portão e fica sempre em modo manual.
- Executores `render` e `humano` não rodam sozinhos: uma pessoa registra a conclusão (`concluir`, com referência do arquivo validado). A integração com a Render Farm na esteira é pendência.
- O Motor MORPH importado só produz 16:9: passos do motor em vídeo 9:16 respondem `FORMATO_NAO_SUPORTADO`.

## Modos

| Modo | Passo de agente (IA) | Passo do motor | Autopilot |
| --- | --- | --- | --- |
| manual | recusado (`MODO_MANUAL`): a pessoa faz e registra | roda a pedido | para (`modo_manual`) |
| copilot | só com `confirmado: true` | só com `confirmado: true` | para (`modo_copilot`) |
| autopilot | roda | roda | executa em sequência |

O modo do canal vem da esteira; cada passo pode sobrescrevê-lo.

## Autopilot e portões

`POST …/autopilot` executa os passos elegíveis, em ordem, e para sempre que encontrar:

- portão concluído sem aprovação de uma pessoa (`portao_aberto`);
- passo em outro modo, de pessoa, sem integração ou com formato não suportado;
- passo em execução no Orca (`aguardando_execucao`), falho (`falhou`) ou a publicação (`publicacao_manual`).

O Autopilot nunca aprova portão e nunca publica. Aprovar é `POST …/etapas/<passo>/aprovar` e segue a regra da promoção de memória (OCE-72):

- **Quem aprova é a identidade autenticada do Dashboard** (cabeçalho do Tailscale Serve na origem pública), nunca um nome do corpo. Sem identidade, 403 `IDENTIDADE_NAO_AUTENTICADA`: o portão fica fechado por padrão. Um `autor` no corpo só é aceito se for exatamente a identidade (senão 403 `IDENTIDADE_DIVERGENTE`).
- A identidade precisa estar em `MORPH_APROVADORES` (vazio: 503 `SEM_APROVADOR_CONFIGURADO`; fora da lista: 403 `APROVADOR_NAO_AUTORIZADO`) e o pedido exige `confirmado: true`.
- `entradaHash` é obrigatório (400 `ENTRADA_HASH_OBRIGATORIO`): o hash da entrada que a pessoa revisou. Se a etapa mudou desde então, 409 `ENTRADA_MUDOU` e nada é gravado. A aprovação fica presa a esse hash.
- `concluir` (registro de conclusão por uma pessoa) usa a mesma identidade autenticada.

Não há nenhum caminho de código que grave aprovação fora dessa rota, e a trilha (`GET …/historico`) registra a identidade.

## Retomada por hash de entrada e blocos

- Hash de entrada do passo = SHA-256 canônico de: passo, **preset efetivo** (provedor, modelo e esforço resolvidos pelo centro de conexões, doc 21, para os passos que consomem modelo), executor, etapa do motor, formato, vídeo, hash do DNA vigente da etapa, saída do passo anterior, entrada pedida e hashes dos blocos. Trocar o preset invalida a etapa mesmo com a mesma entrada. O modelo e o esforço efetivos vão no handoff (`limites`) e são gravados na execução.
- Mesma entrada de uma execução concluída: `pulada`, sem chamar a Engine port nem a Execution port. Vale também depois de reiniciar o servidor ou o motor (o livro-razão fica no SQLite e o projeto no disco do motor).
- Entrada nova: o passo roda de novo e os seguintes ficam `desatualizada` (o hash esperado deixou de bater) até serem refeitos. Mudou o DNA ou a saída de um passo anterior, vale o mesmo.
- Blocos: `blocos: [{ id, entrada }]` no pedido. Cada bloco tem hash próprio. Em passo de agente, o handoff leva o **conteúdo** dos blocos que mudaram (“Regenerar só os blocos” + texto de cada um); os reaproveitados vão só pelo id (“Manter”). Bloco acima de 4000 caracteres (ou soma acima de 20000) é recusado com 400 `BLOCO_GRANDE`: nada é cortado em silêncio. A Engine port não tem API por bloco: passo do motor roda a etapa inteira quando qualquer bloco muda e o registro por bloco fica como evidência. `forcar: true` ignora o hash.

## Manifesto único

`GET …/videos/<id>/manifesto` devolve a visão reconciliada do vídeo (um ID, um manifesto): `episodio.json` do TARS-BRAIN (via módulo de arquivos), projeto do motor (Engine port) e estado da esteira, com `divergencias`: `MOTOR_ID_DIVERGENTE`, `PROJETO_AUSENTE_NO_MOTOR`, `ESTEIRA_DIVERGE_DO_MOTOR`, e erros de `validar` (`MOTOR_DIVERGENTE`, `ID_INCONSISTENTE`). É somente leitura: a gravação do manifesto canônico no episódio depende da migração (OCE-76), por isso o Jardim Vertical não é tocado. A produção só começa para um episódio que já tem manifesto.

## API

Base `/api/morph/producao`. GET atrás da validação de Host; POST exige o cabeçalho do painel e a origem.

| Rota | Efeito |
| --- | --- |
| `GET /etapas-padrao` | catálogo |
| `GET`, `POST /canais/:canal/esteiras/:formato` | ler e gravar a esteira (`16x9`, `9x16`) |
| `POST /canais/:canal/videos/:video/iniciar` | abre a produção (`formato`) |
| `GET /canais/:canal/videos/:video` | passos, situação, portões, próximo passo |
| `POST …/etapas/:etapa/rodar` | roda um passo (`confirmado`, `entrada`, `blocos`, `forcar`) |
| `POST …/etapas/:etapa/concluir` | uma pessoa registra a conclusão (`autor`, `confirmado`, `referencia`) |
| `POST …/etapas/:etapa/aprovar` | uma pessoa aprova o portão |
| `POST …/autopilot` | executa até o primeiro portão ou parada |
| `GET …/manifesto`, `GET …/historico` | manifesto reconciliado; trilha de eventos |

## Testes

- `server/test/morph-producao.test.ts` (HTTP, motor e Execution port falsos): Autopilot atravessa a esteira inteira e para em cada portão, nada é aprovado sem pessoa, a publicação nunca roda; modos por canal e por passo; retomada por hash e regeneração parcial por bloco; manifesto e divergências.
- `server/test/morph-producao-smoke.test.ts`: Engine port real (adaptador HTTP, supervisor e processo do motor) sobre um projeto 16:9, mostrando que a etapa com a mesma entrada não chama o motor, inclusive depois de reiniciá-lo. O processo é o motor de fixture (mesmo protocolo, sem Python nem provedores, nenhuma chamada paga). É pulado, com o motivo, se a fixture ou o Node faltarem ou se o motor não ficar ligado.

## Pendências

- Smoke contra o motor Python importado (precisa de ambiente com dependências e de cuidado com provedores pagos).
- Integração do passo `previa_480p` e `master` com a Render Farm (doc 14) e entrada pela esteira no Review Center (doc 19).
- Gravar o manifesto canônico no episódio e a esteira no Jardim Vertical após a migração (OCE-76).
- Interface web de entrada e retomada por canal e episódio (OCE-58), com leitura do DNA vigente e do estado salvo; timeline, execução de etapas e revisão continuam fora deste escopo.
- Ligar o roteiro aprovado ao projeto do motor (`texto` na criação do projeto) e blocos nativos no motor.
