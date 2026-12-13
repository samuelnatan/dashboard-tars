# Composição de explicações (motion do vídeo longo)

O motion existe para a pessoa entender e lembrar. Cada animação responde a uma pergunta da fala: onde, quanto,
quando, quem disse, o que muda. Se a fala não faz nenhuma dessas perguntas, a cena fica com filmagem ou foto.

## O dado da fala escolhe o molde
- **Lugar** (cidade, país, rio, bairro citado pela primeira vez): `local`, o mapa ou o nome do lugar em destaque,
  com o detalhe que situa (país, região). Primeira vez que o vídeo chega num lugar novo = mapa.
- **Número** que é o assunto da frase (população, mortos, preço, distância): `numero`, o contador que sobe até o
  valor, com rótulo curto do que é contado. Número de apoio vira `palavra_chave` ou rótulo por cima.
- **Data ou ano** que marca virada: `data`. Três ou mais datas no mesmo trecho: linha do tempo (`lista` de datas
  ou o molde de linha do tempo do estilo, se houver), cada data entrando quando é dita.
- **Dois valores** comparados na fala: `comparacao`, só com os dois valores ditos e com fonte.
- **Citação** literal de alguém: `citacao`, com o nome de quem disse.
- **Momento forte** (a virada, a revelação, a frase que resume o bloco): `palavra_chave`, palavra grande em tela
  cheia, de 2 a 6 palavras tiradas da própria fala.

## Uma ideia por tela
- Uma informação principal por animação. O que não cabe vira a próxima cena.
- Texto curto, letra grande, alto contraste. Ninguém lê parágrafo em vídeo.
- O elemento principal no centro ou no terço; nada importante na faixa da legenda.

## Ritmo
- Motion é pontuação: marca o ponto alto de cada ideia, não toda frase.
- Sequência de motion (entre dois de tela inteira, teto só de texto): regra única em `guias/producao/motion.md`.
- Bloco com números, datas ou lugares e sem nenhum motion é falha: a explicação ficou só no ouvido.

## Nunca
- Animação decorativa, sem dado da fala.
- Número, data ou nome que não está na narração (o código confere e troca por palavra-chave).
- Texto traduzido para outra língua: a tela fala o idioma da narração.
