# Amostras reais e estado funcional por render (OCE-64)

## Regra de estado

Os 18 pacotes de motion começam como `importado`, mesmo quando a leitura estrutural encontra todos os arquivos. A conferência estrutural nunca prova que o Engine port conseguiu renderizar o estilo. Um pacote só aparece como `funcional` quando há uma amostra animada e uma estática recebidas pelo fluxo da OCE-69, seus hashes e relatórios técnicos conferem e a verificação visual aprova exatamente esses dois hashes. Uma nova amostra invalida a verificação visual anterior. O endpoint manual de estado recusa promover pacotes de motion diretamente.

Itens indisponíveis ou travados por versão paga não são enfileirados. Nenhuma API paga, Fable ou publicação participa desse processo. Os arquivos ficam fora do Git no armazenamento de trabalho do executor e no armazenamento por hash do recebedor; o catálogo guarda hashes, caminho relativo recebido, resumo de ffprobe, jobs e decisão visual.

## HTTP

Todas as rotas vivem sob `/api/morph/biblioteca`:

| Método e rota | Uso |
| --- | --- |
| `POST /amostras` | Enfileira amostras animada e estática para 1–18 ids elegíveis (`{"estilos":["estilo:<id>"]}`). Jobs idempotentes usam a Render Farm em modo SSH. |
| `POST /amostras/sincronizar` | Registra jobs concluídos somente depois que o recebedor confirmou tamanho e SHA-256. |
| `GET /<id>` | Retorna estado efetivo, as duas amostras, resumo técnico, falhas e verificação visual. |
| `POST /<id>/visual` | Registra `resultado` (`aprovada` ou `reprovada`), `autor` e `observacao`, preso aos hashes atuais das duas amostras. |
| `GET /contagem` | Conta estados efetivos da biblioteca. |

Render animado: vídeo de prévia gerado pelo motor local. Render estático: quadro extraído desse vídeo pelo FFmpeg local. O executor mede vídeo/imagem por ffprobe, confere dimensões, codecs, duração mínima, hash e bytes; o recebedor confere novamente hash e bytes antes de catalogar. QA técnico não substitui QA visual.

## Execução reproduzível

1. Na estação coordenadora, atualize a branch sobre a main aprovada e configure RENDER_EXECUTOR=ssh e RENDER_SSH_ALVO para o alias SSH local já configurado; informe à configuração local a raiz absoluta da pasta de trabalho MORPH no executor, sem barra final. O alias deve autenticar em modo batch. Não grave conexão, nomes de dispositivos, caminhos de máquina ou tokens no repositório.
2. Se os caminhos derivados não coincidirem com a instalação, configure localmente as opções RENDER_* para diretório do executor, Python, motor, dados e saída. A raiz deve conter o baseline do motor e as pastas render-farm\\dados e render-farm\\saida exigidas pela OCE-68/69. ffprobe e ffmpeg devem estar disponíveis no executor. Não habilite modo local para gerar amostras oficiais.
3. Inicie o Dashboard e confirme `GET /api/morph/render` com despachante SSH disponível e `GET /api/morph/biblioteca/contagem` com 18 pacotes de motion importados e nenhum funcional sem render.
4. Comece com 2 ou 3 estilos disponíveis: `POST /api/morph/biblioteca/amostras` com seus ids. Acompanhe cada job em `/api/morph/render/jobs/<job-id>`; aguarde `concluido` e recebido. Inspecione os dois arquivos recebidos, os hashes e o ffprobe no computador da estação. Registre separadamente QA técnico e QA visual em `POST /api/morph/biblioteca/<id>/visual`. Só então prossiga com os demais estilos disponíveis.
5. Rode `POST /api/morph/biblioteca/amostras/sincronizar`, leia a contagem e registre, por amostra, hash SHA-256, estado, streams/codec/dimensões/duração de ffprobe e resultado/observação visual. Registre falhas sem promover o estilo.

Os nomes dos valores e destinos efetivos permanecem na configuração local ignorada pelo Git e na estação; a documentação e fixtures não incluem caminhos pessoais, IPs, nomes de dispositivos ou credenciais. CI usa motores falsos e não conta como evidência de render real.

## Checkpoint OCE-64

Use uma atualização da issue por checkpoint: começo e branch-base; primeiro lote e hashes/ffprobe; revisão visual do lote; restante e contagem por estado; PR e checks/revisões. Não anexar mídia pesada à issue: registrar os hashes e os resumos técnicos; os arquivos ficam no armazenamento local fora do Git. A validação real depende da configuração da OCE-69 no host coordenador, separada dos testes HTTP e unitários.

## Retomada OCE-64 — 2026-12-13

- Antes: SQLite da validação tinha 36 jobs (22 concluídos/recebidos, 14 falhos, nenhum pendente ou ativo); os 22 arquivos tinham hashes SHA-256 e ffprobe já conferidos, e 11 aprovações visuais existentes estavam associadas aos hashes exatos. Esses artefatos e aprovações foram preservados; nenhum job concluído ou QA foi repetido.
- Host: SamPC respondeu a `hostname` como `SamPC`, serviço `sshd` estava Running. Diagnóstico somente leitura do catálogo confirmou 18 IDs suportados, com pacotes presentes; os erros históricos `Estilo de motion desconhecido` não demonstram estilo sem suporte.
- Causa adicional encontrada: `rotulos.mjs` tinha erro de sintaxe (`MOTOR MORPH`); corrigido para `MOTOR_MORPH`, copiado ao host e validado com `node --check`. `puppeteer-core` estava declarado no pacote, mas faltava em `node_modules`; dependências do motor foram instaladas com `npm ci --ignore-scripts`.
- Retentativa controlada dos quatro jobs falhos existentes de Vignelli e Warm Grain (sem criar IDs/jobs novos): após a correção e dependência, ambos os previews falharam com `Waiting failed`; os quatro jobs foram cancelados. Estado depois: 22 concluídos, 10 falhos, 4 cancelados, 0 pendentes/ativos; recebidos 22, aprovações visuais 11. Nenhum novo arquivo foi produzido, logo nenhuma nova hash/ffprobe/inspeção visual ou promoção funcional foi registrada.
- Bloqueio atual: prontidão do navegador/preview do Motor HTML (`Waiting failed`) ainda precisa de diagnóstico. Os dez jobs restantes seguem falhos e não foram reexecutados; sem marcar estilos como não suportados ou funcionais por inferência. Dashboard foi encerrado, SSH continua ativo e não há processo de render/executor ativo; os 22 artefatos permanecem fora do Git.
- PR #48 permanece draft, sem merge. Esta retomada adiciona timeouts finitos para sonda SSH, preparação SCP, startup do executor, recebimento SCP, ffprobe/ffmpeg e subprocessos de medição; o cancelamento/fechamento do filho é observado antes de liberar o despacho. `npm run typecheck` passou; `npm test` passou (147 aprovados, 5 pulados, 0 falhas).

### Correções do review independente — retomada do PR #48

- O head `87d6708134ed6646b0e2e7ac454480e0bab80a5b` recebeu quatro bloqueios P1. A origem oficial agora resolve `RENDER_SAMPC_MOTOR\motion_pacotes` ou `RENDER_SAMPC_MOTOR\motor-morph\motion_pacotes`; o padrão do SamPC é `ctr_motor\motor-morph`, conforme o layout do OCE-69.
- Todos os caminhos `RENDER_SAMPC_*` são validados antes de criar o despachante: caminhos absolutos Windows aceitam espaços, removem separador final e recusam aspas/metacaracteres. Catálogo segue como JSON pela entrada padrão do SSH; SCP usa SFTP (`-s`) e upload assíncrono com timeout de 75 s (abaixo do lease de 90 s), sem bloquear o loop, serializado e cancelável ao parar o despachante.
- A sincronização usa `lstat` nos diretórios e arquivos de destino, `realpath` para reconhecer somente a junction que aponta para a fonte oficial e falha fechado para links válidos/quebrados fora desse caso. Regressões focadas cobrem layouts da fonte, espaços/aspas/separadores finais, cancelamento, junction oficial e links de destino.
- Os dados e estados de fila existentes foram preservados; esta alteração não executou preflight SSH, não reenfileirou jobs e não tocou em SamPC, SQLite ou arquivos recebidos. Build, typecheck e CI ficam registrados no comentário de checkpoint do PR após a execução desta revisão.

## Catálogo de motion no root efetivo do executor (OCE-64, causa dos dez jobs falhos)

- **Causa:** o Motor MORPH resolve `motion_pacotes/` (e o catálogo de estilos) a partir de `MOTOR_MORPH_DADOS`, que o executor define com `RENDER_SAMPC_DADOS` (padrão `<base>\render-farm\dados`), e não a partir da pasta do programa. O root de dados da validação não tinha `motion_pacotes`; os cinco ids (`lemo.archive-lighttable`, `lemo.kino-montage`, `lemo.satellite-briefing`, `motor_morph.arquivo`, `motor_morph.webdoc`) existem na fonte oficial (`beta_cortes.json` e `engine/motor-morph/motion_pacotes`), então o defeito é sincronização de dados e não do renderer. O envio não conferia isso.
- **Origem dos arquivos:** só a pasta oficial do programa no executor (`RENDER_SAMPC_MOTOR`, padrão `ctr_motor\motor-morph`, correspondente a `engine/motor-morph` no Git): `motion_pacotes\_comum`, `_vendor`, `catalogo.json` (se existir) e a pasta de cada estilo pedido. `_previas`, saídas de render e qualquer outro dado nunca são copiados nem entram no Git.
- **Chave do path:** `<RENDER_SAMPC_DADOS>\motion_pacotes\<id>\pacote.json` (ou `estilo.json`) mais `motion_pacotes\_comum`. `catalogo.json`, quando presente, precisa ser JSON com a lista `estilos`.
- **Sincronização idempotente:** `server/src/morph/catalogo-motor.ts` copia só o que falta (`COPYFILE_EXCL`), não segue links simbólicos, não sobrescreve nada e informa arquivos divergentes sem tocá-los. Repetir não copia nada. Licenças e travas pagas seguem a regra existente: itens indisponíveis continuam recusados antes de qualquer conferência.
- **Validação (fail-fast):** `POST /amostras` agora faz `ssh <alvo> node catalogo-cli.js <programa> <dados> <ids>` (executor enviado pelo mesmo `scp` limitado) antes de enfileirar. Pendência devolve 409 com o arquivo ausente e **nenhum job é enfileirado**; executor inalcançável devolve 503 (nada é presumido). Como segunda trava, o executor repete a conferência/sincronização antes de subir o motor para cada job de amostra e falha de vez (sem retentativa) se o catálogo estiver incompleto.
- **Timeout:** a conferência usa o `scp` de preparo (`prepararTimeoutMs`, 120 s) e `ssh` com prazo próprio (`verificarTimeoutMs`, 60 s) com `ConnectTimeout=8`; no estouro o processo é encerrado (SIGTERM, depois SIGKILL após 2 s) e o envio é recusado. Os demais timeouts finitos de SSH/SCP/ffprobe e o cancelamento por árvore de processos, `timeout_s` e lease do #54 continuam em uma única `executar()`.
- **Checkpoint:** registrar na issue o root efetivo usado (sem caminhos pessoais), o resultado de `catalogo-cli` (`copiados`, `divergentes`, `problemas`) e só então a retentativa controlada dos dez jobs falhos. Nenhum render foi enfileirado ou executado neste passo.
