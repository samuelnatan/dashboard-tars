# Proveniência e licenças (M01, bloco g)

Este documento é a base da página técnica "Proveniência e licenças" do MORPH
(issue OCE-52). Nenhum código de terceiros, vídeo, modelo ou credencial está
neste repositório: o clone de estudo vive em a pasta de trabalho do Samnote, fora do git.

## 1. Origem do código externo

| Campo | Valor |
| --- | --- |
| Repositório | `https://github.com/Suaviiiii/PANDORA-Studio` |
| Commit lido e usado no baseline | `8ea525b62651d3cd618de88edeed20f969befdf6` ("PANDORA Gratuito 2026-12-11, versão 1.0.2") |
| Commits anteriores | `b46d1bc` (1.0.1) e `0f12932` (1.0.0) |
| Criador | Suavi (`github.com/Suaviiiii`) |
| Copyright | 2026 Suavi |
| Arquivos no commit | 1399 |
| Local do clone | `pandora-studio` na pasta de trabalho do Samnote, fora de repositório do dashboard |
| Cópia de execução do baseline | `baseline\programa` na pasta de trabalho do Samnote, extraída com `git archive` do mesmo commit (1399 arquivos) |

## 2. Licença do código próprio (`LICENSE.md`)

Resumo; o texto integral é mantido **sem alteração** e deve acompanhar toda
cópia futura.

- Pode usar, estudar, alterar e modificar, inclusive para vídeos publicados ou
  monetizados. Os vídeos feitos são de quem os fez.
- Pode compartilhar o programa (original ou modificado) de graça, **somente
  depois** de explicar em vídeo o repositório, o canal de origem e o criador,
  com o canal do criador marcado no YouTube, e com o `LICENSE.md` intacto e o
  crédito original.
- **Não pode** redistribuir de forma paga (vender, alugar, cobrar por
  download, instalação, acesso, assinatura, pacote, curso ou serviço).
- Nome, logotipo e mascote são do criador. Versão modificada não pode se
  apresentar como oficial.
- Peças de terceiros seguem a licença de cada dono (`LICENCAS.md`). As
  demonstrações da versão paga (`pandora/web/vitrine/`) **não** estão sob esta
  licença.
- Descumprir a licença encerra o direito de uso imediatamente.

### Decisão de uso do MORPH (registro D-01)

Uso **estritamente privado e interno**. Repositório privado com o Samuel como
único acesso. Adicionar colaboradores, tornar público, ou entregar o software
a terceiros conta como "compartilhar" e fica **bloqueado** até nova decisão do
Samuel, que precisaria cumprir o vídeo exigido. Qualquer entrega a um cliente
ou prestador, mesmo gratuita, entra nessa regra.

## 3. Componentes de terceiros declarados pelo autor (`LICENCAS.md`)

### 3.1 Estilos de motion que acompanham o repositório

| Pacote | Origem | Licença |
| --- | --- | --- |
| code2mp4: brutalist, cinematic, editorial, orbital, organic, tech, warm-soft | code2mp4/code2mp4 (`motion-systems`) | Apache-2.0 |
| herk.vox-explainer | nateherkai/herk-edit-kit | MIT (código); fontes SIL OFL |
| hyperframes: vignelli, warm-grain | heygen-com/hyperframes | Apache-2.0 |
| lemo: archive-lighttable, kino-montage, satellite-briefing | lemomo-ai/lemo-opuscar | MIT |
| mg15: 02-line-art, 06-collage, 12-aurora-glass | Vincentwei1021/mg-styles-15 | MIT; fontes OFL; imagens NASA de domínio público |
| pandora.arquivo, pandora.webdoc | criação própria do autor | licença do `LICENSE.md` |

### 3.2 Bibliotecas e motores dentro do repositório

| Item | Licença | Decisão |
| --- | --- | --- |
| opentype.js, simplex-noise | MIT | importar |
| `motion_pacotes/_comum/pandora.js` | própria do autor | importar e renomear |
| GSAP 3.14.2 e plugins | GSAP Standard No Charge License (`licencas/GSAP.md`); **não está no repositório** | baixar do npm no provisionamento; ler a licença antes de qualquer uso além do privado |
| OmniVoice (k2-fsa) | Apache-2.0 | **excluído por decisão** |
| História de palito (motor animado, three.js r170 MIT, fontes OFL) | código do dono dos motores, incluído "com a autorização dele" | classificado experimental; só importar com decisão |
| Interface: React, Motion, lucide-react | MIT, MIT, ISC | importar com a interface adaptada |
| Archify 3.3.4 (`docs/pipeline-geral.html`) | Apache-2.0 | não importar (documentação) |
| Humanizer (v3.1.0) e ECC (affaan-m) | MIT | só referência de texto |

### 3.3 Baixado pelo instalador (não importado; reproduzido no baseline)

Python 3.12 (PSF-2.0), PyTorch, torchvision, torchaudio (BSD-3-Clause), FFmpeg
(GPL-3.0, programa separado), Node 22 (MIT), puppeteer-core e playwright-core
(Apache-2.0), Chromium headless shell (BSD-3-Clause), transformers,
huggingface_hub e accelerate (Apache-2.0), Whisper (MIT), SigLIP 2
(Apache-2.0), OpenCV e modelos do zoo (Apache-2.0, MIT), pywebview (BSD-3).

### 3.4 Conteúdo que exige crédito ou tem restrição

- Trilhas de Kevin MacLeod (incompetech.com), CC BY 4.0: crédito obrigatório.
- Vozes FLEURS (Google), CC BY 4.0: crédito obrigatório; **não importadas**.
- RVM (recorte de pessoas), GPL-3.0: pertence às funções pagas; **não importar**.

## 4. O que fica fora do git e fora da importação

1. `pandora/web/vitrine/` e todos os vídeos, imagens e demonstrações da
   versão paga.
2. `omnivoice_motor/`, `pandora/nucleo/voz/omnivoice/`,
   `instalador/requisitos_omnivoice.txt` e qualquer modelo de voz local.
3. `pacotes/vozes-prontas.zip`.
4. Extensão do navegador (`extensao/`), enquanto estiver bloqueada.
5. Instaladores, atualizador e reparador (`INSTALAR_PANDORA.bat`,
   `instalador/*`, `ATUALIZAR_PANDORA*.bat`, `conserto.py`, `atualizacao.py`).
6. Modelos, pesos, GSAP, `runtime/`, `config.json`, chaves e vídeos de saída.
7. A tela que abre site de terceiros (`Marlene.jsx`) e o link de Discord.

## 5. Marca e nomenclatura

- Nome, logotipo e mascote externos não aparecem em UI, rotas, comandos, nomes
  de projeto nem identificadores. O motor importado se chama **Motor MORPH**.
- O nome externo fica apenas na página de proveniência e neste documento de
  origem. PANDORA também é o nome do Second Brain do Samuel; a separação é
  intencional.
- Os pacotes de estilo mantêm o `id` original (`code2mp4.tech`) por serem
  dados de terceiros; o prefixo `pandora.` dos dois estilos próprios do autor
  externo é mapeado para um id MORPH na Creative Library (OCE-63).

## 6. Travas da versão paga

Nenhuma é contornada: gavetas ausentes, recusa de 9:16 e de cortes em
`projeto.py`, funções opcionais ausentes e `beta_cortes.json` permanecem como
estão. Capacidades verticais virão de implementação própria ou licenciada e
ficam registradas como pendentes (matriz, seção 7).

## 7. Itens baixados no baseline (cada um registrado)

A tabela com versões, URLs, tamanhos e hashes está no
[documento de baseline](03-baseline.md), seção "Downloads e instalações".
