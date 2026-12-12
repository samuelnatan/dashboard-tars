# Pacotes de motion — contrato (28/10/2026)

Cada estilo da Biblioteca de Motion vira um **pacote** em `motion_pacotes/<id-do-estilo>/`. Ele tem as cenas-modelo
fiéis ao repositório de origem, a ficha que o diretor de motion lê e a prévia de 5 s. O motor (`motor_html/render.mjs`)
grava cada cena quadro a quadro: o navegador sem janela desenha, a placa codifica em AMF.

Objetivo: **cada estilo tem que ser reconhecível de olhos fechados**. Ele copia a técnica de animação do original
(GSAP, canvas/WebGL com `renderAt`, SVG, partículas, shaders, curvas de easing, ritmo de entrada), não só as cores.
Se duas cenas de estilos diferentes parecerem a mesma animação com outra paleta, o pacote está reprovado.

## Estrutura

```
motion_pacotes/
  _vendor/                 gsap.min.js + plugins SplitText, DrawSVG e MotionPath
  _comum/motor_morph.js        ajudante opcional (lê window.MOTOR MORPH, ajusta texto ao espaço)
  <id>/
    pacote.json            ficha do pacote (abaixo)
    cenas/<nome>.html      uma cena por arquivo, autossuficiente
    assets/                fontes, texturas e imagens próprias do pacote (licença compatível com uso comercial)
    previa.mp4             vitrine de 5 s em 16:9 (gerada pelo validador)
    folha.jpg              quadros de conferência (gerada pelo validador)
```

O servidor do motor tem raiz em `motion_pacotes/`. Use caminhos absolutos a partir dela:
`<script src="/_vendor/gsap.min.js">` e `/<id>/assets/...`. **Nada da internet**: sem CDN e sem Google Fonts online.
Fontes ficam em `assets/` como `.woff2` ou `.ttf`, de licença livre (OFL/Apache). Na falta delas, use fontes do Windows por nome.

## pacote.json

```json
{
  "id": "mg15.12-aurora-glass",
  "nome": "Aurora e vidro",
  "origem": "Vincentwei1021/mg-styles-15 · demos/12-aurora-glass",
  "licenca": "MIT",
  "tecnica": "aurora em shader de ruído + cartões de vidro fosco com borda iluminada; entradas com blur→nítido e leve parallax",
  "relogio": "gsap",
  "vitrine": "numero",
  "cenas": [
    {"nome": "numero", "arquivo": "cenas/numero.html", "cobre": true, "dur_s": 5,
     "quando": "um número ou estatística é o centro da fala",
     "modelos": ["numero", "data"],
     "campos": {"valor": "número curto com unidade (até 8 letras)", "rotulo": "o que o número mede (até 40 letras)"},
     "exemplo": {"valor": "11.034 m", "rotulo": "profundidade da Fossa das Marianas"}}
  ]
}
```

- `cobre: true` cobre a tela inteira (fundo próprio). `cobre: false` entra **por cima da filmagem**: fundo transparente,
  elementos numa faixa (terço inferior, canto ou centro) sem tapar o vídeo inteiro.
- `modelos`: tipos de motion do diretor do MOTOR MORPH que a cena atende. São eles: `palavra_chave`, `numero`, `data`,
  `citacao`, `lista`, `comparacao`, `local`, `titulo`. A escolha automática, sem a IA, usa esse campo.
- `campos`: nome → descrição com limite de letras. O diretor escreve o texto do roteiro dentro desses limites.
- `exemplo`: textos em português do **tema comum das prévias** (abaixo). A vitrine é gravada com ele.

## Conjunto mínimo de cenas por pacote

| nome | cobre | serve para |
|---|---|---|
| `titulo` | sim | abertura de bloco, palavra-chave forte (1–4 palavras) |
| `numero` | sim | estatística / número com unidade |
| `lista` | sim | 3 ou 4 itens curtos |
| `citacao` | sim | frase de alguém, com autor |
| `comparacao` | sim | A × B com valores |
| `linha_do_tempo` | sim | 3–4 datas com rótulo |
| `rotulo` | não | terço inferior: nome/lugar/conceito sobre a filmagem |
| `destaque` | não | número ou palavra que salta sobre a filmagem |

Pode haver cenas extras, quando a assinatura do estilo pede (ex.: mapa no estilo HUD, carimbo no estilo dossiê).

**Nomes dos campos (iguais em todos os pacotes)**, para o diretor e a escolha automática funcionarem com qualquer estilo:

| cena | campos |
|---|---|
| titulo, rotulo | `titulo`, `subtitulo` |
| numero, destaque | `valor` (com unidade ou %), `rotulo` |
| lista | `titulo`, `itens` (lista de textos) |
| citacao | `texto`, `autor` |
| comparacao | `titulo`, `a`, `valor_a`, `b`, `valor_b` |
| linha_do_tempo | `titulo`, `itens` (lista de `{data, texto}`) |

## Bibliotecas locais (`/_vendor`)

- GSAP 3.14.2 (baixado pelo instalador): `/_vendor/gsap.min.js`, `/_vendor/SplitText.min.js`, `/_vendor/DrawSVGPlugin.min.js`
  e `/_vendor/MotionPathPlugin.min.js`.
- `/_vendor/lib/simplex-noise.js` (ESM) e `/_vendor/lib/opentype.mjs`.
- opentype.js: `stringToGlyphs` falha em fontes com GSUB tipo 6 formato 2 (ex.: Outfit); use `charToGlyph` letra a letra.
- Ajudante: `/_comum/motor_morph.js` (objeto `PX`: `t`, `lista`, `cores`, `aleatorio`, `caber`, `u`, `numero`, `formatar`,
  `contar`, `registrar`).

## Como fazer um pacote (passo a passo)

1. Ler BASE COMUM, o guia do estilo e o código do demo original (técnica, curvas, camadas, tipografia, cor).
2. Assistir ao original: abrir a `folha_original.jpg` e, se precisar, quadros do `original.mp4`.
3. Escrever em uma frase a **assinatura** do estilo (`tecnica` no pacote.json): o que o torna inconfundível.
4. Escrever as 8 cenas no contrato, cada uma usando a assinatura. Nada de cena genérica com outra cor.
5. Rodar `python -m motor_morph pacote <id>` até `problemas: []`.
6. Abrir a `folha.jpg` e comparar com o original. O que estiver menos rico, menos vivo ou menos fiel volta para o passo 4.
7. A vitrine (`vitrine` no pacote.json) é a cena que melhor mostra o estilo. Ela vira a prévia de 5 s da Biblioteca.

## A página da cena

Antes de qualquer script, o motor injeta:

```js
window.MOTOR MORPH = {
  campos: {...},        // textos escritos pelo diretor (ou o "exemplo" do pacote na prévia)
  cores: null | ["#fundo1","#fundo2","#acento","#texto","#extra1","#extra2"],  // versão própria do usuário
  largura: 1920, altura: 1080,   // ou 1080 x 1920 (Shorts)
  dur: 5.0, fps: 30,             // duração pedida
  alpha: false                   // true = cena sobre a filmagem (fundo transparente)
}
```

Regras:
1. **Relógio determinístico.** Escolha UM:
   - `gsap`: monte a timeline **pausada** e registre `window.__timelines = {"cena": tl}` (Hyperframes).
     Raiz com `id="root" data-composition-id="cena"`.
   - `renderAt`: defina `window.renderAt = async t => {...}` (desenha o instante t, em segundos), `window.DEMO = {duration}`
     e por último `window.__ready = true`. Use para canvas e WebGL (estilo mg-styles-15).

   Proibido `Date.now`, `requestAnimationFrame` em laço próprio, `Math.random()` sem semente ou vídeo tocando sozinho: o
   motor vai a cada instante e tira a foto. Para variação, use aleatório com semente (mulberry32).
2. **Duração.** A animação principal usa `MOTOR MORPH.dur`. Entra nos primeiros ~0,8 s, segura legível e pode sair
   nos últimos ~0,4 s. Movimento contínuo e sutil no meio: nada de tela parada mais de 1 s.
3. **Formato.** Funciona em 1920×1080 e em 1080×1920. Use unidades relativas (`vw`, `vh`, `vmin`) ou calcule pelo
   tamanho. Nada pode sair da tela: margem segura de 5%; no 9:16, nada importante nos 18% de baixo.
   **Faixa da legenda:** a legenda do vídeo é queimada por cima de TODAS as cenas. Nada de informação importante em
   16:9 entre 78% e 96% da altura, nem em 9:16 entre 64% e 86%. Rótulos "sobre a filmagem" ficam acima dessa faixa
   (16:9: base em até 75% da altura; 9:16: base em até 62%).
4. **Texto do roteiro.** Leia de `MOTOR MORPH.campos`, nunca escreva texto fixo de demonstração. Textos longos diminuem
   ou quebram linha para caber, sem cortar nem passar da borda. Acentos do português precisam aparecer.
5. **Cores.** Paleta original do estilo por padrão. Se `MOTOR MORPH.cores` vier, aplique por variáveis CSS
   (`--fundo1 … --extra2`).
6. **Transparência.** Com `MOTOR MORPH.alpha = true`, `html, body` transparentes e só os elementos da cena desenhados.
7. **Fidelidade.** Antes de escrever, leia o guia do estilo e o código do demo original e grave o original com o
   validador (`--original`). Copie a técnica: curvas, tempos, camadas, texturas, filtros, tipografia. Não copie texto,
   marca nem história do demo. Código de aplicativo de terceiros nunca entra.

## Tema comum das prévias

Todas as vitrines contam a mesma história, para dar para comparar os estilos lado a lado:
**"O ponto mais fundo do oceano"**.

- titulo: "O FUNDO DO MAR"
- numero: valor "11.034 m", rotulo "profundidade da Fossa das Marianas"
- lista: titulo "Quem vive lá embaixo", itens ["Peixes-caracol", "Anfípodes gigantes", "Pepinos-do-mar", "Bactérias"]
- citacao: texto "É como pousar na Lua, só que mais escuro.", autor "James Cameron, 2012"
- comparacao: a "Monte Everest" 8.849 m × b "Fossa das Marianas" 11.034 m
- linha_do_tempo: 1875 "HMS Challenger mede a fossa" · 1960 "Trieste chega ao fundo" · 2012 "Cameron mergulha sozinho" · 2019 "Vescovo desce 5 vezes"
- rotulo: "Fossa das Marianas", "Oceano Pacífico"
- destaque: "1.086 bar de pressão"

## Validar (obrigatório antes de entregar)

```
.venv\Scripts\python.exe -m motor_morph pacote <id> --original   # grava o demo original para comparar (quando houver)
.venv\Scripts\python.exe -m motor_morph pacote <id>              # grava todas as cenas em 16:9 e 9:16 + folha + prévia
```

O validador falha se a cena der erro de página, não tiver relógio, tiver texto fora da tela ou quadro parado. Depois
de rodar, **olhe a `folha.jpg`** e compare com o original. Repita até ficar fiel.

- **Leitura do texto na imagem final (OCR na GPU):** depois de gravar, o validador tira 3 quadros de cada vídeo (45%, 70% e
  92% da duração, decodificação na GPU), lê todos de uma vez com o EasyOCR (`gpu/qc_gpu.py ocr`, uma chamada por pacote) e
  compara com as palavras do `exemplo` da cena (sem maiúsculas/acentos, com tolerância a erro de leitura). Funciona em
  qualquer motor (WebGL, texto letra a letra, camada separada, fonte pixel). Só palavras do roteiro contam: texto
  decorativo do estilo (REC, HUD, 1:1000) não reprova. Reprova com `texto pequeno (OCR)` (caixa da palavra < 34 px com o
  lado menor = 1080) ou `texto na borda (OCR)` (a menos de ~2% da borda). Resultado por cena em
  `_teste/relatorio.json` → `cenas.<nome>.ocr` (palavras lidas, altura, menor altura); os quadros ficam em `_teste/ocr/`.
  Sem GPU o OCR é pulado, com aviso em `relatorio.json` → `ocr.pulado` (nunca cai no processador). Custa ~1,5 a 2 min por pacote.
  A medição do DOM continua valendo; o OCR confere o que ela não enxerga.
- **Cenas em SVG/canvas com renderAt:** o validador posiciona a cena no meio da duração para medir o texto antes de gravar. Esconda elementos com `display:none` (não só a opacidade do grupo) até a hora de aparecerem, ou eles podem ficar visíveis no começo.

## Receita e variações (`motor_morph/nucleo/motion/variacoes.py`) — 05/11/2026

Regra do estúdio: o pacote é a **receita** do estilo, não um modelo à risca que só troca os textos. Cada tipo de cena
(`numero`, `rotulo`...) pode ter várias versões, todas com os mesmos campos da original.

```
<id>/
  receita.md               resumo enxuto do estilo (assinatura, cores, letras, peças do motor, movimento, pode/não pode,
                           ideias de variação). Feito UMA vez pela IA, lendo o repositório de origem, na 1ª vez que precisar
  variacoes/<tipo>_vN.html versões APROVADAS (no git), mesmo contrato da cena original
  variacoes.json           {"cenas": [{nome, base, arquivo, ideia, criada, projeto}]} das aprovadas (no git)
  variacoes_uso/           versões que a produção criou neste PC (fora do git)
  variacoes_uso.json       {"cenas": [...criadas no uso...], "uso": [histórico das escolhas]} (fora do git)
```

- **Reuso primeiro (custo zero).** O diretor escolhe o tipo (o cardápio dele não muda). Depois o código escolhe a versão:
  a menos usada no vídeo, nunca a mesma da vez anterior e, empatando, a que está há mais tempo sem uso entre vídeos.
- **Criar quando precisa.** Quando o vídeo já usou todas as versões de um tipo, a IA (`modelo_motion_nova`, padrão sonnet)
  escreve `variacoes_uso/<tipo>_vN.html` com a receita, a cena original e a lista das versões que já existem (a nova tem que ser
  diferente delas). A cena passa por `pacotes.validar(id, so=[nome])`, com até 1 correção. Aprovada no validador, fica neste PC,
  fora do git (regra de 13/11: o que um vídeo gera não mora em arquivo versionado). Para entrar no produto, alguém confere a
  cena e move o arquivo para `variacoes/` e o registro dela de `variacoes_uso.json` para `variacoes.json`.
  Reprovada, vai para `_teste/reprovadas/`, gera o aviso `MOTION_NOVA_FALHOU` e o vídeo segue com as versões que já existem.
- **Custo.** No máximo `motion_novas_max` cenas novas por vídeo (config.json; padrão 2; `0` = só reutilizar). Um projeto
  pode ter o seu próprio limite em `entrada.motion_novas_max`. São no máximo 6 versões por tipo; depois disso o estilo só
  alterna. A escolha de cada entrada fica guardada em `render/html/variacoes_<id>.json`: refazer o render escolhe igual e
  não cria de novo.
- **Relatório.** `custos` do projeto ganha `motion.variacoes`: entradas, reutilizadas, criadas, versões usadas, segundos,
  chamadas, tokens e US$ de referência da criação. As chamadas em si ficam em `direcao.motion_receita` e `direcao.motion_nova`.
- `receita.md`, `variacoes/`, `variacoes.json`, `variacoes_uso/`, `variacoes_uso.json`, `dna.json` e `versoes/` ficam fora da `assinatura` do pacote: uma variação
  nova não refaz o motion dos vídeos que já usam o estilo.
- **Fonte da receita.** Pacote de repositório: `origem`/`original` do pacote.json (guia, demo, motor). Se o guia mudar, apague `receita.md` e ela se refaz na próxima vez.

## Identidade de edição (`"edicao"` no pacote.json) — 28/10/2026

As cenas cuidam dos gráficos. A `edicao` cuida de **como o estilo edita a filmagem**: como a câmera anda na foto, como
a imagem é enquadrada, a cor e a textura, a moldura, as transições entre cenas, a legenda e o ritmo dos cortes. Sem ela,
dois estilos diferentes movem a foto do mesmo jeito; com ela, cada estilo edita como o seu repositório.
Tudo roda na GPU (`gpu/render_gpu.py`, classe `Edicao`); só a moldura e a transição desenhadas em HTML passam uma vez
pelo motor HTML (ficam em `cache/edicao/`). **Copie do repositório de origem**: como os filmes dele tratam imagens,
como cortam, que transição usam, em que ritmo. Dois pacotes não podem ter a mesma edição.

```json
"edicao": {
  "movimento": {"tipos": ["foco", "soco"], "intensidade": 0.12, "mao": 0, "tremor": 0, "quadros_por_s": 30, "giro": 0},
  "cartao": {"escala": 0.8, "borda": 0.018, "cor_borda": "#f3ead8", "sombra": 0.5, "giro": 2.5, "entrada": "mola", "fundo": "desfocado"},
  "cor": {"contraste": 1.05, "saturacao": 0.9, "brilho": 0, "balanco": [0, 0, 0], "grao": 0.03, "vinheta": 0.3, "sepia": false,
          "pb": false, "duotom": ["#1b1b3a", "#f2e8cf"], "posterizar": 0, "pontilhado": 0, "linhas": 0, "aberracao": 0, "contorno": 0},
  "moldura": "edicao/moldura.html", "moldura_s": 2.0,
  "transicao": {"tipo": ["corte", "html", "fusao"], "dur_s": 0.4, "cor": "#000000", "html": "edicao/transicao.html"},
  "legenda": {"estilo": "capsula", "cor": "#FFFFFF", "destaque": "#FF5A36", "fonte": "assets/Fonte.ttf"},
  "ritmo": "rapido"
}
```

- **movimento.tipos** (um por cena, em rodízio): `deriva` (aproxima/afasta devagar), `foco` (vai até o ponto de interesse
  da imagem, achado na GPU), `lateral` (atravessa de um lado ao outro), `soco` (aproximações secas em degraus),
  `mola` (entra grande e assenta com sobra), `chicote` (chega borrado e segue devagar), `giro` (gira devagar), `parado`.
  `intensidade` ~0,06 (sóbrio) a ~0,2 (agressivo). Modificadores: `mao` (câmera na mão, 0–2), `tremor` (traço que
  "ferve" a cada 3 quadros, 0–2), `quadros_por_s` (12 ou 8 = stop-motion), `giro` (inclinação fixa, graus).
  A filmagem (vídeo) recebe só os modificadores, o enquadramento, a cor e a moldura.
- **cartao** (opcional): a foto vira objeto — cartão, polaroide, recorte — sobre `fundo` (`desfocado` ou cor), entrando
  por `mola`, `queda`, `deslize` ou `nenhuma`. Sem `cartao`, a imagem ocupa a tela inteira.
- **cor**: substitui a cor do estilo do canal. Além do tratamento básico: `pb`, `duotom` [escuro, claro], `posterizar`
  (níveis), `pontilhado` (retícula, tamanho em px a 1080p), `linhas` (varredura de CRT, 0–1), `aberracao` (px),
  `contorno` (traço de gravura nas bordas, 0–1), `pixelar` (bloco de pixel art, px a 1080p).
- **moldura** (opcional): página HTML com fundo transparente, em laço de `moldura_s` segundos, posta por cima de toda
  foto e filmagem (bisel de monitor, borda de papel, janela de filme, fita, marca d'água do estilo). Deixe o meio vazio.
  Mesmo relógio das cenas; o fim do laço tem que emendar com o começo.
- **transicao.tipo** (um por corte, em rodízio): `corte`, `fusao`, `preto` (passa pela `cor`), `flash`, `chicote`,
  `deslize`, `zoom`, `glitch`, `html`. Metade acontece no fim da cena que sai e metade no começo da que entra; a
  legenda não é afetada. `html`: página transparente de `dur_s` segundos que **cobre a tela inteira no meio**
  (cortina, folha de papel, varredura, carimbo); o corte acontece escondido ali.
- **Textura de filme e de fita** (29/10; tudo na GPU, opcional):
  - `cor.poeira` (0–1): pontos e fios de película que mudam a cada quadro, mais uma leve cintilação, por baixo da
    legenda.
  - `cor.vhs` (0–1): fita VHS **só na filmagem** (fotos e gráficos ficam limpos). Metade do detalhe, cor vazando para o
    lado, pretos levantados, tom quente, leve balanço e ruído de fita. Combine com `linhas` para a varredura.
  - `cor.envelhecido` (0–1, padrão 1): força do envelhecido nas cenas que a direção marcou `passado` (lembrança ou
    flashback; no máximo 1/3 do vídeo). Menos cor, mais quente, um pouco mais escura, sépia leve.
  - `transicao.tipo` ganha `luz` e `separacao_cor`. `luz` é um clarão de película: uma faixa inclinada na
    `transicao.luz_cor` (padrão `#ff5a3c`; use a cor de destaque do estilo) com núcleo claro, mais forte no corte e
    misturada em "tela" (só clareia). `separacao_cor` separa o vermelho do azul e faz a imagem tremer no corte, como uma fita.
  - `transicao.luz_nas_viradas: true`: o clarão entra só nos cortes para as cenas que a direção chamou de virada ou
    novo capítulo, com no mínimo 12 s entre dois clarões (`motor_morph/nucleo/motion/narrativa.py`). Os outros cortes seguem o rodízio
    de `tipo`.
- **legenda**: estilo (`documentario`, `marca_texto`, `impacto`, `capsula`, `dossie`, `foco`), cores, `caixa`, fonte do
  pacote e `margem` (altura a partir do pé, 0,5 padrão; maior sobe a legenda, ex. para caber num cartão). Vale só no que o usuário não escolheu na tela de legenda.
  `palavras_por_vez` (opcional, padrão 4): quantas palavras aparecem juntas (1 = uma palavra por vez, sem o marcador de
  tempo do estilo `foco`); não vale se a legenda foi editada à mão. `tamanho` (`menor`, `medio`, `maior`) idem.
- **ritmo**: duração das cenas (`ultra_rapido`, `rapido`, `padrao`, `suave`, `lento`...), quando o usuário não escolheu.

**Validar:** `.venv\Scripts\python.exe -m motor_morph pacote <id> --edicao` grava 3 fotos e 1 filmagem de amostra (3 s cada,
cortes em 3, 6 e 9 s, legenda ligada) em 16:9 e 9:16 com o worker da produção e monta a `folha_edicao.jpg`
(meio de cada plano + os quadros em volta de cada corte). Olhe a folha: tem que ser reconhecível como o estilo sem
nenhum gráfico na tela.

