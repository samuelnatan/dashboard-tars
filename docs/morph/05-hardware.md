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

## 2. SamPC (pendente)

Estado verificado: `tailscale status` mostra `sampc` (100.97.74.91) **offline**,
visto pela última vez há cerca de 9 horas. O Orca tem um ambiente remoto salvo
chamado `sampc`, mas a conexão (`ws://127.0.0.1:64525/`) recusou a conexão.
Nenhuma medição foi feita.

Ficam pendentes para a issue OCE-69 (SamPC como executor): GPU, driver, CUDA,
NVENC e AMF, FFmpeg, navegador headless, Whisper, memória, disco e codecs. O
relatório do Samnote acima serve de modelo de campos.

Comando de coleta sugerido (somente leitura), para rodar no SamPC quando
estiver ligado:

```powershell
Get-CimInstance Win32_VideoController | Select Name,DriverVersion,AdapterRAM
Get-CimInstance Win32_Processor | Select Name,NumberOfCores,NumberOfLogicalProcessors
(Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory
nvidia-smi
ffmpeg -hide_banner -encoders | Select-String "nvenc|amf|qsv"
```
