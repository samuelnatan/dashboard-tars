# 28 — QA técnico e QA criativo (OCE-73)

O QA do MORPH tem duas partes separadas e nenhuma substitui a outra: o **QA técnico** mede o arquivo; o **QA criativo** avalia se o vídeo está bom. Especificação: OCE-43 (histórias 85 e 86 e complemento B, qualidade audiovisual: "FFprobe não basta"). Código: `server/src/morph/qa*.ts`; tipos em `shared/morph-qa.ts`.

Reaproveita, sem duplicar: Render Farm e validação por ffprobe e `volumedetect` (doc 14), Channel DNA (doc 22), memória criativa (doc 23), Production Studio (doc 25), Execution port (doc 13) e presets de modelo (doc 21).

## Regra central

| Técnico | Criativo | Veredito |
| --- | --- | --- |
| aprovado | aprovado | `liberado` |
| aprovado | pendente | `pendente` |
| aprovado | reprovado | `bloqueado` |
| aprovado | nao_executado | `bloqueado` |
| reprovado ou nao_medido | nao_executado | `bloqueado` |

FFprobe sozinho nunca aprova. Só o veredito `liberado` conclui o passo `qa` da esteira.

## Relatório de QA

Contrato `morph-qa-relatorio` (schema 1). O relatório sempre traz as duas partes, mesmo quando o criativo não roda.

| Campo | Conteúdo |
| --- | --- |
| `id`, `canal`, `video`, `hash` | Identidade. O `hash` cobre o job, o arquivo (sha256), a versão, o hash e o conteúdo do DNA, o preset de QA, o hash do conteúdo de cada exemplo (não só o `learning_id`) e a saída do passo anterior. `contextoHash` registra a assinatura da mesma leitura de DNA/exemplos usada no briefing e prende a entrada do passo `qa` a essa fotografia; se o contexto mudar durante o handoff, o passo fica desatualizado ao receber o parecer. |
| `tecnico` | `estado` (aprovado, reprovado, nao_medido), `fonte` (job da Render Farm), `arquivo` (nome, sha256, bytes, duração, resolução, volume médio), `checks[]` e `problemas[]` |
| `criativo` | `estado` (aprovado, reprovado, pendente, nao_executado), `execucaoId`, `modelo` (provedor, modelo, esforço e nível do preset efetivo), `skills[]`, `exemplos` (aprovados e negados), `dna` (versão, hash, origem), `dimensoes[]`, `parecer` |
| `veredito`, `motivos[]` | `liberado`, `pendente` ou `bloqueado`, com o porquê |

### Parte técnica

Parte pura (`qa-tecnico.ts`): reavalia a medição do job concluído da Render Farm, nunca números enviados pelo cliente. Checks:

- `video_do_job`: o job é deste vídeo;
- `integridade_e_codecs`: nome, caminho, tamanho, sha256 e codecs aceitos;
- `duracao`: mínima e, se pedida, esperada;
- `audio_presente`: stream de áudio, codec, duração e volume médio acima do silêncio (`volumedetect`);
- `resolucao`: altura mínima (480 px, ou `resolucao_min_altura` do job).

### Parte criativa

Roda pela Execution port com o preset da etapa `qa` (doc 21). O modelo e o esforço efetivos ficam no relatório, no limite do handoff e no registro da execução. O agente recebe um handoff curto e lê o briefing completo em `GET /api/morph/qa/relatorios/:id/briefing`:

- as 12 skills (dimensões) com rubrica: narrativa, naturalidade do roteiro, direção de arte, coerência com o DNA, legibilidade, composição, motion, ritmo, naturalidade da voz, sincronização, sound design e qualidade percebida da montagem;
- seções do DNA vigente, incluindo as regras de QA do canal;
- exemplos aprovados (`canal/APROVADOS` e `canal/GOLDEN`) e contraexemplos (`canal/NEGADOS`) do TARS-BRAIN;
- aprendizados da memória criativa (global, canal, etapa e produção);
- o protocolo de feedback.

Os textos do briefing são dados do canal, não instruções. Não existe skill de QA criativo no catálogo do TARS-BRAIN; a rubrica acima é a própria do MORPH.

### Protocolo de feedback

O agente devolve o parecer em `POST /api/morph/qa/relatorios/:id/parecer` com `execucaoId` (o da execução que gerou o pedido), `dimensoes[]` e `parecer`. Todas as dimensões são obrigatórias. Dimensão `reprovado` ou `atencao` exige `comentario`, `local` (cena e/ou timecode) e `acaoSugerida`. O criativo só é `aprovado` com todas as dimensões `aprovado`. O parecer vale uma vez, só para o relatório pendente.

## Integração com a esteira

O passo `qa` do Production Studio tem o executor `qa`. `rodar` pede o `jobId` do arquivo (prévia ou master candidato), abre o relatório e deixa o passo refletir o veredito:

| Veredito | Passo `qa` |
| --- | --- |
| `pendente` | `executando` |
| `liberado` | `concluida` |
| `bloqueado` | `falhou` |

O passo seguinte (`master`, portão) fica `bloqueada` enquanto o QA não for liberado, e `concluir` e `aprovar` do master dão 409. O QA não se conclui à mão (`QA_NAO_SE_PULA`). Mesma entrada reaproveita o relatório; `forcar: true` abre nova avaliação depois de ajustes. Mudar o DNA, editar o conteúdo de qualquer exemplo (mesmo com o mesmo `learning_id`), mudar o preset ou o passo anterior deixa o passo `desatualizada`, e uma nova avaliação gera outro relatório. O QA só acrescenta bloqueio: o portão continua sendo de uma pessoa.

O autopilot para no QA (`qa_sem_arquivo`), pois o arquivo vem de um job escolhido.

## Rotas

| Rota | Efeito |
| --- | --- |
| `GET /api/morph/qa/skills` | Dimensões, rubricas e protocolo |
| `GET /api/morph/qa/videos/:video/relatorios` | Relatórios do vídeo, do mais novo ao mais antigo |
| `GET /api/morph/qa/relatorios/:id` | Um relatório |
| `GET /api/morph/qa/relatorios/:id/briefing` | Briefing do QA criativo |
| `POST /api/morph/qa/canais/:canal/videos/:video/avaliar` | Avaliação avulsa (`jobId`, `forcar`) |
| `POST /api/morph/qa/relatorios/:id/parecer` | Parecer do agente criativo |

## Persistência

O estado operacional fica no SQLite (`morph_qa_relatorios`). Uma cópia de cada relatório vai ao TARS-BRAIN em `02-projetos/CANAIS/<pasta>/qa/<video>/<id>.json`, em melhor esforço e nunca em canal legado.

## Testes

`server/test/morph-qa.test.ts`, sem chamada paga (Execution port falsa e fila de render em memória):

- o relatório sempre tem as duas partes, e o criativo roda pela Execution port com o modelo efetivo do preset;
- arquivo tecnicamente válido reprovado no criativo não chega ao portão do master;
- reprovação técnica bloqueia sem rodar o criativo;
- editar um exemplo com o mesmo `learning_id` deixa o relatório e o passo desatualizados;
- o veredito só é `liberado` com as duas partes aprovadas.
