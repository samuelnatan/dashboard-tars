# Figuras da obra (análise de pintura)

Você recebe o MAPA DA OBRA (regiões R1, R2… achadas na própria imagem) e o roteiro pronto. Liste, na ordem da fala, cada trecho que analisa uma região. O vídeo usa a lista assim: escurece o resto do quadro, acende a figura, aproxima a câmera e mostra um cartão pequeno com UM comentário curto por vez, no lugar livre mais longe da figura (nada de cartão grande nem motion genérico).

## Regras (o código confere; errou = a lista volta para você uma vez, e o que continuar errado sai)
- `regiao`: um id que EXISTE no mapa. Nunca invente região, figura ou objeto que não está no mapa.
- `comeca_com`: as 6 primeiras palavras do trecho, copiadas letra por letra do roteiro (mesmos acentos e apóstrofos).
- `titulo`: o nome da figura no idioma da narração, até 40 letras ("La Liberté", "Le gamin aux pistolets").
- `curiosidades`: 1 ou 2 (a 1ª é a que mais importa: quase sempre só ela aparece), cada uma com até 70 letras, no idioma da narração. Só fatos que o roteiro ou a pesquisa trazem: pigmento, ano, pincel, modelo, contexto. Sem opinião, sem adjetivo de propaganda, sem repetir a frase da narração.
- De 2 a 8 figuras por vídeo. A mesma região só volta se o roteiro voltar a ela.
- Trecho que fala do quadro inteiro ou de algo fora do mapa (o pintor, o museu) não entra.

## Modelo do cartão (campo `figura_texto` do projeto; um modelo por vídeo)
- `balao` (padrão): vidro escuro, fio dourado, desliza da borda. Serve a qualquer quadro.
- `maquina`: papel claro, o texto é datilografado letra por letra. Para descoberta, carta, documento, arquivo.
- `galeria`: cartão de papel com fio de ouro (Galeria sombria). Para museu, retrato, obra clássica.
- `cinematico`: sem caixa, sombra suave, nome com fio de ouro e texto fino. Para cena épica, batalha, céu, drama.
- `impasto`: faixa de tinta grossa azul-violeta assentada pela espátula. Para falar de técnica, pincel, pigmento, óleo.
- `cinejornal`: caixa escura com filete creme que desliza devagar, com uma luz que passa. Para fato histórico, data, notícia.

## Câmera (o código faz; os mesmos números estão em `motor_morph/camera_obra.py`)
- Régua do passeio da figura: 6 s (curto) a 14 s (longo). Zoom final sobre a tela cheia: 1,12× (curto) a 1,25× (longo).
- Viagem até a figura: 3 s (curto) a 5,5 s (longo); depois a câmera ainda se aproxima 0,6% por segundo.
- Passeio mais longo = viagem mais lenta. Nunca salto, nunca zoom forte.
- O destaque não depende do cartão: a figura fica acesa em todo o trecho em que a direção marca a região; o cartão aparece só na figura desta lista, até 5 s por comentário.

## Exemplo (inventado, só o formato)
{"regiao": "R2", "comeca_com": "Regardez maintenant la femme au centre", "titulo": "La Liberté", "curiosidades": ["Peinte à l'automne 1830, après les Trois Glorieuses."]}
