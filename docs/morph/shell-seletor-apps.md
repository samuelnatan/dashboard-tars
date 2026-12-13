# Shell do MORPH e seletor global de aplicações (OCE-51)

Issue Linear OCE-51 (M02), Item Orca 146. Sem API paga, sem publicação.

## O que existe

- **Seletor de aplicações** (`web/src/componentes/SeletorApps.tsx`): botão no topo da
  navegação que abre a lista TARS / MORPH Studio. As opções são links de hash, então
  o roteador continua sendo `hashchange`. Fecha com Escape, clique fora e troca de rota.
- **Registro de apps** (`web/src/lib/apps.ts`): `tars` e `morph`; `appDaRota()` decide a app.
- **Rotas** (`web/src/lib/rota.ts`): `#/morph` e `#/morph/<seção>` com as seções
  `estudio`, `roteiro`, `voz`, `cenas`, `render`, `biblioteca`. Seção desconhecida cai em `estudio`.
  As rotas existentes (`#/`, `#/foco`, `#/canais[/id]`, `#/lowticket[/id]`, `#/revisao...`,
  `#/recentes`) não mudaram.
- **Navegação audiovisual própria**: dentro do MORPH a nav mostra Produção (6 seções) e
  Revisão (link para o Review Center existente). O trilho "Precisa de você" e as fontes
  de dados ficam só no TARS.
- **Tokens**: acento secundário violeta (`--morph*` em `tokens.css`). Em
  `[data-app='morph']` ele assume `--acento*`; botões, seleção e foco herdam sem regra nova.
- **Seções**: apenas shell navegável; o conteúdo entra nas issues seguintes.

## Verificação

- `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` em `web/`.
- Testes novos: `SeletorApps.test.tsx`, `telas/Morph.test.tsx` (links do TARS preservados,
  troca de app, seção por hash, Review Center).
- Smoke no Orca Browser, só `127.0.0.1` com fonte mock (`?dados=mock`), 390 e 1440 px:
  Home, Foco, Canais, LowTicket, Review Center e MORPH sem rolagem horizontal.
