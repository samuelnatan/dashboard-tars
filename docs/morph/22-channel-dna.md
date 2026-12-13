# Channel DNA versionado e compilador por etapa (OCE-57)

Módulos `server/src/morph/dna*` e `shared/morph-dna.ts`. Reaproveitam o Brain port e `Canais` (OCE-56, `17-channel-manager.md`) e o padrão de versões imutáveis com hash (OCE-67, `19-rascunho-e-revisoes.md`). O DNA é um documento por canal; a revisão de produção já tem o campo `dnaVersao`, que passa a apontar para a versão daqui.

## Onde cada coisa mora

| Dado | Local | Motivo |
| --- | --- | --- |
| Versão do DNA (imutável) | TARS-BRAIN: `CANAIS/<NN-slug>/canal/dna/dna-vNNNN.json` | Fonte de verdade do conteúdo |
| Ponteiro da vigente | TARS-BRAIN: `canal/dna/vigente.json` (`versao`, `hash`) | Vigência por id explícito, nunca por data |
| Rascunhos (propostas) | SQLite `morph_dna_rascunhos` | Estado operacional até a decisão |
| Versão usada por execução e produção | SQLite `morph_dna_usos` (chave: execução) | Índice; liga vídeo, etapa, versão e campos |

## Schema (`contract: "morph-dna"`, `schema_version: 1`)

Versão: `channel_id`, `versao` (inteiro sequencial), `parentVersao`, `origem` ∈ {`MANUAL`, `FEEDBACK`, `IMPORTACAO`}, `aprovadoPor`, `criadoEm`, `nota`, `camposAlterados`, `secoes`, `hash` (sha256 do JSON canônico sem o próprio `hash`). Criada sem sobrescrever; ao ler o hash é recalculado e um registro alterado dá 409 `DNA_ADULTERADO`.

Seções da missão (21): `marca`, `identidade_editorial`, `publico`, `tom`, `estruturas_narrativas`, `ganchos`, `retencao`, `identidade_vocal`, `direcao_de_arte`, `estilos_visuais`, `tipografia`, `cores`, `composicao`, `motion`, `transicoes`, `sound_design`, `componentes`, `regras_de_publicacao`, `estrategia_comercial`, `workflow`, `aprendizados`.

Cada seção tem `texto` (até 4000 caracteres), `regras` (até 50 linhas) e `parametros` (nome `[a-z0-9_]`, valor texto, número, booleano ou lista de textos). Mudanças são parciais: `texto` e `regras` substituem; `parametros` mescla e `null` apaga.

## Compilador por etapa

`compilarDna(secoes, etapa, versao)` é puro. Cada etapa consome seções fixas (`etapasDna` em `shared/morph-dna.ts`): roteiro, voz, tempos, direcao, midia, legenda, render_cenas, montagem e miniatura. Saída: `parametros` (`<seção>.<nome>` com `fonte`), `trechos` e `prompt` (texto e regras viram trechos), `campos` (**quais campos alimentaram este passo**) e `secoesVazias` (o que falta para a configuração surtir efeito). Alterar um campo muda o parâmetro ou o prompt da etapa; os testes conferem isso.

## Rascunho e aprovação

Mudança vinda de feedback ou de IA só entra por `POST dna/rascunhos` e fica `aberta`; o DNA vigente não muda. Só `POST dna/rascunhos/<id>/aprovar` com `autor` (pessoa nomeada) e `confirmado: true` cria a versão, com `origem` do rascunho e `aprovadoPor` = autor. Sem autor ou sem confirmação, 400; base que não é mais a vigente, 409 `BASE_DESATUALIZADA` (o rascunho segue aberto, nada é mesclado sozinho). `POST dna/versoes` (edição direta) aceita só `MANUAL` e `IMPORTACAO`, com os mesmos requisitos. Nada é registrado automaticamente em nome de alguém. Gravações são serializadas por canal (uma vence quando a base é a mesma).

## Versão registrada na execução e na produção

`POST dna/etapas/<etapa>/executar` compila o DNA vigente, o anexa ao handoff da Execution port (OCE-53) e grava em `morph_dna_usos` a versão, o hash e os campos usados daquela execução. `GET dna/usos?videoId=` lista, por etapa, a versão com que cada passo do vídeo rodou. Uma execução aberta repetida mantém a versão com que saiu. Canal sem DNA vigente (409 `SEM_DNA`) ou legado (409) não executa.

## Jardim Vertical (legado)

Fica somente leitura até a migração (OCE-76). `GET dna` devolve uma visão do `canal-dna.json` mapeada para as seções (`versao: 0`, `origem: "legado"`), a compilação funciona sobre ela, e versão, rascunho e execução respondem 409. Nada é gravado.

## API

Base `/api/morph/canais/<id>/dna`: `GET /`, `GET versoes`, `GET versoes/<n>`, `POST versoes`, `GET|POST rascunhos`, `GET rascunhos/<id>`, `POST rascunhos/<id>/aprovar`, `POST rascunhos/<id>/rejeitar`, `GET etapas`, `GET etapas/<etapa>/compilar[?versao=]`, `POST etapas/<etapa>/executar`, `GET usos[?videoId=]`.

## Testes

`server/test/morph-dna.test.ts` (API HTTP, TARS-BRAIN de fixture, SQLite temporário e Execution port fake) e `morph-dna-real.test.ts` (leitura do DNA real; define-se `MORPH_BRAIN_REAL` com a raiz do TARS-BRAIN, sem ela é pulado).

## Pendências

- Identidade autenticada de quem aprova (hoje `autor` vem do cliente, como na OCE-67).
- Registrar `dnaVersao` automaticamente nas revisões de produção quando a esteira (M05) criar revisões de IA.
- Migração do Jardim Vertical para o schema do MORPH (OCE-76); interface do DNA e da visão "quais campos alimentaram".
