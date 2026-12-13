# Validação técnica em 9:16 com motores nossos (OCE-70)

Prova técnica de produção vertical curta (`9:16`, `1080x1920`, até `30 s`) executada pela Render Farm no SamPC e recebida no Samnote, usando exclusivamente **FFmpeg**, sem acionar nem contornar o recurso pago `9:16` do Motor MORPH importado.

## Restrição preservada (trava paga)

- O código do Motor MORPH importado mantém a recusa de projetos `9:16` intacta; nenhuma trava, flag ou arquivo de licença foi alterado ou contornado.
- Quando `entradas.perfil === 'vertical-9x16'`, o `ExecutorRender` (`server/src/morph/executor.ts`) desvia para o caminho próprio em `server/src/morph/vertical.ts` e **não instancia nem chama** o `MotorMORPH`.
- O pacote do executor (`ARQUIVOS_EXECUTOR` em `server/src/morph/despachante.ts`) inclui `server/src/morph/vertical.js`, sem puxar `node:sqlite` nem código do servidor.

## Proveniência e licença do FFmpeg no SamPC

O encoder padrão do perfil (`libx264`) exige FFmpeg compilado com suporte GPL (`https://ffmpeg.org/legal.html`). Verificação direta no binário instalado no SamPC (sem instalação nem download adicional):

- **Versão**: `ffmpeg version 2023-09-07-git-9c9f48e7f2-full_build-www.gyan.dev` (compilado com `gcc 12.2.0 (Rev10, Built by MSYS2 project)`).
- **`ffmpeg -buildconf` relevante**: `--enable-gpl --enable-version3 --enable-static --disable-w32threads --disable-autodetect ... --enable-libx264 ...` (`libavutil 58.19.100`, `libavcodec 60.26.100`, `libavformat 60.11.100`, `libavfilter 9.11.100`).
- **Licença efetiva e encoder**: **GPLv3+** (`--enable-gpl --enable-version3` com `libx264`).
- **Proveniência e obrigações**: build estático `full_build` de `www.gyan.dev`; utilizado exclusivamente para execução interna na Render Farm (sem redistribuição de binários). Caso o binário seja redistribuído no futuro, aplicam-se as obrigações da GPLv3+ (aviso de licença, direitos autorais e disponibilização do código-fonte correspondente).

## Contrato do perfil `vertical-9x16`, orçamento e cancelamento

| Componente | Regra |
| --- | --- |
| Fila (`server/src/morph/fila.ts`) | Só aceita `perfil: 'vertical-9x16'` na etapa `render`; exige `duracao_s` finita (`0 < duracao_s <= 30`), `inicio_s >= 0` e `fonte` relativa ao projeto (sem traversal `..`). |
| Orçamento e cancelamento (`server/src/morph/executor.ts`) | `executar` propaga `entradas.timeout_s` (padrão `600 s`; a fila recusa valor não finito, não positivo ou acima de `3600 s`, o padrão de 1 h do contrato do render), vigia `estado.perdido` (perda de lease/cancelamento) e `this.parado` durante a execução, encerra a árvore/grupo de processos do FFmpeg (Windows: `taskkill /T /F` já no pedido e de novo após 2 s; POSIX: `SIGTERM` no grupo, `SIGKILL` no grupo após 2 s ou assim que o líder sai, para pegar netos que ignoram `SIGTERM`) e bloqueia gravação/conclusão stale. |
| Filtro (`server/src/morph/vertical.ts`) | `1080x1920`, `30 fps`, `yuv420p`, `+faststart`, áudio `AAC 48 kHz` estéreo (`160 kbps`). O quadro `16:9` cabe inteiro na largura (`1080`) sobre fundo ampliado e desfocado (`boxblur=30:3`), sem cortar conteúdo. |
| Encoder | Padrão `libx264`; configurável via `encoder_vertical` (por exemplo `h264_nvenc` onde houver GPU). |
| Validação (`server/src/morph/validacao.ts`) | Além de codec, áudio audível (`volumedetect`) e hash SHA-256, exige stream de vídeo exatamente `1080x1920` e duração até `31 s` (impede que um `16:9` passe por vertical). |

## Evidência real verificada: SamPC -> Samnote (13/12/2026)

Job `3c74c3ea-e7c4-4594-8acb-5263aa2da559` executado sobre o projeto mestre já existente do baseline (`20261212-122258-como-a-chuva-se-forma-baseline`, `fonte: saida/video_final.mp4`, `inicio_s: 2`, `duracao_s: 15`, `revisao: oce70-v1`), no SamPC via túnel SSH e recebido no Samnote por `scp` (o arquivo MP4 permanece fora do Git):

| Item | Resultado verificado |
| --- | --- |
| Estado e tentativas | `concluido`, tentativa `1/5`, cerca `1`, executor `sampc` |
| Arquivo | `20261212-122258-como-a-chuva-se-forma-baseline-3c74c3ea-t1-ba71fc4f.mp4` (`1.891.137` bytes) |
| SHA-256 | `ba71fc4f6d240e8d70c3001d41549dcf969ae4551e764c40d862609ee4ad7f7a` (conferido no arquivo recebido no Samnote e igual ao validado no SamPC) |
| `ffprobe` bruto (resumo) | `index=0 codec_name=h264 codec_type=video width=1080 height=1920 r_frame_rate=30/1`; `index=1 codec_name=aac codec_type=audio sample_rate=48000 channels=2`; `duration=15.000000 size=1891137 bit_rate=1008606` (`volumedetect` médio `-14,6 dB`) |
| Destino no Samnote | `render-recebidos/ba/ba71fc4f6d240e8d70c3001d41549dcf969ae4551e764c40d862609ee4ad7f7a/20261212-122258-como-a-chuva-se-forma-baseline-3c74c3ea-t1-ba71fc4f.mp4` (com `manifesto.json` ao lado) |
| Revisão visual (frames `2 s`, `7 s`, `12 s`) | Faixa `16:9` central legível (cenas de raio, nascer do sol e cartão `AR MAIS FRIO`), fundo desfocado coerente com a paleta, sem distorção ou barras pretas |

## Limitações reais e capacidades verticais pendentes (história 107)

1. **Reframe sobre material `16:9` existente**: nesta validação o vídeo vertical nasce de um corte `16:9` já montado; legendas queimadas na fonte permanecem na faixa central e aparecem suavemente no fundo desfocado, sem *safe areas* nativas de `9:16`.
2. **Sem criação nativa de projeto `9:16`**: o Motor MORPH importado continua recusando `9:16` (`projeto.py`); projetos verticais nativos exigem orquestrador próprio fora do motor pago.
3. **Sem cenas de motion e estilos `1080x1920`**: os pacotes atuais da Creative Library são `16:9`; cenas HTML/Playwright em `1080x1920` e *safe areas* de legenda seguem pendentes.
4. **Sem canal Shorts nem cortes automáticos**: fora do escopo da OCE-70 e sem publicação automática.
5. **Encoder GPU opcional**: a validação real usou o padrão `libx264`; `h264_nvenc` fica disponível via configuração `encoder_vertical` sem alteração de código.

## Testes automatizados

- `server/test/render-vertical.test.ts`: validação de entradas na fila (`etapa`, `duracao_s`, `inicio_s`, `fonte` sem traversal), política de `problemasDoRelatorio` para `1080x1920` vs `16:9` e duração máxima, montagem dos argumentos FFmpeg, execução real sem chamar `MotorMORPH`, além de testes de `timeout_s` (validação na fila e expiração), cancelamento via API, perda de lease (fencing) e cancelamento de uma árvore real pai→neto (neto ignora `SIGTERM`; asserção de PID morto, em Windows e POSIX) com cobertura do `taskkill /T /F` por plataforma injetada.
- `server/test/render-executor.test.ts`: garante que `ARQUIVOS_EXECUTOR` inclui todo o fecho de imports de `executor-main.js` (incluindo `vertical.js`), sem `node:sqlite`.

> **Reconciliação pendente com o PR #48 (OCE-64):** o #48 reescreve a mesma `executar()` e mexe em `executor-main.ts`; `git merge-tree` com este branch dá conflito em `executor.ts` e `executor-main.ts`. Este PR não incorpora o #48. Quem entrar em segundo resolve o conflito à mão, mantendo `expirou` + kill forçado em 2 s do #48 junto com `cancelado`, grupo POSIX e `taskkill /T /F` daqui, e roda `render-*.test.js` de novo.
