# Relatório de hardware (M01, bloco e)

Medido em 2026-12-12 com consultas somente leitura (CIM, `ffmpeg`, `ffprobe`,
`git`). Nenhum driver, programa ou configuração global foi alterado.

## 1. Samnote (medido)

| Item | Valor |
| --- | --- |
| Máquina | Notebook Titanium B155 MAX |
| Sistema | Windows 11 Pro 10.0.22631 |
| CPU | Intel Core i7-4710MQ, 2,5 GHz, 4 núcleos e 8 threads (Haswell, 2014) |
| Memória | 15,9 GB |
| GPU dedicada | NVIDIA GeForce GTX 850M, 2 GB, arquitetura Maxwell (compute 5.0) |
| Driver NVIDIA | 22.21.13.8205 (série 382.05), de 2017 |
| GPU integrada | Intel HD Graphics 4600, 1 GB compartilhado, driver 20.19.15.4531 |
| `nvidia-smi` | ausente |
| CUDA | indisponível: o driver 382 só entende CUDA 9.1 e o PyTorch atual exige CUDA 12 ou superior |
| Disco C: | 232 GB, 11,7 a 14,1 GB livres durante a sessão (limite operacional: parar abaixo de 1,5 GB) |
| Disco T: | 1,9 TB, ~106 GB livres; área de trabalho da missão `T:\_morph-trabalho` |
| Rede | Tailscale: `samnote` 100.121.140.3 |

### Codificação de vídeo (teste real de 2 s, 1280×720, FFmpeg 9.0)

| Codificador | Resultado |
| --- | --- |
| `libx264` (CPU) | funciona |
| `h264_mf` (Media Foundation do Windows) | funciona |
| `h264_nvenc` | falha (`Invalid argument`): driver antigo demais |
| `h264_qsv` | falha: driver da Intel não expõe o codificador |
| `h264_amf` | falha: sem GPU AMD |

Codecs compilados no FFmpeg instalado: `libx264`, `libx265`, `av1_nvenc`,
`hevc_nvenc`, `hevc_qsv`, `hevc_amf`, entre outros. Os de hardware não
funcionam nesta máquina. Aceleração listada: `cuda`, `qsv`, `d3d11va`,
`dxva2`, `opencl`, `vulkan`, `d3d12va` e `amf`, mas apenas a decodificação por
`d3d11va`/`dxva2` é plausível com este driver.

### Software

| Item | Versão e origem |
| --- | --- |
| Python | 3.12.10 (instalação de usuário), usado só para criar os venvs de T: |
| Node | 22.23.2 (instalação de terceiros no perfil do Samuel) |
| Git | no perfil do Samuel |
| FFmpeg e FFprobe | 9.0 full build (Gyan, via WinGet) |
| Navegador headless | `chrome.cmd` do perfil do Samuel; o Playwright baixará o seu próprio `chromium-headless-shell` em T: para o baseline |
| Whisper | `openai-whisper 20250625` e `faster-whisper 1.2.1` instalados no Python do usuário (não usados; o baseline usa o ambiente isolado) |
| PyTorch global | 2.15.0 no Python do usuário (não usado) |

### Veredicto para o motor externo

O motor exige GPU NVIDIA GTX 1050 Ti 4 GB ou melhor com driver 551.76, ou AMD
RX 7000/9000. O Samnote **não atinge o mínimo** (2 GB de VRAM, driver de 2017).
O motor reconhece isso e oferece o **modo PC fraco**: cálculo no processador
preso a 2 núcleos e 4 threads, codificação no chip de vídeo quando existe (aqui
só `h264_mf`) e por último `libx264`, tempos por Whisper pequeno na CPU, e
recusa tudo que só roda na GPU (juiz visual, mapa de obra, controle de
qualidade por GPU). O README do motor estima de 1 a 3 horas por vídeo de 10
minutos nesse modo.

Conclusões para a Render Farm:

1. O Samnote serve como coordenador (fila SQLite, validação de arquivos, API) e
   como executor de **emergência** de jobs curtos, nunca para jobs pesados.
2. O render pesado e o juiz visual dependem do SamPC (ver abaixo).
3. O baseline do Samnote mede o piso de desempenho, não o desempenho de
   produção.

## 2. SamPC (medido em 12/12/2026, acesso por SSH com chave já configurada)

Trabalho feito só em `C:\Users\Sam-PC\morph-trabalho` (clone, ambientes, caches
e evidências). Nada fora dessa pasta foi alterado.

| Item | Valor |
| --- | --- |
| Sistema | Windows 11 Pro 10.0.26300, PowerShell remoto |
| CPU | Intel Core i9-9900K, 8 núcleos / 16 threads |
| Memória | 31,9 GB (2 × 16 GB, 2400 MHz); livre durante o baseline: 6,5 a 17 GB |
| GPU | NVIDIA GeForce GTX 1060 6 GB, driver 582.28, CUDA 13.0 (driver), pstate P8 em repouso, 120 W |
| CUDA no PyTorch | 2.9.1+cu126, cuDNN 9.10, capacidade 6.1 (Pascal): funciona |
| Discos | C: NVMe Kingston 932 GB (≈135 GB livres); HDD HGST 932 GB; Seagate Expansion 1,8 TB |
| FFmpeg | 2023-09-07 gyan full build; encoders `h264_nvenc`, `hevc_nvenc`, `av1_nvenc`, `h264_qsv`, `h264_mf`, `libx264`; decoders `h264_cuvid`, `hevc_cuvid` |
| Python / Node / git | 3.11.9 (venv da GPU); Python 3.12.14 baixado por `uv` para o venv principal; Node 24.13.1; git 2.53 |
| Navegador headless | Chrome Headless Shell 159 (Playwright 1.65.1): renderizou as 8 cenas |

### Codificação de 20 s de vídeo 1080p30 a 12 Mb/s (`testsrc2`)

| Encoder | Tempo | Velocidade |
| --- | --- | --- |
| `h264_nvenc` (p5) | 3,3 s | 6,1× tempo real |
| `hevc_nvenc` (p5) | 1,6 s | 12,3× |
| `libx264` (medium) | 3,7 s | 5,4× |
| `h264_mf` | 2,1 s | 9,7× |

A fonte sintética pesa mais que o vídeo real; os números servem só de ordem de
grandeza. O motor chama o caminho de hardware de "AMF" no log; na NVIDIA ele
mapeia para NVENC (`util.py`, tabela de placas).

### Whisper pequeno (`openai/whisper-small`), narração de 41 s

| Dispositivo | Carga | Transcrição | Pico de VRAM |
| --- | --- | --- | --- |
| GTX 1060 (fp16) | 0,9 s | 6,4 s | 2,0 GB |
| CPU i9-9900K (fp32) | 0,2 s | 22,6 s | — |

No pipeline do motor, a etapa `tempos` levou 16 s na GPU, contra 209 s na CPU do
Samnote.

### Tempos por etapa do baseline (mesmo projeto, SamPC em modo GPU)

| Etapa | Tempo | Observação |
| --- | --- | --- |
| roteiro | 0 s | roteiro pronto |
| voz | 4 s | locução importada, normalizada em −14 LUFS |
| tempos | 16 s | Whisper pequeno na GPU |
| direção | 60 s | respondida pela IA guia (eu) |
| mídia | 1.929 s | ≈ 7 min de trabalho do motor; o resto foi espera pela conferência da IA guia |
| render das cenas | 44 s | 8 cenas, GPU |
| montagem | 16 s | vídeo de 42,7 s |

### Conclusões para a Render Farm (OCE-68, OCE-69)

1. O SamPC é o executor principal: GPU com NVENC, 6 GB de VRAM (Whisper pequeno
   usa 2 GB), 16 threads e disco rápido. O baseline completo levou cerca de 1 min
   de máquina em render e montagem.
2. A GTX 1060 (Pascal) exige PyTorch cu126; builds cu128 em diante removem esse
   chip. Fixar a versão no executor.
3. Faltam no executor `onnxruntime` (detector de cabeças) e `facenet_pytorch`
   (controle de qualidade da GPU). Ambos são avisos não fatais; instalar só se o
   critério visual exigir.
4. O limite de RAM do motor (85 % por padrão) funcionou sem espera no SamPC.
5. A medição não cobre OmniVoice (excluído), cortes 9:16 (trava paga) nem Whisper
   médio ou grande; a validação vertical fica em OCE-70.
