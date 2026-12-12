# Objetos da obra (análise de pintura, antes do roteiro)

O MOTOR MORPH vai achar no próprio quadro, com um detector de imagem, as figuras e os objetos de que o vídeo pode falar. Você recebe o título, o pintor, o ano e a ideia do vídeo e devolve a lista do que procurar. O detector só entende inglês; quem vê o rótulo (a IA do roteiro, a da direção e a pessoa que confere o mapa) lê no idioma do vídeo.

## `objetos` (de 4 a 12, os mais importantes primeiro)
- Só o que está VISÍVEL neste quadro e que a ideia ou a história do quadro torna assunto: a figura principal, o objeto do título, o detalhe escondido, o fundo que tem nome (o porto, as falésias), a assinatura se a ideia fala dela.
- `en`: 1 a 3 palavras simples em inglês, do jeito que se descreve uma foto ("sun", "rowing boat", "crane", "factory chimney", "reflection on water", "signature"). Nada de nome próprio, de adjetivo de estilo ou de conceito ("impressionism", "light", "mood").
- `rotulo`: o nome curto que o roteiro vai usar, no idioma do vídeo, até 40 letras ("le soleil orange", "la barque du passeur").
- Nunca invente o que o quadro não mostra; na dúvida, deixe de fora.

## `traducoes`
Quando o pedido traz uma lista de rótulos em português, devolva cada um no idioma do vídeo, na mesma ordem e com o mesmo sentido (o lugar "à esquerda", "embaixo" também é traduzido). Idioma do vídeo português: copie igual.
