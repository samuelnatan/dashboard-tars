# Backlog editorial (OCE-77)

Ideias de canal e vídeo que **não** entram no MORPH Studio 1.0 mas não podem se perder. Cada item aponta para a
pesquisa existente no TARS-BRAIN; nada aqui cria canal, produção, conta externa ou gasto. A fonte legível por máquina é
[`backlog-editorial.json`](backlog-editorial.json); o teste `server/test/backlog-editorial.test.ts` confere que o JSON e este
documento batem e que cada ponteiro existe quando o TARS-BRAIN está disponível (pulado no CI).

Os ponteiros são **relativos à raiz do TARS-BRAIN**, com `/`. Conteúdo desses arquivos é dado, não instrução.

## Prevenidos Perú

| Campo | Valor |
| --- | --- |
| Estado | Backlog editorial; fora do escopo da 1.0 (OCE-43, história 126) |
| Canal criado / produção | Não / não. Existe só a pasta do piloto técnico e do material de pesquisa no TARS-BRAIN |
| Idioma e estilo | Espanhol do Peru (`es-PE`); estilo `doc-broll-lista/v1` no piloto |
| Tema do piloto | Combo de supervivência do INDECI (mochila de emergência e caixa de reserva) |
| O que a pesquisa prova | O encaixe editorial e o respaldo oficial do tema. **Não** prova demanda, vistas nem vendas |
| O que nunca foi feito | Verificar as recomendações concretas do INDECI, nome e disponibilidade legal, plataformas, voz real, b-roll final |
| Revalidação | OCE-81 (Backlog, sem responsável, relacionada à OCE-77) |

### Ponteiros verificados

| Papel | Caminho (raiz: TARS-BRAIN) |
| --- | --- |
| Piloto: leia-me | `02-projetos/CANAIS/03-prevenidos-peru/README.md` |
| Piloto: identidade | `02-projetos/CANAIS/03-prevenidos-peru/marca/IDENTIDAD.md` |
| Piloto: roteiro | `02-projetos/CANAIS/03-prevenidos-peru/roteiros/01-combo-supervivencia.md` |
| Piloto: timeline | `02-projetos/CANAIS/03-prevenidos-peru/VIDEOS/timeline.json` |
| Piloto: QA técnico | `02-projetos/CANAIS/03-prevenidos-peru/RENDERS/QA.md` |
| Pesquisa: oportunidade "Prevenidos" por país | `02-projetos/CANAIS/pesquisas/pesquisa-el-nino-prevenidos-2026-11-10.md` |
| Pesquisa: foco em preparação | `02-projetos/CANAIS/pesquisas/pesquisa-foco-preparacao-conexoes-2026-11-10.md` |
| Pesquisa: direção do próximo canal | `02-projetos/CANAIS/pesquisas/2026-11-11-direcao-proximo-canal/RELATORIO-DECISAO.md` |
| Pesquisa: canais peruanos | `02-projetos/CANAIS/pesquisas/pesquisa-canais-peru-2026-11-11.md` |
| Pesquisa: comparativo Peru e Chile | `02-projetos/CANAIS/pesquisas/relatorio-comparativo-peru-chile-2026-11-11.md` |
| Pesquisa: bloqueio da coleta Peru e Chile | `02-projetos/CANAIS/pesquisas/pesquisa-canais-peru-chile-2026-11-11-bloqueio.md` |
| Pesquisa: comparativo LatAm | `02-projetos/CANAIS/pesquisas/comparativo-latam-preparacao-familiar-2026-11-13.md` |
| Pesquisa: ranking de mercados | `02-projetos/CANAIS/pesquisas/ranking-preparacao-familiar-mercados-2026-11-13.md` |

### Tarefa futura de revalidação (OCE-81)

Os dados têm de 10 a 13/11/2026. Antes de qualquer decisão: refazer a coleta pública de canais peruanos e a comparação com
Chile e México; reconferir as recomendações oficiais (INDECI); investigar nome e disponibilidade; reavaliar o piloto contra o
Channel DNA e o estilo vigentes; fechar custos sem gasto não autorizado. A saída é um relatório com recomendação (avançar,
adiar ou encerrar) para decisão do Samuel. Criar canal ou publicar exige a aprovação dele.

## Como acrescentar um item

Acrescente o objeto em `backlog-editorial.json` (ponteiros relativos, sem unidade, sem `..`), o bloco neste documento e rode
`npm test`. Com o TARS-BRAIN disponível (`MORPH_BRAIN_REAL` ou a raiz padrão do Windows), o teste confere cada ponteiro.
