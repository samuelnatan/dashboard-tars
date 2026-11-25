# Changelog

Este arquivo registra as mudanças relevantes do Dashboard TARS.

O formato segue [Keep a Changelog][keep-a-changelog] e as versões seguem [SemVer][semver].

## [Unreleased]

### Added

- Interface da Home / Foco em `web/` (Vite + React + TypeScript): tema escuro com acento verde-limão a partir da referência 01 (OCE-30), kanban pessoal com selo de agent e criação de tarefa pessoal (OCE-27), pomodoro ligado a uma tarefa com notificação do navegador e foco acumulado (OCE-28) e bloco "Precisa de você" com Agents ao vivo e Atividade (OCE-26). Fala com o servidor por REST e SSE; com `?dados=mock`, usa dados de exemplo.

- Lockfile da raiz para reproduzir a instalação dos workspaces do servidor e da Home (OCE-22).

- Atualizações do Linear e do Orca com polling independente e a label `blocked` para decisões (OCE-24, OCE-25, OCE-26).

- CI com lint de Markdown, build, typecheck, testes Node 22 e Gitleaks (OCE-29).

- API de foco offline com pausas, totais e sessões persistentes, e criação de tarefas pessoais (OCE-27, OCE-28).

- Fila da Home com portões do Linear, perguntas de bots e workers bloqueados (OCE-26).

- Agents e bots do Orca com estado em tempo real e vínculo a tarefas (OCE-25).

- Sincronização incremental das issues e dos projetos do Linear com cache local (OCE-24).

- Log SQLite e SSE com heartbeat, replay e reset de cursor (OCE-23).

- Servidor local em 127.0.0.1:4411, scripts de início e contrato da Home (OCE-22).

- PRD v1 do painel em `docs/PRD.md` (OCE-21): telas, modelo de dados, integrações, arquitetura com SSE e roadmap até a v1.0.0. Pedidos viram issue no Linear e vão ao TARS pelo Orca; tarefas pessoais no Linear; kanban do Hermes fora do escopo.

## [0.0.1] - 2026-11-25

### Added

- Guia de contribuição, templates de PR e issues e convenções de formatação.
- Validação do título de PR e lint de Markdown no GitHub Actions.

[Unreleased]: https://github.com/samuelnatan/dashboard-tars/compare/v0.0.1...HEAD
[0.0.1]: https://github.com/samuelnatan/dashboard-tars/releases/tag/v0.0.1
[keep-a-changelog]: https://keepachangelog.com/pt-BR/1.1.0/
[semver]: https://semver.org/lang/pt-BR/
