# Centro de conexões, descoberta de modelos e presets (OCE-55)

Módulo `server/src/morph/conexoes*` (descoberta, serviço, rotas). SQLite próprio: `morph_conexoes_teste`, `morph_presets`, `morph_presets_historico` e `morph_execucao_modelos`. Usa a Execution port da main (doc 13) e deixa um ponto de extensão para o Standalone Mode (OCE-54): `Conexoes.registrar(provedor)`.

## Status e descoberta

`GET /api/morph/conexoes` devolve, por provedor: estado (`nao_testado`, `disponivel`, `sem_login`, `indisponivel`), data do último teste, login, versão, aviso e quantidade de modelos. `POST /api/morph/conexoes/testes` (opcionalmente `{provedor}`) roda a descoberta e grava o resultado. `GET .../provedores/<id>/modelos` lista o que foi descoberto. Nenhuma chave, token ou credencial passa pela API: só booleanos e textos de status.

A descoberta só lê o que o CLI expõe sem login e sem cobrança. Nenhum modelo nem nível de esforço é constante do MORPH.

| Provedor | O que é lido | Resultado |
| --- | --- | --- |
| Claude Code | `--version`, `--help`, `auth status` | Níveis de esforço da ajuda; só os aliases citados na ajuda (o CLI não lista modelos sem API) |
| Codex | `--version`, `login status`, `debug models` | Catálogo real de modelos, com níveis de esforço por modelo e visibilidade |
| Antigravity | `--help`, `models` | Lista real de modelos; níveis de esforço da ajuda |

Conferido em 2026-12-12 nesta máquina: Claude Code expôs 5 níveis de esforço e os aliases da ajuda (`fable`, `opus`, `sonnet`); Codex expôs 5 modelos (2 visíveis) com níveis de esforço por modelo; Antigravity expôs 4 variantes de modelo e 6 níveis. O alias `haiku` não aparece na ajuda do Claude Code, então o preset que o usa fica `verificado: false` até haver uma fonte que o liste. Modelos de API paga (por exemplo, lista por chave) não são consultados.

## Presets

Escopos e precedência, do menos ao mais específico: `global` (por etapa ou `*`) < `canal` (o canal inteiro) < `etapa` (uma etapa de um canal). O preset vencedor vale inteiro; campos não são misturados. Sem nenhum preset gravado, valem os padrões abaixo (origem `padrao`). `GET .../efetivo?canal=&etapa=` mostra o resultado, o nível que venceu e se modelo e esforço constam da última descoberta (`verificado`, com o motivo quando não).

Padrões (aliases de CLI, não uma lista de modelos): sem Fable; Sonnet por padrão; Haiku para seleção de mídia; Opus só em `roteiro`, enquanto o padrão narrativo é estabelecido. Etapas conhecidas: pesquisa, roteiro, storyboard, direção visual, motion, seleção de mídia, análise visual, QA e engenharia.

`POST .../presets` grava (`autor` obrigatório; histórico em `morph_presets_historico`) e recusa: Fable (422 `MODELO_PROIBIDO`), Opus sem `justificativa` (`OPUS_SEM_JUSTIFICATIVA`), modelo ou esforço que a última descoberta não contém, ou provedor não testado (`MODELO_NAO_DESCOBERTO`). `POST .../presets/remover` remove um preset.

Alternativo: um preset pode ter um alternativo, que só vale com autorização explícita registrada por preset: `autorizadoPor` (quem autoriza) e `confirmado: true`. Nenhum padrão traz alternativo autorizado, e nada é autorizado em nome de alguém.

## Modelo e esforço efetivos por execução

`POST /api/morph/execucao/execucoes` com `canal` resolve o preset da etapa, acrescenta o modelo e o esforço ao handoff (campo `limites`), cria a execução e grava a tentativa 1 (`motivo: preset`, nível, provedor, modelo, esforço, `verificado`) em `morph_execucao_modelos`; repetir o pedido não duplica. Sem `canal`, a rota se comporta como antes. `POST .../conexoes/execucoes` grava o efetivo de uma execução avulsa e `GET .../execucoes/<id>` lista as tentativas. Mudar um preset depois não reescreve o que foi efetivo naquela execução.

## Limite de uso

`POST .../execucoes/<id>/limite` registra que o modelo bateu o limite. Se o preset tem alternativo autorizado, a troca é **encaminhada de verdade** à execução: a Execution port ganhou `retomar` (opcional), que no Orca manda ao agente central um handoff na mesma execução e no mesmo Item com o modelo e o esforço alternativos, o anterior e o motivo. Só depois de a porta aceitar é gravada a tentativa 2 (`motivo: limite_de_uso`, `deModelo`, detalhe) e o alternativo passa a ser o efetivo. Sem execução em andamento para retomar (por exemplo, execução avulsa) ou com a porta sem `retomar`, nada é trocado: 409 `SEM_CAMINHO_DE_RETOMADA` e o bloqueio fica registrado (`limite_sem_retomada`). Se a porta falha (Orca indisponível), a resposta é de erro e nada é registrado como trocado. Sem alternativo autorizado, ou se o alternativo também bateu o limite, a resposta é 409 `SEM_ALTERNATIVO_AUTORIZADO` e o bloqueio fica registrado (`limite_sem_alternativo`). O alternativo usado é o congelado no registro da execução. Nada presume crédito de API ilimitado: os provedores são CLIs por assinatura.

## Testes

`server/test/morph-conexoes.test.ts`: parsers da descoberta com saídas simuladas (e a garantia de que nenhum comando de login, execução ou geração é chamado); API HTTP com provedores simulados cobrindo status, validações, precedência global < canal < etapa, alternativo autorizado, modelo efetivo gravado pela rota de execução, repetição sem duplicar e o teste de limite de uso (a execução recebe o alternativo pela porta, segundo limite bloqueado, preset sem alternativo não troca, execução avulsa bloqueada e porta indisponível sem troca registrada). `server/test/morph-conexoes-real.test.ts`: descoberta real somente leitura, pulada quando o CLI não está instalado (como no CI). Nenhuma chamada paga nos testes.

## Pendências

- Interface completa de conexões e presets: shell do Studio (OCE-51). Esta entrega é só servidor.
- Standalone Mode (OCE-54): registrar os provedores dele com `Conexoes.registrar` e chamar `registrarLimiteDeUso` quando o CLI reportar o limite; hoje quem reporta o limite é o chamador da API.
- Orca Mode: o modelo (inicial e o da retomada) vai no handoff como texto; fazer o worker aplicá-lo depende de validação real (M05).
- Modelos completos do Claude: só há aliases sem chave de API; nomes completos exigem uma fonte autorizada.
- Provedores de voz (Fish, Google) ficam no centro de voz (doc 15); integrá-los ao status daqui é pendência.
