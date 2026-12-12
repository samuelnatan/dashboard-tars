---
name: "Oráculo"
description: "Sistema visual do CRM editorial do Motor MORPH."
colors:
  accent: "#ffca85"
  accent-hover: "#efaa45"
  on-accent: "#452b00"
  lilac: "#d8b9ff"
  accent-soft: "#372648"
  canvas: "#17111f"
  surface: "#1f1927"
  surface-mid: "#231d2b"
  surface-high: "#2e2736"
  line: "#393241"
  control-line: "#51465c"
  ink: "#eadef3"
  muted: "#d6c4b0"
  quiet: "#b7a7bf"
  danger: "#ffb4ab"
  draft: "#baaac4"
  published: "#8cd4ac"
  draft-surface: "#312a3a"
  draft-text: "#ded2e5"
  production-surface: "#3d2d27"
  production-text: "#ffdaaa"
  scheduled-text: "#e5ccff"
  published-surface: "#203830"
  published-text: "#ade6c8"
typography:
  display:
    fontFamily: "\"Pinyon Script\", Georgia, serif"
    fontSize: "3.72rem"
    fontWeight: 400
    lineHeight: 1.16
  display-mobile:
    fontFamily: "\"Pinyon Script\", Georgia, serif"
    fontSize: "2.7rem"
    fontWeight: 400
    lineHeight: 1.16
  brand:
    fontFamily: "\"Pinyon Script\", Georgia, serif"
    fontSize: "2.19rem"
    fontWeight: 400
    lineHeight: 1.07
  headline:
    fontFamily: "\"Plus Jakarta Sans\", \"Segoe UI\", system-ui, sans-serif"
    fontSize: "1.96rem"
    fontWeight: 730
    lineHeight: 1.12
    letterSpacing: "-.035em"
  card-title:
    fontFamily: "\"Plus Jakarta Sans\", \"Segoe UI\", system-ui, sans-serif"
    fontSize: "1.45rem"
    fontWeight: 660
    lineHeight: 1.25
    letterSpacing: "-.022em"
  title:
    fontFamily: "\"Plus Jakarta Sans\", \"Segoe UI\", system-ui, sans-serif"
    fontSize: "1.36rem"
    fontWeight: 720
    lineHeight: 1.2
    letterSpacing: "-.025em"
  body:
    fontFamily: "\"Plus Jakarta Sans\", \"Segoe UI\", system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "\"Plus Jakarta Sans\", \"Segoe UI\", system-ui, sans-serif"
    fontSize: ".76rem"
    fontWeight: 690
    letterSpacing: ".08em"
  button:
    fontFamily: "\"Plus Jakarta Sans\", \"Segoe UI\", system-ui, sans-serif"
    fontSize: ".867rem"
    fontWeight: 640
    lineHeight: 1.2
  field:
    fontFamily: "\"Plus Jakarta Sans\", \"Segoe UI\", system-ui, sans-serif"
    fontSize: ".9rem"
    fontWeight: 440
  status:
    fontFamily: "\"Plus Jakarta Sans\", \"Segoe UI\", system-ui, sans-serif"
    fontSize: ".74rem"
    fontWeight: 600
    lineHeight: 1.35
  code:
    fontFamily: "Consolas, ui-monospace, monospace"
rounded:
  post: "5px"
  segment: "6px"
  field: "7px"
  control: "8px"
  channel: "9px"
  card: "12px"
  panel: "13px"
  monogram: "14px"
  pill: "99px"
  round: "50%"
spacing:
  control-gap: "8px"
  toolbar-gap: "10px"
  panel-gap: "16px"
  grid-gap: "24px"
  work-gutter: "28px"
  portfolio-gutter: "40px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "0 13px"
    height: "38px"
  button-primary-hover:
    backgroundColor: "{colors.accent}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.control}"
    padding: "0 13px"
    height: "38px"
  button-secondary-hover:
    backgroundColor: "{colors.surface-high}"
  button-icon:
    textColor: "{colors.muted}"
    rounded: "{rounded.control}"
    size: "34px"
  field-text:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.field}"
    rounded: "{rounded.field}"
    padding: "8px 10px"
  portfolio-search:
    backgroundColor: "{colors.surface-mid}"
    textColor: "{colors.quiet}"
    rounded: "{rounded.control}"
    padding: "0 9px"
    height: "40px"
  channel-selected:
    backgroundColor: "{colors.surface-high}"
    textColor: "{colors.ink}"
    rounded: "{rounded.channel}"
    padding: "9px"
  view-current:
    textColor: "{colors.lilac}"
    padding: "12px 2px"
  channel-status:
    backgroundColor: "{colors.surface-high}"
    typography: "{typography.status}"
    rounded: "{rounded.pill}"
    padding: "4px 8px"
  channel-status-active:
    textColor: "{colors.published}"
  channel-status-organizing:
    textColor: "{colors.lilac}"
  channel-status-paused:
    textColor: "{colors.quiet}"
  channel-card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.card}"
    padding: "24px"
  section-panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.panel}"
  post-draft:
    backgroundColor: "{colors.draft-surface}"
    textColor: "{colors.draft-text}"
    rounded: "{rounded.post}"
    padding: "3px 5px"
  post-production:
    backgroundColor: "{colors.production-surface}"
    textColor: "{colors.production-text}"
    rounded: "{rounded.post}"
    padding: "3px 5px"
  post-scheduled:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.scheduled-text}"
    rounded: "{rounded.post}"
    padding: "3px 5px"
  post-published:
    backgroundColor: "{colors.published-surface}"
    textColor: "{colors.published-text}"
    rounded: "{rounded.post}"
    padding: "3px 5px"
---

# Sistema visual do Oráculo

## Overview

**Creative North Star: "Ateliê editorial noturno"**

O Oráculo traz a linguagem visual do Motor MORPH para a carteira de canais e suas fichas. Superfícies roxas escalonadas sustentam a leitura de títulos, datas e notas. A caligrafia em âmbar identifica a marca e a entrada da carteira.


A marca circular de 36 × 36 px e o favicon usam `web/marca-motor_morph.webp`, cópia do arquivo fornecido pelo usuário em `motor_morph/web/estudio/marca/icone-p-pena.webp`. Os ícones de interface são SVGs lineares de `web/icons.js`.

**Key Characteristics:**

- Barra de canais à esquerda e painel de notas à direita da ficha em telas largas.
- Âmbar para ações principais, lilás para seleção e foco.
- Monogramas, nomes e estados escritos para identificar canais e conteúdos.

## Colors

### Primary

O âmbar compõe a assinatura, o título da carteira e o gradiente de botões como **Novo canal** e **Novo conteúdo**. O gradiente tem direção de 122° e vira âmbar sólido ao passar o ponteiro. O texto do botão é marrom escuro.

### Secondary

O lilás marca a aba atual, o foco e os ícones de contexto. A tintura lilás escura dá fundo a ações locais e ao marcador de hoje no calendário.

### Neutral

O fundo da área de trabalho é o roxo mais escuro. Barra, cartões e painel de notas compartilham o primeiro nível de superfície. Buscas e próximos conteúdos usam o nível intermediário. O nível mais alto destaca linhas selecionadas, chips e controles sob o ponteiro. O texto principal é claro, com bege quente para metadados e lilás acinzentado para dicas.

### Estados

| Contexto | Estados escritos e cores do ponto |
| --- | --- |
| Canal | Ativo em verde, Em organização em lilás, Em pausa em lilás acinzentado. |
| Conteúdo | Rascunho em cinza-lilás, Em produção em âmbar, Agendado em lilás, Publicado em verde. |

Erros de formulário aparecem em coral claro, junto da mensagem do problema.

**Regra da ação principal.** Reserve o gradiente âmbar para a ação principal da área. Use lilás no foco, nas abas ativas e nos destaques de contexto.

## Typography

**Pinyon Script** (400) aparece no nome Oráculo (2,19 rem) e no título **Canais** (3,72 rem, reduzido a 2,7 rem em telas de até 600 px). **Plus Jakarta Sans** define a interface (15 px, entrelinha 1,5), do nome da ficha (1,96 rem, peso 730) aos metadados e controles. As fontes são auto-hospedadas em `web/PinyonScript-Regular.ttf` e `web/PlusJakartaSans.ttf`, com as licenças OFL em `web/`.

A edição de Markdown e o código usam Consolas com fallback monoespaçado. A prévia da nota tem largura máxima de `70ch`.

Abrir uma nota expande a coluna da direita para acomodar a edição. O editor mantém **Arquivos**, **Editar** e **Ler** disponíveis na mesma coluna. A formatação fica junto do texto e o rodapé concentra o estado de salvamento, o download e a ação Salvar. Em telas estreitas, a edição ocupa uma gaveta à direita de até 540 px.

## Layout

A barra de canais tem 288 px e a barra superior tem 60 px. A carteira ocupa até 1480 px. Ela coloca busca e filtro acima de duas colunas, com 24 px entre cartões. A ficha usa a área central para as abas **Visão geral**, **Conteúdos**, **Agenda**, **Briefing** e **Credenciais**. O painel de notas tem 310 px.

| Largura | Ajuste |
| --- | --- |
| A partir de 1510 px | Notas com 328 px. Margens internas da carteira de 48 px e da ficha de 35 px. |
| Até 1220 px | Barra de canais de 247 px e notas de 282 px. Margens internas da carteira de 28 px e da ficha de 20 px. |
| Até 1200 px | Notas passam para uma gaveta à direita, com largura de até 360 px. |
| Até 950 px | Espaço entre cartões de 16 px. O status passa à segunda linha do cabeçalho do cartão. |
| Até 760 px | Canais passam para uma gaveta à esquerda, com largura de até 290 px. A barra superior fica com 51 px. |
| Até 600 px | Carteira e formulário de briefing em uma coluna. A agenda abre em lista e a grade mensal mantém rolagem horizontal. O estado volta à linha do título do cartão. |
| Até 365 px | Cabeçalho do canal e controles da agenda podem quebrar linha. O estado volta à segunda linha do cartão. |

**Regra da barra fixa.** Mova somente a área que muda de contexto durante a navegação. As gavetas entram e saem pelo lado de origem. A ficha chega da direita e a carteira reaparece da esquerda, com deslocamento de 10 px e opacidade em 190 ms. Uma aba da ficha entra com 5 px em 190 ms. As gavetas entram em 240 ms e saem em 145 ms. Os diálogos entram em 180 ms com opacidade, 7 px de deslocamento vertical e escala inicial de 0,988. A sobreposição entra por opacidade em 160 ms. Com `prefers-reduced-motion: reduce`, as mudanças ficam imediatas e seleção, foco e status seguem identificáveis.

## Elevation & Depth

Os cartões da carteira se separam do fundo pela cor. As seções da ficha e o painel de notas também usam divisórias de 1 px. A sombra difusa dos diálogos e da gaveta de notas acompanha a sobreposição roxa translúcida. O destino de um arraste no calendário recebe preenchimento violeta e um contorno lilás interno de 2 px.

## Shapes

Cartões da carteira usam raio de 12 px. Painéis da ficha e diálogos usam 13 px. Botões, busca e blocos internos usam 8 px, campos usam 7 px e os cartões compactos do mês usam 5 px. Os status de canal têm forma de cápsula. Monogramas violeta, coral ou verde têm 34 × 34 px na barra e na carteira, e 60 × 60 px na ficha em telas largas.

## Components

- **Botões e campos.** Secundários têm fundo de painel e borda fina. Ícones isolados têm nome acessível. O foco usa contorno lilás de 2 px com afastamento de 2 px. Na busca, o contorno envolve ícone e campo.
- **Navegação.** A carteira selecionada ganha fundo elevado e texto lilás. O canal ativo ganha fundo elevado, borda e seta. A aba atual da ficha tem ícone, texto e sublinhado lilás. A alternância **Mês** e **Agenda** usa fundo e texto de seleção.
- **Cartão da carteira.** Reúne monograma, nome, plataforma, contagens e status. Dois blocos mostram os próximos conteúdos e as diretrizes. O rodapé reúne **Abrir canal**, **Briefing** e edição.
- **Ficha.** A visão geral resume a estratégia e os conteúdos abertos. Nas listas, cada linha reúne ícone de formato, título, metadados e status. O calendário mostra o mesmo estado com cor, ponto e nome. A árvore de notas usa setas de expansão, recuo e contagem por pasta.

## Do's and Don'ts

- Use Pinyon Script na assinatura e no título da carteira. Use Plus Jakarta Sans nos nomes de canais, títulos de painéis e controles.
- Mostre o nome do status junto ao ponto de cor. Mantenha o estado ativo visível quando o movimento estiver reduzido.
- Mantenha a edição da data disponível no formulário de conteúdo e realce o destino ao arrastar no mês.
