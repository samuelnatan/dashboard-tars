# Validação técnica em 9:16 com motores nossos (OCE-70)

Prova técnica de produção vertical curta (`9:16`, `1080x1920`, até `30 s`) executada pela Render Farm no SamPC e recebida no Samnote, usando exclusivamente **FFmpeg** (licença LGPL/GPL do próprio binário FFmpeg), sem acionar nem contornar o recurso pago `9:16` do Motor MORPH importado.

## Restrição preservada (trava paga)

- O código do Motor MORPH importado mantém a recusa de projetos `9:16` intacta; nenhuma trava, flag ou arquivo de licença foi alterado ou contornado.
- Quando `entradas.perfil === 'vertical-9x16'`, o `ExecutorRender` (`server/src/morph/executor.ts`) desvia para o caminho próprio em `server/src/morph/vertical.ts` e **não instancia nem chama** o `MotorMORPH`.
- O pacote do executor (`ARQUIVOS_EXECUTOR` em `server/src/morph/despachante.ts`) inclui `server/src/morph/vertical.js`, sem puxar `node:sqlite` nem código do servidor.

## Contrato do perfil `vertical-9x16`

| Componente | Regra |
| --- | --- |
| Fila (`server/src/morph/fila.ts`) | Só aceita `perfil: 'vertical-9x16'` na etapa `render`; exige `duracao_s` finita (`0 < duracao_s <= 30`), `inicio_s >= 0` e `fonte` relativa ao projeto (sem traversal `..`). |
| Filtro (`server/src/morph/vertical.ts`) | `1080x1920`, `30 fps`, `yuv420p`, `+faststart`, áudio `AAC 48 kHz` estéreo (`160 kbps`). O quadro `16:9` cabe inteiro na largura (`1080`) sobre fundo ampliado e desfocado (`boxblur=30:3`), sem cortar conteúdo. |
| Encoder | Padrão `libx264`; configurável via `encoder_vertical` (por exemplo `h264_nvenc` onde houver GPU). |
| Validação (`server/src/morph/validacao.ts`) | Além de codec, áudio audível (`volumedetect`) e hash SHA-256, exige stream de vídeo exatamente `1080x1920` e duração até `31 s` (impede que um `16:9` passe por vertical). |

## Evidência real: SamPC -> Samnote (13/12/2026)

Job `3c74c3ea-e7c4-4594-8acb-5263aa2da559` enfileirado sobre o projeto mestre já existente do baseline (`20261212-122258-como-a-chuva-se-forma-baseline`, `fonte: saida/video_final.mp4`, `inicio_s: 2`, `duracao_s: 15`, `revisao: oce70-v1`), executado no SamPC via túnel SSH e recebido no Samnote por `scp`:

| Item | Resultado medido |
| --- | --- |
| Estado e tentativas | `concluido`, tentativa `1/5`, cerca `1`, executor `sampc` |
| Arquivo | `20261212-122258-como-a-chuva-se-forma-baseline-3c74c3ea-t1-ba71fc4f.mp4` (`1.891.137` bytes) |
| SHA-256 | `ba71fc4f6d240e8d70c3001d41549dcf969ae4551e764c40d862609ee4ad7f7a` (idêntico entre SamPC e Samnote) |
| `ffprobe` (vídeo) | `h264` High@L4.0, `1080x1920`, SAR `1:1`, DAR `9:16`, `30 fps`, `yuv420p`, `bt709`, `15,000 s` (`450` frames) |
| `ffprobe` (áudio) | `aac` LC, `48000 Hz`, estéreo, `15,000 s`; `volumedetect` médio `-14,6 dB` |
| Destino no Samnote | `render-recebidos/ba/ba71fc4f6d240e8d70c3001d41549dcf969ae4551e764c40d862609ee4ad7f7a/20261212-122258-como-a-chuva-se-forma-baseline-3c74c3ea-t1-ba71fc4f.mp4` |
| Revisão visual (frames `2 s`, `7 s`, `12 s`) | Faixa `16:9` central legível (cenas de raio, nascer do sol e cartão `AR MAIS FRIO`), fundo desfocado coerente com a paleta, sem distorção ou barras pretas |

## Limitações reais e capacidades verticais pendentes (história 107)

1. **Reframe sobre material `16:9` existente**: nesta validação o vídeo vertical nasce de um corte `16:9` já montado; legendas queimadas na fonte permanecem na faixa central e aparecem suavemente no fundo desfocado, sem *safe areas* nativas de `9:16`.
2. **Sem criação nativa de projeto `9:16`**: o Motor MORPH importado continua recusando `9:16` (`projeto.py`); projetos verticais nativos exigem orquestrador próprio fora do motor pago.
3. **Sem cenas de motion e estilos `1080x1920`**: os pacotes atuais da Creative Library são `16:9`; cenas HTML/Playwright em `1080x1920` e *safe areas* de legenda seguem pendentes.
4. **Sem canal Shorts nem cortes automáticos**: fora do escopo da OCE-70 e sem publicação automática.
5. **Encoder GPU opcional**: a validação real usou o padrão `libx264`; `h264_nvenc` fica disponível via configuração `encoder_vertical` sem alteração de código.

## Testes automatizados

- `server/test/render-vertical.test.ts`: validação de entradas na fila (`etapa`, `duracao_s`, `inicio_s`, `fonte` sem traversal), política de `problemasDoRelatorio` para `1080x1920` vs `16:9` e duração máxima, montagem dos argumentos FFmpeg e execução completa do `ExecutorRender` com `ffmpeg`/`ffprobe` reais provando que o `motor` importado não é chamado.
- `server/test/render-executor.test.ts`: garante que `ARQUIVOS_EXECUTOR` inclui todo o fecho de imports de `executor-main.js` (incluindo `vertical.js`), sem `node:sqlite`.
