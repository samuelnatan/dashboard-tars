# Baseline do Motor MORPH (M01, bloco d)

Reprodução, em ambiente isolado, do vídeo curto 16:9 que o motor externo
(PANDORA Gratuito 1.0.2, commit `8ea525b6…`) produz, **sem OmniVoice**, sem
chamada paga e sem publicar nada. Código, ambientes, logs, hashes e o MP4 ficam
**fora do git** (veja a seção 7).

## 1. Resultado

| Ambiente | Resultado |
| --- | --- |
| **SamPC** (i9-9900K, GTX 1060 6 GB, modo GPU) | **Concluído.** `video_final.mp4`, 42,7 s, 1920×1080, 30 fps, H.264 Main + AAC 48 kHz, 50,2 MB. A montagem aprovou o vídeo (1282 quadros, narração de 41,25 s). A conferência do fim achou 6 pontos e 0 erros. |
| **Samnote** (i7-4710MQ, GTX 850M, modo PC fraco) | **Interrompido no render.** Roteiro, voz, tempos, direção, mídia e legenda concluíram em CPU. O render esperava 5 GB de RAM livre e havia 2,2 GB, ocupados por programas fora do baseline (Orca). Interrompido por decisão do coordenador, que passou o teste de referência ao SamPC. |

O Samnote fica como evidência do modo PC fraco: seis das nove etapas rodaram
em CPU, e a sexta (render) trava por memória.

## 2. Ambiente e desvios do instalador

O instalador do motor (`instalar.ps1`) foi **lido, mas não executado**: ele
instala em pastas do usuário e baixa modelos grandes. Cada passo foi refeito à
mão, em pasta isolada.

| Item | Samnote | SamPC |
| --- | --- | --- |
| Pasta de trabalho | pasta de trabalho do MORPH no Samnote | pasta de trabalho do MORPH no SamPC |
| Código | `git archive` do commit fixado | idem (clone público, `checkout` do commit) |
| Dados (`PANDORA_DADOS`) | `baseline\dados` | `baseline\dados` |
| Python do venv principal | 3.12 | 3.12.14 (baixado por `uv` para a pasta de trabalho) |
| Python do venv da GPU | 3.12, PyTorch 2.9.1 **CPU** | 3.11.9, PyTorch 2.9.1 **cu126** |
| `config.json` | `modo_pc_fraco` verdadeiro, `placa_compativel` falso | `modo_pc_fraco` falso, placa detectada |
| Whisper | `openai/whisper-small`, CPU | idem, GPU |
| Locução | `narracao_sapi.wav` (voz SAPI "Microsoft Maria", pt-BR, 41,25 s) | idem |
| Roteiro | `roteiro.txt` (74 palavras, "Como a chuva se forma") | idem |

Desvios deliberados, comuns às duas máquinas:

1. **Sem OmniVoice** e sem voz clonada: a locução é um WAV importado.
2. **Sem easyocr, facenet_pytorch e onnxruntime-directml.** O detector de
   cabeças (`cabecas_gpu.py`) e o controle de qualidade da GPU (`qc_gpu.py`)
   falham com aviso não fatal (`CABECAS_INDISPONIVEL`, `QC_GPU_INDISPONIVEL`).
3. **Sem IA paga:** `modelo_roteiro`, `modelo_direcao` e `modelo_avaliacao` em
   `agente`; `imagem_ia` e `video_ia` desligados; YouTube desligado.
4. **A "IA guia" fui eu.** O motor entrega tarefas (direção, conferência de mídia,
   decisão do diretor) a um agente conectado por batimento. Respondi cada uma
   olhando as folhas de mídia e **recusei** as imagens fora do tema (Via Láctea,
   Big Bang, infográficos com nome e data, entrevista de TV), como o guia manda.
   Isso conta como "IA" no baseline, sem custo externo.
5. **Sem contato do canal na Wikimedia:** limite de 10 buscas por minuto.
6. **Sem chaves** de Pexels e Pixabay.
7. No SamPC, numpy e as demais dependências do venv da GPU não seguem
   `requirements.txt` à risca (versões mais novas que o Python 3.11 aceita);
   o venv principal segue o arquivo.

## 3. Etapas e tempos

| Etapa | Samnote (PC fraco) | SamPC (GPU) |
| --- | --- | --- |
| roteiro | 0 s | 0 s |
| voz (locução importada, −23,79 → −14,34 LUFS) | 46 s | 4 s |
| tempos (Whisper pequeno, 74 palavras) | 209 s | 16 s |
| direção (7 cenas) | 55 s | 60 s |
| mídia | 385 s (3 voltas de conferência) | 1.929 s (4 voltas; ≈ 25 min foram espera por mim) |
| legenda | 1 s | 0 s |
| render das cenas | **não concluiu** (espera de RAM) | 44 s, 8 cenas |
| montagem | — | 16 s |

Mistura final no SamPC: 72 % material real, 28 % motion, 0 % IA (efetivo de
motion 39,7 % no render, por causa das reservas).

## 4. O que o baseline provou

- O núcleo de projeto por etapas com hash e retomada funciona (as duas máquinas
  retomaram após falhas).
- Roteiro, locução importada, tempos, legenda, direção, mídia gratuita, motion
  em HTML, render e montagem funcionam sem OmniVoice e sem gasto.
- A trava de segurança de memória do motor é real: no PC fraco ela espera até
  45 min e, sem memória, não renderiza.
- O modo GPU na GTX 1060 funciona com PyTorch cu126; o NVENC está disponível
  (ver [05-hardware.md](05-hardware.md)).

## 5. Bloqueios e avisos reais

| Código | Onde | Efeito |
| --- | --- | --- |
| `ERRO_GPU` (torch não enxerga a GPU) | Samnote, 1ª execução | resolvido com `placa_compativel` falso e `PANDORA_DISPOSITIVO=cpu` |
| "nenhuma IA conectada" | ambos | resolvido com batimento (`registrar_conexao`, válido 180 s) |
| espera de RAM do render | Samnote | bloqueia o render no PC fraco (5 GB necessários) |
| `CABECAS_INDISPONIVEL`, `QC_GPU_INDISPONIVEL` | ambos | detectores opcionais ausentes; não fatal |
| `IMAGEM_IA_FALHOU`, `SEM_MATERIAL_REAL`, `RESERVA_MIDIA` | ambos | cenas sem banco caem para motion |
| `BANCO_SEM_CHAVE`, `BANCO_LIMITE` | ambos | sem Pixabay/Pexels; limite da Wikimedia |
| `REVISAO_DO_FIM` (6 pontos, 0 erros) | SamPC | relatório de defeitos gerado |
| Bancos devolvem muito material fora do tema (Archive) | ambos | exige conferência; 3 a 4 voltas e decisão final de "frase" |

Pendências que o baseline **não** cobre: legenda `.srt`, miniatura, cortes e 9:16
(trava paga, ver OCE-70), vitrine (excluída), YouTube (desligado), OmniVoice
(excluído) e complemento B (testes extras, ver OCE-47).

## 6. Downloads e instalações

Tudo foi baixado para a pasta de trabalho (caches de pip, npm, Hugging Face e
Playwright apontados para ela). Nada instalado no sistema.

| Item | Versão | Origem | Observação |
| --- | --- | --- | --- |
| PyTorch, torchvision, torchaudio | 2.9.1, 0.24.1, 2.9.1 | `download.pytorch.org/whl/cpu` (Samnote), `/whl/cu126` (SamPC) | ≈ 2,5 GB (cu126) |
| transformers, tokenizers, accelerate, huggingface_hub | 4.57.3, 0.22.2, 1.15.0, 0.36.2 | PyPI | venv da GPU |
| safetensors, sentencepiece, protobuf, opencv-python, scikit-image, scipy, pillow, soundfile, pyloudnorm, numpy, num2words, requests, psutil | últimas compatíveis | PyPI | venv da GPU |
| `requirements.txt` do motor | numpy 2.5.4, pillow 13.0.0 etc. | PyPI | venv principal |
| Python 3.12.14 | 3.12.14 | via `uv` | só no SamPC, dentro da pasta de trabalho |
| playwright-core, puppeteer-core | 1.65.1 e dependências (26 pacotes) | npm (`npm ci`) | `motor_html` |
| Chrome Headless Shell | 159.0.8154.6 (≈ 124 MiB) | `cdn.playwright.dev` | mais ffmpeg 1013 e winldd do Playwright |
| GSAP (gsap, DrawSVG, MotionPath, SplitText) | 3.14.2 | `npm pack gsap@3.14.2` | licença própria da GSAP; fora do git |
| `openai/whisper-small` | revisão `973afd24965f72e36ca33b3055d56a652f456b4d` | Hugging Face | ≈ 1 GB |
| Mídia livre | — | Wikimedia Commons e Internet Archive | por cena, conforme a direção; créditos no `projeto.json` |

Instalador `instalar.ps1`: lido, não executado.

## 7. Evidências (fora do git)

| O quê | Samnote | SamPC |
| --- | --- | --- |
| Vídeo | — | `baseline\saida\video_final_sampc_gpu.mp4` (cópia na pasta de trabalho do Samnote) |
| Logs | `baseline\saida\samnote_pc_fraco\` (pasta de trabalho do Samnote) | `…\logs\baseline_sampc1.log`, `bench.log`, `execucao.log` |
| Relatório de defeitos | — | `relatorio_defeitos.md` |

Hashes SHA-256 (16 primeiros caracteres):

| Arquivo | SHA-256 |
| --- | --- |
| `video_final_sampc_gpu.mp4` | `18bc01571825603a` |
| `narracao_sapi.wav` | `04837528b1fa559e` |
| `roteiro.txt` | `325f24e6a4d2c674` |
| `config.json` (SamPC) | `c573ac7b47b88e91` |
| `config.json` (Samnote) | `03430593bb847321` |
| `gsap.min.js` | `c174bfce53a72941` |
| `DrawSVGPlugin.min.js` | `2d2b28b7b1ad56cd` |
| `MotionPathPlugin.min.js` | `aa5f955ca4ce3095` |
| `SplitText.min.js` | `3c38c97c364b3048` |

Para reproduzir: criar o ambiente como na seção 2, rodar `baseline_run.py criar`
(projeto novo, formato 16:9, `audio_importado` com o WAV) e responder às tarefas
da IA guia a cada parada.
