# Novidades do MOTOR MORPH Gratuito

O que mudou em cada versão, a mais nova primeiro. O número tem três partes: o último sobe com consertos, o do meio
com funções novas e o primeiro com mudanças grandes. O MOTOR MORPH mostra estas notas na janela "O que mudou", que abre
sozinha depois de cada atualização e quando você clica na versão (no rodapé ou em Ajustes › Sobre).

## 1.0.2
- Cancelar a produção também pela barra da esquerda: cada vídeo da lista "Em produção" tem o botão Cancelar (dois
  toques), além do que já existia em Projetos.
- Vídeo 100% animado: um desenho de diagrama escrito com o tamanho errado não some mais da cena (antes virava dois
  pontinhos e a cena saía quase vazia). A IA também é avisada para corrigir.
- O aviso "RAM perto do limite" aparece uma vez quando a memória aperta, e não mais a cada etapa da placa de vídeo.
- Instalação com IA e chat de suporte: os guias que a IA lê dizem o certo sobre o modo PC fraco. Numa placa fora dos
  requisitos, a IA não diz mais que o vídeo não grava: explica o modo PC fraco e deixa o instalador ligá-lo.
- A conferência da placa (gpu verificar) e o relatório da instalação dizem que o modo PC fraco grava sem a placa.

## 1.0.1
- O MOTOR MORPH reconhece o GPT (Codex) instalado pelo comando da tela Início. Antes, o comando o instalava num lugar onde o
  MOTOR MORPH não procurava; quem já tinha rodado o comando antigo também passa a ser reconhecido.
- Antigravity sem cota: o MOTOR MORPH percebe, diz quando a cota volta e passa para a IA reserva.
- Com o GPT (Codex), a produção não fica mais parada no começo: sem acesso à internet, a pesquisa segue com aviso.
- Computador com menos de 13 GB de memória: o vídeo é gravado com um aviso, em vez de parar.
- Figura em foco: a tela mostra só os cartões que esta versão traz (na gratuita, o Cinematográfico).
- Tela IA de texto: as funções principais dizem o que acontece sem o Claude.
- O processador não fica mais preso a poucos núcleos: o MOTOR MORPH usa no máximo 80% dele, com prioridade baixa.
- O roteiro segue a IA escolhida na tela IA de texto.
- Etapa Tempos: quando a narração não bate com o roteiro, o aviso diz o que aconteceu (voz muda, transcrição que não
  ouviu nada ou voz falando outra coisa), mostra onde clicar e não sai mais cortado.
- Tela Produção: o rótulo "Capricho" não fica mais grudado no "tempo estimado".
- A produção não fica mais parada em silêncio: se a IA, o FFmpeg ou a voz travarem, o MOTOR MORPH percebe em minutos,
  encerra e mostra "sem sinal há N min" no vídeo e no Início.
- A falta de cota da IA é reconhecida certo, mesmo no meio de um erro longo; um roteiro que fala em "cota" não é mais
  confundido com falta de cota.
- Com a memória (RAM) cheia, a gravação espera sem segurar a placa de vídeo, no máximo 45 min, e o aviso diz quantos
  GB faltam liberar.
- O título nunca vai para a pasta, a descrição ou a capa com um marcador vazio como [X]: o MOTOR MORPH preenche com o dado
  da pesquisa ou avisa.
- A capa insiste antes de faltar (fotos do próprio vídeo e novas tentativas); a capa que saiu sem conferência fica
  marcada para você conferir, e a capa ajustada depois chega à pasta pronta para postar.
- O lápis do vídeo, com o roteiro pronto, troca só o nome, sem refazer roteiro, voz e gravação.
- Bancos de imagem e YouTube com prazo e nova tentativa na falha passageira; o limite da chave e a verificação de robô
  do YouTube aparecem com o motivo certo, e a foto reserva da cena não se perde quando o download falha.
- Na gravação, uma cena com defeito não derruba as outras: as boas ficam guardadas, Retomar refaz só as que faltaram e
  a mensagem diz qual cena trocar; o espaço em disco é conferido antes.
- Flow: uma falha só não tira o Flow do vídeo, a cena que fica no mapa diz o motivo e a imagem que chega atrasada é
  aproveitada sem gastar outra geração. A extensão vai para a 0.7.4 (recarregue-a): o prompt recusado pelo site não
  faz mais a cena esperar, e ela só para depois de 8 recusas seguidas.
- Gemini e OpenAI tentam de novo quando o serviço está ocupado e têm o gerador grátis de reserva; a OpenAI sem saldo
  avisa isso; o Chrome instalado só para o seu usuário é encontrado; o gerador deixado de lado aparece com o motivo.
- A mistura de material real e motion segue o que você escolher na tela Direção (o padrão continua 40% de material
  real e 20% de motion); a IA só avisa quando o resultado fica longe da sua escolha.
- Modo PC fraco: a transcrição pela internet (Gemini ou Groq) que volta sem nenhuma palavra não conta mais como
  pronta; o MOTOR MORPH tenta a próxima e, depois, o Whisper pequeno. O aviso "não reconheceu nenhuma palavra" não diz
  mais que a culpa foi da placa de vídeo nesse modo.
- Modo PC fraco: a janela do "Ouvir o link" não diz mais que ouviu "na placa de vídeo"; diz que ouve sem a placa e
  que leva uns minutos.
- Gemini e Groq: a chave recusada e o projeto sem crédito pré-pago viram um aviso claro, com o que fazer.
- Refazer um vídeo: a conferência do espaço em disco conta as cenas antigas que serão gravadas de novo. Antes podia
  recusar um refazer que cabia no disco.
- Instalador: aberto sem a janela preta (console), não mostra mais "A instalação parou" no fim, com tudo já instalado.
- Por dentro: partes do código foram arrumadas para os próximos consertos saírem mais rápido. Nada muda no uso.

## 1.0.0
- Número de versão: o MOTOR MORPH mostra a versão em uso e confere sozinho, ao abrir e de tempos em tempos, se existe uma
  mais nova. A barra da esquerda diz "Atualizado", "Versão nova disponível" ou que não deu para conferir.
- Janela "O que mudou": esta janela, com as notas de cada atualização.
- Cartão "IMPORTANTE: leia as configurações" na tela Início, com atalhos para o passo a passo, Ajustes, IA de texto,
  Vozes e Conexões. Some quando você clica em "Já li".
- Guia renovado: capítulos novos (Antes de começar, Vídeo 100% animado, Cidade Motor MORPH, Geração de IA e Manter o
  MOTOR MORPH em dia) e os antigos atualizados com a voz por API, o modo PC fraco e o que fazer quando a produção para.
  O botão "Ver no guia" das telas agora abre o capítulo certo.
- Botão "Conserte o MOTOR MORPH", na barra da esquerda: confere o seu PC (placa, IA de texto, programas, disco, memória e
  versão) sem mudar nada e oferece consertos que só rodam quando você clica em Fazer. O chat de suporte vem junto e
  pode sugerir o conserto certo.
- Relatório do PC no fim da instalação (e do "Reparar a instalação"): mede processador, memória, placa de vídeo, disco
  e Windows, diz se o PC é recomendado, funciona com ressalvas ou grava devagar (modo PC fraco) e mostra o passo a passo para
  configurar. Os ajustes que não pedem chave podem ser aplicados ali mesmo. Fica salvo em RELATORIO_DO_PC.txt, na
  pasta do MOTOR MORPH.
- Modo PC fraco: o MOTOR MORPH grava vídeo em PC sem placa de vídeo compatível. O instalador liga o modo sozinho e avisa.
  O vídeo sai com a mesma qualidade (1080p, 30 quadros por segundo), só que bem mais devagar: a montagem roda no
  processador, sempre preso a 2 núcleos para o PC não travar, e o arquivo é gravado no chip de vídeo do PC (AMD,
  NVIDIA, Intel ou o do Windows) ou, sem nenhum, no processador. A voz grátis do Google (Gemini, chave em
  aistudio.google.com/apikey) narra e marca os tempos da legenda; outra voz por chave ou um áudio seu também servem.
  Sem a chave do Gemini, os tempos saem do Groq (outra chave grátis), do Whisper pequeno no processador ou, por
  último, das pausas da narração (com aviso).
  Ficam de fora no modo, com aviso: a voz local, o juiz que confere as imagens, a sugestão de estilos de motion e o
  mapa da obra de arte.
- Tela Vozes: escolha entre "Voz local" e "Voz por API" (cole o texto do roteiro e ouça a voz por chave).
- Quem só tem o app do Claude (o de conversar) vê na tela Início que falta o Claude Code e como instalar.
- Quando a IA para a produção (sem cota, login vencido ou sem resposta), uma janela mostra o que aconteceu e deixa
  escolher outra IA como principal, testando antes.
- Na tela Projetos, o vídeo em produção aparece grande no topo, com o botão Cancelar.
- Produção em blocos: a tela Produção diz o que está sendo feito agora ("Bloco 1 de 10 · Mídia: 12 de 18 cenas
  prontas"), em vez de ficar em "0 de 10" até o primeiro bloco inteiro terminar.
- "Ouvir o link" ficou bem mais rápido, ouve um link por vez e mostra em que passo está.
- "Ouvir o link" usa primeiro a legenda que o vídeo do YouTube já tem, sem a placa de vídeo (funciona até em PC sem placa
  compatível). Sem legenda, a placa ouve como antes. A janela diz de onde veio o texto.
- Motion: o Claude é a IA recomendada; as outras entram de reserva.
