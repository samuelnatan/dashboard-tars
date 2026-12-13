# Studio Lab: experimentos sem canal, versões e promoção ao catálogo (OCE-65)

Módulo `server/src/morph/lab.ts`, `server/src/morph/lab-rotas.ts` e contrato `shared/morph-lab.ts`. Cobertura das histórias
50, 51, 52 e 53 do spec (OCE-43), reaproveitando armazenamento por hash de `revisoes.ts` (doc 19), regras de modelo vigente
(doc 21), `Memoria` (doc 23) e `BibliotecaCriativa` (doc 26).

## Isolamento em relação aos canais

O Studio Lab opera fora de qualquer canal ou produção:

- Qualquer chave de canal ou produção (`canal`, `canalId`, `canal_id`, `episodio`, `producao`, `videoId`, `video_id`) em qualquer
  nível do corpo é recusada com `400 CANAL_PROIBIDO`.
- Regras permanentes continuam valendo: `Fable` é recusado (`422 MODELO_PROIBIDO`), `OmniVoice` e `vitrine` paga ficam fora
  (`422 ESCOPO_EXCLUIDO`) e entradas `indisponivel` da Creative Library não podem ser usadas (`409 ENTRADA_INDISPONIVEL`).
- Nenhum arquivo em `02-projetos/CANAIS/` nem tabela de canal, DNA, produção, revisão ou Review Center é lido para escrita ou
  modificado.

| Dado | Onde fica | Papel |
| --- | --- | --- |
| Experimento (`lab-NNNN`) | `<brain>/04-memoria/morph/lab/experimentos/<id>/experimento.json` | Metadados, categoria e estilo alvo |
| Versão imutável (`vN`) | `<brain>/04-memoria/morph/lab/experimentos/<id>/versoes/v<n>.json` | Parâmetros, itens da biblioteca, instrução e hash SHA-256 |
| Saídas por conteúdo | `<brain>/04-memoria/morph/lab/_ASSETS/sha256/<2>/<sha256>` | Blobs imutáveis instalados com link exclusivo |
| Aprendizados do Lab | `<brain>/04-memoria/morph/lab/estilo-<estilo>.json` | Feedback no escopo de estilo, sem canal |
| Índices e execuções | SQLite `morph_lab_*` e `morph_biblioteca_promovidos` | Contadores, recuperação de versões, execuções, saídas e promoções |

## Modelo de experimento, versão e reprodução

1. **Experimento (`ExperimentoLab`):** `id` sequencial `lab-NNNN`, `titulo`, `categoria` (`motion`, `estilo`, `voz`, `roteiro`,
   `componente`, `composicao`, `efeito`, `sound_design`, `motor`, `render`), `estilo`, `nota`, `criadoPor` e `criadoEm`.
2. **Versão (`VersaoLab`):** imutável, numerada `1..N`, opcionalmente derivada de `deN`, guardando `parametros`, `entradas`
   (ids e versões vistas na Creative Library) e `instrucao`. O `hash` é o SHA-256 do JSON canônico de todos os outros campos;
   na leitura, o hash em disco é recalculado e qualquer adulteração bloqueia uso e promoção (`409 VERSAO_ADULTERADA`).
   - **Reconciliação e recuperação após interrupção:** se o processo cair depois de gravar `versoes/v<n>.json` no TARS-BRAIN e
     antes de inserir a linha em `morph_lab_versoes`, leituras (`obterExperimento`, `obterVersao`) e novas escritas
     (`criarVersao`) reconciliam os `v<n>.json` íntegros (contrato, experimento, número, linhagem `deN`, guardas de escopo/canal
     e hash SHA-256 conferidos) com `INSERT OR IGNORE` sob exclusão mútua por experimento, sem sobrescrever versões nem alterar
     hashes registrados. A última versão reconciliada fica marcada em `morph_lab_versoes_recuperadas` até ser confirmada ou
     superada: um retry imediato de `POST /experimentos/<id>/versoes` com os mesmos insumos devolve a própria `v<n>` recuperada
     (sem perda e sem duplicata), enquanto uma chamada seguinte com outros insumos preserva `v<n>` e avança para `v<n+1>`.
     Arquivos órfãos truncados ou inválidos nunca são indexados, sobrescritos nem apagados a cegas; a criação seguinte avança para
     o próximo número livre em disco.
3. **Reprodução (`ExecucaoLab`):** exige o `hash` exato da versão vista (`400 HASH_OBRIGATORIO` / `409 HASH_DIVERGENTE`) e
   despacha um pedido isolado pela Execution port (`etapa: lab_<categoria>`, destino `lab:<id>@v<n>#<execId>`). A primeira
   execução da versão é marcada `original: true`; reproduções seguintes comparam automaticamente seus blobs de saída por nome e
   SHA-256 contra a original (`comparacao`: `pendente`, `igual` ou `diferente`, com lista de `diferencas`).
4. **Saídas (`SaidaLab`):** gravadas por hash via `instalarBlobExclusivo` (nunca sobrescrevem) e lidas com verificação de
   integridade em disco (`409 SAIDA_ADULTERADA` se alteradas).

## Feedback na memória criativa

`POST /experimentos/<id>/versoes/<n>/feedback` exige o `hash` da versão e grava o aprendizado diretamente em `Memoria`
(`registrarFeedbackLab`) no escopo `{ tipo: "estilo", estilo }` em `04-memoria/morph/lab/estilo-<estilo>.json`, com evidência
`fonte: "studio-lab"` e referência `<id>@v<n>#<hash16>`. Por não pertencer a nenhuma pasta de canal, o aprendizado nunca entra
automaticamente em `GET /api/morph/memoria/contexto?canal=...`; para generalizar para `global_morph` ou `global_tars`, segue o
mesmo fluxo de promoção com aprovação autenticada da Creative Memory (doc 23).

## Promoção à Creative Library

`POST /experimentos/<id>/versoes/<n>/promover` segue o portão fechado por padrão da OCE-72:

- Exige **identidade autenticada do Dashboard** (cabeçalho do Tailscale Serve aceito apenas na origem pública `*.ts.net`
  configurada em `PAINEL_PUBLIC_URL`). Sem ela, responde `403 IDENTIDADE_NAO_AUTENTICADA`; nomes enviados no corpo ou cabeçalhos
  em origem local não autenticam, e divergência entre corpo e identidade responde `403 IDENTIDADE_DIVERGENTE`.
- Exige que a identidade conste em `MORPH_APROVADORES` (`503 SEM_APROVADOR_CONFIGURADO` se vazia; `403 APROVADOR_NAO_AUTORIZADO`
  se ausente), `confirmado: true` (`400 SEM_CONFIRMACAO`), o `hash` exato da versão e ao menos uma saída íntegra registrada na
  execução original (`409 SEM_RESULTADO`).
- Grava em transação única (`BEGIN IMMEDIATE`) o registro em `morph_lab_promocoes` e a entrada congelada em
  `morph_biblioteca_promovidos` (`BibliotecaCriativa.promoverDoLab`). O item entra como `estado: "importado"`,
  `evidencia: "nenhuma"` e `proveniencia.fonte: "studio-lab"`, sem jamais declarar `funcional` sem render real validado.

## API HTTP (`/api/morph/lab`)

- `GET /experimentos`, `POST /experimentos`, `GET /experimentos/<id>`
- `POST /experimentos/<id>/versoes`, `GET /experimentos/<id>/versoes/<n>`
- `POST /experimentos/<id>/versoes/<n>/reproduzir`
- `GET /experimentos/<id>/execucoes?versao=<n>`, `GET /experimentos/<id>/execucoes/<idExec>`
- `POST /experimentos/<id>/execucoes/<idExec>/saidas`, `GET /saidas/<sha256>`
- `POST /experimentos/<id>/versoes/<n>/feedback`, `GET /experimentos/<id>/feedback`, `GET /memoria?estilo=<id>&inativos=1`
- `POST /experimentos/<id>/versoes/<n>/promover`
- Em `memoria-rotas`: `GET /api/morph/memoria/aprendizados?tipo=estilo&estilo=<id>` (sem `canal`) lista os aprendizados do Lab
  para o estilo.

## Testes e pendências

- `server/test/morph-lab.test.ts`: suíte HTTP com `ExecucaoFalsa` e `MotorFalso` (zero chamadas pagas), cobrindo guardas contra
  canal/Fable/OmniVoice/itens pagos, criação e adulteração de versão, reconciliação determinística após interrupção entre a
  escrita de `v<n>.json` e o índice SQLite (incluindo reinício do banco, retry sem duplicata, próxima versão distinta sem perda,
  órfãos truncados/inválidos preservados sem bloqueio e chamadas concorrentes), reprodução determinística e divergente por hash,
  leitura de saída por hash, feedback na memória de estilo sem vazamento para canal, promoção com e sem identidade autenticada
  (incluindo concorrência) e comparação criptográfica completa da árvore e das APIs de um canal testemunha antes e depois do fluxo.
- **Pendências:** interface visual do Studio Lab no shell do MORPH (OCE-51) e promoção de estado `importado → funcional` mediante
  render real de amostras na fronteira do motor (OCE-64).
