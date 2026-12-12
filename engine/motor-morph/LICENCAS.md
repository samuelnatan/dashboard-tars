# Licenças do PANDORA Gratuito 2026-12-11 · versão 1.0.2

O código próprio do PANDORA nesta pasta segue a licença do `LICENSE.md`. Cada peça de terceiros segue a licença do dono, com o crédito ao autor original abaixo. Textos das licenças: `licencas/MIT.md`, `licencas/Apache-2.0.txt` e os arquivos `OFL-*.txt` ao lado de cada fonte.

## Estilos de motion que vão junto

| Pacote | Origem | Licença | Fontes, sons e imagens |
|---|---|---|---|
| code2mp4.brutalist | code2mp4/code2mp4 · motion-systems/brutalist/MOTION.md | Apache-2.0 | fonte InterTight-400.ttf, fonte InterTight-900.ttf, fonte JetBrainsMono-400.ttf, fonte JetBrainsMono-700.ttf |
| code2mp4.cinematic | code2mp4/code2mp4 · motion-systems/cinematic/MOTION.md | Apache-2.0 | fonte Cormorant-400.ttf, fonte Cormorant-400i.ttf, fonte Cormorant-600.ttf, fonte Inter-300.ttf, fonte JetBrainsMono-400.ttf |
| code2mp4.editorial | code2mp4/code2mp4 · motion-systems/editorial/MOTION.md | Apache-2.0 | fonte JetBrainsMono-400.ttf, fonte Playfair-400.ttf, fonte Playfair-400i.ttf, fonte Playfair-700.ttf, fonte SourceSerif4-400.ttf, fonte SourceSerif4-400i.ttf |
| code2mp4.orbital | code2mp4/code2mp4 · motion-systems/orbital (Space / Orbital) | Apache-2.0 | fonte Barlow-300.ttf, fonte Barlow-400.ttf, fonte BarlowSemiCondensed-500.ttf, fonte BarlowSemiCondensed-700.ttf |
| code2mp4.organic | code2mp4/code2mp4 · motion-systems/organic (Nature / Organic) | Apache-2.0 | fonte Inter-500.ttf, fonte Lora-400.ttf, fonte Lora-400i.ttf, fonte Lora-600.ttf, fonte Lora-600i.ttf |
| code2mp4.tech | code2mp4/code2mp4 · motion-systems/tech (Tech / Terminal) | Apache-2.0 | fonte Inter-400.ttf, fonte JetBrainsMono-400.ttf, fonte JetBrainsMono-500.ttf, fonte JetBrainsMono-700.ttf |
| code2mp4.warm-soft | code2mp4/code2mp4 · motion-systems/warm-soft (Warm & Soft) | Apache-2.0 | fonte Inter-400.ttf, fonte Inter-500.ttf, fonte Quicksand-500.ttf, fonte Quicksand-600.ttf, fonte Quicksand-700.ttf |
| herk.vox-explainer | nateherkai/herk-edit-kit · style-library/01-vox-explainer (cartões t1-section-markerbox, t1-overview-stepper, t1-stat-annotated, t2-label) + video-projects/teste-estilos-short | MIT (código do kit); fontes Fraunces, Archivo e Caveat sob SIL OFL | fonte Archivo-700.ttf, fonte Archivo-900.ttf, fonte Caveat-700.ttf, fonte Fraunces-300.ttf, fonte Fraunces-900.ttf, fonte Fraunces-900i.ttf |
| hyperframes.vignelli | heygen-com/hyperframes · registry/examples/vignelli | Apache-2.0 | fonte Inter-800.ttf |
| hyperframes.warm-grain | heygen-com/hyperframes · registry/examples/warm-grain | Apache-2.0 | fonte Inter-400.ttf, fonte Inter-600.ttf, fonte Inter-700.ttf, fonte Outfit-300.ttf, fonte Outfit-400.ttf, fonte Outfit-700.ttf |
| lemo.archive-lighttable | lemomo-ai/lemo-opuscar · styles/archive-lighttable | MIT | fonte IBMPlexMono-400.ttf, fonte IBMPlexMono-500.ttf, fonte IBMPlexSans-400.ttf, fonte IBMPlexSans-500.ttf, fonte IBMPlexSerif-500.ttf |
| lemo.kino-montage | lemomo-ai/lemo-opuscar · styles/kino-montage | MIT | fonte Oswald-500.ttf, fonte Oswald-700.ttf, fonte SpaceMono-700.ttf |
| lemo.satellite-briefing | lemomo-ai/lemo-opuscar · styles/satellite-briefing | MIT | fonte Barlow-500.ttf, fonte Barlow-600.ttf, fonte BarlowC-300.ttf, fonte BarlowC-500.ttf, fonte NotoSerif-600.ttf, fonte PlexMono-500.ttf |
| mg15.02-line-art | Vincentwei1021/mg-styles-15 · demos/02-line-art | MIT (código); fonte Cormorant Garamond OFL | fonte CormorantGaramond-VF.ttf |
| mg15.06-collage | Vincentwei1021/mg-styles-15 · demos/06-collage | MIT (código e texturas do repositório); fontes Anton, Bebas Neue, IBM Plex Mono e Instrument Serif OFL; Terra e foto do espaço de domínio público (NASA) já reticuladas no repositório | fonte Anton-Regular.ttf, fonte BebasNeue-Regular.ttf, fonte IBMPlexMono-Medium.ttf, fonte IBMPlexMono-SemiBold.ttf, fonte InstrumentSerif-Italic.ttf, fonte InstrumentSerif-Regular.ttf |
| mg15.12-aurora-glass | Vincentwei1021/mg-styles-15 · demos/12-aurora-glass | MIT | fonte Inter-VF.ttf, fonte Sora-VF.ttf |
| pandora.arquivo | criação própria do PANDORA (código e arte próprios) | própria (PANDORA); fontes do Windows por nome | — |
| pandora.webdoc | criação própria do PANDORA (código e arte próprios) | própria (PANDORA); fontes do Windows por nome | — |

## Bibliotecas de navegador

- opentype.js: MIT (`motion_pacotes/_vendor/lib/opentype.mjs`)
- simplex-noise: MIT (`motion_pacotes/_vendor/lib/simplex-noise.js`)
- `_comum/pandora.js`: própria (PANDORA)
- GSAP 3 e plugins: componente separado, fora do repositório (ver `licencas/GSAP.md`)

## Dentro do programa

- Motor de voz `omnivoice_motor/` (código k2-fsa/OmniVoice): Apache-2.0, texto em `omnivoice_motor/LICENSE`.
- Motor de animação História de palito (`motores/palito-historia/motor/`), do Vídeo 100% animado: código do dono dos motores, incluído nesta versão com a autorização dele. Dentro dele: three.js r170 (MIT, texto em `motores/palito-historia/motor/vendor/LICENSE-three.txt`) e as fontes Open Sans, Kalam, JetBrains Mono, Inter e Oswald (SIL OFL 1.1, avisos e texto em `motores/palito-historia/motor/fonts/FONTS-LICENSE.txt`).
- Interface montada (`pandora/web/nova`): React e React DOM (MIT), Motion (MIT), lucide-react (ISC).
- Fontes da interface e do Oráculo: Pinyon Script e Plus Jakarta Sans, licença SIL OFL 1.1 (texto em `OFL-*.txt` ao lado de cada fonte).
- Desenho interativo do pipeline (`docs/pipeline-geral.html`): página gerada com o Archify 3.3.4 (github.com/tt-a1i/archify; Copyright (c) 2026 tt-a1i, Copyright (c) 2025 Cocoon AI), licença Apache-2.0 (`licencas/Apache-2.0.txt`). O visualizador dele vai dentro do arquivo, com os avisos das peças que usa (entre elas a fonte JetBrains Mono, SIL OFL 1.1). O texto e o desenho do pipeline são do PANDORA.

## Textos adaptados

- `guias/roteiro/humanizar.md`: regras adaptadas do Humanizer (github.com/blader/humanizer, v3.1.0), de Siqi Chen, licença MIT.
- `guias/roteiro/escrita-com-voz.md`: adaptado de "article-writing" e "brand-voice" do projeto ECC, de affaan-m, licença MIT.

## Demonstrações da versão Pro (`pandora/web/vitrine`)

Estes arquivos só mostram as funções da versão Pro. Não estão sob a licença do `LICENSE.md` e não podem ser reaproveitados.

- `copia-de-estilo.mp4` e `copia-de-estilo-cenas.jpg` (Mímico): à esquerda, um trecho de um vídeo do YouTube (o nome do canal foi coberto), mostrado como a referência do estilo copiado. O vídeo feito pelo PANDORA usa trechos curtos de "Bloodborne - Walkthrough Part 1: Central Yharnam" (FightinCowboy) e "Bloodborne Alpha Test Title Screen" (Prodigious), do YouTube, e a trilha "Morning", de Kevin MacLeod (incompetech.com), licença Creative Commons Atribuição 4.0.
- `exemplo-corte.mp4` (Cortes): Short de corte feito no PANDORA a partir de uma fala de Richard Rasmussen; a fala e a imagem são do vídeo original.
- `mascote-poses.jpg`: poses da Pandorinha, a personagem do PANDORA. `blocos-1.jpg`, `blocos-2.jpg` (Blocos 3D) e `reconstrucao-3d.jpg` (Reconstrução 3D): quadros nossos feitos nos motores da versão Pro, com a mesma ressalva do item abaixo.
- `motores/palito-historia.mp4`: trecho de um vídeo nosso feito no História de palito, o motor do Vídeo 100% animado que vem nesta versão.
- `motores/` (Biblioteca de Shorts, Blocos 3D, Documentário 3D): um quadro nosso feito em cada motor da versão Pro, cena do PANDORA renderizada na placa; os motores, personagens, cenários e peças das cenas são do dono dos motores, usados com a autorização dele. Só a imagem está aqui: o código dos motores não vem, com exceção do História de palito (`motores/palito-historia/`, ver "Dentro do programa").

## Músicas dos vídeos de demonstração da página

Os vídeos da página (`README.md`) ficam anexados a ela no GitHub, fora desta pasta.

- Vídeo 19 dos motores (Animais educacionais 3D): trilha "Carefree", de Kevin MacLeod (incompetech.com), licença Creative Commons Atribuição 4.0.

## Vozes

As 10 vozes prontas (`pacotes/vozes-prontas.zip`) são amostras do conjunto de gravações FLEURS, do Google (Conneau et al., 2022, huggingface.co/datasets/google/fleurs), licença Creative Commons Atribuição 4.0 (CC BY 4.0): o crédito é este. Voz clonada ou importada por você é de sua responsabilidade.

## Baixado pelo instalador, das fontes oficiais

| Item | Licença | Fonte |
|---|---|---|
| Python 3.12 (pacote oficial python.org no NuGet) | PSF-2.0 | nuget.org/packages/python |
| PyTorch + torchvision + torchaudio (CUDA 12.8 na NVIDIA; ROCm 7.2.1 na AMD) | BSD-3-Clause | download.pytorch.org · repo.radeon.com |
| FFmpeg 7.1 (build gyan.dev, dentro do imageio-ffmpeg; tem NVENC e AMF) | GPL-3.0 (programa separado, só executado) | pypi.org/project/imageio-ffmpeg |
| Node.js 22 LTS | MIT | nodejs.org |
| pywebview 6.2.1 (janela própria do PANDORA, sem a barra do navegador; usa o WebView2 que já vem no Windows) com pythonnet 3.2.1, clr_loader, proxy_tools, bottle, cffi e pycparser | BSD-3-Clause (pywebview e pycparser), MIT (pythonnet, clr_loader, proxy_tools e bottle) e MIT-0 (cffi) | pypi.org/project/pywebview |
| puppeteer-core (motor HTML) | Apache-2.0 | npmjs.com/package/puppeteer-core |
| playwright-core 1.65.1 (guia o navegador que a pessoa já tem no PC, para gerar no Flow e no ChatGPT) | Apache-2.0 | github.com/microsoft/playwright · npmjs.com/package/playwright-core |
| Chrome sem janela do Playwright 1.65.1 (chromium-headless-shell): baixado pelo instalador, grava os estilos de motion | BSD-3-Clause (Chromium) + Apache-2.0 (Playwright) | playwright.azureedge.net |
| transformers, huggingface_hub, accelerate | Apache-2.0 | pypi.org |
| EasyOCR + pesos (craft, latin_g2) | Apache-2.0 | github.com/JaidedAI/EasyOCR |
| facenet-pytorch (MTCNN) + pesos | MIT | pypi.org/project/facenet-pytorch |
| opencv-python + opencv_zoo YuNet e NanoDet-Plus | Apache-2.0 (OpenCV, NanoDet) · MIT (YuNet) | github.com/opencv/opencv_zoo |
| onnxruntime-directml 1.24.4 (detecção de cabeças na placa, AMD e NVIDIA) | MIT (ONNX Runtime) · DirectML.dll da Microsoft, redistribuível; telemetria desligada no código | pypi.org/project/onnxruntime-directml |
| OmniVoice (código k2-fsa) + modelo k2-fsa/OmniVoice | Apache-2.0 | huggingface.co/k2-fsa/OmniVoice |
| Whisper large-v3-turbo e small | MIT | huggingface.co/openai |
| SigLIP 2 base (google/siglip2-base-patch16-224) | Apache-2.0 | huggingface.co/google/siglip2-base-patch16-224 |
| requests, pillow, numpy, psutil, soundfile, pyloudnorm, num2words, yt-dlp | Apache/MIT/BSD/HPND/Unlicense | pypi.org |
| GSAP 3.14.2 e plugins (só na gratuita: a paga já traz) | GSAP Standard No Charge License (ver `licencas/GSAP.md`) | npmjs.com/package/gsap |

## Avisos

- FFmpeg é GPL-3.0: é baixado pelo instalador como programa separado e o PANDORA só o executa.
- GSAP: componente separado, com licença própria; não está no repositório (ver `licencas/GSAP.md`).
- Música: quando o vídeo pede trilha e você não tem uma, o programa baixa uma faixa de Kevin MacLeod (incompetech.com), licença Creative Commons Atribuição 4.0. O crédito é obrigatório e o programa já o escreve na descrição do vídeo.
