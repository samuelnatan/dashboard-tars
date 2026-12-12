# Voz e narração do Motor MORPH (OCE-59)

A voz do MORPH vem de três lugares, e só deles: **Fish Audio**, **Google Text-to-Speech** e
**locução importada** (a voz gravada do canal). O OmniVoice e qualquer clonagem local saíram
(decisão D-03). O código fica em `server/src/morph/voz/`.

## Regras que o código impõe

| Regra | Onde |
| --- | --- |
| Nenhuma chamada paga sem autorização de gasto registrada por quem decide; listar vozes é leitura e não gasta | `provedores.ts` (`GastoNaoAutorizado`), `canal.ts` (`AutorizacoesGasto`) |
| A voz oficial de um canal nunca é trocada sozinha: só `definirOficial` com nome de quem decidiu e motivo; falha do provedor não cai em outra voz | `canal.ts` (`VozDosCanais`) |
| Clonagem só com autorização registrada; nenhum provedor envia amostra de voz (Fish usa só `reference_id`) | `canal.ts` (`exigirClonagem`), `provedores.ts` |
| A chave nunca sai: a API mostra só se está configurada | `rotas.ts` |
| Os servidores HTTP não criam autorização de gasto nem trocam a voz oficial | `rotas.ts` |

## Provedores

| Provedor | Chave (variável de ambiente) | Lista vozes | Gera áudio |
| --- | --- | --- | --- |
| Fish Audio | `FISH_AUDIO_API_KEY` | `GET /model` (leitura) | `POST /v1/tts` com `reference_id`, só com autorização de gasto |
| Google Text-to-Speech | `GOOGLE_TTS_API_KEY` | `GET /v1/voices` (leitura) | `POST /v1/text:synthesize`, só com autorização de gasto |
| Locução importada | nenhuma | arquivos da pasta `MORPH_LOCUCOES` | o motor só decodifica e normaliza (sem custo) |

A voz oficial de cada canal vem de `02-projetos/CANAIS/<canal>/TARS_VOICE_CONFIG.json` na raiz do
TARS-BRAIN (somente leitura; `reference_id` da Fish) ou de um registro explícito no Dashboard.

## Rotas

| Rota | O que faz |
| --- | --- |
| `GET /api/morph/voz/provedores` | provedores, se estão configurados e se custam |
| `GET /api/morph/voz/vozes?provedor=fish\|google` | lista de vozes (leitura) |
| `POST /api/morph/voz/amostra` | amostra audível; `409 gasto_pendente` quando o provedor é pago e não há autorização |
| `GET /api/morph/voz/canais/<canal>` | voz oficial, ajustes vigentes e histórico de versões |
| `POST /api/morph/voz/canais/<canal>/ajustes` | grava uma versão nova de ajustes (velocidade, pausas, idioma) |
| `POST /api/morph/voz/locucao` | importa uma locução da pasta de entrada para um projeto |

## Blocos, tempos e legenda

- `blocos.ts`: o roteiro vira blocos de parágrafos; refazer um bloco (`regenerar`) não toca nos outros
  e cada geração fica numa versão própria no disco.
- `tempos.ts`: lê a saída do Whisper do motor (`{palavras: [{t, ini, fim}]}`), confere (sobreposição,
  tempo além do áudio, letra quebrada) e gera legenda SRT e VTT com os tempos da fala.
  Evidência real: uma locução de 8,3 s na GPU da SamPC. A escuta de janela de 28 s devolveu o último
  trecho em 11,9 s (além do áudio) e a conferência acusou; a escuta de janela de 6 s (a "nova escuta" do
  próprio motor) deu tempos coerentes, de 0,0 a 8,5 s, e virou legenda correta.

## O que ficou sem teste real (pendência)

Nenhuma chamada paga foi feita e este trabalho não tinha chave da Fish nem do Google: os contratos dos
dois provedores foram provados contra um sandbox local que imita o formato das respostas. Falta,
quando houver chave e autorização do Samuel: listar vozes de verdade (leitura, grátis) e uma amostra
curta de cada provedor (a Fish em `s2.1-pro-free`, com o prazo `fish_ate` do motor).
