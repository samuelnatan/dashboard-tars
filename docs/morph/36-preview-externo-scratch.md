# Prévia externa no scratch MORPH

Contrato restrito para exibir um MP4 produzido fora do Motor durante validação. O registro usa a tabela separada `morph_preview_externo`; não escreve em Render Farm, `morph_editor_render_jobs`, Review Center, QA, aprovações ou publicação.

## Gate e identidade

O registro também exige a linha existente `morph_prod_videos` correspondente ao mesmo canal e projeto scratch; `productionId` é o `videoId` dessa produção e fica persistido no registro externo.
Em instalações scratch onde a tabela de preview já existia, a ativação acrescenta `production_id` uma vez, preenche registros legados pelo `video_id` e cria índice/trigger de integridade; o playback continua indisponível enquanto a produção atual não existir ou não apontar para o projeto esperado.

O recurso fica desligado por padrão. Só inicia quando `PAINEL_PREVIEW=1` e `MORPH_EXTERNAL_PREVIEW_SCRATCH=1`, com `BRAIN_ROOT` dentro da pasta Temp do sistema e `PAINEL_DADOS` dentro dessa mesma raiz scratch. O registro e o playback exigem a identidade autenticada já usada pelo Dashboard (origem Tailscale configurada e `Tailscale-User-Login` válido).

## Rotas

- `GET /api/morph/timeline/:canal/:videoId/external-preview` lê o registro e o contexto atual.
- `POST` na mesma rota registra o caminho relativo ao projeto, bytes e SHA-256 esperados junto ao `videoId`, `projectId`, revisão OCE-67 e hash do snapshot enviados pelo Dashboard. O servidor reabre a revisão atual, recalcula o snapshot e compara com a timeline editável antes de inserir.
- `GET /api/morph/timeline/:canal/:videoId/external-preview/:id/arquivo` serve apenas o registro ainda atual, com suporte a `Range` para o elemento de vídeo.

O caminho é resolvido dentro de `motor-data/projetos/:projectId`, com containment, verificação de todos os componentes contra symlink/junction, extensão e assinatura MP4, tamanho e SHA-256 conferidos a cada leitura. O playback falha fechado se a revisão/snapshot mudarem ou se o arquivo mudar. A UI mantém a timeline editável e mostra o rótulo fixo `Scratch/validação · prévia FFmpeg externa · não é render Motor nem aprovação`, além do estado não-final `scratch_preview_externo`.

Este contrato não cria nem altera jobs, entregáveis Review, resultados QA ou decisões. O preview só fica disponível na timeline scratch quando o opt-in está ativo e o arquivo já existe no projeto.
