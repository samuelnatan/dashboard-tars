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

1. Na estação coordenadora, atualize a branch sobre a `main` aprovada e configure `RENDER_EXECUTOR=ssh`, `RENDER_SSH_ALVO` como alias SSH já configurado e `RENDER_SAMPC_BASE` como raiz absoluta da pasta de trabalho MORPH no executor, sem barra final. O alias deve autenticar em modo batch. Não grave valores de conexão, caminhos de máquina ou tokens no repositório.
2. Se os caminhos derivados não coincidirem com a instalação, configure os opcionais `RENDER_SAMPC_EXECUTOR`, `RENDER_SAMPC_PYTHON`, `RENDER_SAMPC_MOTOR`, `RENDER_SAMPC_DADOS` e `RENDER_SAMPC_SAIDA`. A raiz deve conter o baseline do motor e as pastas `render-farm\dados` e `render-farm\saida` exigidas pela OCE-68/69. `ffprobe`/`ffmpeg` devem estar disponíveis no executor. Não habilite modo local para gerar amostras oficiais.
3. Inicie o Dashboard e confirme `GET /api/morph/render` com despachante SSH disponível e `GET /api/morph/biblioteca/contagem` com 18 pacotes de motion importados e nenhum funcional sem render.
4. Comece com 2 ou 3 estilos disponíveis: `POST /api/morph/biblioteca/amostras` com seus ids. Acompanhe cada job em `/api/morph/render/jobs/<job-id>`; aguarde `concluido` e recebido. Inspecione os dois arquivos recebidos, os hashes e o ffprobe no computador da estação. Registre separadamente QA técnico e QA visual em `POST /api/morph/biblioteca/<id>/visual`. Só então prossiga com os demais estilos disponíveis.
5. Rode `POST /api/morph/biblioteca/amostras/sincronizar`, leia a contagem e registre, por amostra, hash SHA-256, estado, streams/codec/dimensões/duração de ffprobe e resultado/observação visual. Registre falhas sem promover o estilo.

Os nomes dos valores e destinos efetivos permanecem na configuração local ignorada pelo Git e na estação; a documentação e fixtures não incluem caminhos pessoais, IPs, nomes de dispositivos ou credenciais. CI usa motores falsos e não conta como evidência de render real.

## Checkpoint OCE-64

Use uma atualização da issue por checkpoint: começo e branch-base; primeiro lote e hashes/ffprobe; revisão visual do lote; restante e contagem por estado; PR e checks/revisões. Não anexar mídia pesada à issue: registrar os hashes e os resumos técnicos; os arquivos ficam no armazenamento local fora do Git. A validação real depende da configuração da OCE-69 no host coordenador, separada dos testes HTTP e unitários.
