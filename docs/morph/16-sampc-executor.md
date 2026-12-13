# SamPC como executor preferencial (OCE-69)

Relatório de hardware, configuração do farm com os fatos medidos e a instalação do executor no SamPC. O hardware
completo e as medições por etapa estão em [05-hardware.md](05-hardware.md); a fila e o executor, em
[14-render-farm.md](14-render-farm.md). O acesso é **sempre por SSH** a partir do Samnote (alias SSH do SamPC, chave já
configurada); nenhuma conta de Claude ou Codex é usada no SamPC.

## Fatos medidos (12/12/2026)

| Item | Medido | Consequência para o farm |
| --- | --- | --- |
| CPU, RAM | i9-9900K 8c/16t; 31,9 GB (livre no baseline: 6,5 a 17 GB) | Um job por vez; o limite de RAM do motor (85 %) funcionou sem espera |
| GPU, driver | GTX 1060 6 GB (Pascal), driver 582.28, CUDA 13.0; PyTorch 2.9.1+cu126 enxerga a placa | Fixar cu126 no ambiente do motor (builds cu128+ removem Pascal) |
| Codificação | `h264_nvenc` 6,1×, `hevc_nvenc` 12,3×, `h264_mf` 9,7×, `libx264` 5,4× (1080p30, 20 s) | NVENC disponível; o motor mapeia o caminho "AMF" para NVENC na NVIDIA |
| FFmpeg | gyan full build 2023-09-07; decoders `*_cuvid` | `ffprobe` e `ffmpeg` (volumedetect) do executor vêm daí |
| Navegador headless | Chrome Headless Shell 159 (Playwright 1.65.1) | Renderizou as 8 cenas do baseline |
| Whisper pequeno (41 s de fala) | GPU 6,4 s (2,0 GB de VRAM); CPU 22,6 s | Etapa `tempos` em 16 s no motor (209 s no Samnote) |
| Discos | NVMe de 932 GB com ≈135 GB livres, mais dois discos de dados | Saídas e cópias de trabalho no NVMe, na pasta do farm |
| Ausentes | `onnxruntime`, `facenet_pytorch` | Só avisos não fatais; instalar se o critério visual exigir |
| Job real (OCE-68/69) | render das cenas + montagem do baseline em ≈34 s, incluindo cópia do projeto e subida do motor | Lease de 90 s com heartbeat a cada 30 s é folgado; `timeout_s` padrão de 1 h cobre jobs longos |

## Configuração do farm

| Parâmetro | Valor | Motivo |
| --- | --- | --- |
| Concorrência | 1 job por vez (um executor, um motor) | GPU de 6 GB e o motor ocupam a máquina inteira durante o render |
| Lease / heartbeat | 90 s / 30 s | Jobs reais fazem heartbeat a cada `lease/3`; queda do SSH vence o lease em até 90 s |
| Tentativas / backoff | 5; 30 s × 2^(n−1), teto 10 min | Absorve queda de SSH e do motor sem laço infinito |
| Ocioso | 30 s sem job e o executor sai | Nenhum processo residente no SamPC |
| Caminhos | `render-farm\{executor,dados,saida}` dentro de `RENDER_SAMPC_BASE` (pasta de trabalho do MORPH no SamPC); motor e Python como nas demais variáveis `RENDER_SAMPC_*` | Tudo dentro da pasta de trabalho; nada fora dela foi alterado |

## Instalação (uma vez, só por SSH)

1. Criar `render-farm\dados` com o `config.json` do baseline, a junção `runtime` para o `runtime` do baseline e o
   projeto mestre em `dados\projetos\`; criar `render-farm\saida`.
2. O código do executor (`executor\`) é copiado pelo próprio coordenador por `scp` a cada lançamento (`ARQUIVOS_EXECUTOR`).
3. No Samnote: `RENDER_EXECUTOR=ssh` (variáveis em [14-render-farm.md](14-render-farm.md)).

SamPC desligado: os jobs esperam na fila (estado do despachante `indisponivel`); ao ligar, o próximo ciclo o religa.

## Do SamPC ao Samnote, sem sobrescrever

Depois que a fila valida o arquivo (`job.estado = concluido`), o **recebedor** do Samnote o traz por `scp`:

- só aceita origem **derivada**: exatamente `<pasta de saída do executor>/<nome validado>`, com caracteres simples (letras, números, `.`, `_`, `-`, `:` e barras). Nada que um shell remoto interprete e nenhum outro arquivo do SamPC, mesmo com relatório forjado. O `scp` ainda roda com `-s` (SFTP, sem shell remoto);
- baixa para `render-recebidos\.parciais\<uuid>.parcial`, confere **tamanho e SHA-256** contra o que foi validado e só então
  cria `render-recebidos\<2>\<sha256>\<nome>` com `link` (falha se já existir): nunca sobrescreve;
- se o destino já existe com o mesmo hash, só registra; com hash diferente, recusa (`409 conflito`) e não toca em nada;
- grava `manifesto.json` ao lado (`wx`) e a linha em `render_recebido`. O manifesto usa o formato de ativo de `versao.json`
  (`asset_id`, `sha256`, `path`) mais a proveniência (job, entradas, executor, validação);
- com o SamPC fora, o arquivo espera e a tentativa se repete (30 s); a origem no SamPC não é apagada.

Rotas: `GET /api/morph/render` (`recebidos`, `erro_recebimento`), `GET /api/morph/render/jobs/{id}` (`recebido`) e
`POST /api/morph/render/jobs/{id}/receber`. Ligar o manifesto ao `episodio.json` do TARS-BRAIN é da OCE-60/76.

## Evidência: job pesado no SamPC, de volta ao Samnote (12/12/2026)

Job `8f8eb746` (baseline, `ate: montagem`, `desde: render_cenas`, `revisao: oce69`), enfileirado pela API, executado no SamPC
pelo executor por SSH e recebido pelo Samnote:

| Item | Resultado |
| --- | --- |
| Estado | `concluido`, 1 tentativa, cerca 1; recebido às 17:46:46Z |
| Arquivo no SamPC | `render-farm\saida\20261212-122258-como-a-chuva-se-forma-baseline-8f8eb746-t1-ab11560d.mp4`, 50.152.672 bytes |
| Validação | 42,733 s (esperado 42,7); H.264 1920×1080 30 fps; AAC; áudio audível |
| No Samnote | `render-recebidos\ab\ab11560d…\<mesmo nome>.mp4`; `sha256sum` = `ab11560d09634ca2096382935751f280cfde26832a8e6a10efcda21e920435cf` (igual ao validado); `ffprobe` 42,733333 s |
| Manifesto | `manifesto.json` com `asset_id = render:8f8eb746-…`, `sha256`, `path` relativo, job, entradas e executor |
| Arquivos anteriores | o mestre do baseline e a saída da OCE-68 (`764d5c0c…`) não foram tocados |

Execução manual (o SamPC não roda no CI).
