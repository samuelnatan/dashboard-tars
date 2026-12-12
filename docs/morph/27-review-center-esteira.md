# Review Center na esteira, parte servidor (OCE-71)

Módulo `server/src/morph/review-esteira*` e contrato em `shared/morph-review.ts`. Liga o Review Center ao modelo de revisões (doc 19) e à esteira, com feedback anotado preso ao hash da revisão. **A interface (`Revisao.tsx` e demais telas) e o smoke móvel de 390 px por Tailscale ficam para a outra parte da OCE-71**; esta entrega é só a API e o contrato.

O Review Center existente (`/api/revisoes/...`) não foi alterado. As rotas novas ficam em `/api/morph/review/<canal>/<episodio>/...` e reaproveitam o módulo de revisões: a revisão, o hash, as decisões e os comentários continuam nas tabelas dele, sem duplicação.

## Entrada pela esteira

`POST …/entradas` registra que a esteira colocou uma revisão exata na fila: `{ etapa, revisao (id ou hash), hash?, registradoPor?, previa? }`. Não decide nada. É idempotente por canal, episódio, etapa e hash da revisão (repetir devolve a mesma entrada, 200). Revisão adulterada não entra. A etapa é o identificador do passo da esteira (por exemplo `roteiro`, `previa_480p`, `master`); o módulo não depende do código do Production Studio (doc 25), que só precisa chamar esta rota ao concluir um passo com portão.

`GET …/fila` lista as entradas com situação `pendente`, `aprovada`, `ajuste`, `reprovada`, `superada` (a revisão deixou de ser a atual) ou `adulterada`.

## Link exato por revisão

Toda resposta traz `link`: `revisaoId`, `hash`, `api` e `caminho` (tela proposta, com `?hash=`). Nunca existe "a última": `GET …/revisoes/<id|hash>` abre exatamente aquela revisão, com a timeline lida do blob verificado, as entradas, as decisões e o feedback. O link por hash continua abrindo revisões antigas.

## Prévia 480p

Contrato `PreviaManifesto`, entregue pelo passo `previa_480p` e validado contra o arquivo real:

- `altura` 480; um só arquivo `.mp4` dentro da pasta do episódio (caminho confinado, sem links para fora);
- `camadas`: narração, animação e sound design, todas verdadeiras; faltando alguma, 422 `PREVIA_INCOMPLETA` com a lista do que falta;
- áudio: `picoDb` acima de −50 dBFS e `canais` ≥ 1; além disso o servidor lê a caixa `moov` do MP4 e exige uma faixa de áudio. Prévia muda é recusada com 422 `PREVIA_MUDA`, e não existe variante muda;
- `sha256` igual ao do arquivo (409 `PREVIA_ALTERADA`) e `revisaoHash` igual ao hash da revisão (409 `PREVIA_OUTRA_REVISAO`: a prévia não migra);
- `GET …/entradas/<n>/previa` serve o vídeo (com Range) só depois de reconferir o hash.

Limite honesto: o servidor confirma a faixa de áudio e o pico declarado pelo render, mas não decodifica o áudio para medir silêncio. O pico vem do passo que gerou a prévia.

## Feedback e decisão

Ambos exigem identidade autenticada do Dashboard (a mesma do Review Center e da Memória Criativa, doc 23): cabeçalho do Tailscale Serve, aceito só na origem pública configurada. Sem ela, 403 `IDENTIDADE_NAO_AUTENTICADA`; o `autor` do corpo é ignorado. Nada é aprovado automaticamente em nome de ninguém.

- `POST …/revisoes/<ref>/feedback`: `{ hash, texto, cena?, posX?, posY?, timecodeS? }`. A cena precisa existir na timeline da revisão, posX e posY ficam entre 0 e 1 (os dois juntos) e o timecode não passa da duração da prévia dessa revisão. Gravado na revisão e no hash exatos; revisões antigas continuam recebendo feedback no próprio link.
- `POST …/revisoes/<ref>/decisoes`: `{ hash, decisao: aprovada|ajuste|reprovada, confirmado: true, nota?, etapa? }`. Só a revisão atual recebe decisão (409 `REVISAO_SUPERADA`); com `etapa: previa_480p` é preciso haver a prévia registrada, e as prévias da revisão são reconferidas. Depois de gravada, a decisão alimenta a Memória Criativa como aprovação, correção ou rejeição (`memoria: registrada`); falha da memória nunca derruba a decisão.

Hash ausente: 400 `HASH_AUSENTE`. Hash diferente do da revisão: **409 `HASH_OBSOLETO`**, com o hash exato e a revisão atual na resposta. Nada migra para outra revisão: decisões e comentários ficam presos ao hash em que foram dados, e a UI deve enviar de volta o hash que mostrou.

## Ligação com o Production Studio

O Production Studio (doc 25) chama a entrada sozinho, pela porta `ReviewDaEsteira` (`reviewCenter` nas opções do `Producao`, ligada em `main.ts`). Ao concluir um passo com portão (`POST …/etapas/<passo>/concluir`), a revisão exata do passo entra na fila do Review Center antes de a conclusão ser gravada. O corpo traz `revisao` (id `rev-NNNN`) e `hash`; a revisão atual do episódio nunca é presumida, e sem os dois a conclusão é recusada (400 `REVISAO_OBRIGATORIA` ou `HASH_AUSENTE`; hash que não é o da revisão, 409 `HASH_OBSOLETO`). A publicação não entra no Review Center. A resposta traz `reviewEntrada` (`id`, `revisaoId`, `hash`, `situacao`, `link`) e o hash da revisão entra no hash de entrada do passo, de modo que uma revisão nova deixa o passo desatualizado.

- `previa_480p` exige também `previa` (o manifesto acima): sem manifesto, 422 `PREVIA_OBRIGATORIA`; prévia muda, incompleta ou de outra resolução, o erro do contrato e o passo continua pendente.
- Passos com portão concluídos por execução (agente ou motor) não entram sozinhos: a revisão exata é registrada por `POST …/entradas` (ou ao concluir o passo com id e hash).
- A entrada não aprova nada: o portão do Production Studio continua sendo aprovado só por pessoa autenticada, e a decisão sobre a revisão é do Review Center.

## Rotas da OCE-67 fechadas por identidade

As rotas de `/api/morph/revisoes/...` (doc 19) deixaram de aceitar `autor` do corpo como verdade. Rascunho (autosave, descartar, leitura), revisão `MANUAL`, restauração, decisão e comentário exigem a identidade autenticada do Dashboard: sem ela, 403 `IDENTIDADE_NAO_AUTENTICADA`; com ela, um `autor` (ou `?autor=`) diferente dá 403 `IDENTIDADE_DIVERGENTE` e o autor gravado é sempre a identidade. Revisões `IA` e `IMPORTACAO`, feitas por agentes da esteira, continuam aceitas sem identidade e levam o `autor` como proveniência; elas não carregam decisão. A leitura (lista, revisão, comparação, verificação) segue aberta.

## Pendências

- Interface do Review Center sobre estas rotas (parte da OCE-71, fora de `Revisao.tsx` nesta entrega) e smoke móvel 390 px por Tailscale.
- Passos de renderização e de agente ainda dependem de a pessoa registrar a conclusão com o manifesto da prévia; a integração do render com a esteira é de outra issue.

## Testes

`server/test/morph-review-esteira.test.ts` (HTTP): aprovação e comentário com hash obsoleto dão conflito; feedback com timecode fica na revisão certa e não migra; prévia sem áudio (sem faixa, silenciosa ou sem declaração), incompleta, de outra resolução, alterada ou de outra revisão é recusada; decisão e feedback sem identidade dão 403 e ignoram o autor do corpo; concluir `previa_480p` no Production Studio recusa prévia muda e, com prévia válida, coloca a revisão exata na fila. `server/test/morph-revisoes.test.ts` cobre o fechamento por identidade das rotas da OCE-67.
