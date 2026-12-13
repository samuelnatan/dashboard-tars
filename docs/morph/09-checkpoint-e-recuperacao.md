# Checkpoints e recuperação de trabalho MORPH

Este procedimento serve para retomar uma issue MORPH a partir do último estado verificável. A retomada automática pelo vigia não está comprovada; até o teste real de recuperação, use o procedimento manual abaixo e não anuncie retomada automática como funcional.

## Modelo de checkpoint para comentário Linear

Registre um comentário na issue em cada milestone de trabalho e antes de troca de contexto, limite de uso ou encerramento da sessão. Atualize o comentário existente quando for corrigir dados do mesmo checkpoint; crie outro quando houver novo estado verificável.

```markdown
## Checkpoint MORPH — <AAAA-MM-DD HH:mm, fuso>

- Estado: <em andamento | bloqueado | pronto para revisão | concluído>
- Issue/item: <OCE-xx URL> / <número ou URL do Item Orca>
- Branch e commit: `<branch>` / `<sha completo>`
- Arquivos: <paths alterados ou “nenhum”>
- Decisões: <decisões e justificativas, ou “nenhuma”>
- Testes: <comandos executados; ou “não executados”>
- Resultados: <resultado observável de cada teste>
- Bloqueios: <bloqueios e responsável/condição para liberar, ou “nenhum”>
- Pendências: <trabalho ainda necessário, ou “nenhuma”>
- Próxima ação: <um passo concreto, comando ou decisão>
- Referências: <PR, documentação, logs/evidências e dependências>
```

### Exemplo preenchido

O exemplo é ilustrativo; substitua os identificadores, hashes e resultados pelos dados reais da execução.

```markdown
## Checkpoint MORPH — 2026-12-12 16:30 -03

- Estado: pronto para revisão
- Issue/item: OCE-48 https://linear.app/oceandigi/issue/OCE-48 / Item 146
- Branch e commit: `samuelnatan/morph-oce48-49` / `0123456789abcdef0123456789abcdef01234567`
- Arquivos: `docs/morph/09-checkpoint-e-recuperacao.md`; `docs/morph/10-modelo-relatorio-milestone.md`
- Decisões: procedimento de recuperação manual é a única orientação operacional até haver teste real de retomada automática.
- Testes: `npx markdownlint-cli2 "docs/morph/*.md"`
- Resultados: lint aprovado; ainda sem teste real de retomada.
- Bloqueios: teste real de morte/retomada depende do TARS.
- Pendências: concluir revisão do PR e demonstrar retomada em ambiente Orca.
- Próxima ação: acompanhar checks/revisões do PR e corrigir solicitações.
- Referências: PR <URL>; OCE-43; OCE-49; `docs/morph/10-modelo-relatorio-milestone.md`.
```

## Procedimento único de recuperação

Execute os passos na ordem. Os comandos abaixo usam opções confirmadas por `--help` do Orca/gh desta máquina. `orca linear issue`, `orca orchestration worker-show`, `orca orchestration send`, `orca orchestration worker-start`, `orca linear comment add`, `gh pr view` e `gh pr checks` são os comandos de leitura/ação usados no fluxo; consulte `--help` para ver os argumentos aceitos pela versão instalada antes de adaptar o procedimento.

1. Leia a issue e os comentários: `orca linear issue OCE-xx --comments --json`. Localize o comentário `Checkpoint MORPH` mais recente e leia os comentários posteriores para encontrar decisões ou perguntas ainda pendentes. Não responda uma pergunta do Samuel em seu nome.
2. Consulte o Item 146 com `orca bot item show 146 --json` e leia `result.item.links`. Os workers são os links com `kind = "dispatch"`; use `latest` como id atual quando existir, senão `ref`, e inspecione cada Dispatch com `orca orchestration worker-show --dispatch <id> --json`. Não localize workers pelo título: follow-ups podem receber títulos como `New messages`. Estados `stopped` e `interrupted` ainda contam como abertos para a triagem. Use `orca bot work list --bot TARS --json` apenas como conferência complementar de duplicidade, não como fonte primária dos workers ligados ao item.
3. Confirme o checkout e a evidência indicada no checkpoint antes de editar: `git status --short --branch`, `git log -1 --format="%H %s"` e `git show --stat --oneline <sha>`. Se o SHA ou os arquivos não existirem, trate o checkpoint como incompleto e reconcilie com o estado real antes de continuar.
4. Para um link de Dispatch cujo worker tenha liveness diferente de `live`, confira primeiro os comentários do Item 146 para saber se a parada foi intencional. Caso não tenha sido, retome o trabalho ligado ao mesmo Dispatch (inclusive se fechado e transformado em follow-up), sem criar outra tarefa: `orca orchestration send --to dispatch:<id> --subject "Continuar" --body "Retome do último checkpoint registrado na issue Linear. Não refaça o que já está registrado."`. O `<id>` é `latest` quando existe, senão `ref`; confirme que o link corresponde à mesma issue.
5. Se não houver Dispatch que possa ser retomado, recupere a mesma issue/branch ou crie um novo worker para a mesma issue somente depois de conferir que não há worker ativo com sua chave. A chave de idempotência é o título exato `MORPH Studio 1.0 — <OCE-xx>` (por exemplo, `MORPH Studio 1.0 — OCE-49`). Para um novo worker no item 146, a forma do comando conferida nesta máquina é `orca orchestration worker-start --spec-file <arquivo-spec> --task-title "MORPH Studio 1.0 — OCE-xx" --worktree new-child --repo name:dashboard-tars --name <oce-xx> --agent claude --item 146`. Use a issue e o checkpoint no spec, confirme ausência de worker ativo com a chave antes de iniciar e não crie issue nem item duplicado.
6. Em bloqueio por limite de uso, registre provedor, horário, tentativa, backoff e próxima ação no comentário de checkpoint e no Item Orca. Encerre a tentativa atual em estado recuperável; não faça polling/espera em loop. Na próxima janela elegível, recomece pelo passo 1. Respeite o limite do circuit breaker do Orca e use o procedimento documentado em `orca skills get orchestration --reference recovery-and-cleanup` para falha ao iniciar; a automação horária não prova que o backoff foi aplicado corretamente.
7. Depois de retomar, registre novo comentário na issue com o modelo acima e espelhe o estado essencial no Item Orca. Verifique o PR e seus checks com `gh pr view <n> --repo samuelnatan/dashboard-tars` e `gh pr checks <n> --repo samuelnatan/dashboard-tars`. Continue até revisão e CI prontos; não faça merge.

### Vigia de continuidade existente e limites conhecidos

Existe uma automação horária habilitada chamada **MORPH Studio 1.0 — vigia de continuidade** (id `7714e646-63e1-44ee-ac8a-4ed46c230988`, RRULE horária, com pré-checagem). A pré-checagem fica em `<home do TARS>/scripts/morph-vigia-precheck.ps1`; o prompt fica em `<home do TARS>/scripts/morph-vigia-prompt.md`. Ambos foram relidos para esta atualização e não foram alterados.

A pré-checagem não usa modelo: pula se o espaço livre em C: estiver abaixo do mínimo (2 GB por padrão), se o Item 146 estiver concluído/cancelado ou se todos os Dispatches abertos ligados ao item reportarem liveness `live`. A fonte é `orca bot item show 146 --json`, em `result.item.links` filtrados por `kind = "dispatch"`; acompanha `latest` quando disponível e usa `ref` como fallback. Se não houver Dispatch aberto, se houver um não vivo ou se a leitura do item falhar, permite o run do vigia. O prompt manda verificar o Item 146 e os Dispatches; se liveness não for `live` (stopped, interrupted ou exited), manda enviar continuação ao mesmo Dispatch, inclusive quando fechado e convertido em follow-up, salvo se um comentário no item disser que a parada foi intencional. Falha ao iniciar segue recovery-and-cleanup com no máximo três tentativas e respeito ao circuit breaker; limite de uso deve ser anotado com provedor, hora e próxima tentativa/backoff. Sem worker aberto, o prompt manda escolher a primeira issue dependente pronta e iniciar worker; antes de iniciar, pede conferência dos links do item e da worklist para evitar duplicidade. O comentário de status é registrado no Item 146. A seleção de issue, retomada e criação de worker são instruções do prompt, não garantias demonstradas pela pré-checagem.

Ainda não foi demonstrado um teste real de morte inesperada de worker e retomada do checkpoint, de limite de uso com backoff sem loop, nem prevenção observada de issue/item/worker duplicado. Também não há evidência documentada de que a automação execute todos esses ramos corretamente; seu histórico mostra execuções puladas pela pré-checagem, o que não valida recuperação. Portanto, o vigia é uma rotina de triagem e instrução, não prova de retomada automática.

A chave documental de idempotência é o título **exato** `MORPH Studio 1.0 — <OCE-xx>`, uma chave por issue. O prompt atualmente armazenado instrui iniciar com título `MORPH Studio 1.0 — <OCE-xx>: <título da issue>`; esse sufixo diverge da chave exata e não demonstra deduplicação efetiva. Para considerar a idempotência comprovada, o título estável deve ser aplicado e o teste real deve confirmar que a mesma issue não gera um segundo worker/item.

## Procedimento de setup do workspace Orca (OCE-48)

O setup observado para o projeto `github:samuelnatan/dashboard-tars` está configurado como `pnpm install`. O projeto usa `package-lock.json`; o comando desejado é `npm ci`. O CLI `orca project setup-update --help` não expõe campo para editar o script `setup`, portanto a troca é feita pela UI do Orca, na configuração do projeto, não por alteração do setup via CLI.

1. No Orca, abra as configurações do projeto **dashboard-tars**.
2. Em **Setup script** (script de setup do repositório), substitua `pnpm install` por `npm ci` e salve a configuração.
3. Confirme pela UI que o valor salvo é exatamente `npm ci`.
4. Crie um workspace filho novo para `dashboard-tars` e confirme que o setup termina sem erro. Registre a evidência e a data no checkpoint da OCE-48.

No momento desta documentação, a configuração persistida ainda foi lida como `pnpm install`; a mudança pela UI e o teste em workspace novo continuam pendentes.
