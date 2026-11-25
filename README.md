# Dashboard TARS

Painel operacional do Samuel: foco, tarefas, projetos (Canais YouTube, LowTicket) e agents do Orca em tempo real.

Especificação em [`docs/PRD.md`](docs/PRD.md) e contrato HTTP em [`docs/api.md`](docs/api.md).

## Iniciar o painel

Com Node.js 22 e o Orca autenticado no Linear, rode `npm ci` na raiz.
Use `npm start` ou execute `INICIAR-PAINEL.bat` no Windows. O painel
usa `http://127.0.0.1:4411`.

`npm run dev` inicia o servidor e, com a interface instalada, o Vite
em `http://127.0.0.1:5173`. Copie `.env.example` para `.env` se
precisar ajustar os caminhos locais ou as labels do Linear.

## Desenvolvimento

Consulte o [guia de contribuição](CONTRIBUTING.md) para abrir PRs, rodar as validações e publicar releases.
