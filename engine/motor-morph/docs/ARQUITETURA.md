# Arquitetura do MOTOR MORPH gratuito

## 1. O que é este documento e para quem

O MOTOR MORPH gratuito é um estúdio que roda no seu computador e transforma uma ideia (ou um texto pronto) em vídeo longo, no formato 16:9 (o vídeo deitado, de YouTube). A versão gratuita tem **transparência total**: este documento mostra como ela é por dentro, para que qualquer pessoa possa estudar, copiar a ideia e montar o próprio estúdio, mesmo sem querer usar o MOTOR MORPH.

Também serve para provar uma coisa: **o MOTOR MORPH gratuito é outro código, não é a versão completa com algumas telas escondidas**. As funções da versão Pro não existem neste repositório. A seção 5 mostra as 4 travas que garantem isso, e a seção 7 ensina a conferir sozinho.

Para ver o mapa animado (ele ainda não mostra a Cidade Motor MORPH), abra [motor_morph/web/arquitetura/index.html](../motor_morph/web/arquitetura/index.html) no navegador (duplo clique funciona) ou, com o estúdio aberto, o endereço `http://127.0.0.1:4330/arquitetura`.

Siglas usadas:
- **GPU**: a placa de vídeo (AMD ou NVIDIA). É ela que compõe e codifica o vídeo. Duas partes ficam no processador: a captura dos quadros das páginas de motion, feita por um navegador sem janela, e o desenho do mapa da Cidade Motor MORPH (2 núcleos, até cerca de 1 minuto).
- **AMF** e **NVENC**: os codificadores de vídeo que vivem dentro da placa (AMF na AMD, NVENC na NVIDIA).
- **API**: a porta pela qual a tela conversa com o servidor.
- **HTML**: a linguagem das páginas da internet. Os estilos de movimento (motion) são páginas desenhadas por um navegador sem janela.
- **IA**: inteligência artificial.

## 2. Mapa dos módulos

Cada caixa é um bloco de código. As setas mostram quem chama quem. À direita fica o que **só existe na versão Pro**.

```mermaid
flowchart LR
  subgraph GRATIS["Versão gratuita (este repositório)"]
    direction TB
    INTERFACE["Interface (telas)"]
    SERVIDOR["Servidor local 127.0.0.1:4330"]
    TERMINAL["Comando de terminal"]
    PROJETO["Projeto e etapas"]
    ROTEIRO["Roteiro e IA"]
    VOZ["Voz (OmniVoice local)"]
    TEMPOS["Tempos"]
    DIRECAO["Direção e motion"]
    MOTOR["Motor HTML"]
    MIDIA["Mídia"]
    LEGENDA["Legenda"]
    RENDER["Render na placa de vídeo"]
    MONTAGEM["Montagem"]
    ENTREGA["Miniatura e entrega"]
    ORACULO["Oráculo (notas)"]
    EXTENSAO["Extensão do navegador"]
    GAVETAS["Gavetas: Video longo e Vozes"]
    CIDADE["Cidade Motor MORPH (só lê a produção)"]
    INTERFACE --> SERVIDOR
    SERVIDOR --> CIDADE
    CIDADE -.-> PROJETO
    TERMINAL --> PROJETO
    SERVIDOR --> PROJETO
    SERVIDOR --> GAVETAS
    SERVIDOR --- ORACULO
    EXTENSAO --> SERVIDOR
    PROJETO --> ROTEIRO --> VOZ --> TEMPOS --> DIRECAO --> MIDIA --> LEGENDA --> RENDER --> MONTAGEM --> ENTREGA
    DIRECAO --> MOTOR --> RENDER
  end
  subgraph PRO["Só na versão Pro (não está neste repositório)"]
    direction TB
    P1["Shorts 9:16"]
    P2["Cortes"]
    P3["Mímico"]
    P4["Personagens"]
    P5["Blocos 3D"]
    P6["Documentário 3D"]
    P7["Outros motores de vídeo inteiro"]
    P8["Conta por assinatura"]
  end
  GRATIS ==>|"4 travas: ver seção 5"| PRO
```

**A fronteira tem 4 travas** (detalhes na seção 5): 1) os arquivos pagos não são copiados; 2) o núcleo só chama função paga pelo nome, em `motor_morph/nucleo/opcionais.py`; 3) as gavetas são descobertas pelas pastas, e aqui só existem duas; 4) `motor_morph/nucleo/projeto.py` recusa Short 9:16 e cortes.

## 3. Do roteiro ao vídeo

O projeto vive numa pasta (`projetos/<data-nome>/`). Cada etapa lê o que a anterior gravou e grava o seu arquivo. A ordem real é: roteiro, voz, tempos, direção, cenas_claude, mídia, legenda, render_cenas, montagem, miniatura. A etapa `cenas_claude` existia só para os Shorts e **nesta versão não faz nada**: ela passa direto.

```mermaid
flowchart LR
  IDEIA["Ideia ou texto"] --> E1["1. roteiro"]
  E1 -->|"grava roteiro.json"| E2["2. voz"]
  E2 -->|"grava audio/narracao.wav"| E3["3. tempos"]
  E3 -->|"grava tempos/tempos.json"| E4["4. direcao"]
  E4 -->|"grava direcao/cenas.json"| E5["5. cenas_claude (não faz nada)"]
  E5 --> E6["6. midia"]
  E6 -->|"grava midia/midia.json"| E7["7. legenda"]
  E7 -->|"grava legenda/legenda.srt"| E8["8. render_cenas"]
  E8 -->|"grava render/render.json"| E9["9. montagem"]
  E9 -->|"grava saida/video_final.mp4"| E10["10. miniatura"]
  E10 -->|"grava miniatura/"| FIM["Vídeo pronto"]
```

Cada etapa guarda uma "impressão digital" (hash) da sua entrada em `projeto.json`. Se a entrada não mudou, a etapa é pulada ao retomar, e por isso dá para parar e continuar depois.

## 4. Blocos, arquivos e o que entra e sai

| Bloco | Arquivo ou pasta | Por que existe | O que entra | O que sai |
|---|---|---|---|---|
| Interface | `interface/src/` (código) e `motor_morph/web/nova/` (versão compilada) | Telas para conduzir o vídeo sem terminal | Cliques e textos da pessoa | Pedidos ao servidor |
| Servidor local | `motor_morph/nucleo/servidor/web.py` | Entrega as telas e a API; dispara a produção como processo à parte | Pedidos da interface | JSON, arquivos e a execução do projeto |
| Projeto e etapas | `motor_morph/nucleo/projeto.py` | Guarda o projeto em disco e roda cada etapa de forma retomável | Ideia, formato e escolhas | `projetos/<data-nome>/` com `projeto.json` |
| Comando de terminal | `motor_morph/__main__.py` | O mesmo caminho da tela, para quem prefere linha de comando | Comando `python -m motor_morph ...` | A produção rodando na ordem |
| Roteiro e IA | `motor_morph/nucleo/producao/roteiro.py`, `motor_morph/nucleo/llm.py`, `motor_morph/nucleo/cerebro.py`, `guias/roteiro/` | Escreve ou ajusta o roteiro com IA, usando guias de escrita | Ideia ou texto | `roteiro.json` |
| Voz | `motor_morph/nucleo/voz/narracao.py`, `omnivoice_motor/` | Narra o roteiro com o motor OmniVoice local (10 vozes prontas em pacote separado; clonar a sua voz e importar áudio) | `roteiro.json` | `audio/narracao.wav` |
| Tempos | `motor_morph/nucleo/voz/tempos.py`, `gpu/whisper_gpu.py` | Mede quando cada palavra foi dita | Narração e roteiro | `tempos/tempos.json` |
| Direção e motion | `motor_morph/nucleo/producao/direcao.py`, `motor_morph/nucleo/motion/`, `motion_pacotes/` | Divide em cenas e escolhe câmera, ritmo e estilo de movimento | Tempos e roteiro | `direcao/cenas.json` |
| Motor HTML | `motor_html/`, `motor_morph/nucleo/motion/motor_html.py` | Desenha as cenas de motion num navegador sem janela | Cenas e estilo escolhido | `render/html/` (um vídeo por cena) |
| Mídia | `motor_morph/nucleo/midia/etapa.py` | Procura ou gera a imagem ou o vídeo de cada cena e confere | `direcao/cenas.json` | `midia/midia.json` |
| Legenda | `motor_morph/nucleo/producao/legenda.py` | Cria a legenda a partir dos tempos reais | `tempos/tempos.json` | `legenda/legenda.srt` |
| Render na placa | `gpu/render_gpu.py`, `motor_morph/nucleo/producao/render.py` | Compõe cada cena na placa de vídeo e codifica nela mesma (AMF na AMD, NVENC na NVIDIA) | Cenas, mídia, legenda | `render/render.json` |
| Montagem | `motor_morph/nucleo/producao/montagem.py` | Junta cenas, narração, música e legenda | Render e narração | `saida/video_final.mp4` |
| Miniatura e entrega | `motor_morph/nucleo/producao/miniatura.py`, `motor_morph/nucleo/producao/entrega_canal.py` | Cria as capas e prepara a entrega | Roteiro e vídeo final | `miniatura/` e relatório de conferência |
| Oráculo | `oraculo/`, `ABRIR_ORACULO.bat` | Gestão do canal: canais, conteúdos, agenda, notas e logins, guardados no computador | O que a pessoa cadastra | Dados do canal para consulta |
| Cidade Motor MORPH | `motor_morph/nucleo/reinado/`, `motor_morph/nucleo/servidor/rotas_cidade.py`, `interface/src/telas/cidade/` | Mostra a produção como uma cidade: cada canal é uma rua, cada etapa uma casa | O estado dos vídeos e os canais do Oráculo | O mapa desenhado e as ruas em `reinado_dados/` |
| Extensão do navegador | `extensao/` | Gera imagem no site (Flow), na conta da própria pessoa, e devolve à produção | Pedidos de imagem da produção | Imagens nas cenas |
| Instalador | `INSTALAR_MOTOR_MORPH.bat`, `instalador/` | Prepara o computador: Python, ambientes e modelos, e diagnostica problemas | Um computador limpo | Estúdio pronto para abrir |
| Gaveta Video longo | `motor_morph/estudios/longo/` | Rotas das telas de cenas, direção, linha do tempo e aprovação do vídeo longo | Pedidos das telas | Chamadas às etapas |
| Gaveta Vozes | `motor_morph/estudios/voz/` | Rotas da tela de vozes: escolher, gerar, clonar, importar | Pedidos da tela de vozes | Voz gravada no projeto |

## 5. A fronteira entre o gratuito e a versão Pro

Fora deste repositório estão: Shorts, Cortes, Mímico, Personagens, Blocos 3D, Documentário 3D, outros motores de vídeo inteiro e a conta por assinatura. O que impede alguém de "ligar" essas funções aqui:

| Trava | Onde está | O que acontece se alguém tentar ligar |
|---|---|---|
| 1. Arquivo que não é copiado | Procedimento que monta a versão gratuita a partir da completa (fica fora deste repositório) | Não há o que ligar: o código pago nunca chega a esta pasta. Editar configuração não cria arquivo que não existe |
| 2. O núcleo chama função paga só pelo nome | `motor_morph/nucleo/opcionais.py` | O pedido volta como "não existe" e o vídeo longo segue normalmente. Quando a função é exigida, aparece o aviso "Esta função não faz parte desta versão" |
| 3. Gavetas descobertas pela pasta | `motor_morph/nucleo/gavetas.py` e `motor_morph/estudios/` | O servidor só carrega gaveta cuja pasta existe. Aqui existem só `longo` e `voz`, então as rotas das outras gavetas respondem "não encontrado" |
| 4. Recusa dentro do projeto | `motor_morph/nucleo/projeto.py` | Short 9:16 e cortes são recusados ao criar, ao configurar e ao rodar, com a mensagem "Esta versão faz só vídeo longo 16:9". Nada depende de arquivo editável |

O arquivo `beta_cortes.json` e a interface montada são só a **camada de aparência**: escondem botões. Apagar a lista de itens escondidos mostra os botões, mas sem código por trás eles não fazem nada. Por isso a prova não está na tela, está nas 4 travas acima.

## 6. Ordem de animação sugerida para narrar em vídeo

É a mesma ordem dos 15 passos de [motor_morph/web/arquitetura/index.html](../motor_morph/web/arquitetura/index.html) (teclas: seta para a direita avança, seta para a esquerda volta, H esconde os controles).

1. **A ideia.** Aparece só a ideia da pessoa. "Tudo começa com uma ideia ou um texto seu."
2. **Interface.** Entra a caixa de telas, ligada à ideia. "Você conduz tudo por telas, sem precisar de terminal."
3. **Servidor local.** A interface se liga ao servidor. "Por trás, um servidor pequeno que roda só no seu computador, na porta 4330."
4. **Projeto e etapas.** O servidor se liga ao projeto. "Cada vídeo é uma pasta, com etapas que podem parar e continuar."
5. **Roteiro.** O projeto se liga ao roteiro. "Primeiro nasce o roteiro, escrito com ajuda de IA e de guias."
6. **Voz.** O roteiro se liga à voz. "A voz é gerada aqui mesmo: dez vozes prontas, ou você clona a sua."
7. **Tempos.** A voz se liga aos tempos. "Medimos quando cada palavra foi dita, para tudo ficar no ritmo."
8. **Direção e motion.** Os tempos se ligam à direção. "A direção divide em cenas e escolhe câmera e estilo de movimento."
9. **Mídia.** A direção se liga à mídia. "Cada cena ganha sua imagem ou vídeo."
10. **Legenda.** A mídia se liga à legenda. "A legenda nasce dos tempos reais."
11. **Render e motor HTML.** Entram o motor HTML e o render, ligados à direção e à legenda. "Os movimentos são desenhados num navegador sem janela; a placa de vídeo compõe e codifica."
12. **Montagem e vídeo final.** O render se liga à montagem. "Tudo é juntado num único arquivo, o vídeo final."
13. **Miniatura e entrega.** A montagem se liga à entrega. "As capas e a entrega fecham o trabalho."
14. **O muro.** Aparecem o muro tracejado, as 4 travas e as funções só da versão Pro, apagadas. "Do outro lado ficam as funções Pro. Elas não estão aqui, e 4 travas garantem isso."
15. **Como conferir.** Aparece o comando da auditoria. "Não acredite em mim: rode o comando e veja com os seus olhos."

## 7. Como conferir você mesmo

Os passos de conferência estão em [docs/SEPARACAO.md](SEPARACAO.md). Para rodar a auditoria, na pasta do repositório:

```
python ferramentas/auditar_separacao.py
```

Ela confere a separação entre o gratuito e o Pro e mostra o resultado na tela.
