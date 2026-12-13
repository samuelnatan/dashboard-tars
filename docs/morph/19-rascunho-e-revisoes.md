# Rascunho, revisões imutáveis, comparação e restauração (OCE-67)

Módulo `server/src/morph/revisoes*` (núcleo, diff e rotas). Usa `arquivos*` (OCE-60) para achar canal, episódio, manifesto e ativos, e para a segurança de paths (sem traversal nem links simbólicos para fora da raiz).

## Onde cada coisa mora

| Dado | Local | Motivo |
| --- | --- | --- |
| Revisão (registro imutável) | TARS-BRAIN: `episodios/<pasta>/revisoes/rev-NNNN.json` | Fonte de verdade do conteúdo |
| Timeline e ativos | TARS-BRAIN: `_ASSETS/sha256/<2>/<hash>` do canal | Endereçados por hash, guardados uma vez, nunca copiados por revisão |
| Rascunho com autosave | SQLite `morph_rascunhos` | Estado operacional, um por produção e autor |
| Índice de revisões | SQLite `morph_revisoes_indice` | Cache reconstruível a partir dos arquivos |
| Aprovações e comentários | SQLite `morph_revisao_aprovacoes`, `morph_revisao_comentarios` | Presos ao hash da revisão |

## Revisão

Campos: `id` (`rev-NNNN`, sequencial por episódio), `seq`, `parentId`, `origin` ∈ {`MANUAL`, `IA`, `RESTAURACAO`, `IMPORTACAO`}, `autor`, `criadoEm`, `nota`, `timeline {sha256, bytes}`, `ativos [{id, sha256, papel}]`, `resumoDiff`, `diffContra` (cabeça anterior), `dnaVersao`, `modelos [{etapa, modelo, esforco}]`, `restauradaDe` e `hash`.

- `hash` = sha256 do JSON canônico (chaves ordenadas) do registro sem o próprio `hash`. Inclui id, parent, origem, autor, data e hash da timeline: duas revisões nunca têm o mesmo hash, nem uma restauração e o original.
- O arquivo é criado sem sobrescrever (`link` exclusivo); uma colisão de id é refeita. Ao ler, o hash é recalculado: registro alterado fica `integra: false` e não pode ser restaurado, decidido nem comparado.
- Blobs são instalados com link exclusivo (nunca `rename` por cima): na corrida, quem perde confere o sha256 do que já existe; conteúdo divergente dá 409 `BLOB_DIVERGENTE` e o destino não é tocado.
- Salvar fixa cada ativo no armazenamento por hash (copiando do caminho do manifesto, conferindo o sha256) e grava a timeline como blob. Por isso uma revisão histórica continua abrindo depois que o arquivo "atual" é removido.
- `IA` exige `dnaVersao` e `modelos`. `MANUAL` só nasce de um rascunho do autor. `RESTAURACAO` só pela rota de restauração.
- Restaurar cria revisão nova com `origin = RESTAURACAO`, `parentId` e `restauradaDe` = revisão restaurada; nada posterior é apagado. Aprovações não migram (o hash é outro).
- Resumo de diff: por id em cenas, clipes e áudio (adicionados, removidos, alterados), chaves alteradas da composição e ativos adicionados e removidos.

## Rascunho e autosave

Um por produção e autor (`PRIMARY KEY canal, episodio, autor`). `POST rascunho/autosave` exige `seq` (0 no primeiro; devolve 409 `SEQ_DESATUALIZADA` se outra aba gravou). A escrita é uma transação SQLite (WAL): uma queda antes do COMMIT descarta só aquele autosave e o anterior continua inteiro. A timeline é guardada em JSON canônico com hash; `GET rascunho` devolve `integro` (hash confere), `defasado` (a base não é mais a revisão atual) e `cabeca`. Salvar revisão com base defasada dá 409 `BASE_DESATUALIZADA`, salvo `sobrescreverBase: true`. O rascunho só é apagado depois que a revisão existe no disco.

## Aprovações e comentários

Nada é registrado automaticamente nem em nome de alguém. Toda decisão exige a identidade autenticada do Dashboard (sem ela, 403; o autor gravado é a identidade, ver doc 27), `confirmado: true` e o `hash` exato da revisão vista (senão 409 `HASH_DIVERGENTE`). Comentários e decisões são recusados (409 `REVISAO_ADULTERADA`) se o registro da revisão não confere com o próprio hash. Comentários aceitam cena, posição (x, y) e timecode e também exigem o hash. Ao salvar ou restaurar, a resposta lista `aprovacoesSuperadas` da cabeça anterior; elas permanecem na revisão que foi vista e não passam à nova.

## API

Base `/api/morph/revisoes/<canal>/<episodio>`, atrás da validação de Host; escritas só por POST com os mesmos cabeçalhos do restante do painel.

- `GET revisoes` (histórico cronológico, total, cabeça), `GET revisoes/<id|hash>` (link histórico por id ou por hash), `GET comparar?a=&b=` (timelines lado a lado e diff), `GET verificacao` (blobs e hashes), `GET rascunho?autor=`.
- `POST rascunho/autosave`, `POST rascunho/descartar`, `POST revisoes`, `POST revisoes/<id>/restaurar`, `POST revisoes/<id>/decisoes`, `POST revisoes/<id>/comentarios`.

## Testes

`server/test/morph-revisoes.test.ts`, pela API HTTP, com TARS-BRAIN de fixture e SQLite temporário: autosave e concorrência; MANUAL preservando a anterior; IA, IMPORTACAO e restauração; comparação; aprovações presas ao hash; links por id e por hash depois de remover os arquivos atuais; adulteração; base defasada; comentário e decisão em revisão adulterada; 25 gravações simultâneas do mesmo blob. O teste de queda sobe o servidor como processo filho com `MORPH_REVISOES_QUEDA=meio-autosave:2` (só testes), que encerra o processo no meio do segundo autosave antes do COMMIT; um segundo processo reabre o mesmo SQLite e recupera o rascunho íntegro do primeiro autosave.

## Pendências para a interface do editor

- Autosave periódico no cliente (debounce) enviando o `seq` recebido, com aviso de conflito e banner de recuperação usando `integro` e `defasado`.
- Vista lado a lado com previews: a API devolve as timelines e os ativos (hash) de cada lado; a renderização dos previews é da interface/Render Farm.
- Invalidação de dependências afetadas e atualização do estado da esteira ao salvar revisão (história 79) dependem da esteira e do motor; esta entrega expõe `resumoDiff` e `aprovacoesSuperadas` para isso.
- Integração do feedback por cena/timecode com o Review Center (OCE-71) (feita no doc 27). A identidade autenticada do autor agora é exigida nas rotas de pessoa (doc 27).
- A pasta `revisoes/` e o `_ASSETS` entram no plano de migração da OCE-76.
