# Como conferir que a versão gratuita é outro código

A dúvida que este documento responde: **a versão gratuita é o programa inteiro com as telas pagas escondidas, ou é um
programa separado?** É separado. Os arquivos das funções da versão Pro (Shorts, Cortes, Mímico, personagem, Blocos 3D,
conta por assinatura e motores extras) **não estão neste repositório**. Você não precisa acreditar: dá para conferir em
alguns minutos, com os comandos abaixo.

## 1. A conferência pronta (um comando)

Sem instalar nada (só o Python, qualquer versão 3.10 ou mais nova):

```
python ferramentas/auditar_separacao.py --sem-servidor
```

Com o programa instalado (abre o servidor de verdade numa porta livre, testa e fecha):

```
.venv\Scripts\python.exe ferramentas\auditar_separacao.py
```

O mesmo, como teste automático (falha se qualquer conferência falhar):

```
.venv\Scripts\python.exe -m unittest testes.test_separacao
```

O programa só lê. Ele sai com código 1 se achar qualquer coisa. Com `--json` a resposta sai em formato de dados.

## 2. O que cada conferência prova

| # | Conferência | O que ela faz | O que prova |
|---|---|---|---|
| 1 | Nenhum arquivo de função paga na pasta | Procura, um por um, os arquivos e pastas das funções da versão Pro (lista `PAGOS` no começo de `ferramentas/auditar_separacao.py`) e confere que as pastas `motor_morph/estudios`, `motor_morph/nucleo/shorts` e `motor_morph/nucleo/mimico` só têm o que é do vídeo longo e que `motores` só tem o História de palito | O código pago não veio |
| 2 | Nenhum import aponta para arquivo que não veio | Lê todos os arquivos Python de `motor_morph/` e confere que cada `import` do próprio programa aponta para um arquivo que existe | Nenhuma parte do programa depende, de forma fixa, de módulo pago |
| 3 | A interface montada não traz tela paga | Procura, na interface já montada (`motor_morph/web/nova`), os endereços que só as telas pagas chamam | As telas pagas não foram só escondidas: não estão no pacote |
| 4 | As chaves de corte estão no lugar | Confere `beta_cortes.json` (lista `fora`) e `interface/.env.production` | A configuração de fábrica é a da versão gratuita |
| 5 | Nenhuma dependência particular | Lê `requirements.txt`, os requisitos do instalador e os `package.json` | Nada é baixado de pasta local ou de repositório fechado |
| 6 | LICENSE.md é o texto da licença, sem alteração | Compara a impressão digital (SHA-256) do `LICENSE.md` com a que o autor publicou | A licença não foi alterada |
| 7 | O histórico do git não guarda arquivo pago | Lista todos os arquivos de todos os commits | O código pago não está escondido numa versão antiga |
| 8 | Ao vivo, com as chaves viradas | Ver a seção 3 | Mesmo desligando as travas, nada pago funciona |

## 3. A prova ao vivo: virando as chaves

O arquivo `beta_cortes.json` tem a lista `fora` (as áreas que esta versão não mostra). Se a separação fosse só essa lista,
bastaria apagá-la para as funções pagas voltarem. A conferência 8 faz exatamente isso, sem alterar o arquivo:

1. abre o programa numa pasta de dados temporária;
2. troca, na memória, a leitura do `beta_cortes.json` por uma que responde `"fora": []` (tudo ligado);
3. sobe o servidor de verdade e pede, com a credencial local, as rotas das funções pagas;
4. tenta criar um Short (9:16) e um projeto de cortes.

Resultado esperado: os módulos pagos não abrem (o arquivo não existe), as rotas respondem "não existe" (404) e a criação
do Short e do corte é recusada com a frase "só vídeo longo". Para o "não" valer como prova, o mesmo teste confere que o
vídeo longo responde (lista de projetos: 200) e cria projeto (201) com a mesma credencial.

Você pode repetir à mão: abra `beta_cortes.json`, troque a lista `fora` por `[]`, abra o programa e tente usar um
endereço de função paga. Os botões podem até aparecer; atrás deles não há código.

## 4. Conferindo com as ferramentas do próprio git

Arquivos cujo nome lembra função paga:

```
git ls-files | findstr /i "shorts cortes mimico licenca rotas_conta personagem blocos3d"
```

Resposta esperada (8 linhas, nenhuma é código de função paga):

```
LICENCAS.md
beta_cortes.json
licencas/Apache-2.0.txt
licencas/GSAP.md
licencas/MIT.md
motor_morph/nucleo/mimico/__init__.py
motor_morph/nucleo/shorts/__init__.py
motor_morph/nucleo/shorts/idiomas.py
```

`idiomas.py` é a tradução do vídeo longo; os dois `__init__.py` são arquivos vazios de pasta; os da pasta `licencas` são
textos de licença.

As gavetas (cada estúdio do programa é uma pasta em `motor_morph/estudios`; o servidor liga toda pasta que achar ali):

```
dir /b motor_morph\estudios
```

Resposta esperada: `__init__.py`, `longo`, `voz`.

Todo o histórico:

```
git log --all --name-only --pretty=format: | findstr /i "etapas_pagas comandos_pagos rotas_mimico rotas_conta"
```

Resposta esperada: nada.

## 5. Montando a interface você mesmo

A interface que vem pronta em `motor_morph/web/nova` sai do código de `interface/`. Para ter certeza de que a pronta não traz
nada a mais, monte de novo e compare:

```
cd interface
npm ci
cd ..
python ferramentas/juntar_telas.py
cd interface
npm run build
```

As pastas `interface/src/telas/shorts`, `mimico` e `conta` não existem neste repositório, então a montagem não tem de
onde tirar essas telas.

## 6. O que ainda aparece sobre as funções pagas (e por quê)

| O que você vai achar | Onde | Por que está aqui |
|---|---|---|
| A tela de demonstração de cada função paga | `interface/src/telas/mapa/Paga.jsx`, `vitrineDados.js` e os arquivos de `motor_morph/web/vitrine/` | É a vitrine: um texto curto, um vídeo ou imagem de exemplo e o botão para a página da versão Pro. São só mídia e texto; nenhuma função roda |
| A lista de nomes das vozes da versão Pro | `motor_morph/nucleo/voz/omnivoice/vitrine_vozes.json` | Só nome, idioma e gênero. Não traz áudio nem amostra |
| O mapa `ONDE` de módulos opcionais | `motor_morph/nucleo/opcionais.py` | O núcleo procura esses módulos por nome e segue sem eles. Aqui todos respondem "não existe" (conferência 8) |
| A recusa de 9:16 e de cortes | `motor_morph/nucleo/projeto.py` (`so_o_que_a_versao_faz`) | É a trava do lado do servidor: vale mesmo se alguém chamar o programa por fora da tela |
| Palavras como "Shorts" em comentários e textos | espalhadas | Menções em texto. O número de linhas é medido a cada montagem e só pode cair |

## 7. Como esta pasta é montada

A versão gratuita sai da versão completa por um programa de montagem que: copia só os arquivos permitidos (uma lista de
exclusão por caminho, não uma chave de configuração), monta a interface de novo sem as telas pagas, roda as conferências
acima e **não entrega a pasta se qualquer uma falhar**. Enquanto o repositório não é publicado, o histórico do git é
refeito em um único commit, para que nenhuma versão antiga guarde arquivo que saiu; depois de publicado, cada
atualização soma um commit.
