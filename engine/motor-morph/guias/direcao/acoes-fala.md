# Ações sincronizadas com as palavras

O que aparece na tela acompanha o que a voz diz, palavra por palavra. A pessoa ouve e vê a mesma coisa ao mesmo tempo.

## Regras
- Cada elemento da animação tem a palavra que o chama: o número sobe quando a voz diz o número, o nome do lugar
  aparece quando a voz diz o lugar, cada item da lista entra quando é dito.
- A animação começa um pouco antes da palavra (até cerca de meio segundo). Atrasada, parece erro; adiantada
  demais, entrega a fala antes da hora.
- Uma ação por vez. Duas coisas se mexendo juntas dividem o olhar.
- Depois do dado principal, um respiro de cerca de 1 segundo com tudo parado, para a pessoa ler.
- A saída também tem tempo: o elemento sai quando a fala muda de assunto, não no meio da frase.

## Movimento
- Entrada curta e firme (um terço de segundo a meio segundo). Nada de efeito longo que atrasa a leitura.
- Movimento com intenção: subir para crescer, descer para cair, aproximar para dar ênfase.
- Nada pisca, gira ou treme sem motivo.

## Como marcar na cena
- Diga qual palavra da fala dispara cada parte (`frase_chave` igual ao texto dito).
- Se a palavra não está na fala, a ação não existe: troque por algo que a fala diz.
