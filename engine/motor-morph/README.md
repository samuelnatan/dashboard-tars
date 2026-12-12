> [!IMPORTANT]
> **Leia tudo para não perder nada.**

<div align="center">

<img src="motor_morph/web/icone.png" alt="MOTOR MORPH" width="96">

# MOTOR MORPH Gratuito

**Você não precisa mais pagar R$ 500+/mês por um estúdio travado em 1 ou 2 vídeos por dia.**<br>
Agora você produz quantos vídeos quiser direto no seu PC — limitado apenas pela potência do seu computador e pela sua conta de IA.

<a href="#o-que-o-computador-precisa"><img src="https://img.shields.io/badge/Windows-10%20e%2011-0078D4?style=for-the-badge" alt="Windows 10 e 11"></a>
<a href="#privacidade"><img src="https://img.shields.io/badge/100%25-Local-7C3AED?style=for-the-badge" alt="100% local"></a>
<a href="#licença"><img src="https://img.shields.io/badge/Open%20Source-uso%20gratuito-16A34A?style=for-the-badge" alt="Open source, uso gratuito"></a>
<br>
<a href="https://discord.gg/EaK8H367v3"><img src="https://img.shields.io/badge/Entrar%20na%20Comunidade%20MOTOR_MORPH-5865F2?style=for-the-badge&logo=discord&logoColor=white" alt="Entrar na Comunidade MOTOR MORPH no Discord"></a>

<img src="docs/readme/hero-estudio.png" alt="A tela inicial do MOTOR MORPH: você descreve o vídeo e ele pesquisa, escreve, narra e monta" width="100%">

</div>

Estúdio local que transforma uma ideia em vídeo longo (16:9) pronto: pesquisa, roteiro, narração, direção, motion e montagem. O programa roda no seu computador; o texto (roteiro e direção) é escrito pela IA da sua conta.

Criado por **criador original** ([github.com/criador original](https://origem.invalid/)). Versão: MOTOR MORPH Gratuito 2026-12-11 · versão 1.0.2. Repositório: [github.com/criador original/MOTOR_MORPH-Studio](https://origem.invalid/).

**Quer instalar já?** Vá para [Como instalar e abrir, em 3 passos](#como-instalar-e-abrir-em-3-passos). Mas leia a página antes: tem muita coisa aqui dentro que você não espera de um programa gratuito.

## Você não precisa mais pagar por um estúdio local

<div align="center">

### Tudo o que um estúdio pago caro entrega, de graça, entregue para você.

</div>

O estúdio local de vídeo virou gratuito. O que você pagava todo mês para ter, agora você baixa, instala e usa. E não é uma versão capada: o que vem aqui de graça já é maior do que o que se vende por aí.

As fotos abaixo são do programa rodando.

## Por que este projeto existe

A ideia é tornar acessível o estúdio de vídeo local e parar com preços altos demais. O MOTOR MORPH Gratuito é a porta de entrada para criadores de conteúdo dark no YouTube (canais sem rosto): o vídeo é feito no seu computador, sem precisar pagar mensalidade cara.

E também porque o youtuber [Dark Sem Filtro](https://www.youtube.com/@darksemfiltro) me fez a seguinte proposta: se ele me ajudasse no início, eu disponibilizaria o estúdio de graça. Sim, aceitei, e estou aqui cumprindo uma promessa. Eu só não esperava que o escopo disso fosse ficar tão grande...

## A matemática te engana

Quando você compra um estúdio pago, você não paga só o estúdio. Em letras pequenas vem o resto: "suas APIs são pagas à parte, fora a IA".

Faça a conta por baixo, com 1 vídeo por dia:

1. **O estúdio:** R$ 100 por mês. É o preço que aparece.
2. **As APIs:** de US$ 1 a US$ 5 por vídeo. Parece pouco. Em 30 dias são US$ 30 a US$ 150, algo como R$ 150 a R$ 750.
3. **A IA:** a assinatura do Claude ou do GPT, cerca de R$ 120 cada.

<img src="docs/readme/conta-do-mes.svg" alt="A conta de 1 vídeo por dia em 1 mês. Estúdio pago: R$ 100 de mensalidade, R$ 150 a 750 de APIs e R$ 120 a 240 de conta de IA, total de R$ 370 a 1.090. MOTOR MORPH Gratuito: estúdio R$ 0, APIs opcionais R$ 0 e conta de IA de R$ 0 a 120." width="100%">

Um exemplo: R$ 100 do estúdio, R$ 300 de API, R$ 120 do Claude e R$ 120 do GPT. São **R$ 640 por mês**, mais de 6 vezes o preço que estava no anúncio.

No MOTOR MORPH a conta é outra. O estúdio custa R$ 0. A voz e a legenda rodam na sua placa de vídeo. As APIs são opcionais. E ele já traz a ligação com modelo local (Ollama ou LM Studio), para o texto também ser escrito no seu PC, sem pagar nada. Quer um resultado melhor? Aí você usa o ChatGPT, o Antigravity ou o Claude, que é a melhor opção.

## Por que o seu plano tem limite de vídeos por dia?

Plano de 2 vídeos por dia. Plano de 5. Plano "ilimitado". Você já viu essa tabela de preços.

Eu via e achava que fazia sentido: se o plano maior custa mais, é porque ele é mais pesado, tem função nova, dá mais trabalho para quem vende. Você também achava?

Aí eu fui construir o MOTOR MORPH e perguntei ao Claude como se programa uma trava dessas. A resposta foi esta:

```python
LIMITE_POR_DIA = 4
if feitos_hoje >= LIMITE_POR_DIA: return print("BLOQUEADO. Limite do seu plano atingido. Faça upgrade.")
```

Duas linhas. Leia de novo, sem pressa.

Agora pense comigo. Quando você baixa um estúdio e ele roda no seu computador, o programa já está inteiro aí dentro. Quem faz o vídeo é a sua placa de vídeo, a sua energia e a sua conta de IA, que você paga à parte. O programa que faz 4 vídeos é o mesmo que faz 40.

Então o que mudou do quarto vídeo para o quinto? Nada ficou mais pesado. Nada custou mais para quem vendeu. Mudou um número.

Se você duvida, instale o MOTOR MORPH e peça para a sua IA rodar esse script aqui embaixo, para ver o que acontece e o que ele faz.

<details>
<summary><b>Quer ver com os seus olhos? Um exemplo curto para rodar no seu PC</b></summary>

```python
feitos_hoje = 0

def exportar_video(n):
    global feitos_hoje
    LIMITE_POR_DIA = 4  # a trava
    if feitos_hoje >= LIMITE_POR_DIA: return print(f"Vídeo {n}: BLOQUEADO. Limite do seu plano atingido. Faça upgrade.")  # a trava
    feitos_hoje += 1  # aqui o programa faria o vídeo: nada nele depende do limite
    print(f"Vídeo {n}: pronto.")

for n in range(1, 8):
    exportar_video(n)
```

Salve como `trava.py` e rode `python trava.py`. Os vídeos 1 a 4 saem, e do 5º em diante vem o bloqueio.

Agora troque o `4` por `400`, ou apague as duas linhas marcadas, e rode de novo. Os 7 saem. O "plano maior" era isso.

Às vezes a conta fica num servidor de quem vende, para você não conseguir apagar a linha. Continua sendo a mesma conta: quantos vídeos você fez hoje, comparado com um número.

</details>

**E para que serve a trava, então?**

1. **Para vender o plano de cima.** O mesmo programa, com o número trocado, por mais dinheiro.
2. **Para você produzir menos.** Quem produz menos acha menos defeito, menos problema e menos incômodo. E quem se incomoda menos tem menos vontade de pedir reembolso ou de procurar uma cópia pirata. A trava tira a responsabilidade de cima do programa.

Isto é a minha leitura como consumidor, e não um ataque a ninguém. Eu não tenho como garantir que todo estúdio funciona assim. Um limite faz sentido quando quem vende paga a conta de cada uso: crédito de voz na nuvem, de geração de imagem, de IA. Mas aí o limite é do crédito, e não de quantos vídeos o seu computador faz.

No MOTOR MORPH essa trava não existe e nunca vai existir. Eu não considero isso boa prática com quem compra. E você não precisa acreditar em mim: o código está aberto neste repositório, é só procurar.

Se você já pagou mais caro por um número maior, agora você sabe o que comprou.

## Quanto custa fazer um estúdio desses?

Eu já vi esta explicação em mais de um vídeo no YouTube: "eu gastei R$ 30 mil, R$ 50 mil para fazer este programa, por isso ele custa R$ 400 por mês".

Parece justo. Quem gastou quer o dinheiro de volta, e isso é normal em qualquer negócio.

Então faça a conta por alto, sem imposto nem taxa, com o valor maior:

```
R$ 50.000 ÷ R$ 400 = 125
```

São 125 mensalidades. Com 125 clientes, o programa está pago no primeiro mês. Com 25 clientes, em cinco meses.

E no mês seguinte? O gasto de fazer aconteceu uma vez. A mensalidade vem todo mês. Depois que o programa se pagou, o que continua é o custo de manter. É esse que a mensalidade paga, e não os R$ 50 mil.

Agora a minha parte. Eu fiz o MOTOR MORPH com o Claude, e gastei cerca de R$ 1.000 de IA para chegar até aqui, fora o meu tempo. Esse número você não tem como conferir. O que foi feito com ele, tem: o código está aberto neste repositório.

A conta vale para mim também:

```
R$ 1.000 ÷ R$ 80 = 12,5
```

Com 13 assinantes do Pro, a minha conta de IA está paga. Por isso eu não digo que o Pro custa R$ 80 porque o MOTOR MORPH custou caro para fazer. Não custou. O Pro paga o que se repete todo mês: manter a ferramenta, atualizar e fazer estilo novo.

Eu não sei quanto cada um gastou para fazer, nem quanto gasta para manter. Manter um programa dá trabalho de verdade em qualquer lugar. Mas a pergunta certa para qualquer mensalidade, a minha também, é esta: o que ela paga hoje?

Agora multiplique a sua mensalidade pelos meses que você já pagou.

## Tá bom, tem um estúdio gratuito. E o que ele faz?

### 1. Vídeo longo 16:9, da ideia ao arquivo final

Você descreve o vídeo do seu jeito. O MOTOR MORPH pesquisa, escreve o roteiro, narra, escolhe as imagens e as filmagens, põe motion, legenda e trilha, faz a miniatura e entrega o arquivo pronto.

- **100% automático:** o vídeo sai inteiro, sem parar.
- **Passo a passo:** ele para no roteiro, em cada bloco e antes da montagem, para você conferir.
- **Sem trava artificial de vídeos por dia.** O limite é o seu computador e a sua conta de IA.
- **Estimativa antes de produzir:** ele mostra quanto de crédito e de IA o vídeo vai gastar.

#### A prova: um tema aleatório, pedido ao Google

Pedi ao Google: "me dê um tema aleatório para um vídeo de 2 minutos e 25 segundos". Esta foi a sugestão dele:

<div align="center">
<img src="docs/readme/sugestao-do-google.png" alt="A sugestão do Google: A história secreta por trás dos objetos mais comuns da sua casa, com o roteiro sugerido de 2 minutos e 25 segundos" width="70%">
</div>

E este é o vídeo que o MOTOR MORPH Gratuito fez com ela, usando só a versão gratuita, com 5 estilos e a voz sorteados. É o vídeo de teste, do jeito que saiu: sem auditar, sem verificar e sem modificar nada depois de pronto.

https://github.com/user-attachments/assets/75af9cd2-a7db-4c2e-b329-e418591d6627

### 2. Roteiro com o seu jeito

<img src="docs/readme/tela-roteiro.png" alt="A tela Roteiro e voz: o roteiro em blocos, aprovado, e a voz escolhida ao lado" width="100%">

- **Roteiros de referência:** você cola até 3 roteiros (ou manda o link de um vídeo e a fala vira texto) e ele lê o jeito deles.
- **Já tenho o texto:** cola o seu roteiro pronto e segue.
- **Motor MORPH Nerd:** liga ou desliga planejar a história, pesquisar fatos e revisar.
- **Instruções para o roteirista:** o que incluir, evitar ou enfatizar.
- **Skills do roteiro:** você cria as suas, importa um `.md` ou parte de uma pronta.
- **Editar à mão**, comparar as alterações, desfazer e aprovar.
- **Tamanho em caracteres**, com o tempo estimado.

**E o que mais?**

### 3. A produção em blocos: errou num pedaço, mexe só nele

<img src="docs/readme/tela-producao.png" alt="A tela Produção: as etapas do vídeo, os blocos e a revisão automática" width="100%">

O vídeo é feito em blocos. Se alguma coisa saiu errada, você não refaz o vídeo inteiro: altera o bloco, na hora que quiser.

- **Ver, aprovar ou reprovar cada bloco.**
- **Refazer um trecho** ou **corrigir um bloco** que a revisão apontou.
- **Trocar uma cena** pela sua e retomar só as trocadas.
- **Storyboard:** aprovar as cenas, adicionar um plano, dividir uma cena em duas.
- **Prévia de 10 segundos** antes de gravar tudo.
- **Pausar e continuar** a produção.
- **Revisão automática:** coerência com a fala, origem dos materiais, legendas e tempos, equilíbrio do áudio.

**Tem isso também:**

### 4. Linha do tempo: um editor de vídeo dentro do estúdio

<img src="docs/readme/tela-linha-do-tempo.png" alt="A linha do tempo: trilhas de motion, mídias, voz, efeitos, música e legenda, com a conversa com a Motor MORPH ao lado" width="100%">

O vídeo pronto abre numa linha do tempo de verdade, com trilhas de motion, mídias, voz, efeitos, música e legenda.

- **Ferramentas:** selecionar e mover, lâmina (cortar) e ímã.
- **Trocar a mídia da cena** (dos bancos ou um arquivo seu) ou **regerar a cena** (a IA escolhe outra).
- **Regerar só a voz de um bloco**, sem mexer no resto.
- **Motion da peça:** trocar, sortear ou tirar.
- **Tirar vícios de fala** e **encurtar pausas**.
- **Propriedades do clipe:** volume, velocidade, entrada e saída suave.
- **Versões:** salvar, restaurar e desfazer.

**Caramba, tem isso:**

### 5. O chat integrado: o vídeo nos seus termos, ou só a parte que você quer mudar

<img src="docs/readme/tela-conversa.png" alt="A conversa com a Motor MORPH sobre o vídeo: ela lê o roteiro, as cenas e o estado da produção" width="100%">

O problema de estúdio local, em geral, é este: você dá o tema e o roteiro, ele cria, e acabou. Se você viu alguma coisa de que não gostou, não tem como melhorar.

No MOTOR MORPH, mesmo que o vídeo montado sozinho não tenha ficado suficiente, você resolve conversando. É só clicar no ícone do MOTOR MORPH, o **P** no canto da tela: ele abre o chat integrado.

- **Ele conecta na sua IA:** Claude, GPT, Antigravity ou um modelo local.
- **Ele lê o vídeo antes de responder:** o roteiro, as cenas e o estado da produção.
- **Ele segue os guias internos do MOTOR MORPH:** você pede do seu jeito e a resposta continua no padrão do estúdio.
- **Ele mostra o caminho:** diz o que falta, sugere o próximo passo e abre a tela certa ou produz até a etapa que você pedir. Nada roda sem o seu clique.
- **Quer mudar só uma parte?** Um bloco, uma cena, a voz ou um trecho do roteiro: ele leva você direto ao ponto, e o resto do vídeo fica como está.

### 6. Um sistema que se adapta a você

"Eu quero esse estilo." "Eu quero aquilo." O que você comenta vira regra: aparece o aviso **"Aprendi e já vale"** e o próximo vídeo já sai do seu jeito. Se ele aprendeu errado, você desfaz a regra. Quanto mais você usa, mais ele é seu.

**E tem mais:**

### 7. 19 estilos: 18 de motion e 1 de vídeo 100% animado

<img src="docs/readme/estilos-motion.png" alt="A biblioteca de motion (18 estilos gratuitos), aqui na família Editorial e textura" width="100%">

18 estilos prontos, em três famílias (documentário e investigação, dados e explicação, editorial e textura). O MOTOR MORPH recomenda 3 estilos para o seu vídeo, ou você escolhe na biblioteca. A lista completa está em [Estilos de motion](#estilos-de-motion).

O 19º é o **História de palito**, em **Vídeo 100% animado**: o vídeo longo inteiro desenhado por código, com bonecos de palito. A IA escreve as cenas e o MOTOR MORPH grava o vídeo na sua placa de vídeo. Precisa do Claude Code, que é a IA que consegue gravar os arquivos das cenas. Nesta primeira versão ele sai sem legenda e sem miniatura. O vídeo de teste dele é o número 13 da lista dos motores, mais abaixo.

### 8. 10 vozes prontas, clonagem e voz por descrição

<img src="docs/readme/vozes.png" alt="A biblioteca de vozes, com as 10 vozes prontas" width="100%">

O motor de voz (OmniVoice) roda dentro do MOTOR MORPH, na sua placa de vídeo.

- **10 vozes em português** já na biblioteca.
- **Clonar uma voz** a partir de uma amostra de 10 a 30 segundos.
- **Criar uma voz por descrição.**
- **Enviar a sua narração** pronta.
- **Voz de fora, se você quiser:** Fish Audio, ElevenLabs ou Google Text-to-Speech, com a sua chave.
- **Estúdio de narração:** texto de até 50.000 caracteres, pausas, velocidade, e refazer só os blocos ruins.

### 9. Trilha, efeitos sonoros e mixagem

Música de fundo que abaixa quando a voz fala, efeitos no instante da ação e uma prévia da mixagem antes de aplicar. A trilha vem de um acervo livre, baixada a cada vídeo com o crédito do autor, e você também adiciona os seus sons.

### 10. Conexões: você liga o que quiser, ou nada

APIs externas (serviços de fora) são opcionais. Dá para conectar, com a sua conta:

- **Bancos de mídia:** Wikimedia Commons, Pexels e Pixabay.
- **Geração de imagens** pelo navegador, com a extensão que vem no repositório.
- **IAs por chave:** OpenAI e OpenRouter para o texto; OpenAI e Gemini para as imagens.
- **Programas de IA no seu PC:** Claude Code, Codex e outros.

### 11. IA de texto: você escolhe qual IA faz cada função

Uma IA para escrever, outra para dirigir, outra para olhar as imagens. Você escolhe a principal e a reserva de cada função, ou deixa tudo numa só.

**Tem mais isso ainda:**

### 12. Cidade Motor_MORPH

<img src="docs/readme/cidade-motor_morph.webp" alt="A Cidade Motor MORPH: cada canal é uma rua e cada etapa do vídeo é uma casa" width="100%">

Está ficando popular montar a sua própria cidade de IA. Você não precisa montar: aqui ela já vem pronta. Cada canal vira uma rua e cada etapa do vídeo uma casa, com o estado real da produção. Clicar numa casa abre a ficha dela, com o atalho para o vídeo que está ali.

### 13. Oráculo: os seus canais, no seu computador

<img src="docs/readme/oraculo.png" alt="O Oráculo, com a carteira de canais, os próximos conteúdos e as notas" width="100%">

Carteira de canais, conteúdos, agenda em mês ou lista, briefing de cada canal, notas e logins. Tudo guardado só no seu computador.

### 14. Entrega completa

Exportar o vídeo em H.264, a legenda `.srt`, os créditos, a narração e a miniatura. Dá para gerar o mesmo vídeo em inglês e em espanhol.

### 15. Instalação e ajuste guiados pela sua própria IA

O repositório traz o [`INSTALAR-COM-IA.md`](INSTALAR-COM-IA.md): você abre o seu assistente de IA na pasta do MOTOR MORPH e cola o pedido pronto. A IA mede o computador, avisa se ele não dá conta, instala, ajusta os números do programa para ele e confere o resultado.

### 16. Código aberto, sem caixa-preta

Você lê, estuda e modifica à vontade. O pipeline inteiro está aberto e documentado:

> Você não precisa fazer engenharia reversa no MOTOR MORPH para estudar como ele funciona ou desenvolver o seu próprio estúdio: aqui está o pipeline completo da versão gratuita, aberto e documentado.

<img src="docs/readme/pipeline-geral.png" alt="O pipeline do vídeo longo: preparar, cada bloco e fechar e entregar" width="100%">

Clique na imagem para ver em tamanho cheio. **Versão interativa:** baixe o repositório e abra [`docs/pipeline-geral.html`](docs/pipeline-geral.html) no navegador. Clicar numa caixa mostra a explicação daquela etapa; dá para procurar, traçar o caminho entre duas etapas e exportar o desenho. O desenho mostra o código como ele é, inclusive as etapas que existem e não agem neste caminho.

O mesmo caminho, resumido:

```mermaid
flowchart TD
  A["Você descreve o vídeo"] --> B["Roteiro: pesquisa, plano e escrita"]
  B --> C{"Aprovar o roteiro<br/>(só no passo a passo)"}
  C --> D["Dividir em blocos"]
  subgraph BLOCO ["Cada bloco (repete)"]
    E["Voz do bloco · OmniVoice, na placa"] --> F["Tempos da fala · Whisper, na placa"]
    F --> G["Direção das cenas · IA"]
    G --> H["Mídia: buscar, julgar, escolher"]
    H --> I["Legenda"]
    I --> J["Render das cenas · placa"]
    J --> K["Montagem do bloco"]
    K --> L["Revisor visual · IA"]
  end
  D --> E
  L --> M["Juntar os blocos"]
  M --> N["Montagem final: trilha, efeitos, créditos"]
  N --> O["Miniatura (capa)"]
  O -->|"vídeo de canal"| P["Entrega do canal:<br/>descrição, links, pasta"]
  P --> Q["Conferência do fim: medidas, sem IA"]
  O -->|"sem canal"| Q
```

O mapa dos módulos (e a fronteira com a versão Pro) está em [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md). Com o programa aberto, a versão animada fica em http://127.0.0.1:4330/arquitetura (também em Ajustes > Sobre).

<div align="center">

## Tudo isso acima custa R$ 0.

<a href="https://discord.gg/EaK8H367v3"><img src="https://img.shields.io/badge/Entrar%20na%20Comunidade%20MOTOR_MORPH-5865F2?style=for-the-badge&logo=discord&logoColor=white" alt="Entrar na Comunidade MOTOR MORPH no Discord"></a>

</div>

O código gratuito fica aberto aqui no GitHub e recebe as atualizações por aqui, em média uma vez por mês. **Suporte, dúvidas de instalação e de ajuste no seu PC, modificações, atualizações da comunidade e novidades da versão Pro acontecem exclusivamente na Comunidade MOTOR MORPH, no Discord.**

## E ainda tem mais? Tem: o MOTOR MORPH Pro

<img src="docs/readme/comparativo-pro.svg" alt="Comparativo entre outros estúdios locais pagos, o MOTOR MORPH Gratuito e o MOTOR MORPH Pro. O Gratuito já tem vídeo longo sem trava de vídeos por dia, APIs externas se você quiser, alterar um bloco na hora, conversa com a IA, sistema que se adapta a você, Cidade Motor MORPH, código aberto, 19 estilos e 10 vozes. O Pro soma 110 estilos, mais de 500 vozes, Shorts com 19 motores, Cortes, Mímico, atualizações constantes e a comunidade Pro." width="100%">

O Pro tem tudo do Gratuito e soma o que vem abaixo.

### 1. Mímico: copia o estilo de um vídeo

Para mim, esta é a função mais poderosa do MOTOR MORPH hoje. Você mostra um vídeo (link, arquivo ou caminho no seu PC) e o Mímico estuda e copia o estilo dele: o motion, a animação, o texto, o ritmo da edição e o jeito do roteiro. Tudo.

https://github.com/user-attachments/assets/7e02303c-6f71-4a61-8639-118059207139

À esquerda, o vídeo original; no meio, a Pandorinha mímica; à direita, o vídeo que o MOTOR MORPH fez copiando o estilo.

**O que ele mede no vídeo:**

- **O ritmo (pacing):** de quanto em quanto tempo vem um corte, quantos cortes por minuto e que transição liga uma cena à outra.
- **O motion:** como o texto entra e sai da tela, quadro a quadro, e o movimento da câmera em cada cena (zoom, panorâmica, giro, tremor).
- **O texto na tela:** quando aparece, quanto tempo fica, quantas palavras e em que posição.
- **A cor:** a paleta, o contraste, a saturação, a vinheta e o grão.
- **O roteiro:** ele ouve até 10 minutos da narração e escreve um guia do jeito de escrever daquele canal. Como abre, como avança, onde vira, como fecha, o tamanho das frases, como cita dados e o ritmo da fala.

Ele copia o jeito, e não o conteúdo. Logos, imagens, personagens e fontes do vídeo original não entram, e o guia de escrita não repete as frases de ninguém.

- **Você escolhe o que imitar:** o vídeo, a escrita ou os dois.
- **Vê o teste pronto** (no vídeo em pé) e manda gerar de novo com um ajuste.
- **Aprovou?** O estilo vai para a sua Biblioteca de Motion e fica disponível em todo vídeo. Ele fica salvo no seu computador, na pasta do MOTOR MORPH. É seu, e vira um padrão da sua biblioteca.
- **Copiar do canal, 1:1:** dentro de um vídeo novo, o Mímico copia as quatro partes de uma vez (Roteiro, Motion, Ritmo e Texto na tela), ou só as que você marcar. O que ficar sem marca segue o padrão do MOTOR MORPH.

O estudo usa a sua placa de vídeo e leva de 10 minutos a 1 hora ou mais, conforme o vídeo. Do vídeo deitado ele mede os 3 primeiros minutos, que é onde o estilo aparece. Do vídeo em pé ele mede até 3 minutos e ainda gera um vídeo de teste, para você comparar com o original.

### 2. Estúdio de Shorts: vídeos 9:16 feitos do zero

<img src="docs/readme/vitrine-pro.png" alt="A tela dos Shorts na versão gratuita: uma apresentação da versão Pro, sem o código dela" width="100%">

Um estúdio só para Shorts, com biblioteca própria, separada dos vídeos longos.

**As formas de Short:**

1. Notícia
2. Curiosidade
3. Personagem que explica
4. História em blocos 3D
5. Corte de um vídeo seu, com edição por cima

### 3. Os 19 motores de animação, em vídeo

Cada vídeo abaixo é um teste feito num motor do MOTOR MORPH. São 19 motores e 20 vídeos (o Megaprojetos 3D tem dois). O Blocos já roda no Pro e o História de palito já vem no Gratuito, em Vídeo 100% animado; os outros entram nas atualizações.

<table>
<tr>
<td width="25%" align="center" valign="top">

**1. Anatomia 3D**

https://github.com/user-attachments/assets/69f5f55e-28a0-48e5-9ce4-7408a5a6af8f

</td>
<td width="25%" align="center" valign="top">

**2. Bonecos 3D**

https://github.com/user-attachments/assets/310a81b2-1e6b-4275-9e6d-d66d04009760

</td>
<td width="25%" align="center" valign="top">

**3. Infográfico vetorial**

https://github.com/user-attachments/assets/8edb0f3e-798a-4644-a0fb-7aba7af609d7

</td>
<td width="25%" align="center" valign="top">

**4. Apresentador + mundo real**

https://github.com/user-attachments/assets/7816710b-066c-45ee-a5fe-3bdc219722ec

</td>
</tr>
<tr>
<td width="25%" align="center" valign="top">

**5. Bico de pena 2D**

https://github.com/user-attachments/assets/848c30f8-766b-4068-b889-5f464e721974

</td>
<td width="25%" align="center" valign="top">

**6. Cartoon 2D mudo**

https://github.com/user-attachments/assets/d5566d00-85ec-4dbd-94e4-73bfbb002a4a

</td>
<td width="25%" align="center" valign="top">

**7. História chibi**

https://github.com/user-attachments/assets/56ad2908-994a-465c-9eec-61675d33d794

</td>
<td width="25%" align="center" valign="top">

**8. Documentário 3D**

https://github.com/user-attachments/assets/4c5578ba-1819-4d34-8c8d-8f5e0b7409de

</td>
</tr>
<tr>
<td width="25%" align="center" valign="top">

**9. Reconstrução 3D**

https://github.com/user-attachments/assets/607364ec-0a37-45be-9e46-3ee24000046d

</td>
<td width="25%" align="center" valign="top">

**10a. Megaprojetos 3D (túnel)**

https://github.com/user-attachments/assets/c38e34b4-32be-44f9-a47a-e7a4e070e9ba

</td>
<td width="25%" align="center" valign="top">

**10b. Megaprojetos 3D (peça densa)**

https://github.com/user-attachments/assets/179001f5-0e20-4b89-8a65-46895883d82e

</td>
<td width="25%" align="center" valign="top">

**11. Pixel art 3D**

https://github.com/user-attachments/assets/b89c1288-7ffc-4391-a0bb-d62a54009ac4

</td>
</tr>
<tr>
<td width="25%" align="center" valign="top">

**12. Documentário técnico**

https://github.com/user-attachments/assets/20aa55c5-c234-409e-89f8-dde3ec8c3476

</td>
<td width="25%" align="center" valign="top">

**13. História de palito** (já vem no Gratuito)

https://github.com/user-attachments/assets/42e1330b-06a9-4082-a991-975fff5e7591

</td>
<td width="25%" align="center" valign="top">

**14. Boneco palito**

https://github.com/user-attachments/assets/2c4f78de-e5d8-48a0-94f0-bb25c24f2956

</td>
<td width="25%" align="center" valign="top">

**15. Explicativo flat**

https://github.com/user-attachments/assets/0db196ae-d725-4fc7-a642-0c1ccf97cc69

</td>
</tr>
<tr>
<td width="25%" align="center" valign="top">

**16. Colagem de jornal**

https://github.com/user-attachments/assets/ffe8b976-acb3-42ef-913d-599a107c66ed

</td>
<td width="25%" align="center" valign="top">

**17. Blocos**

https://github.com/user-attachments/assets/1d208fb7-368a-43ce-89a8-5358f8f2fb56

</td>
<td width="25%" align="center" valign="top">

**18. Mundo de cubos**

https://github.com/user-attachments/assets/f22a8c7b-28e5-4ee4-99b1-519287c5b05b

</td>
<td width="25%" align="center" valign="top">

**19. Animais educacionais 3D**

https://github.com/user-attachments/assets/5eba911d-c677-4ea6-a2e5-414b1e86fef5

</td>
</tr>
</table>

### 4. Cortes: um vídeo seu vira vários Shorts

Você manda o vídeo (link ou arquivo), diz o objetivo, quantos cortes quer e a duração de cada um. O MOTOR MORPH marca os pontos interessantes e monta cada corte com edição por cima: a pessoa recortada, imagens do assunto, motion, legenda e tarjas. Ele mede a edição por cima de cada corte. Veja um corte feito no MOTOR MORPH:

https://github.com/user-attachments/assets/bbd25736-de4f-48ee-934e-56928966badc

### 5. Personagens

Uma personagem desenhada explica o assunto olhando para a câmera, com uma expressão por cena. Você importa a sua personagem e escolhe a proporção.

<img src="motor_morph/web/vitrine/mascote-poses.jpg" alt="Poses da personagem que explica" width="60%">

### 6. Blocos 3D

História em 3D com elenco de bonecos de blocos, cenários e câmera viva. Faz o vídeo inteiro.

<img src="motor_morph/web/vitrine/blocos-1.jpg" alt="Cena do Motor de Blocos 3D com bonecos de blocos" width="49%"> <img src="motor_morph/web/vitrine/blocos-2.jpg" alt="Outra cena do Motor de Blocos 3D" width="49%">

### 7. Documentário 3D

Fotos e documentos viram papel rasgado num cenário 3D iluminado. Fica com cara de investigação. Este ainda não está ligado: entra nas atualizações do Pro.

### 8. 110 estilos para vídeo longo

O Gratuito vem com 19. O Pro abre a biblioteca inteira: **110 estilos** para produzir vídeo longo.

### 9. Mais de 500 vozes

O Gratuito vem com 10. O Pro abre **mais de 500 vozes**, incluindo as Premium.

### 10. O que está chegando no Pro

- **Rotinas do canal:** você diz os dias e os horários, e o MOTOR MORPH cria, narra e agenda os vídeos sozinho.
- **Turbo:** a Motor MORPH planeja, constrói e confere o vídeo inteiro sozinha e só chama você quando precisa.
- **Criar estilo:** você traz um estilo novo de animação.
- **Análise do canal:** números e ideias do seu canal dentro do MOTOR MORPH.
- **Motores dos Shorts no vídeo longo:** alguns motores dos Shorts serão levados para o vídeo longo, para produzir o vídeo inteiro neles. O primeiro, o História de palito, já vem no Gratuito.

### 11. Desenvolvimento constante e comunidade

- **Atualizações constantes:** o programa melhora sem você gastar a cota da sua IA com isso.
- **Estilos novos sempre.**
- **Comunidade MOTOR MORPH**, com acesso pela Whop.

Os créditos das demonstrações estão no [`LICENCAS.md`](LICENCAS.md).

## A dúvida que sobra: no que você quer gastar?

O estúdio você não precisa mais pagar. Ele é seu. Só sobra uma escolha:

| | O que você gasta | O que acontece |
|---|---|---|
| **Pagar por produto** | mensalidade recorrente de um estúdio | você paga todo mês por algo que agora é gratuito |
| **Cuidar do programa sozinho** | a cota da sua IA | você conserta, otimiza e cria função nova por conta própria |
| **Pagar por conveniência** | a assinatura do MOTOR MORPH Pro | eu cuido do trabalho chato e a sua IA fica inteira para produzir |

> **Se você gasta 50% da cota da sua IA para otimizar o programa, são 50% a menos de vídeos e 50% a menos de chance de monetizar o seu canal.**

## Tá, e quanto custa o MOTOR MORPH Pro?

Mímico, Estúdio de Shorts, 19 motores de animação, Cortes, Personagens, Blocos 3D, 110 estilos, mais de 500 vozes, atualizações constantes e a comunidade. Quanto você pagaria por tudo isso?

<img src="docs/readme/preco-pro.svg" alt="Quanto custa o MOTOR MORPH Pro? Não é R$ 1.000, nem R$ 500, nem R$ 400, nem R$ 300, nem R$ 100 por mês. É R$ 80 por mês. Você se preocupa em fazer vídeos. Eu me preocupo em manter a ferramenta afiada." width="100%">

> "Eu não quero te extorquir, vendendo algo inflado, inacessível e com a promessa de ser incrível.
>
> Acessibilidade é um problema geral para o público. É ela que geralmente impede as pessoas de começarem os próprios projetos e as próprias tentativas. E a pirataria, como diz Gabe Newell, o fundador da Steam, 'é quase sempre um problema de serviço': de serviço mal feito e mal entregue.
>
> Então eu optei por entregar muito mais do que o comum, sem te cobrar R$ 100, R$ 300, R$ 400, R$ 500 ou mil reais por mês.
>
> A Comunidade MOTOR MORPH, com todas as funções pagas, atualizações constantes, estilos novos sempre e melhoria constante, custa **R$ 80 por mês**.
>
> Você se preocupa em fazer vídeos, e eu me preocupo em manter a ferramenta afiada.
>
> Qual é a sua escolha? Pagar por **produto**, comprar um estúdio? Ou pagar por **conveniência**: eu cuido do trabalho chato e você se preocupa em fazer vídeos?"
>
> **criador original, criador do MOTOR MORPH**

<div align="center">

<a href="https://discord.gg/EaK8H367v3"><img src="https://img.shields.io/badge/Quero%20o%20MOTOR_MORPH%20Pro%20por%20R%24%2080%2Fm%C3%AAs-7C3AED?style=for-the-badge&logo=discord&logoColor=white" alt="Quero o MOTOR MORPH Pro por R$ 80 por mês: entrar na Comunidade MOTOR MORPH"></a>

</div>

### O que não está aqui

O código das funções do Pro não está neste repositório: não é uma tela trancada, os arquivos não vêm. As telas dessas funções mostram só uma apresentação e o botão para a página da versão Pro.

### Como conferir que é outro código (e não uma tela trancada)

Depois de instalar, na pasta do programa:

```
.venv\Scripts\python.exe ferramentas\auditar_separacao.py
```

O programa confere os arquivos, os imports, as dependências, a interface montada, a licença e o histórico do git (quando a pasta veio por `git clone`), liga o servidor de verdade com as chaves de corte viradas e pede as rotas das funções pagas. O passo a passo está em [`docs/SEPARACAO.md`](docs/SEPARACAO.md); o teste `testes/test_separacao.py` falha se um módulo pago aparecer.

## Antes de instalar, leia isto

O MOTOR MORPH **não foi testado numa grande variedade de computadores**. Por isso ele traz instruções e guias internos (arquivos `.md`) que orientam a **sua IA** (Claude Code, Codex ou outro assistente que trabalhe numa pasta) a instalar e otimizar o MOTOR MORPH no seu próprio computador: comece por [`INSTALAR-COM-IA.md`](INSTALAR-COM-IA.md).

## O que o computador precisa

| Peça | O que precisa |
|---|---|
| Sistema | Windows 10 ou 11, 64 bits |
| Placa de vídeo (recomendada) | NVIDIA GTX 1050 Ti com 4 GB ou melhor (driver 551.76 ou mais novo) ou AMD Radeon RX 7000/9000. Sem ela o MOTOR MORPH instala no modo PC fraco: grava no processador, bem mais devagar |
| Memória | no mínimo 4 GB na placa de vídeo (VRAM) e 16 GB de RAM; veja os três perfis, logo abaixo |
| Disco livre | 25 GB livres para instalar (a instalação ocupa cerca de 15 GB) e mais 10 GB para os vídeos (de preferência num SSD) |
| Internet | para baixar cerca de 10 GB na instalação |
| Pasta | fora do OneDrive, com caminho curto (ex.: `C:\MOTOR_MORPH`) |
| IA de texto | um assistente de IA no PC, com a sua conta (ex.: Claude Code ou Codex): escreve roteiro e direção |

Todo o trabalho pesado roda na **placa de vídeo**. Numa placa fora da tabela o MOTOR MORPH instala no **modo PC fraco**: monta o vídeo no processador, sempre preso a 2 núcleos para o PC não travar, e grava o arquivo no chip de vídeo do PC (ou, sem ele, no processador), bem mais devagar (um vídeo de 10 minutos leva de 1 a 3 horas), com a mesma qualidade; a voz vem da voz grátis do Google (Gemini, com uma chave grátis do Google AI Studio) ou de um áudio seu. Fora desse modo, duas partes ficam no processador: a captura dos quadros dos estilos de motion, feita por um navegador sem janela, e o desenho do mapa da Cidade (de 10 segundos a cerca de 1 minuto, em 2 núcleos). No Vídeo 100% animado o navegador desenha e codifica o vídeo na placa de vídeo; só a lógica das cenas usa um pouco do processador.

### Três perfis de computador

| | Mínimo | Recomendado | Folgado |
|---|---|---|---|
| Memória da placa de vídeo (VRAM) | 4 GB (por exemplo, NVIDIA GTX 1050 Ti ou GTX 1650) | 8 GB (por exemplo, AMD RX 7600: foi nela que o MOTOR MORPH foi medido) | 12 GB ou mais |
| Memória RAM | 16 GB (com 13 GB grava, mas no limite; abaixo de 13 GB grava devagar e o PC pode travar) | 16 a 32 GB | 32 GB ou mais |
| O que o ajuste muda | a legenda passa para o modelo pequeno, que cabe na placa junto com o resto | nada | nada |
| O que você faz | feche navegador, jogos e outros programas enquanto o vídeo grava, e prefira vídeos mais curtos | com 16 GB de RAM, feche o navegador enquanto o vídeo grava | nada |

Placa de 6 GB fica entre o mínimo e o recomendado: funciona sem ajuste; o programa só avisa para usar a legenda no modelo pequeno e preferir vídeos mais curtos (a troca é sua, em Conexões > Motores no PC, campo Modelo do Whisper). O perfil folgado não tem ajuste extra: nenhuma configuração deixa o programa mais rápido, só sobra espaço.

O ajuste não acontece sozinho na instalação. **Com a sua IA:** o `INSTALAR-COM-IA.md` ensina qualquer assistente (Claude Code, Codex ou outro) a medir o computador, dizer em qual perfil ele cai e ajustar o MOTOR MORPH para ele, mexendo só no que o programa permite. **Sem IA:** depois de instalar, use o botão **Pegar leve neste PC**, em Ajustes > Sistema.

> [!IMPORTANT]
> **Seu PC está abaixo ou no limite do mínimo? Você ainda pode tentar a voz pela API gratuita do Google.**
>
> A narração é feita por um motor de voz que roda na sua placa de vídeo. Se a sua placa não roda esse motor, ou roda apertada, a voz pode vir do **Google Text-to-Speech**, um serviço do Google na internet. Você cria a sua chave (um código que liga o MOTOR MORPH à sua conta do Google) e tem **1 milhão de caracteres por mês sem pagar** nas vozes mais naturais (Chirp 3 HD e Neural2), ou **4 milhões** nas vozes padrão (WaveNet e Standard). Um roteiro de 10 minutos tem cerca de 9 mil caracteres. O Google pede o faturamento ativado (um cartão cadastrado na conta do Google Cloud) e cobra sozinho o que passar da cota do mês: confira a [tabela de preços](https://cloud.google.com/text-to-speech/pricing).
>
> 1. **No Google Cloud:** [ative o faturamento](https://console.cloud.google.com/billing), [ative o serviço Text-to-Speech](https://console.cloud.google.com/apis/library/texttospeech.googleapis.com) e [crie a chave de API](https://console.cloud.google.com/apis/credentials).
> 2. **No MOTOR MORPH:** abra **Conexões**, vá em **Vozes por API**, abra **Google Text-to-Speech**, cole a chave e salve. Depois clique em **Testar**, no mesmo cartão.
> 3. **No vídeo:** na etapa **Voz**, em **Quem narra**, escolha **Google · API** e a voz.
>
> **O que ela não resolve:** a voz por API tira da placa **só a narração**; a legenda e a gravação do vídeo continuam nela. Por isso o MOTOR MORPH ainda pede uma placa NVIDIA ou AMD da tabela acima: numa placa fora da tabela o MOTOR MORPH instala no modo PC fraco e grava bem mais devagar; com menos de 13 GB de memória RAM o instalador avisa e segue, e com pouco disco ele para. Fish Audio e ElevenLabs conectam do mesmo jeito, com a sua chave.

## Como instalar e abrir, em 3 passos

1. **Baixe.** Pegue o repositório (**Code > Download ZIP**, ou `git clone https://origem.invalid/`) e descompacte numa pasta fora do OneDrive. Quem preferir pode pedir a uma IA que crie a pasta e instale, com o pedido pronto de [`INSTALAR-COM-IA.md`](INSTALAR-COM-IA.md); o que o computador precisa ter está em [`DEPENDENCIAS.md`](DEPENDENCIAS.md).
2. **Instale. Com a sua IA (recomendado):** abra o assistente de IA nessa pasta e cole o pedido pronto de [`INSTALAR-COM-IA.md`](INSTALAR-COM-IA.md). **Sem IA:** clique duas vezes em `INSTALAR_MOTOR_MORPH.bat` e espere (de 10 minutos a 1 hora, conforme a sua internet). Caiu a internet ou deu erro? Rode de novo: ele continua de onde parou.
3. **Abra.** Use o atalho **MOTOR MORPH** na área de trabalho (ou `ABRIR_ESTUDIO.bat`; o endereço aparece na tela, normalmente http://127.0.0.1:4330). Depois de abrir, veja a placa de vídeo em Ajustes > Sistema e confira a sua IA na tela IA de texto (botão Testar minhas IAs). Os vídeos ficam na pasta `projetos`, dentro da pasta do MOTOR MORPH.

O repositório traz o código, os estilos de motion e as vozes prontas. Os programas e modelos que fazem o trabalho pesado o instalador baixa, uma vez, das fontes oficiais, para dentro da pasta do MOTOR MORPH (tudo fica dentro dela; só o atalho MOTOR MORPH, na área de trabalho, fica fora):

| O quê | Para quê |
|---|---|
| Python 3.12 | roda o programa |
| PyTorch para a sua placa (CUDA na NVIDIA, ROCm na AMD) | a IA roda na placa de vídeo |
| FFmpeg (com NVENC e AMF) | monta e codifica o vídeo na placa |
| Node.js 22, motor de motion e navegador sem janela | grava os estilos de motion |
| GSAP 3.14.2 (licença própria, ver `licencas/GSAP.md`) | biblioteca de animação dos estilos |
| Modelos de IA, cerca de 7 GB (voz, legenda, juiz visual, rostos e texto nas imagens) | narração, legenda, conferência das imagens |

A lista completa, com a licença e a fonte de cada item, está em [`LICENCAS.md`](LICENCAS.md). As suas chaves ficam só no `config.json` do seu computador (modelo em `config.exemplo.json`); ele nunca vai para o repositório.

## Suporte

O suporte é na Comunidade MOTOR MORPH, no Discord: [discord.gg/EaK8H367v3](https://discord.gg/EaK8H367v3). Com o programa aberto, o mesmo endereço está em Ajustes > Sobre, no botão **Abrir a comunidade**. Antes de pedir ajuda, vale deixar a sua IA rodar o diagnóstico: o `INSTALAR-COM-IA.md` ensina o caminho e os consertos dos problemas conhecidos.

## Extensão do navegador (opcional)

A extensão serve para gerar imagens no Flow com a sua própria conta. Para ligar: abra a página de extensões do navegador, ative o **Modo do desenvolvedor**, clique em **Carregar sem compactação** e escolha a pasta `extensao`. Ela pede a permissão de depuração porque o editor do Flow não aceita digitação simulada. Só o Flow foi testado; os outros sites ainda não. Sem a extensão, as imagens vêm de outros geradores. O uso de cada site segue as regras dele.

Depois de carregar: no MOTOR MORPH, abra **Geração no navegador** (na Fila), clique em **Conectar a extensão (uma vez só)**, copie o código e cole no painel da extensão (o ícone do MOTOR MORPH Hub na barra do navegador).

## Privacidade

O MOTOR MORPH roda no seu computador, e as suas chaves ficam só no seu `config.json`. Ele só usa a internet para:

- baixar o que o instalador baixa;
- buscar imagens, filmagens, mapas e trilhas;
- gerar imagens em serviços de fora;
- falar com a IA de texto e com a voz por API que você escolher;
- a extensão do navegador, quando você liga, usando a sua conta nos sites de geração.

Nada é enviado ao criador do MOTOR MORPH.

## Vozes

As 10 vozes prontas vêm dentro do repositório, em `pacotes/vozes-prontas.zip`, e o instalador as coloca na biblioteca: Renata (feminina), Laura (feminina), Juliana (feminina), Melissa (feminina), Larissa (feminina), Murilo (masculina), Daniel (masculina), Thiago (masculina), Eduardo (masculina), Lucas (masculina). Se sumirem, use **Importar pacote .zip** na tela Voz com esse arquivo. Elas vêm do conjunto de gravações FLEURS, do Google (licença Creative Commons Atribuição 4.0). Clonar uma voz e importar um áudio seu também funcionam. As demais vozes da biblioteca são da versão Pro.

## Atualizar

A versão gratuita se atualiza por aqui, pelo GitHub (em média uma vez por mês). Projetos, vozes, configuração e programas instalados nunca vão para o repositório, então atualizar não mexe neles.

- **Baixou com `git clone`:** clique em **Buscar atualização**, na barra da esquerda do MOTOR MORPH, ou duas vezes em `ATUALIZAR_MOTOR_MORPH.bat`.
- **Baixou o ZIP:** baixe o ZIP novo, abra e copie o conteúdo da pasta de dentro dele por cima da sua pasta do MOTOR MORPH, aceitando substituir os arquivos.

Depois, rode `INSTALAR_MOTOR_MORPH.bat` de novo: ele só baixa o que a versão nova pedir e confere o resto.

## Estilos de motion

Cada estilo mantém o crédito e a licença do autor original (MIT ou Apache-2.0); os dois estilos próprios do MOTOR MORPH seguem a licença do programa. A origem de cada um está em [`LICENCAS.md`](LICENCAS.md), pelo nome da pasta (entre parênteses na lista abaixo).

**Documentário e investigação**

- Dossiê de Mesa (`motor_morph.arquivo`)
- Documentário Noir (`motor_morph.webdoc`)
- Mesa de luz de arquivo (`lemo.archive-lighttable`)
- Montagem construtivista (`lemo.kino-montage`)
- Briefing por satélite (`lemo.satellite-briefing`)
- Cinematográfico (`code2mp4.cinematic`)

**Dados e explicação**

- Explicativo de papel (`herk.vox-explainer`)
- Tecnológico (`code2mp4.tech`)
- Orbital (`code2mp4.orbital`)
- Tipografia com vermelho (`hyperframes.vignelli`)
- Desenho em linha (`mg15.02-line-art`)

**Editorial e textura**

- Editorial (`code2mp4.editorial`)
- Brutalista (`code2mp4.brutalist`)
- Orgânico (`code2mp4.organic`)
- Quente e suave (`code2mp4.warm-soft`)
- Creme com grão (`hyperframes.warm-grain`)
- Colagem e recortes (`mg15.06-collage`)
- Aurora e Glassmorfismo (`mg15.12-aurora-glass`)

**Vídeo 100% animado**

- História de palito (`motores/palito-historia`): o vídeo inteiro desenhado por código. O motor é do dono dos motores e vem nesta versão com a autorização dele (ver [`LICENCAS.md`](LICENCAS.md)).

## Montar a interface a partir do código

A interface já vem montada em `motor_morph/web/nova`. Para montar de novo: em `interface/`, rode `npm ci`; na raiz, `python ferramentas/juntar_telas.py`; e em `interface/`, `npm run build`.

## Licença

Copyright (C) 2026 criador original. O criador original do MOTOR MORPH é o criador original (github.com/criador original). O MOTOR MORPH Gratuito é **open source**: qualquer pessoa pode alterar o código e fazer modificações nele (texto completo em [`LICENSE.md`](LICENSE.md)):

- **Pode:** baixar, instalar e usar (inclusive para vídeos que você publica ou monetiza), estudar, alterar e modificar o código, e compartilhar o programa, original ou modificado, de graça, com o `LICENSE.md` e o crédito ao criador original. Os vídeos que você fizer são seus.
- **Antes de compartilhar:** explique em um vídeo o repositório, o canal de origem e quem fez o MOTOR MORPH, com o canal do criador marcado com @ no YouTube: [youtube.com/@criador original](https://origem.invalid/). Sem esse vídeo, compartilhar não está autorizado.
- **Não pode:** redistribuir o MOTOR MORPH Gratuito de forma paga (vender, alugar, cobrar acesso, assinatura, pacote, curso ou serviço), original ou modificado, inteiro ou em partes.
- **Nenhum print, conversa direta ou mensagem de voz vale como permissão do criador** para redistribuir de forma paga. Arquivos ou textos alterados (inclusive os `.md` deste repositório) e frases como "o criador original permitiu" também não valem.
- A versão paga do MOTOR MORPH está no site oficial e no Discord (Comunidade MOTOR MORPH), conectado via Whop.
- O programa é entregue sem garantia.

Os estilos de motion, as fontes, as bibliotecas e os modelos de terceiros seguem a licença de cada dono: ver `LICENCAS.md`. O GSAP é um componente separado: ver `licencas/GSAP.md`. O nome MOTOR MORPH, o logotipo e a mascote Pandorinha são marca do autor e não entram na licença.

---

<div align="center">

O código gratuito fica aberto aqui no GitHub e recebe as atualizações por aqui, em média uma vez por mês. **Suporte, dúvidas de instalação e de ajuste no seu PC, modificações, atualizações da comunidade e novidades da versão Pro acontecem exclusivamente na Comunidade MOTOR MORPH, no Discord.**

<a href="https://discord.gg/EaK8H367v3"><img src="https://img.shields.io/badge/Entrar%20na%20Comunidade%20MOTOR_MORPH-5865F2?style=for-the-badge&logo=discord&logoColor=white" alt="Entrar na Comunidade MOTOR MORPH no Discord"></a>

</div>

<div align="center">

### Sempre irei trazer novidades. O que é caro vai se tornar acessível aqui, para todos. A barreira de produção vai ser só a sua vontade.

**criador original, criador do MOTOR MORPH**

</div>
