# Render Farm: Samnote como controle, executores opcionais (OCE-68)

O Samnote é o plano de controle contínuo: o Dashboard guarda a fila no SQLite e coordena
execução. O SamPC é um executor opcional para renders pesados; um processo pequeno, sem IA,
roda o Motor MORPH sob demanda e sai quando a fila fica ociosa. O Samnote também pode rodar
um executor local, hoje usado para testes e emergência. A configuração atual escolhe um modo
global; não classifica jobs por peso nem seleciona hosts por capacidade.

```text
 Samnote (Dashboard, só 127.0.0.1)                      SamPC (por SSH, chave já configurada)
 ┌────────────────────────────────┐   ssh -R túnel      ┌───────────────────────────────┐
 │ SQLite: render_job, render_log │◄────────────────────│ node executor-main.js          │
 │ FilaRender (leases, cerca)     │  127.0.0.1:<porta do túnel>    │  └─ Motor MORPH (loopback+token)│
 │ Despachante (sonda + ssh)      │────────────────────►│  └─ FFprobe/FFmpeg (validação)  │
 └────────────────────────────────┘   token pelo stdin   └───────────────────────────────┘
```

## Como o SamPC é alcançado (decisão D-19)

O Dashboard **continua escutando só em `127.0.0.1`**. O coordenador do Samnote:

1. a cada ciclo, se `FilaRender.temTrabalho()` (há job pendente cujo backoff já passou), testa o acesso SSH ao SamPC (`exit` remoto)
   (`BatchMode`, `ConnectTimeout=8`). Sem resposta, o estado do despachante vira `indisponivel` e **os jobs ficam na
   fila**, sem gastar tentativa;
2. copia por `scp` o código compilado do executor (`ARQUIVOS_EXECUTOR`, sem SQLite nem servidor) para
   `render-farm\executor`, dentro da pasta de trabalho do MORPH no SamPC;
3. lança `ssh -R 127.0.0.1:<porta do túnel>:127.0.0.1:<porta do Dashboard> <alias do SamPC> node …\executor-main.js`. O túnel reverso faz a
   API do Dashboard aparecer **em 127.0.0.1 do próprio SamPC** enquanto a sessão SSH existir; nada é exposto na rede.
   O token (arquivo `render-token` na pasta de dados, modo 0600) segue pela **entrada padrão** do SSH, nunca por
   argumento;
4. o executor reivindica jobs até a fila ficar ociosa por `ocioso_s` (30 s) e **sai**; o SSH fecha.

Se o SamPC desliga no meio de um render, o SSH cai, os heartbeats param, o lease vence e o job volta para a fila. Quando o
SamPC volta, o próximo ciclo o religa e o job é retomado com cerca nova.

Modos (`RENDER_EXECUTOR`): `desligado` (padrão: fila sem executor), `ssh` (SamPC) e `local`
(processo local, usado em testes e emergência). A fila permanece única no SQLite do Samnote.

## Limites de capacidade e expansão

O desenho desejado usa manifests de capacidades por executor e IDs estáveis independentes do
host. A fila poderá então deixar jobs pesados aguardando um executor compatível e permitir
fallback somente para um executor compatível previamente autorizado. **Isso ainda não está
implementado**: o protocolo atual recebe apenas um nome de executor, sem manifest, registro
de hosts, classificação leve/pesada ou política de fallback. Hoje, em modo SSH, qualquer job
pendente espera se o SamPC estiver offline; a sonda ocorre antes da reivindicação, portanto
essa espera não incrementa tentativas. O modo local é uma configuração separada e não é
fallback automático. A extensão futura para VPS ou outros workers fica fora desta entrega.

### Implementado e ausente

| Capacidade | Estado e evidência |
| --- | --- |
| Fila persistente única | Implementado: `render_job` e `render_log` no SQLite; testes cobrem reinício do backend preservando a fila. |
| SamPC offline sem gastar tentativas | Implementado no modo SSH: o despachante sonda antes de lançar; sem resposta, não reivindica jobs. Teste HTTP cobre SamPC desligado e retomada após voltar. |
| Contagem e recuperação de tentativas | Implementado: tentativa incrementa na reivindicação; lease expirado volta a pendente com backoff, até o limite. |
| Polling e recuperação automáticos | Implementado enquanto o Dashboard estiver em execução: ciclo de 5 s, chamada imediata ao entrar job, nova sonda após indisponibilidade; leases vencidos são recuperados na próxima operação da fila. Inicialização permanente do serviço depende do ambiente. |
| Lease, heartbeat e fencing | Implementado: lease de 90 s, heartbeat por volta de 30 s; toda escrita exige cerca vigente, e executor obsoleto recebe conflito. |
| Idempotência | Implementado: chave única SHA-256 de etapa e entradas canônicas reutiliza job equivalente. |
| Transferência protegida | Implementado: túnel reverso SSH restrito a loopback, token pela entrada padrão, saída trazida por SFTP/scp e validada por tamanho e SHA-256 antes de catalogar. |
| Manifesto de capacidades e ID independente do host | Ausente: executor usa o alias/nome configurado; não há negociação ou identidade estável multi-host. |
| Seleção por compatibilidade e fallback autorizado | Ausente: apenas um executor/mode é configurado por vez; não existe roteador nem política automática de fallback. |
| VPS e pool de workers | Futuro, fora do escopo atual. |

## Fila (SQLite)

Tabelas `render_job` e `render_log`, criadas na abertura do banco, preservadas no reinício.

| Conceito | Regra |
| --- | --- |
| Idempotência | `chave = sha256(JSON canônico de {etapa, entradas})`, índice único. Mesma etapa e mesmas entradas devolvem o mesmo job (`200`, `reaproveitado: true`). Para renderizar de novo o mesmo projeto, mude as entradas (por exemplo, `revisao`) |
| Lease | `reivindicar` abre lease de `RENDER_LEASE_MS` (90 s). `heartbeat` o estende e grava progresso e mensagem |
| Cerca (fencing token) | `cerca` cresce a cada reivindicação do job. **Toda** escrita do executor (heartbeat, log, falhar, concluir) exige a cerca atual e lease vivo; senão `409 lease_perdido`. O executor antigo que volta depois de perder o lease não grava nada, mesmo que o lease ainda não tenha sido reivindicado por outro |
| Expiração | Lease vencido: o job volta a `pendente` com backoff `min(base × 2^(n-1), teto)` (30 s, teto 10 min) **contado do instante em que o lease venceu** |
| Tentativas | Contadas na reivindicação (`max` = 5). Esgotadas, o job vai a `falhou` e só volta por `retentar`. Esperar na fila (SamPC desligado) não consome tentativa |
| Logs | `render_log` por job (até 1000 linhas), cada linha com a cerca que a escreveu |
| Cancelar | Job pendente ou em execução vira `cancelado`; o executor recebe `409 cancelado` no próximo heartbeat e cancela o motor |

### Rotas

Operador (atrás da validação de Host e das regras de escrita do servidor):

| Método | Rota | Resultado |
| --- | --- | --- |
| GET | `/api/morph/render` | `{ jobs, despachante }` |
| POST | `/api/morph/render/jobs` | `{ etapa, entradas }`, `201` novo ou `200` reaproveitado |
| GET | `/api/morph/render/jobs/{id}` | `{ job, logs }` |
| POST | `/api/morph/render/jobs/{id}/cancelar` / `/retentar` | `{ job }` |

Executor (exigem `Authorization: Bearer <render-token>`; sem token, `401`):

| Rota (POST, `/api/morph/render/executor/…`) | Efeito |
| --- | --- |
| `reivindicar` `{ executor }` | `{ job, cerca, lease_ms }` ou `{ job: null }` |
| `jobs/{id}/heartbeat` `{ cerca, progresso, mensagem }` | estende o lease |
| `jobs/{id}/log` `{ cerca, texto, nivel }` | acrescenta log |
| `jobs/{id}/concluir` `{ cerca, saida }` | valida e libera o arquivo (`200`), ou `422` e o job volta para a fila |
| `jobs/{id}/falhar` `{ cerca, erro, definitivo }` | backoff, ou `falhou` |

## Executor e arquivo de saída

Job `etapa: "render"` com `entradas`: `projeto` (pasta do projeto na pasta de dados do motor), `ate` (padrão
`montagem`), `desde` (refaz a partir desta etapa, enviado ao motor como `forcar`), `arquivo` (padrão
`saida/video_final.mp4`), `timeout_s`, e opcionalmente `duracao_esperada_s` e `duracao_min_s`.

1. **Cópia de trabalho**: o projeto mestre é copiado para `<projeto>-r<job>-t<cerca>` e o motor roda **na cópia**. O
   mestre e as revisões anteriores nunca são tocados. A cópia some depois do sucesso (fica na falha, para diagnóstico).
2. O motor sobe sob demanda (Supervisor da OCE-47), roda `rodarEtapa(copia, ate, { desde })` e o executor acompanha
   `estado()`. Se o motor parar sem concluir (por exemplo, esperando a IA guia), o job falha com essa explicação.
3. **Nome novo**: `<projeto>-<job8>-t<cerca>-<sha8>.mp4` na pasta de saída, com `COPYFILE_EXCL`. A fila ainda tem índice
   único no caminho de saída.
4. **Validação** antes de o arquivo ficar disponível (`validacao.ts`, aplicada pelo executor e de novo pela fila):
   duração mínima (e dentro de 5 % do esperado, se informado); stream de vídeo com codec aceito (h264, hevc, av1, vp9,
   prores) e dimensões; stream de áudio com codec aceito, duração compatível e **volume médio audível** medido com
   `volumedetect` (áudio mudo reprova); nome seguro; `sha256` e tamanho. Reprovado: o arquivo **não** fica disponível,
   o job volta para a fila (ou falha ao esgotar as tentativas) e o executor apaga a própria cópia.

O resultado fica em `job.saida` (`nome`, `caminho` no executor, `bytes`, `sha256`, `duracao_s`, `streams`,
`volume_medio_db`, `executor`, `validado_em`). Trazer o arquivo ao Samnote e catalogá-lo é assunto da biblioteca (OCE-69).

## Variáveis

| Variável | Para quê |
| --- | --- |
| `RENDER_EXECUTOR` | `desligado` (padrão), `ssh` ou `local` |
| `RENDER_LEASE_MS`, `RENDER_MAX_TENTATIVAS`, `RENDER_BACKOFF_BASE_MS`, `RENDER_BACKOFF_MAX_MS` | Parâmetros da fila |
| `RENDER_SSH_ALVO` (alias do SamPC), `RENDER_TUNEL_PORTA` | Alias do `~/.ssh/config` e porta do túnel no SamPC |
| `RENDER_SAMPC_BASE` e `RENDER_SAMPC_{EXECUTOR,PYTHON,MOTOR,DADOS,SCRIPT,SAIDA}` | Caminhos no SamPC. `RENDER_SAMPC_BASE` (pasta de trabalho do MORPH no SamPC, caminho absoluto) é **obrigatória** no modo `ssh`; sem ela o Dashboard não sobe e diz o motivo. As demais derivam dela |
| `RENDER_INTERVALO_MS` | Ciclo do despachante (5 s) |
| `RENDER_COMANDO`, `RENDER_SONDA`, `RENDER_MOTOR`, `RENDER_SAIDA`, `RENDER_NOME` | Modo `local` |
| `RENDER_TOKEN` | Substitui o arquivo `render-token` (testes) |

## Preparação do SamPC (uma vez)

Em `render-farm\`, na pasta de trabalho do MORPH no SamPC: `dados\` (com `config.json` do baseline, a junção `runtime` para
`baseline\dados\runtime` e o projeto mestre em `dados\projetos\`), `saida\` e `executor\` (preenchida pelo próprio
coordenador). O motor é o Motor MORPH importado na OCE-46/47, com o Python do ambiente principal do baseline (variáveis `RENDER_SAMPC_*`).

## Testes

`node --test`, estilo dos atuais:

- `render-fila.test.ts`: a fila com relógio falso (idempotência, lease, heartbeat, expiração, backoff exponencial,
  limite de tentativas, fencing, validação, nunca sobrescrever, cancelar/retentar, persistência);
- `render-http.test.ts`: o **Dashboard real como processo filho**, SQLite temporário e executor fake
  (`fixtures/executor-falso.mjs`): lease, heartbeat, expiração com backoff, fencing pela API, limite de tentativas,
  **reinício do backend (kill -9) com fila preservada**, **SamPC desligado** (sonda falha: jobs esperam sem gastar
  tentativa) e **SamPC desligado durante o processamento** (job volta e é retomado), validação reprovando arquivo;
- `render-executor.test.ts`: o executor de verdade com motor fake: cópia de trabalho, nome novo, mestre intacto,
  erro do motor, entrada inválida, **executor antigo que perde o lease e volta tarde** (não grava e não deixa arquivo),
  cancelamento, FFprobe/FFmpeg reais (pulado sem FFmpeg) e o conteúdo do pacote enviado ao SamPC.

## Evidência: render real no SamPC pelo executor (12/12/2026)

Dashboard local (`RENDER_EXECUTOR=ssh`, SQLite temporário), job enfileirado pela API com o projeto do
baseline (`20261212-122258-como-a-chuva-se-forma-baseline`, `ate: montagem`, `desde: render_cenas`,
`duracao_esperada_s: 42.7`). O coordenador copiou o executor por `scp`, abriu o túnel `ssh -R` e o executor rodou o
Motor MORPH (GTX 1060, NVENC) no SamPC:

| Passo | Resultado |
| --- | --- |
| Enfileirado → reivindicado | 17:31:06 → 17:32:10 (o Samnote ligou o executor no ciclo seguinte, com `scp` + SSH) |
| Cópia de trabalho `…-r24dadd80-t1` | criada a partir do mestre; motor refez `render_cenas` e `montagem` em ~34 s |
| Job | `concluido`, 1 tentativa, cerca 1, progresso 1 |
| Arquivo novo | `…\render-farm\saida\20261212-122258-como-a-chuva-se-forma-baseline-24dadd80-t1-764d5c0c.mp4`, 50.148.916 bytes |
| Validação (executor e fila) | 42,733 s (esperado 42,7); vídeo H.264 1920×1080 30 fps; áudio AAC 48 kHz estéreo; volume médio −14,7 dB |
| Conferência independente no SamPC (`ffprobe`, `Get-FileHash`) | mesma duração, mesmos codecs; SHA-256 `764d5c0c79273372b8b499cb736d73f067721f12bc117f7307661b36b85e62a7` |
| Mestre | `video_final.mp4` do projeto mestre em `render-farm\dados` e o original do baseline têm o mesmo SHA-256 `18bc0157…cd38d`: **intocados**. A saída tem hash e nome diferentes |
| Processo residente | nenhum `node` novo no SamPC depois do job: o executor saiu ao esvaziar a fila |

Log do job (`render_log`):

```text
17:31:06 info Job enfileirado.
17:32:10 info Reivindicado por <executor> (cerca 1, tentativa 1/5).
17:32:10 info Cópia de trabalho 20261212-122258-como-a-chuva-se-forma-baseline-r24dadd80-t1 criada a partir de 20261212-122258-como-a-chuva-se-forma-baseline.
17:32:13 info Motor MORPH rodando até montagem (refazendo desde render_cenas).
17:32:47 info Arquivo 20261212-122258-como-a-chuva-se-forma-baseline-24dadd80-t1-764d5c0c.mp4 medido: 42.7 s, video/h264 + audio/aac, -14.7 dB.
17:32:47 info Arquivo validado e disponível: 20261212-122258-como-a-chuva-se-forma-baseline-24dadd80-t1-764d5c0c.mp4 (764d5c0c7927).
```

Essa execução é manual (o motor real e o SamPC não rodam no CI).
