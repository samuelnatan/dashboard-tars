# Channel Manager (OCE-56)

Cadastro local de canais no TARS-BRAIN, com identidade permanente, vínculo externo separado e assistente guiado pela Execution port.

## Identidade e arquivos

- `02-projetos/CANAIS/<NN>-<slug>/canal/canal.json` (`contract: "morph-canal"`, `schema_version: 1`) é a fonte de verdade do cadastro. O `channel_id` nasce do nome (slug, com sufixo numérico se colidir) e **nunca muda**. A pasta também não muda.
- Renomear troca só `nome` e acrescenta o nome anterior em `nomes_anteriores`; links, vínculos e a API de arquivos (OCE-60) continuam pelo mesmo id.
- O número `NN` é o maior existente mais um e não é reaproveitado.
- Escrita com `versao` otimista (409 se a versão enviada não for a atual), arquivo temporário mais rename, confinada à raiz (Brain port). Leitura, comparação da versão e escrita rodam sob uma tranca por canal, então de duas atualizações com a mesma versão só uma vence. Criações são serializadas e, se o destino já existir, recalculam id e número.
- Canal só com `canal-dna.json` (Jardim Vertical) aparece como `origem: legado`, somente leitura, até a migração da M11. A API de arquivos passou a descobrir canais também por `canal.json`.

## Campos do cadastro (história 36)

Adaptados do briefing do Oráculo do motor externo (`nicho`, `público`, `tom de voz`, `metas`, `referências`, `diretrizes`; etapas Em organização, Ativo e Em pausa) e ampliados com os campos do spec.
Texto: `posicionamento`, `nicho`, `publico`, `tom_de_voz`, `metas`, `diretrizes`, `identidade_visual`, `duracao`, `frequencia`, `workflow`, `publicacao`.
Lista: `referencias`, `concorrentes`, `vozes`, `personagens`, `tipos_de_roteiro`, `estilos`, `motion`, `musica_efeitos`, `formatos`, `produtos_vinculados`, `presets_de_modelo`, `portoes_de_aprovacao`.
Não entram: agenda de conteúdos, notas e logins guardados do Oráculo (app separado; senhas nunca).

## Vínculo externo

Cadastro local e vínculo são coisas distintas. O vínculo vive no SQLite (`morph_vinculos`), nunca no `canal.json`. `POST /vinculo-youtube` só aceita uma conta que já passou pelo OAuth oficial existente (`/api/youtube/connect`); o MORPH não cria conta. Uma conta liga a um canal só. Desvincular remove a associação local; a autorização se revoga no Google.

## Assistente

`POST /api/morph/canais/rascunhos` grava o rascunho **antes** do handoff (um agente rápido já encontra onde responder; se a porta recusar, o rascunho é removido), e pede à Execution port (etapa `canal_assistente`) que o agente central conduza a conversa. O agente preenche `POST .../rascunhos/:id/perfil`; o canal só nasce com `POST .../confirmar {confirmar: true}`. Orca indisponível: 503 e nenhum rascunho.

## API

Base `/api/morph/canais`: `GET /`, `POST /`, `GET /:id`, `POST /:id/atualizar`, `POST /:id/renomear`, `POST /:id/vinculo-youtube`, `POST /:id/vinculo-youtube/remover`, `POST /rascunhos`, `GET /rascunhos/:id`, `POST /rascunhos/:id/perfil`, `POST /rascunhos/:id/confirmar`.

## Brain port

`server/src/morph/brain-port.ts`: `lerJson`, `escreverJson` (`criar: true` não sobrescreve), `listarPastas`, todas confinadas à raiz. `morph-brain.test.ts` exporta `verificarContratoBrain` para qualquer outra implementação (M04-DNA).
