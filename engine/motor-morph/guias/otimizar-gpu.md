# Ajustar o MOTOR MORPH para a sua placa de vídeo

Guia para quem instala e para a IA que ajuda (Claude, ChatGPT/Codex, Antigravity). O instalador já faz tudo isto
sozinho no fim; use este guia para conferir de novo, depois de trocar de placa ou de driver, ou quando algo ficar lento.

## Regras que não mudam
- **Com placa compatível, todo trabalho pesado vai para ela.** Nunca trocá-la pelo processador: nada de `libx264`,
  `libx265`, `device="cpu"`, `-hwaccel none` nem "plano B no processador". Sem placa compatível, o instalador liga o modo PC fraco.
- **Uma tarefa pesada por vez** (trava da placa). Com jogo aberto, a placa é do jogador: o ajuste espera o jogo fechar.
- **Só se mexe no `config.json`** (chave `perfil_gpu`). Não editar o código do MOTOR MORPH para ajustar a placa.
- O ajuste vale para a placa que foi medida. Trocou de placa: rode de novo.

## Passo 1 — Verificar (só lê, não grava nada)
```
.venv\Scripts\python.exe -m motor_morph gpu verificar
```
Mostra ✓ ou ✗ para cada item:

| Item | O que confere | Se der ✗ |
|---|---|---|
| placa | AMD Radeon ou NVIDIA no Windows (NVIDIA ganha num notebook com as duas) | instalar o driver da placa |
| driver (NVIDIA) | 551.76 ou mais novo (NVENC e PyTorch CUDA 12.8) | atualizar pela NVIDIA App |
| jogo | nenhum jogo aberto | fechar o jogo e rodar de novo |
| pytorch_placa / pytorch_voz | os dois ambientes enxergam a placa e a memória dela | rodar `INSTALAR_MOTOR_MORPH.bat` de novo |
| cabecas | ONNX Runtime com DirectML acha as cabeças na placa (runtime/ort_dml) | rodar o instalador de novo; sem ele o vídeo sai sem a proteção das cabeças (aviso CABECAS_INDISPONIVEL) |
| codificador | o FFmpeg tem `h264_nvenc` (NVIDIA) ou `h264_amf` (AMD) | rodar o instalador de novo |
| memoria | 8 GB ou mais na placa | com menos: Whisper small e vídeos mais curtos |

## Passo 2 — Ajustar
```
.venv\Scripts\python.exe -m motor_morph gpu otimizar
```

### AMD: caminho já conhecido (não mede nada)
Medido na RX 7600 (8 GB), já está no código e o ajuste só grava:
| Ajuste | Valor | Por quê |
|---|---|---|
| Codificador | `h264_amf -quality quality -rc vbr_peak` | 229 fps medidos e respeita a taxa (`hqvbr` fazia pré-análise lenta) |
| `HSA_OVERRIDE_GFX_VERSION` | `11.0.0` só na RX 7600 | outras AMD: nenhum valor fixo (`hsa_override` no config, se precisar) |
| Espera da placa | `hipSetDeviceFlags(4)` | sem ele, um núcleo do processador fica a 100% esperando a placa |
| Busca de kernel | `MIOPEN_FIND_MODE=FAST` | sem a busca longa a cada tamanho novo |
| Cor no FFmpeg | marcada na entrada | evita uma conversão de cor no processador (95 → 6 ms por quadro) |

### NVIDIA: padrões recomendados + medida na sua placa
Parte do padrão da NVIDIA para qualidade (`-preset p5 -tune hq -rc vbr`) e mede 3 presets em 4 s de vídeo 1080p30:
`p7` (melhor qualidade), `p5` e `p4` (mais rápido). Fica com o **melhor que ainda codifica a 120 fps ou mais** (4× o tempo
real, para o codificador não segurar o render); se nenhum chegar lá, o mais rápido que funcionou. O resultado vai para:
```json
"perfil_gpu": {"placa": "nvidia", "args": ["-preset", "p5", "-tune", "hq", "-rc", "vbr"], "fps": {"p7": 0, "p5": 0, "p4": 0}}
```
O quadro de teste é desenhado pelo FFmpeg (um pouco de processador, por 4 s); a codificação é toda na placa.
A IA pode ajustar à mão só dentro disto: presets `p1`–`p7`, `-tune hq|ll|ull`, `-rc vbr|cbr`.

## Passo 3 — Conferir e contar
- Rode o Passo 1 de novo: tudo ✓.
- O ajuste fica em `runtime\ajuste_gpu.json` e vai junto no **Exportar diagnóstico** (☰ Fila e pendências): guarde-o
  para comparar placas ao pedir ajuda.

## Para a IA que estiver ajudando
1. Rode `gpu verificar`. Para cada ✗, faça o que a tabela diz e rode de novo; não siga com ✗ em `placa`,
   `pytorch_placa` ou `codificador`.
2. Rode `gpu otimizar` e mostre o perfil gravado em português simples (qual preset e quantos fps).
3. Se a pessoa reclamar de lentidão, mostre o `fps` medido; se o render ficar lento com o preset escolhido, use um
   preset mais rápido (`p4`) no `perfil_gpu`. Nunca proponha o processador.
4. Não altere outros campos do `config.json` e não mostre chaves.
