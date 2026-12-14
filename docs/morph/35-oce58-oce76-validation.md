# OCE-58 / OCE-76 — entrada do Production Studio e fixture isolada EP05

Checkpoint local: 2026-12-13 23:59 -03. A implementação fecha a entrada do Production Studio no MORPH; a preparação OCE-76 descrita aqui é uma fixture scratch reversível, não uma migração de produção.

## Production Studio (OCE-58)

`web/src/telas/StudioProducao.tsx` abre o canal e um episódio existente pelos endpoints canônicos de arquivos, mostra a origem/versão/hash do Channel DNA e os campos compilados para roteiro, e inicia ou retoma a esteira pela API normal. A tela carrega o estado persistido, apresenta os portões humanos e mantém o link de proveniência/licenças. Um canal legado continua somente leitura e o 409 da API é exibido ao usuário. Não foram portados controles de timeline, chat, fila, execução de etapa ou publicação do Pandora.

Comparação consultada: commit Pandora `8ea525b62651d3cd618de88edeed20f969befdf6`, arquivos `interface/src/telas/projetos/EmProducao.jsx`, `Projetos.jsx` e `interface/src/telas/projeto/*`. A implementação MORPH usa endpoints e manifestos do Dashboard. A origem/licença continua referenciada na tela existente de proveniência e licenças; nenhum código do Pandora foi copiado.

Verificação da UI no host Dashboard contra o root scratch:

- O canal mostrado é `jardim-vertical-em-casa`; DNA compilado: versão 1, hash `0ae07968c01f8aee7e1c7fcfe1048d4044fa49ac29147766ea2c6c76c93a5d78`.
- Episódio de smoke: `jvc-studio-check-1797216309213`. Produção `16:9` e os 17 passos foram lidos depois de reiniciar o backend; a UI mostrou “Retomar produção”, próximo passo `briefing` e os portões pendentes. A linha `morph_prod_videos` continua no DB scratch.
- Evidências visuais estão em `evidence/studio-after-reopen-desktop.png` e `evidence/studio-after-reopen-mobile.png` na raiz scratch documentada abaixo.
- `npm run lint -w web`, `npm run typecheck -w web`, `npm run test -w web -- StudioProducao.test.tsx` (2/2) e `npm run build -w web` passaram. O build mantém avisos preexistentes de chunk acima de 500 kB e importação dinâmica ineficaz em `LeitorMarkdown.tsx`.

## Raiz de validação OCE-76 e EP05

Raiz exclusiva: `C:\Users\Sam\AppData\Local\Temp\morph-oce58-validation-20261213-234508`; banco exclusivo: `C:\Users\Sam\AppData\Local\Temp\morph-oce58-validation-20261213-234508\state\painel.db`. Não há junctions, symlinks ou reparse points no scratch. A API listou o canal e os dois episódios, unindo o manifesto canônico à cópia legada por `legacy_paths`.

IDs confirmados nos documentos canônicos: canal `jardim-vertical-em-casa`; EP05 `jvc-ep005`. O nome físico confirmado na fonte é `episodios/05-folhas-amarelando` (não `05-folhas-amareleando`). SHA-256 de origem e cópia conferidos:

| Fonte somente leitura | SHA-256 |
| --- | --- |
| `canal/canal-dna.json` | `7ea01cf0d4bcb85d48410c5418431cd9cd8d7433f931110e8840f5f97828561b` |
| `episodios/05-folhas-amarelando/episodio.json` | `cd57b60c31e9955686f7cfcfcb33ee3993b2c66053aeaedd44917530142f95da` |
| `episodios/05-folhas-amarelando/DOCS/BRIEF.md` | `429be5957516bfb59068700795198e527a3cecd0a583aa93a8aaccd83c41758b` |
| `episodios/05-folhas-amarelando/DOCS/TITULOS-E-DESCRICAO.md` | `35d455e90092e1f6166890477c333d92a3d43b2dd8c6f7677577f3237b623383` |
| `BANCO/catalogo.json` | `dd5531098700dc263c8e244211b471758b09bad619a1fe7b08b7bb2879321527` |

O manifesto bruto foi copiado sem alteração para a pasta legada scratch. A fixture canônica em `episodios/jvc-ep005/episodio.json` preserva os campos da fonte e acrescenta os campos do contrato OCE-76 `contract: morph-episodio`, `schema_version: 2`, `legacy_paths` e `motor.project_id`. Hash do manifesto canônico scratch: `fef125094e08303edd2eced47683961fb8be1ee9e0440acc6c99b04b3ab141ba`. O ID do projeto foi criado pela API do Motor MORPH no diretório de dados scratch, sem executar etapas: `20261214-001040-jardim-vertical-com-folhas-amarelas-como`.

O DNA v1 scratch foi derivado mecanicamente do `canal-dna.json`, sem inventar seções; seu registro e SHA estão em `MORPH-VALIDATION-PROVENANCE.json`. No EP05 de origem `active_version` é `null` e não há `motor.project_id`; por isso a fixture não afirma uma revisão oficial nem altera o manifesto original.

## Timeline scratch derivada da lista autoritativa

O material veio somente de `episodios/05-folhas-amarelando/_WORK/previa-v001`. A lista literal `concat_list.txt` foi preservada em `_WORK/source/concat_list.txt`; SHA-256 `b92e790b9844b9e4e8f95ac792a6a9da36eb62c37bad39c261912a18833efc6e`. Foram copiados apenas os 57 MP4 referenciados (35.677.893 bytes) e a locução `LOCUCAO-EP05-v001-COM-HOLDS.wav` (48.686.444 bytes, SHA-256 `04f7f4efd735ede76a8b726844fc6ccd1eb38cbd5d1d13340fcbb1ebeb9bccc93`); cada cópia de asset foi SHA-256 conferida. Manifesto detalhado de ordem, tamanhos, hashes, durações e destinos: `evidence/ep05-timeline-source-manifest.json` (SHA-256 `b3d431c2095d268a962554b702772daef85b532aa25066d3246bd06d25237229`).

O projeto MORPH scratch é `C:\Users\Sam\AppData\Local\Temp\morph-oce58-validation-20261213-234508\motor-data\projetos\20261214-001040-jardim-vertical-com-folhas-amarelas-como`. O `linha_do_tempo.json` foi montado pelo gerador nativo MORPH a partir dos 57 shots e da locução, não do MP4 final: 57 clipes de vídeo separados na ordem literal, uma trilha de locução, 30 qps, 16.560 frames/552 s para vídeo e áudio. Hash do documento inicial: `0090e068f7bdbaf71ab697ea9c4696b875a4b5a3ec3a94515831af04c9d1b29f`; versão inicial `0`. A API normal `GET /api/morph/timeline/jardim-vertical-em-casa/jvc-ep005` confirmou projectId, ordem inicial `01A`, final `13E`, duração igual e nenhuma advertência. A validação do manifesto ainda reporta `VERSAO_AUSENTE`, coerente com o `active_version: null` da fonte.

Antes de qualquer render: DB scratch `render_job=0`, `tarefa_pendente=0`; o projeto está parado, sem etapas, sem custos e sem execuções. Não houve render, geração de mídia, chamada a provedor ou publicação. O backend Dashboard e o Motor MORPH scratch devem estar parados quando OCE-66 acessar o root/DB; o primeiro edit de timeline do OCE-66 pode criar a versão persistida seguinte.

O root conserva a fixture de smoke `jvc-studio-check-1797216309213` intacta e não contém EP06. As cópias e projetos são efêmeros; T: continua como fonte somente leitura. OCE-76 permanece sem migração de produção: falta validar separadamente o mapa completo, dependências, hashes antes/depois e rollback na árvore canônica.

## Libera??o serial da raiz ao OCE-66

Em 2026-12-14, backend Dashboard/Motor scratch foi encerrado antes da libera??o. Verifica??o offline do `state/painel.db`: `render_job=0`, `tarefa_pendente=0`, `morph_timeline_invalidacoes=0`, `morph_prod_videos=1` (somente o smoke `jvc-studio-check-1797216309213`). As portas 4488 e 54652 n?o tinham listener.

A raiz e DB foram liberados ao worker OCE-66 para reabrir no mesmo local e produzir sua prova de UI/revis?o. O recorte EP05 permanece sem revis?o persistida at? o OCE-66 concluir seu teste; n?o foi executado render. A prova de migra??o OCE-76 continua pendente de valida??o separada.
