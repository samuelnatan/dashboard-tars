# Creative Memory (OCE-72)

Módulo `server/src/morph/memoria*` (núcleo e rotas). Aprendizados por escopo no TARS-BRAIN, pela Brain port (doc 17), com evidência, tipo, origem e data; ver, editar, desativar e desfazer; promoção para escopo mais amplo só com aprovação explícita. O conteúdo dos aprendizados é dado: nunca é executado nem tratado como instrução, e a API de contexto devolve esse aviso.

## Escopos

| Escopo | Chave | Onde fica | Escrita direta |
| --- | --- | --- | --- |
| `producao` | canal + produção | `02-projetos/CANAIS/<pasta>/canal/memoria.json` | sim |
| `estilo` | canal + estilo | idem | sim |
| `etapa` | canal + etapa | idem | sim |
| `canal` | canal | idem | sim |
| `global_morph` | nenhuma | `04-memoria/morph/aprendizados/global-morph.json` | não: só por promoção aprovada |
| `global_tars` | nenhuma | `04-memoria/morph/aprendizados/global-tars.json` | não: só por promoção aprovada |

Estilo e etapa são qualificados pelo canal de onde veio o feedback, então nada de um canal chega a outro: `GET /contexto` devolve global TARS, global MORPH e, só do canal pedido, canal, estilo, etapa e produção. Isso segue a regra do Context Router (seção 8): aprendizado no menor escopo válido (tarefa, marca, projeto, domínio/global); feedback local se registra direto; promover para regra mais ampla exige aprovação do Samuel. O canal é achado pelo `channel_id` (API de arquivos, OCE-60); canal inexistente dá 404.

Largura para promoção: produção, estilo e etapa (1) < canal (2) < global MORPH (3) < global TARS (4). O destino precisa ser mais amplo que a origem; promover para canal só vale dentro do mesmo canal.

## Aprendizado

`id`, `escopo`, `texto`, `tipo` (`explicito`: dito pelo Samuel; `inferido`), `evidencia` (`fonte` e `referencia` ou `trecho`; obrigatória), `origem` (`feedback`, `aprovacao`, `rejeicao`, `correcao`, `manual` ou `promocao`, com autor, data e, quando houver, revisão, hash e aprovador), `ativo`, `versao`, datas e `historico`. Cada mudança acrescenta um registro com o estado anterior; `desfazer` restaura o estado do último registro ainda não desfeito (e, repetido, volta passo a passo; desfazer a criação retira o aprendizado de circulação) e o histórico é preservado. Autor é sempre informado: nada é atribuído a ninguém por padrão. Regra global não se edita direto (`EDICAO_GLOBAL_EXIGE_APROVACAO`): edita-se uma cópia local e promove-se; desativar e desfazer continuam possíveis.

## Promoção com aprovação

`POST /promocoes` só registra o pedido (`pendente`, com a versão do aprendizado); não promove. `POST /promocoes/<id>/decisao` exige: aprovador da lista `MORPH_APROVADORES` (sem lista, 503: tudo fica pendente), `confirmado: true`, `aprovadoPor` diferente de quem pediu e a `versao` exata do aprendizado que foi vista. Se o aprendizado mudou depois do pedido, o pedido velho é superado e a decisão dá 409. Aprovar cria uma cópia no escopo de destino (origem `promocao`, com `promovidoDe` e aprovador); rejeitar não muda nada. Nenhuma decisão é registrada em nome de ninguém. Limite: sem autenticação de identidade, a lista de aprovadores é um controle de processo, não criptográfico; autenticar o aprovador entra com o shell (OCE-51).

## Review Center

Aprovação, rejeição e correção do Review Center viram aprendizado da produção (`producao`): `aprovado` → origem `aprovacao`, tipo `inferido`; `reprovado` → `rejeicao`; `alteracoes_solicitadas` → `correcao`; texto vindo de comentário do revisor é `explicito`. O gancho fica na rota de feedback depois que a decisão foi aceita e nunca atrapalha o Review Center (falha na memória é descartada). A chave `review:<revisão>:<artefato>:<requisição>` torna o registro idempotente. A revisão precisa ter canal (`sem_canal` é ignorada) e o `canal_id` dela precisa ser um canal conhecido do MORPH. `POST /decisoes-review` aceita o mesmo registro por API.

## MORPH.md

`GET /indice` gera o índice (escopos, arquivos e quantidade de ativos; sem o texto dos aprendizados) e não escreve nada. `POST /indice` com `confirmado: true` grava `MORPH.md` na raiz do TARS-BRAIN pela Brain port (`escreverTexto`, fora de `PortaBrain` para não quebrar outras implementações), mas só com `MORPH_INDICE_ESCRITA=1`. A criação real do `MORPH.md` no TARS-BRAIN fica para a migração (OCE-76); nesta issue nada foi criado nem alterado nele, e os testes usam raiz de fixture. Os arquivos de memória só nascem na primeira escrita explícita.

## API

Base `/api/morph/memoria` (atrás da validação de Host; POST exige `x-painel`, origem e JSON): `GET /aprendizados?tipo&canal&producao&estilo&etapa&inativos=1`, `GET /aprendizados/<id>`, `POST /aprendizados`, `POST /aprendizados/<id>/(editar|desativar|reativar|desfazer)`, `GET /contexto`, `POST /promocoes`, `GET /promocoes?estado=`, `POST /promocoes/<id>/decisao`, `POST /decisoes-review`, `GET|POST /indice`. O SQLite guarda só o índice de ids (`morph_memoria_indice`, reconstruível) e as promoções (`morph_memoria_promocoes`).

## Testes

`server/test/morph-memoria.test.ts`, pela API HTTP com TARS-BRAIN de fixture: aprendizado de canal não vaza (listagem, contexto e arquivo); validações; editar, desativar e desfazer em cadeia; promoção sem aprovação recusada (sem confirmação, aprovador não autorizado, autoaprovação, versão velha, sem aprovadores configurados); aprovação válida chegando ao global e visível a outro canal; rejeição; Review Center com tipo, origem e idempotência; índice somente leitura e escrita desligada por padrão.

## Pendências

- Criar o `MORPH.md` e os arquivos globais no TARS-BRAIN real: migração (OCE-76).
- Identidade autenticada do aprovador e tela de aprovação: shell (OCE-51).
- Mapear o `canal_id` do Review Center para o canal do MORPH quando diferirem (por exemplo, o Jardim Vertical legado, até a migração).
- Consumo da memória pelo DNA e pelos prompts das etapas (`GET /contexto`): OCE-57 e etapas.
