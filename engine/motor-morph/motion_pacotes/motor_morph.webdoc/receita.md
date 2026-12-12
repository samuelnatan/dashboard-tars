## Assinatura
Documentário web sóbrio e noir: chão carvão com grade fina, grão e cintilação de projetor. Texto datilografado com cursor, tarjas de censura que levantam, número que entra em foco e é circulado a caneta âmbar, scanner verde-água varrendo. Uma cor por função, e nada quica.

## Cores
- `--fundo1 #12151a` e `--fundo2 #1c2129`: chão carvão (gradiente radial). `--fundo1` também é o fundo do body.
- `--acento #f4b942` (âmbar): a palavra que importa, o traço à mão, o cursor, o marca-texto e o círculo de caneta.
- `--texto #efe9dd` (marfim): texto principal e datas.
- `--extra1 #36c5b4` (verde-água): chamadas, etiquetas, autor, linhas e o rastro do scanner.
- `--extra2 #ff6f59` (coral): nomes e o segundo valor (B).
- `--papel #f3efe6` e `--tinta #1b1a17`: gráficos em papel quadriculado claro (`WD.fundo(true)` e `#root{color:var(--tinta)}`).
- Tarja de censura: `#050608`.
- Sempre chame `PX.cores()` no início. Use `calc(var(--u) * N)` para tamanhos.

## Tipografia
Fontes do Windows por nome. O pacote não tem arquivo de fonte próprio. Só o CSS está em `/motor_morph.webdoc/assets/webdoc.css`.
- `.maq`: Courier New 700, para rótulos, texto datilografado e autor.
- `.cond`: Bahnschrift condensada 600, MAIÚSCULAS, espaçamento .14em. Serve para fichas, etiquetas e subtítulos.
- `.forte`: Segoe UI Black 900, para título e números.
- `.mao`: Ink Free / Segoe Print em âmbar, para anotações à mão.
- `.serifa`: Georgia itálico, para citações.
- Tamanhos em `calc(var(--u)*N)`. Etiqueta pequena 24–32. Texto/rótulo 48–50. Citação 76. Título 150. Número-herói 260. Sempre ajuste com `PX.caber(el, largMax, altMax)`.

## Motor e peças
Relógio **gsap**: `gsap.timeline({paused:true})` e `PX.registrar(tl)` no fim. Nada de relógio próprio.

Cabeçalho obrigatório de cada cena:
```
<link rel="stylesheet" href="/motor_morph.webdoc/assets/webdoc.css">
<script src="/_vendor/gsap.min.js"></script>
<script src="/_comum/motor_morph.js"></script>
<script src="/motor_morph.webdoc/assets/webdoc.js"></script>
```
O corpo é `<div id="root" data-composition-id="cena">`.

**PX** (de `/_comum/motor_morph.js`), como usado nas cenas:
- `PX.t(campo, padrão)`: lê um campo de texto.
- `PX.caber(el, w, h)`: reduz a fonte até caber.
- `PX.u(n)`: unidade escalada.
- `PX.W`, `PX.H`, `PX.dur`, `PX.vertical`, `PX.alpha`.
- `PX.contar(tl, el, valor, ini, dur, ease)`: conta o número até o valor.
- `PX.numero(str)`: devolve `{n}`.
- `PX.aleatorio(seed)`: gerador com semente.
- `PX.registrar(tl)`.

**WD** (`webdoc.js`):
- `WD.fundo(papel=false)`: injeta chão e grade (ou papel quadriculado), grão, vinheta e filme. Não injeta nada em `PX.alpha`, que é a versão sobre filmagem. Cenas `cobre:false` não chamam.
- `WD.cintilar(tl)`: cintilação de projetor e grão andando, por saltos de 1/12 s com semente. Chame em toda cena de fundo cheio.
- `WD.datilografar(tl, el, texto, ini, lps=24, piscar=true)`: escreve letra a letra com cursor âmbar e devolve o instante em que termina. O cursor pisca depois.
- `WD.esc(s)`: escapa HTML.
- `WD.tracar(tl, path, ini, dur=.7)`: desenha o traço via stroke-dashoffset (power2.inOut). O SVG precisa da classe `traco`.
- `WD.circulo(svg, rect, folga=.18)`: círculo de caneta irregular em volta de um retângulo. Devolve o path, que se anima com `tracar`.
- `WD.varrer(tl, ini, dur=1.1)`: scanner verde-água de cima a baixo.

Classes de apoio:
- `.tarja`: caixa preta com origem à direita. Recolha com `scaleX:0`.
- `.marca`: marca-texto âmbar a 38%, com origem à esquerda. Entra com `scaleX` de 0.
- `svg.traco path`: stroke âmbar, round.

## Movimento
- Curvas: `power3.out` para entradas e `power2.out` para blur-in. `power2.inOut` para traços e tarjas. `power2.in` só na saída. `none` para a deriva e a contagem. Nunca elastic, back ou bounce.
- Entradas curtas, de 0.25 a 0.6 s. Fade com deslocamento de 14–30 px (`PX.u`) ou blur de 10–18 px para foco. O número entra com `scale` 1.06→1.
- Ritmo em camadas: etiqueta aos 0.1 s, herói aos 0.15–0.25 s, traço ou círculo depois do herói (~1.35–1.9 s), subtítulo datilografado depois.
- Palavras entram em stagger de no máximo 0.12 s. Itens de lista entram em stagger de 0.12 s.
- Saída: o conjunto some com fade de 0.3–0.35 s (`power2.in`) nos últimos 0.38 s.
- Vivo no meio da cena:
  - deriva lenta do contêiner (y −12 a −14 px, ou x +16 px, ou scale 1→1.035) durante toda a duração, com ease none;
  - cintilação e grão;
  - cursor piscando a cada 0.5 s.
- Termine com `tl.to({}, {duration: Math.max(0, PX.dur - tl.duration())})` para a timeline cobrir `PX.dur`.

## Pode / Não pode
Pode:
- Texto datilografado, tarjas que levantam, marca-texto, círculo ou sublinhado de caneta, scanner, contagem de número.
- Papel quadriculado claro para gráficos (barras, comparações).
- Um layout vertical via `html.vertical`.
- Centralizar com flex, porque o GSAP sobrescreve o `transform`.

Não pode:
- Quicar, usar spring ou elastic.
- Mais de uma cor por função: âmbar não vira cor de fundo, e coral só serve para nomes e para B.
- Relógio próprio, `setTimeout` ou animação CSS.
- Aleatório sem semente.
- Sombras e brilhos neon.
- Fontes de arquivo externo.
- `translate` no CSS de elemento animado.
- Chamar `WD.fundo` em cena `cobre:false` (sobreposição) ou desenhar fundo quando `PX.alpha`.
- Texto fora do limite de letras da ficha.

## Ideias de variação
1. **Ficha de arquivo**: etiqueta `.cond` "ARQUIVO · Nº 014", título datilografado e sublinhado âmbar. O scanner revela a foto por baixo.
2. **Documento censurado**: 3–4 linhas `.maq` cobertas por `.tarja`. As tarjas levantam em sequência (`scaleX:0`, origem à direita) e a palavra-chave ganha `.marca`.
3. **Número-herói + círculo**: valor grande entra em foco, conta, e é circulado. Ao lado, uma seta desenhada com `tracar` aponta para o rótulo.
4. **Barras em papel**: variações de comparação com 3 barras (verde-água, coral, tinta). A maior é circulada.
5. **Linha do tempo horizontal**: eixo verde-água que se traça. Marcos em marfim entram um a um, com a data em `.cond` e o texto datilografado.
6. **Citação com marca-texto**: aspas âmbar, palavras em foco e `.marca` atrás das 2 palavras mais longas. Autor datilografado em verde-água.
7. **Terço inferior (`rotulo`)**: barra fina âmbar que cresce, nome datilografado em `.forte`, subtítulo `.cond` entrando pela esquerda. Deriva lateral lenta, sem fundo.
8. **Anotação à mão**: texto `.mao` em âmbar, levemente rotacionado, com seta traçada apontando para o dado. Fica sobre a filmagem em `PX.alpha`.
9. **Lista com tarjas**: itens cobertos por tarja, que levanta e revela um check `.ok` com scale 0.6→1 (power2.out).
10. **Manchete em papel**: fundo `WD.fundo(true)`, título `.forte` em tinta, sublinhado âmbar e carimbo `.cond` em coral que entra com fade, sem escala exagerada.
