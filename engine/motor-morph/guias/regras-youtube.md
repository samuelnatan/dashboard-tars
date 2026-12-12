# Regras para puxar vídeo e imagem do YouTube (05/11/2026)

Vale para todo o MOTOR MORPH.
São regras de trabalho, não uma análise jurídica.

## Os dois riscos (mesma causa, problemas diferentes)
| Formato | Risco | Por quê |
|---|---|---|
| **Vídeo longo** | **Direitos autorais** (reivindicação/Content ID) | trecho de outra pessoa sem transformação |
| **Shorts** | **Conteúdo reutilizado / não autêntico** (fica inelegível para monetização) | Short que só repete o que já existe |

Os dois se previnem do mesmo jeito: **trabalhar muito em cima** do material.

## Regra dos 7 segundos (cópia idêntica)
- "7 s" é o limite para trecho **100% idêntico**: a mesma imagem, o mesmo áudio, a mesma fala, sem nada por cima.
- Passou de 7 s idênticos e **não é react** → sujeito a direitos autorais. Não fazer.
- Em react, o trecho idêntico pode aparecer, com a reação por cima.

## Trecho transformado (o normal do MOTOR MORPH)
Exemplo: gameplay de um jogo no YouTube → vários trechos de até 7 s → montagem de até 28 s.
Vira trabalho transformado quando:
1. **remove o áudio original**;
2. põe **voz própria** e **música própria**;
3. tem **edição por cima** (legenda, motion, moldura, zoom, cor, cortes).

Teto somado por vídeo de origem (é TETO, não meta — usar o mínimo que a cena pede):
- vídeo de origem com menos de 10 min: até **28 s** (4 trechos de 7 s);
- vídeo de origem com **10 min ou mais**: até **2 min** somados, com **MUITA** alteração por cima.

No código (`motor_morph/youtube.py`, modo `fair_use`):
- até **7 s** por trecho, sem o áudio original (`TRECHO_MAX_S`; regra reafirmada em 26/11);
- total por vídeo de origem: `TOTAL_CURTO_S` (28 s) ou `TOTAL_LONGO_S` (120 s) a partir de `LONGO_A_PARTIR_S` (10 min);
- o vídeo longo grava a filmagem **sem o áudio original** (`-an` em `gpu/render_gpu.py`);
- crédito de cada trecho (título, canal, link, tempo) em `saida/creditos.txt`.

## Biblioteca NCR ("No Copyright") — uso livre
- Vídeo ou música do YouTube com **"NCR"**, **"No Copyright"** (ou "Copyright Free") **no título**: o autor liberou o uso.
  Pode baixar inteiro e usar como quiser (o risco de o autor mentir sobre a licença é de quem baixa e usa o vídeo).
- É a "biblioteca infinita": para um assunto, buscar `<assunto> no copyright` e ficar só com o que tem NCR no título.
- No código: `youtube.livre_ncr(info)`; a busca de cada cena já inclui essa pesquisa e, em qualquer modo (até no `cc`),
  o vídeo NCR passa sem teto de tempo (só o que a cena pede). O crédito continua indo para `creditos.txt`.
- Quando usar de propósito: gameplay, paisagem, b-roll genérico, efeitos (fumaça, partículas, glitch), música de fundo.
- Conferir no título, não na descrição; na dúvida (título ambíguo), tratar como vídeo comum.

## Imagens do YouTube
- Imagem do YouTube (quadro, miniatura): mesma lógica, sempre com edição por cima e crédito.

## Modo `cc` (padrão)
Só Creative Commons ou canais liberados no `config.json`; aí essas regras de transformação continuam valendo como boa prática.
