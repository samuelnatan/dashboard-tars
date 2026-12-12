# 24 — Channel Intelligence (OCE-74)

Leitura de métricas do YouTube com proveniência, calendário editorial e produtos. Especificação: OCE-43 (histórias 108–112). Código: `server/src/morph/inteligencia*.ts`, tipos em `shared/morph-inteligencia.ts`.

## Princípios

- **Somente leitura.** Nenhuma rota escreve no YouTube; as rotas são só `GET` (outro método devolve 405) e a fronteira `ClienteYouTube` não tem método de escrita.
- **Sem conta nova, sem autorização nova, sem scraping.** Usa o OAuth oficial que o Dashboard já tem (`server/src/youtube.ts`, refresh token cifrado no SQLite) e só para a conta já vinculada ao canal (doc 17). O token de acesso nunca sai do servidor e não vai para logs nem para o navegador.
- **Todo número carrega rótulo.** Cada métrica é `{ valor, proveniencia, fonte, lidoEm, motivo?, emCache? }`.

| Rótulo | Quando | Campos |
| --- | --- | --- |
| `real` | Valor lido da API oficial | `fonte`, `lidoEm`; `emCache: true` se veio do cache |
| `estimativa` | Valor derivado ou que a própria API chama de estimado (visualizações por dia, receita estimada) | `fonte`, `lidoEm`, `motivo` |
| `indisponivel` | Sem fonte autorizada, sem cota, campo oculto ou falha | `valor: null`, `fonte`, `motivo` |

## Rotas

Base `/api/morph/inteligencia`.

| Rota | O que devolve |
| --- | --- |
| `GET /orcamento` | Cota do dia: limite, usadas, restantes, janela do cache |
| `GET /plataformas` | YouTube `real`; Instagram e TikTok `indisponivel` com os limites oficiais |
| `GET /canais/:id/youtube` | Inscritos, visualizações e vídeos publicados do canal vinculado |
| `GET /canais/:id/videos?max=` | Vídeos recentes com visualizações, curtidas, comentários e visualizações por dia (`estimativa`) |
| `GET /canais/:id/analytics?dias=` | Tempo assistido, duração média, inscritos ganhos, retenção, monetização, receita |
| `GET /canais/:id/calendario` | Episódios do TARS-BRAIN (`episodio.json`) e backlog editorial versionado |
| `GET /canais/:id/produtos` | Produtos vinculados do cadastro; vendas `indisponivel` |
| `GET /canais/:id/concorrentes[?consultar=1]` | Concorrentes cadastrados; só IDs `UC…`, sob pedido |

`?atualizar=1` ignora a janela do cache (ainda respeita o orçamento).

## Cota e cache

- Cache em SQLite (`morph_yt_cache`), janela `MORPH_YT_CACHE_MS` (padrão 15 min). Segunda leitura dentro da janela não chama a API.
- Orçamento em SQLite (`morph_yt_cota`, dia UTC), `MORPH_YT_ORCAMENTO` unidades por dia (padrão 500; a cota padrão do projeto Google é 10 000 e é compartilhada). Custos: canal 1, vídeos 2 (`playlistItems` + `videos`), analytics 1. A reserva é atômica antes da chamada.
- Cota esgotada: devolve o último valor em cache, ainda `real` mas com `emCache` e a data da leitura; sem cache, `indisponivel`.
- Leituras da mesma chave são serializadas, então requisições simultâneas não gastam cota em dobro.
- Busca de concorrente por nome não é feita (100 unidades por busca); só `channels.list` por ID `UC…`.

## O que não está disponível, e por quê

- **Analytics (tempo assistido, retenção, receita, monetização):** o OAuth atual pede `youtube.readonly`, `youtube.upload` e `youtube.force-ssl`, não `yt-analytics.readonly`. Sem o escopo na autorização, o cliente devolve `sem_escopo` e tudo vira `indisponivel`. Esta entrega não pede escopo novo; liberar isso é decisão do dono da conta (nova autorização) e fica como pendência.
- **Instagram e TikTok:** só por API oficial (Graph API, TikTok API for Developers), que exigem app aprovado e conta autorizada. Não há integração, então `indisponivel`, sem nenhuma chamada.
- **Vendas e produtos externos:** sem integração de vendas autorizada, `indisponivel`. O MORPH não estima vendas.
- **Monetização:** o estado não é exposto pela API de leitura do Analytics.

## Calendário

Vem do que já existe: `episodios/*/episodio.json` do canal no TARS-BRAIN (lidos pela Brain port, sem escrever) e `docs/morph/backlog-editorial.json`. Nada é gerado nem agendado por aqui.

## Testes

- `server/test/morph-inteligencia.test.ts`: HTTP com cliente falso (`MORPH_INTELIGENCIA=fake`). Cobre rótulo em toda métrica, cache, cota esgotada, Analytics sem escopo, plataformas, produtos, calendário e somente leitura.
- Leitura real opcional: só roda com `MORPH_YT_REAL_CONTA` (id de uma conta já autorizada) e `PAINEL_DADOS_REAL` (pasta de dados do Dashboard); fica pulada no CI.

## Pendências

- Decidir se o dono quer autorizar `yt-analytics.readonly` (e o monetário) para liberar as métricas de Analytics.
- Instagram, TikTok e vendas dependem de integração oficial aprovada.
- Interface web dos painéis ainda não existe; esta entrega é a API.
