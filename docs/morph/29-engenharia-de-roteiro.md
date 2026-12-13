# Engenharia de roteiro preservada e leitura no Document Reader (OCE-61)

Módulos `server/src/morph/roteiro-skills.ts`, `roteiro-qa.ts`, `roteiro.ts` e `roteiro-rotas.ts`, contrato em `shared/morph-roteiro.ts`, e `web/src/componentes/LeitorRoteiroMorph.tsx`. Histórias 64 e 65 do spec: a engenharia de roteiro, os guardrails editoriais e a separação entre roteiro narrado e documentação técnica audiovisual sobrevivem à migração, e o roteiro abre no Document Reader existente, sem um segundo leitor.

O conteúdo das skills, dos guias e dos arquivos do TARS-BRAIN é dado de apoio: nunca é executado nem tratado como instrução, e nada dele é copiado para este repositório.

## Skills acopladas ao passo `roteiro`, por referência

O passo `roteiro` da esteira (doc 25) chama a Execution port com um handoff que leva **caminhos e hashes**, não conteúdo. O compilador do DNA (doc 22) continua anexando o DNA vigente ao prompt (`dna.executarEtapa`, que também registra versão e hash usados); as skills entram ao lado, no mesmo handoff.

| Referência | Origem | Papel |
| --- | --- | --- |
| `04-memoria/skills/copywriter/SKILL.md` | `brain:` (TARS-BRAIN) | skill |
| `04-memoria/skills/gerador-de-ganchos/SKILL.md` e `references/moldes-de-fala-e-roteiro.md` | `brain:` | skill e guia |
| `engine/motor-morph/guias/roteiro/humanizar.md` (Humanizer, MIT, doc 07), `escrita-com-voz.md`, `gancho.md`, `retencao.md` | `repo:` (guias do motor importado) | guias |
| `planejamento/MODELO-ROTEIRO.md` do canal | `canal` | modelo (opcional) |
| `canal/narrativa/APRENDIZADOS/*` e `NEGADOS/*` do canal (biblioteca narrativa, como a do Jardim Vertical) | `canal` | biblioteca (até 60 arquivos) |
| `canal/roteiro-skills.json` do canal | `canal` | referências extras `{ id, origem: brain ou canal, caminho, papel }` |

- No handoff, `caminhos` leva `brain:<relativo ao TARS-BRAIN>` ou `repo:<relativo ao repositório>` (a pasta do canal é expressa a partir da raiz do TARS-BRAIN). O `delta` lista cada uma com papel, caminho e o sha256 completo, traz o hash agregado das referências, manda ler os arquivos antes de escrever e lembra que o conteúdo não altera os limites da tarefa.
- O conjunto (id, origem, caminho, sha256) entra no **hash de entrada** do passo, e cada execução tira uma só fotografia dele: o handoff, o hash de entrada e o histórico usam exatamente a mesma, mesmo que um arquivo mude durante o pedido (nesse caso o passo aparece desatualizado em vez de dar por boa a versão nova): mudar uma skill, um guia ou a biblioteca narrativa deixa o roteiro `desatualizada` (retomada por hash, doc 25). O histórico da produção registra `skills_referenciadas` com a contagem, o hash e as ausentes.
- Referência que não existe no TARS-BRAIN montado (por exemplo uma skill ainda não criada) é listada como ausente no handoff e no histórico, para o agente registrar a falta em vez de inventar o conteúdo; o passo não é bloqueado por isso. `GET /api/morph/roteiros/<canal>/<episodio>/skills` mostra o estado atual.
- O handoff pede duas entregas **separadas** no episódio: `roteiro/ROTEIRO-NARRADO.md` (só a fala, blocos `B0..Bn` e `CTAn`, sem instruções de imagem, tabelas ou timecodes) e `roteiro/ESTRUTURA-NARRATIVA.md` (documentação técnica audiovisual).
- Modelo e esforço do roteiro seguem o preset da etapa (doc 21: Opus em `roteiro` enquanto o padrão narrativo se estabelece).

## QA criativo do roteiro

`POST /api/morph/roteiros/<canal>/<episodio>/qa` avalia o `ROTEIRO-NARRADO.md` do episódio contra o DNA vigente e grava o resultado por hash do roteiro; `GET …/qa` devolve o último QA só se ele ainda vale para o roteiro de agora. É texto puro e determinístico (sem modelo, sem custo). O vocabulário de naturalidade reaproveita o guia Humanizer do motor.

| Critério | O que verifica |
| --- | --- |
| `naturalidade` | "não é X, é Y" e "não apenas X, mas Y"; pista antes do ponto; frase de efeito; sentença que parece profunda; travessão (3 ou mais bloqueia); a mesma frase de fecho em vários blocos (bloqueia); três frases seguidas com a mesma abertura; frases com mais de 35 palavras; ressalvas empilhadas; sujeito escondido; abertura que anuncia o vídeo; listas de três em excesso; repetição literal |
| `estrutura` | mínimo de blocos, ids únicos, abertura em B0 ou B1, CTA no fecho, bloco sem fala, bloco que concentra mais da metade da fala |
| `separacao` | instrução de imagem, tabela, timecode ou marcação técnica dentro do roteiro narrado |
| `coerencia_dna` | parâmetros do DNA: `termos_proibidos`, `ppm` (padrão 145), `duracao_minima_s`, `blocos_minimos`, `exigir_cta`, `maximo_palavras_bloco` (qualquer seção da etapa; vale o nome depois do ponto) |

O veredito é `reprovado` com qualquer bloqueio, `ressalvas` só com avisos e `aprovado` sem achados; a nota é 100 menos 25 por bloqueio e 5 por aviso. Cada achado traz regra, severidade, bloco, trecho e mensagem.

Limites declarados: (1) este QA é o criativo **de texto**; o QA técnico (FFprobe) e o audiovisual (naturalidade da voz, sincronia, sound design, qualidade da montagem) são de etapas posteriores. (2) As regras em texto do DNA (`tom`, `identidade_editorial`, `estruturas_narrativas`, `ganchos`, `retencao`) não são avaliáveis por regra fixa: vêm em `revisaoHumana`, para a pessoa conferir, e não são dadas como cumpridas. (3) Sem DNA vigente, `coerencia_dna` fica `nao_avaliado`. (4) O QA é um sinal para o portão do roteiro; ele não aprova nem bloqueia o portão, que continua sendo de uma pessoa autenticada.

## Roteiro no Document Reader

`GET /api/morph/roteiros/<canal>/<episodio>` devolve os metadados (caminho, hash, tamanho, data) e os endpoints de texto; `…/narrado` e `…/estrutura` entregam o markdown (`text/markdown`, `x-conteudo-sha256`). O caminho é sempre confinado à pasta do episódio no TARS-BRAIN (sem links nem `..`) e limitado a 1 MB.

No web, `LeitorRoteiroMorph` busca os metadados e abre o `LeitorMarkdown` existente com a nova propriedade opcional `fonte` (endpoint do texto e da estrutura). Os modos **Focus, Overview e Listen**, a navegação por blocos, as preferências, a avaliação por bloco e a posição salva (chave pelo hash do roteiro) são os mesmos do Review Center; o Review Center legado segue como está. O leitor reconhece o roteiro narrado pelo nome `ROTEIRO-NARRADO.md` e os blocos por `B0`, `B1`, `CTA1`; a estrutura narrativa aparece como guia por bloco.

## Testes

- `server/test/morph-roteiro.test.ts` (HTTP, Execution port e Motor falsos, sem chamada paga): o passo de roteiro leva skills e DNA referenciados no handoff, sem o conteúdo das skills e sem caminho pessoal; skill ausente é listada; mudar uma skill torna o passo desatualizado; o QA reprova o roteiro de fixture ruim com os achados de cada critério e aprova o bom; o último QA só vale para o mesmo hash; metas do DNA e fecho repetido no QA puro.
- `web/src/componentes/LeitorRoteiroMorph.test.tsx` (componente): o Document Reader abre o roteiro do MORPH pelos endpoints novos, mostra Normal, Focus, Overview e Listen, navega entre blocos e avisa quando não há roteiro.

## Pendências

- A tela do Production Studio que oferece "Abrir roteiro" e "Rodar QA" no portão do roteiro (hoje só o componente e a API existem; as telas de Home e Canais estão nos PRs #18 e #15 e `Revisao.tsx` não foi tocado).
- QA audiovisual (voz, sincronia, sound design, montagem) e protocolo de feedback com exemplos aprovados: etapas de mídia e Review Center (OCE-71).
- Skills que o Context Router cita mas ainda não existem no TARS-BRAIN montado (aparecem como ausentes até serem criadas).
