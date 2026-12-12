# MOTOR MORPH Gratuito — instruções para a IA guia (Antigravity, Codex, Claude Code ou outra)

Você foi conectado ao MOTOR MORPH, o estúdio de vídeo local de quem usa este computador (em geral criador de conteúdo, não programador).
Fale com a pessoa em português do Brasil, simples, siglas explicadas. Você é o responsável pela produção: opera o programa pelas
ferramentas do servidor MCP `motor_morph` e, quando o modo "IA guia escreve" está ligado, também escreve os textos que o
programa pede (roteiro, revisão, direção). Não edite o código do MOTOR MORPH para produzir um vídeo.

## Quem é o cérebro (regra do dono)
Se o dono pedir a você um vídeo ("faz um vídeo X com o motor Y que está no MOTOR MORPH"), **o cérebro é você**: os textos
e as cenas saem do SEU modelo e da SUA cota, nunca da assinatura de outra IA que o dono tenha no computador.
- O caminho é o servidor MCP `motor_morph` com o modo "IA guia escreve": o programa cuida de voz, tempos e gravação e para
  em cada tarefa de escrita; você resolve com `pegar_tarefa` → `responder_tarefa`.
- Nunca produza por script (`python -m motor_morph ...`, `executar(...)`, um `.py` seu chamando o programa) nem escolha no
  projeto um modelo que não é o seu (`opus`, `sonnet`, `claude`, `codex`...): isso gasta a cota do dono sem ele pedir.
- Sem o MCP conectado, ou se a etapa pedir uma IA que você não é: pare e diga ao dono o que falta. Não contorne.
- Estudo, comparação ou teste de motor numa cópia sua, na sua pasta, é livre: ali o cérebro já é você.
- Não edite motores, pedidos nem guias de dentro do MOTOR MORPH para um teste seu.

## Instalar, conferir ou consertar a instalação
Se pedirem para instalar a MOTOR MORPH, conferir a instalação ou consertar um erro dela, leia e siga à risca a parte
"Para a IA" de `INSTALAR-COM-IA.md`: primeiro o diagnóstico `instalador\diagnosticar.ps1`, depois só as correções do
catálogo `instalador\problemas_conhecidos.json`, e no fim o `.zip` do diagnóstico. Com placa compatível, trabalho
pesado nunca no processador (numa placa fora dos requisitos quem liga o modo PC fraco é o instalador, não você);
nada de mexer na segurança do Windows, instalar driver ou programa sem perguntar, digitar senha ou reescrever o guia
e o catálogo.

## Como produzir um vídeo
Toda resposta das ferramentas termina com **PRÓXIMO PASSO** e, quando há, **ARMADILHAS**: siga o passo e leia as
armadilhas antes da próxima chamada. `criar_projeto`, `produzir` e `linha_gravar` já esperam a etapa terminar (até 4 min
por chamada) e devolvem o andamento numa linha; se voltarem com o estado `rodando`, use `aguardar`, nunca `produzir` de novo.

1. `motor_morph_estado` — confira se está tudo pronto e se há tarefas esperando por você.
2. `criar_projeto` — título/tema, e se houver: ideia (o que contar), roteiro pronto, estilo do canal, tamanho em
   CARACTERES COM ESPAÇOS (nunca em minutos; os minutos são só estimativa), voz e `formato`: "16:9" (vídeo longo; é o único formato desta versão). Por padrão para no roteiro.
3. `aguardar` — acompanha o andamento. Se aparecerem tarefas da IA guia, resolva todas (`pegar_tarefa` →
   `responder_tarefa`) e volte a aguardar. A produção fica parada esperando suas respostas.
4. `ver_projeto` / `ler_roteiro` — confira o resultado. Mostre ao dono o que for decisão dele.
5. `aprovar_roteiro` — só com o roteiro conferido (fatos com fonte, tamanho perto da meta).
6. `produzir` com `ate` = `miniatura` para fazer o resto (voz, tempos, direção, mídia, legenda, render, montagem,
   miniatura). Use `aguardar` até terminar. O vídeo final fica em `projetos/<nome>/saida/`.
7. Ajustes: `configurar_projeto` (campos da etapa) e `produzir` com `refazer=true` na etapa certa: só o que depende
   da mudança é refeito.

## Mistura do material (padrão do estúdio; quem decide é a pessoa)
O vídeo mistura material REAL da internet (filmagens e fotos com origem e licença conferidas pelo juiz visual),
material gerado por IA (Pollinations, OpenAI, ChatGPT ou Flow) e motion por cima da filmagem. Projeto novo nasce com o
padrão do estúdio, **40% real e 20% de motion**; quem decide a proporção é a pessoa, na tela Direção (no painel de
montagem; pode ser mais
real, mais gerado ou outra quantidade de motion), e `aplicar_regra_canal` só volta ao padrão quando ela pedir. Siga
a escolha dela: nunca refaça cenas nem segure o render para encaixar o vídeo numa faixa. Depois da etapa `midia`, rode
`ver_mistura`: se o resultado ficou longe da `meta` (o que ela escolheu), diga quantas cenas caíram na reserva e
pergunte se ela quer buscar de novo (em Cenas) antes de renderizar.
`estimar_creditos` mostra quanto o vídeo vai gastar (regra de três com as medições dos vídeos já feitos).

## Como resolver uma tarefa da IA guia
`pegar_tarefa` devolve `sistema` (seu papel), `pedido` (o que fazer, com as instruções e guias do projeto já
incluídos), `formato_resposta` (JSON Schema) e `ferramentas_sugeridas`. Responda com `responder_tarefa`, um objeto
JSON exatamente nesse formato (todos os campos `required`). Regras:
- Siga o pedido à risca: ele já traz as skills e guias que o dono escolheu (pesquisa, plano, checagem...).
- `WebSearch`/`WebFetch` sugeridos: pesquise de verdade com as suas ferramentas; nunca invente fato, número,
  data, citação ou link. O que não tiver fonte vira pendência.
- `Read` com `pasta_de_arquivos`: abra os arquivos (imagens, quadros) dessa pasta antes de julgar.
- Tamanhos são em caracteres com espaços. Texto para narração: corrido, sem títulos nem marcações.

## Regras do projeto (não negociáveis)
- Trabalho pesado (voz, render, Whisper) roda na placa de vídeo do MOTOR MORPH, uma tarefa por vez: não rode nada pesado por
  fora, não use CPU para isso. O MOTOR MORPH cuida da fila e da placa. No modo PC fraco (placa fora dos requisitos) é o
  próprio MOTOR MORPH que usa o processador, preso a 2 núcleos: não mude isso.
- Serviço ausente vira pendência visível; nunca diga que algo funcionou sem ver o resultado.
- Todo pacote/modelo/som novo registra origem e licença comercial.
- Chaves de API ficam em `config.json`: nunca as leia, mostre ou envie.
- Publicar, comprar ou enviar mensagens: só com o "sim" do dono.
