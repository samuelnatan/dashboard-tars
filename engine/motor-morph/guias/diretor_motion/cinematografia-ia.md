# Cinematografia dos planos gerados por IA (Flow)

Leia **só** quando o vídeo tiver plano gerado (vídeo ou imagem do Flow). Vale para o longo e para o Shorts.
Este arquivo decide **como a câmera filma** o plano gerado e como escrever o pedido (o `prompt_ia`).

## Quando gerar
- Só o que a filmagem real não tem: passado reconstituído, cena imaginada, coisa que não existe em banco.
- **Vídeo gerado** só nos momentos-herói, os que precisam de movimento de verdade: gancho, virada, fecho,
  ação-chave. O resto pode ser imagem gerada, que ganha movimento de câmera na edição.
- O vídeo gerado custa créditos. Conte quantos planos e quantos segundos antes de pedir (tela de créditos).

## Comece pelo que precisa ser visto
1. O que muda na fala que vale a pena **ver**? Um objeto que prova, a reação de alguém, um lugar que se revela.
2. Escreva o plano como **acontecimento**: quem faz o quê, e o que isso causa.
3. Só depois escolha a câmera, a serviço do que precisa ser visto.

## A câmera em instrução concreta
Nome de técnica sozinho não vale ("cinematográfico", "estilo Spielberg", "travelling épico").
Todo plano diz:

| item | escreva |
|---|---|
| posição | altura (chão, olho, alto, de cima), ângulo, distância do sujeito |
| enquadramento | geral, médio, próximo ou detalhe, e o que fica dentro do quadro |
| movimento | parado, aproxima, afasta, lateral, sobe, desce, gira em volta; com começo, meio e fim |
| lente | grande angular, normal, tele ou macro, e o que isso muda (espaço, distância, intimidade) |
| foco | o que fica nítido, e se o foco passa de uma coisa para outra |
| velocidade | lenta, acelera, para de repente, flutua |
| quadro final | o que o espectador vê no último instante do plano |

- **Um movimento por plano.** Dá para juntar fases (aproxima e sobe) só se cada fase mostrar algo novo.
- **Parado também é escolha:** diga o enquadramento e o que se move dentro dele.

## Teste da troca
Imagine o plano trocado por um plano médio parado.
- Não perde nada? Use o simples.
- Perde algo (a prova fica pequena demais, a reação some, o espaço não se entende)? O movimento se justifica.
- Ousado não é exibido: o movimento tem que mudar **o que** o espectador entende.

## Continuidade
- A mesma pessoa, o mesmo lugar e a mesma luz entre planos: use a mesma imagem de referência e a mesma descrição.
- A luz não se move com a câmera. Quando a câmera anda, muda só o lado iluminado que se vê.
- Época e lugar corretos: nada moderno numa história antiga.

## Regras do MOTOR MORPH para o pedido
- Sem texto dentro da imagem: o texto é motion.
- Nunca o rosto de uma pessoa famosa real.
- Deixe espaço livre para o motion por cima (`rotulo`, `destaque`), longe do rosto e fora da faixa da legenda.
- **Duração:** gere com a ação no meio do plano, com sobra antes e depois, para a edição cortar no tempo da fala.

## O pedido (`prompt_ia`)
Uma frase por item, nesta ordem:
1. sujeito e ação: o acontecimento;
2. lugar e época;
3. posição, enquadramento e lente;
4. movimento e velocidade;
5. foco;
6. luz e cor (do estilo do vídeo);
7. quadro final;
8. formato (16:9 ou 9:16) e "sem texto na imagem".
