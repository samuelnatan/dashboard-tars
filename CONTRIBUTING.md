# Guia de contribuição

## Branches e revisão

1. Atualize a `main` local com `git switch main` e `git pull --ff-only`.
2. Crie uma branch curta e focada. Use `feat/`, `fix/`, `docs/`, `chore/` ou `refactor/` conforme a mudança.
3. Abra um PR para `main`, vincule a issue do Linear e descreva como validar a mudança.
4. Aguarde os checks e a aprovação de outra pessoa antes do merge. Exclua a branch após o merge.

A regra da equipe protege a `main` com merge via PR, revisão obrigatória, CI verde e proibição de push direto e force-push.
Enquanto o plano do GitHub impedir a proteção no repositório privado, quem fizer o merge deve conferir esses requisitos manualmente.

## Commits e títulos de PR

Use [Conventional Commits][conventional] nos commits e no título do PR. O formato é `tipo(escopo): descrição`.
O escopo é opcional. Use `!` antes dos dois-pontos para indicar uma mudança incompatível.
Exemplos válidos são `docs: descrever o fluxo de contribuição` e `feat(painel)!: alterar o formato dos filtros`.

Use `feat` para funcionalidades e `fix` para correções. Outros tipos aceitos incluem
`docs`, `chore`, `refactor`, `test`, `build`, `ci`, `perf`, `style` e `revert`.
Ao usar squash merge, preserve o título convencional na mensagem do commit.

## Validação local

Com Node.js 22, execute o mesmo lint de Markdown do CI.

```sh
npx --yes markdownlint-cli@0.49.1 "**/*.md" ".github/**/*.md" --ignore node_modules
```

## Releases

Use [SemVer][semver] com tags `vX.Y.Z`. Após a versão estável, incremente `X` para
mudanças incompatíveis, `Y` para funcionalidades compatíveis e `Z` para correções compatíveis.
Na série `0.y.z`, a API ainda está em desenvolvimento. A primeira release planejada é `v0.0.1`.

1. Em um PR de release, mova as entradas publicadas de `[Unreleased]` no
   `CHANGELOG.md` para uma seção `[X.Y.Z] - AAAA-MM-DD`. Deixe `[Unreleased]` no topo.
2. Depois do merge e com aprovação do Samuel, atualize as referências com `git fetch origin`
   e confirme o SHA do commit aprovado em `origin/main`.
3. Crie a release no GitHub com o comando abaixo, trocando os valores de exemplo
   quando necessário. O GitHub cria a tag no SHA aprovado se ela ainda não existir.
   Use a seção da versão no changelog como notas da release.

```sh
gh release create v0.0.1 --target SHA_DO_COMMIT_APROVADO --title v0.0.1 --notes-file notas-da-release.md
```

[conventional]: https://www.conventionalcommits.org/pt-br/v1.0.0/
[semver]: https://semver.org/lang/pt-BR/
