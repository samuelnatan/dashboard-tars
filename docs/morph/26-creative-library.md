# Creative Library: catálogo único de estilos e migração (OCE-63)

Módulo `server/src/morph/biblioteca/` e `shared/morph-biblioteca.ts`. Um catálogo só, com id estável, para os pacotes de
motion do Motor MORPH e para o legado de estilos, personagens, assets, música, efeitos e templates. A vitrine paga e o
OmniVoice ficam fora. Itens travados entram como indisponíveis e o MORPH nunca os destrava.

## Schema (`contract: "morph-biblioteca"`, `schema_version: 1`)

| Campo | Conteúdo |
| --- | --- |
| `id` | Estável, `<tipo>:<identificador>`, desacoplado do nome. Estilo de `ESTILOS.md` usa o destino do link (pasta do estilo), não o rótulo; renomear o rótulo não muda o id |
| `aliases` | Ids antigos que ainda resolvem (o id que o rótulo gerava); o estado aplicado vai para o id estável |
| `tipo` | `estilo`, `tipo_roteiro`, `personagem`, `asset`, `musica`, `efeito`, `template`, `componente` (motores e skills, para não perder linha) |
| `nome`, `familia` | Nome legível e família (prefixo do pacote, ex.: `code2mp4`; `tipo` da linha no legado) |
| `componentes` | Cenas e partes de edição (`cena:titulo`, `edicao:moldura`) ou o código do estilo |
| `engine` | Quem renderiza (`gsap`, `render`, `renderAt`, ...); vazio quando não se aplica |
| `parametros` | Técnica, edição (movimento, cor, legenda, ritmo) e cenas do pacote; colunas extras do legado |
| `compatibilidade` | `16:9` e `9:16`: `sim`, `nao` ou `desconhecida` |
| `versao`, `formato` | Versão do motor importado (ou a da linha no legado) e formato em disco (`pacote-motion`, `csv`, `markdown`) |
| `amostras` | Cenas de exemplo com os campos de exemplo do pacote; caminhos relativos, nunca absolutos |
| `proveniencia`, `licenca` | Origem, fonte (`motor-morph/motion_pacotes` ou `legado`) e caminho relativo; texto da licença e categoria (`permissiva`, `propria`, `desconhecida`) |
| `estado`, `motivoEstado`, `evidencia` | Ver abaixo |
| `disponibilidade`, `motivoIndisponibilidade` | `indisponivel` para o que é da versão paga ou está travado |
| `legado` | Linha original (arquivo, ordem, todas as colunas) para a ida e volta |

O JSON Schema está em `esquemaBiblioteca` e a validação em `validarEntrada` (`schema.ts`). O schema parte da catalogação
dos pacotes de motion (`pacote.json`) e acrescenta só proveniência, licença, formato e estado.

## Exclusões e ponteiros

OmniVoice e a vitrine da versão paga ficam fora de forma explícita (`escopo.ts`, `motivoDeExclusao`): o catalogador de pacotes e
o migrador descartam por id, nome, pasta ou conteúdo e registram o motivo em `excluidos`. A ida e volta compara tudo, menos o que
essa exclusão retirou de propósito. Ponteiros nunca saem da raiz da fonte: o schema recusa caminho absoluto e segmento `..`
(`proveniencia.caminho` e `amostras`), e o migrador troca um ponteiro assim pelo arquivo da própria fonte, mantendo o valor original em `legado`.

## Estados

| Estado | Significado |
| --- | --- |
| `importado` | Entrou no catálogo; sem conferência |
| `funcional` | Passou nas conferências estruturais (pacote, cenas e arquivos de edição existem, licença registrada). Evidência `estrutural`: **não** significa que houve render |
| `incompativel` | Não serve como está (ex.: pacote sem licença registrada) |
| `falhou` | Não foi possível ler, falta arquivo ou a fonte diz que o caminho não existe |

Um item `indisponivel` não pode ser `funcional`, nem pela API (409) nem por registro antigo. `POST .../estado` exige
`autor` e `detalhe` e grava em `morph_biblioteca_estado` por cima da entrada de origem; as fontes não são alteradas.

## Fontes

- **Pacotes de motion:** `engine/motor-morph/motion_pacotes/<id>/pacote.json` (18 pacotes). O conteúdo é lido como dado e
  nada é executado. A compatibilidade 16:9 e 9:16 é a declarada pelo validador do motor, que grava cada cena nos dois formatos.
- **Legado do TARS-BRAIN** (só com `MORPH_BIBLIOTECA_LEGADO=1` e `BRAIN_ROOT`, lido sem alterar), sob a pasta do estúdio
  (`03-recursos/FERRAMENTAS/STUDIO` na raiz do TARS-BRAIN): `estilos/ESTILOS.md`, `catalogo/componentes.csv`,
  `catalogo/capacidades.csv`, `recursos/catalogo.csv`, `roteiros/tipos.csv`, `personagens/personagens.csv` e
  `templates/templates.csv`. Arquivo ausente é registrado como ausente; nada é criado.

## Migrador

`migrarLegado(pasta)` lê as tabelas, e cada linha vira exatamente uma entrada (falha em vez de perder: célula a mais,
colunas repetidas ou entrada inválida interrompem). `exportarLegado(entradas)` reconstrói as tabelas originais, e o teste de ida e volta
compara célula por célula, inclusive aspas, vírgulas e barras escapadas. `gravarMigracao(pasta, saida)` grava o JSON do catálogo e
recusa gravar dentro da pasta do legado. A migração real no TARS-BRAIN é a OCE-76; aqui há o migrador e o teste com fixture.

Estados da fonte: `validado` vira `funcional`; `existente`, `incompleto` e `proposto` ficam `importado`; `caminho_existe=nao`
vira `falhou`. Texto de bloqueio, pago ou travado marca o item `indisponivel`.

## API

`GET /api/morph/biblioteca` (filtros `tipo`, `estado`, `familia`, `formato`, `disponibilidade`), `GET .../contagem`,
`GET .../<id>` (com `:` codificado) e `POST .../<id>/estado`.

## Testes

`server/test/morph-biblioteca.test.ts` (schema, estados aplicados, migração, ida e volta, migração para arquivo, contagem),
`morph-biblioteca-http.test.ts` (API) e `morph-biblioteca-real.test.ts` (leitura somente leitura do TARS-BRAIN real, só com
`MORPH_BRAIN_REAL`; pulado sem ela). Fixture em `server/test/fixtures/biblioteca-estudio/`, com nomes genéricos.

## Não validado

Nenhum pacote foi renderizado nesta issue: `funcional` é conferência estrutural. No TARS-BRAIN real, tipos de roteiro,
personagens e templates ainda não têm tabela própria no estúdio (`roteiros/`, `personagens/` e `templates/` não existem);
quando a OCE-76 criar essas fontes, o migrador já as lê. O híbrido do Jardim Vertical está no legado como estilo
(`colagem-papel`), e a conversão dos estilos do canal fica para a OCE-76.
