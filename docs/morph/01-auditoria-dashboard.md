# Auditoria do estado real do dashboard-tars (M01, bloco b)

Data da auditoria: 2026-12-12. Base: `origin/main` em `03c3bc4` (merge do PR #22).
Escopo: item 1 do OCE-44. Nenhum PR foi mergeado e nenhum arquivo do checkout
principal foi alterado.

## 1. Resumo

- A `main` já contém Review Center, Document Reader e o MVP de YouTube OAuth.
  O MORPH pode começar sobre ela sem esperar os PRs abertos.
- Há 2 PRs abertos: #18 (Home) e #15 (Canais e LowTicket). Os dois tocam
  arquivos que o shell do MORPH também vai tocar (`App.tsx`, `Navegacao.tsx`,
  `rota.ts`, `Revisao.tsx`, `shared/contrato.ts`, `server/src/main.ts`).
- O servidor concentra todas as rotas em um único `createServer` com uma cadeia
  de `if` em `server/src/main.ts`. Antes de acrescentar rotas do MORPH é
  preciso criar um ponto de montagem (`server/src/morph/`), senão cada PR do
  MORPH conflita em `main.ts`.
- Pontos de reaproveitamento maduros: validação de Host e Origin, outbox
  imutável de decisões, índice de revisões com hash, streaming com Range,
  OAuth do YouTube com tokens criptografados, polling com cache e SSE.

## 2. Estado do repositório

| Item | Estado verificado |
| --- | --- |
| HEAD de `origin/main` | `03c3bc4`, 2026-12-06 |
| Commits em `main` | 23 |
| Checkout principal (`C:/Users/Sam/dev/dashboard-tars`) | `main` 19 commits atrás de `origin/main`; 1 arquivo não versionado: `docs/auditoria-prd-adendo-2026-12-04.md`. Intocado, deve ser preservado |
| Stack | Node 22, TypeScript, servidor HTTP próprio, SQLite local, React 19 e Vite 8, roteamento por hash |
| CI | markdownlint 0.49.1, Node 22 (build, typecheck, testes), Gitleaks, interface web; título de PR em Conventional Commits |
| Suíte de testes | 12 arquivos de teste no servidor (`node --test`) e 12 no web (Vitest) |
| Instalação local | O setup do workspace no Orca chama `pnpm`, que não existe na máquina. O repositório usa npm: rodar `npm ci`. Pendência registrada no [registro de decisões](08-registro-de-decisoes.md) e na issue OCE-48 |

PRs fechados sem merge (#4 a #11) são histórico do v0.1.0 e não influenciam o
MORPH. Os PRs #17, #19, #20 e #22 (Review Center, EP03 P0, Document Reader,
vigência) estão mergeados.

## 3. PRs abertos: dependências e sobreposições

### PR #18: `feat(home): personal operations dashboard`

- Branch `feat/tars-first-slice`, 13 arquivos, +234 −134, 5 checks verdes,
  `MERGEABLE` no GitHub, sem revisão registrada.
- Conteúdo: Home reorganizada (tarefas pessoais, foco, produções com dados
  reais de revisão, Recentes), "Precisa de você" compacto, Review Center
  agrupado por episódio e etapa, player 480p principal, oculta o trilho
  operacional nas páginas de revisão e acrescenta `docs/roadmap-evolucao.md`.
- Pendência declarada: aguardando decisão do Samuel sobre o item de Home e
  revisão por etapas.
- Simulação de merge contra `03c3bc4` (`git merge-tree`): **1 conflito**, em
  `web/src/telas/Revisao.tsx`. `App.tsx` mescla automaticamente.
- Sobreposição com o MORPH:
  - `Revisao.tsx` é o arquivo que M09 (Review Center integrado) vai reformar.
  - `docs/roadmap-evolucao.md` lista "Canais e Studio", "Piloto Orca Items" e
    "Auditoria de conteúdo antes do piloto de pastas". Esses itens passam a
    pertencer às issues M04, M03/M12 e M05-ARQ/M11. O roadmap precisa ser
    atualizado para apontar para o spec OCE-43.
- Risco: baixo. Só front-end e docs.

### PR #15: `feat: consultar Canais e LowTicket no painel`

- Branch `samuelnatan/chimaera`, 18 arquivos, +560 −37, 5 checks verdes,
  estado `DIRTY` (conflita com a `main`).
- Conteúdo: telas Canais e LowTicket de consulta, `server/src/canais.ts`,
  `lowticket.ts`, `cadastro-brain.ts`, ampliação de `brain.ts`,
  `shared/contrato.ts` (+52 linhas), nova navegação e `rota.ts`.
- Simulação de merge contra `03c3bc4`: **7 arquivos em conflito**
  (`.env.example`, `docs/api.md`, `server/src/main.ts`, `shared/contrato.ts`,
  `web/src/App.tsx`, `web/src/componentes/Navegacao.tsx`,
  `web/src/lib/atividade.ts`).
- Sobreposição com o MORPH, alta:
  - Navegação e rotas: o seletor global de aplicações (M02) reorganiza
    exatamente `Navegacao.tsx`, `rota.ts` e `App.tsx`.
  - Canais: M04 (Channel Manager e DNA) estende `canais.ts` e o catálogo do
    TARS-BRAIN que o PR lê. O PR é somente leitura, o que é compatível.
  - LowTicket é independente do MORPH.
- Risco: médio. Conflito em contrato compartilhado, mas as mudanças são
  aditivas.

### Sobreposição entre os dois PRs

`git merge-tree` de `feat/tars-first-slice` com `samuelnatan/chimaera` também
conflita nos mesmos 7 arquivos. Portanto a ordem importa.

### Recomendação de ordem

1. **PR #18 primeiro**, depois de rebase em `main` (1 conflito em
   `Revisao.tsx`) e da decisão do Samuel sobre o item de Home. É pequeno, só
   web, e libera `Revisao.tsx` antes de M09.
2. **PR #15 em seguida**, com rebase ou reaplicação sobre a `main` atual. É o
   que mais colide com o shell (M02). Como é somente leitura e aditivo,
   mergear antes de M02 evita conflito dobrado. Se o Samuel preferir fechar o
   PR, `canais.ts` e `lowticket.ts` entram como base de M04 sem perda.
3. **O MORPH não fica bloqueado.** M01-IMP (importação), M01-FND
   (`server/src/morph/`), M05-VOZ, M05-ARQ, M08-FARM e M09-MEM não tocam
   nenhum arquivo dos PRs. Somente M02-SHELL depende dessa ordem. A issue
   OCE-50 acompanha o destravamento.
4. Nenhum merge foi feito nesta auditoria e nenhum será feito sem aprovação
   do Samuel.

## 4. Contratos e módulos relevantes para o MORPH

### Review Center

- Contrato em `docs/revisao-audiovisual.md` e `shared/contrato.ts`:
  `RevisaoVideo`, `ArtefatoRevisao`, `EntregaDecisao`, `ComentarioRevisao`.
- Manifesto imutável `rev-<review_id>.json` por revisão, em
  `episodios/<ep>/DOCS/revisoes/<review_id>/` (novo) ou
  `episodios/<ep>/revisoes/` (legado). O índice varre a cada 5 s, grava a
  revisão e o evento `revisao.mudou` na mesma transação SQLite.
- Artefatos: papéis `roteiro`, `locucao`, `storyboard`, `contact_sheet`,
  `cover_candidate`, `preview`, `master`, `youtube`, `qa`; SHA-256, MIME e caminho
  relativo validados; caminho absoluto, `..` e saída da raiz recusados.
- Mídia com Range e `206`/`416`. Preview esperado: MP4 H.264/AAC 480p
  (854×480 horizontal, 480×854 vertical).
- Decisões: outbox imutável em `review-outbox.ts`, confirmação pelo TARS em
  `review-ack.ts`, webhook em `review-webhook.ts`, vigência por linha, etapa e
  gate. Decisão com hash obsoleto retorna conflito.
- Lacunas relativas ao spec: feedback por cena, posição e timecode ainda não
  existe como entidade (há `AncoraComentario`, a estender); revisões ainda não
  têm `origin`, `parentId` nem diff.

### Document Reader

`LeitorMarkdown.tsx`, `ModosLeitura.tsx` e `documentoNarrado.ts` oferecem os
modos Focus, Overview e Listen. M05-ROT deve reutilizá-los, não criar outro
leitor (história 65).

### Integrações

| Integração | Onde | Estado e uso no MORPH |
| --- | --- | --- |
| Orca | `server/src/orca.ts`, `fontes.ts` (executa `orca.exe`) | Lê worktrees, agents e bots. Base da Execution port, que ainda não escreve nada. Capacidades reais a descobrir na M03 |
| Linear | `server/src/linear.ts` | Sincroniza tarefas por labels (`pessoal`, `blocked`) |
| TARS-BRAIN | `brain.ts`, `revisoes.ts` (`BRAIN_ROOT`, padrão `T:\TARS-BRAIN`) | Só lê. A Brain port de escrita é nova (M04, M09) |
| YouTube | `youtube.ts`, `docs/youtube-oauth.md` | OAuth com tokens AES-256-GCM, upload resumível não listado por padrão, "Publicar vídeo existente" muda a visibilidade para público (ação separada, com confirmação). Base de M10 |
| Fish Audio e Google | não existem no dashboard | As chaves e chamadas existem apenas no motor externo (`fish_chave`, `google_tts_chave`). A integração do Dashboard é nova (M05-VOZ) |
| Segurança | `main.ts` | Validação de Host (`127.0.0.1`, `localhost` e `PAINEL_PUBLIC_URL`), `X-Painel: 1`, Origin e `Content-Type` em toda escrita, corpo limitado a 64 KiB. Mantida para o MORPH |

Achado menor: a resposta de Host inválido grava `Host inv?lido.` (caractere de
substituição no código-fonte). Corrigir de passagem em M01-FND.

### PRD, protocolo de feedback, manifestos e Context Router

- `docs/PRD.md` (v1) trata publicação, gasto e preço como portões do Samuel e
  declara fora de escopo o acesso mobile e pela internet. O MORPH exige acesso
  por Tailscale pelo celular, e o piloto do Review Center já usa
  `PAINEL_PUBLIC_URL`. O PRD precisa de adendo (decisão D-09).
- O arquivo local não versionado `docs/auditoria-prd-adendo-2026-12-04.md`
  existe só no checkout principal e foi preservado. Não foi lido nem copiado
  para esta branch.
- Manifestos de canal e vídeo vivem no TARS-BRAIN (`episodio.json`, `rev-*.json`,
  estrutura de episódios do Jardim Vertical com `DOCS`, `_WORK`, `RENDER`). A
  reconciliação com o `projeto.json` do motor externo é a issue M05-ARQ.
- O Context Router (`TARS-CONTEXT-ROUTER.md`) define o handoff mínimo (IDs,
  fontes, delta, critério de pronto, limites, destino), o registro de contexto
  e o checkpoint. É o formato que a Execution port deve produzir.

## 5. Biblioteca de estilos e skills canônicas

- Estilos do Studio vivem em `03-recursos/FERRAMENTAS/STUDIO/estilos`, com
  `catalogo`, `contratos` e `playbooks`. O catálogo externo (pacotes de motion
  com `pacote.json`) será mapeado para o mesmo schema na issue M06-LIB.
- Skills de roteiro e de YouTube estão no TARS-BRAIN. A auditoria OCE-42
  (skills externas) é independente e não bloqueia o MORPH.

## 6. Riscos para o MORPH vindos do estado atual

| Risco | Efeito | Mitigação |
| --- | --- | --- |
| Roteamento por cadeia de `if` em `main.ts` | Conflito em todo PR do MORPH | Criar montagem modular em M01-FND antes de qualquer rota |
| `shared/contrato.ts` é compartilhado | Conflito entre PRs paralelos | Contratos do MORPH em arquivo próprio (`shared/morph.ts`) |
| Revisões sem `origin` e `parentId` | O modelo do spec não cabe sem migração | Adapter de leitura em M07-REV, sem reescrever manifestos já indexados |
| Execução do `orca.exe` por `execFile` com cache | Não existe escrita no Orca | M03-EXEC valida os comandos reais antes de depender deles |
| `PAINEL_PUBLIC_URL` obrigatório para links | Link nulo fora do Tailscale | Já documentado; testes de M02 cobrem 390 px por Tailscale |
