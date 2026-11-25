# Interface do Dashboard TARS

App Vite + React + TypeScript da Home / Foco (v0.1.0). O servidor fica em `server/` e a API está descrita em `docs/api.md`.

## Rodar

```sh
# Na raiz do repositório
npm ci
npm run dev
```

Acesse `http://127.0.0.1:5173/?dados=api` para usar o servidor em modo de desenvolvimento. O Vite encaminha REST e SSE para a porta 4411 com o Host esperado pelo servidor e preserva o Origin do navegador.

Em produção, rode `npm start` na raiz e abra `http://127.0.0.1:4411`. O próprio servidor entrega a interface e a API na mesma origem.

## De onde vêm os dados

A camada `src/dados/` isola a interface da origem dos dados:

- `api.ts` fala com o servidor (REST + SSE em `/api/eventos`, com reconexão pelo cursor `?desde=`);
- `src/mocks/` implementa o mesmo contrato em memória, com dados de exemplo do PRD.

A escolha segue esta ordem: `?dados=mock` ou `?dados=api` na URL, depois a variável `VITE_DADOS`, depois o padrão (mock no `npm run dev`, API no build).
O indicador do topo mostra "dados de exemplo" quando o mock está ativo.

`src/dados/contrato.ts` reexporta o contrato compartilhado em `shared/contrato.ts`.

## Validar

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

## Decisões de interface

- Tokens em `src/estilos/tokens.css`, a partir de `docs/referencias/ref-01-dark-verde-neon.png`: fundo quase preto, acento verde-limão só para ação primária, seleção e "ao vivo"; vermelho reservado para "precisa de você".
- Cores de área validadas para daltonismo no fundo escuro (paleta categórica, 4 posições) e sempre acompanhadas do nome.
- O cronômetro é recalculado a partir dos carimbos da sessão (início e pausas), com o compasso num Web Worker, então continua certo com a aba em segundo plano e depois de recarregar.
- A pausa curta de 5 minutos fica só no navegador: não é foco e não entra no contrato.
- Atalhos: `g h` Home, `g f` Foco, `f` foca na tarefa selecionada, `espaço` pausa ou retoma.
