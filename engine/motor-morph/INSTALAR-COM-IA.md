# Instalar e ajustar o MOTOR MORPH com a ajuda de uma IA

Este guia é para quem **não é programador**. Em vez de seguir um manual, você abre um assistente de IA (o Claude, por
exemplo) dentro da pasta do MOTOR MORPH e pede com as suas palavras. A IA mede o seu computador, avisa se ele não dá conta,
instala, ajusta os números do programa para a sua máquina e confere o resultado.

## 1. O mínimo que o computador precisa

| Peça | Mínimo | O que acontece abaixo disso |
|---|---|---|
| Placa de vídeo | NVIDIA GTX 1050 Ti com 4 GB ou melhor, ou AMD RX 7000 / 9000 (recomendado) | Placa fora da lista (integrada, Intel, AMD mais antiga como RX 5000/6000, NVIDIA mais antiga): o MOTOR MORPH **instala no modo PC fraco**: grava o vídeo sem a placa (monta no processador, sempre preso a 2 núcleos, e grava o arquivo no chip de vídeo do PC ou, sem ele, no processador), bem mais devagar. A voz local fica de fora: narre com a voz grátis do Google (Gemini, chave em aistudio.google.com/apikey, que também faz os tempos da legenda), com outra voz por chave ou com um áudio seu. O MOTOR MORPH avisa na tela. A IA explica e pergunta antes. |
| Memória da placa | 4 GB | Menos de 4 GB: instala no modo PC fraco, como acima. As imagens geradas vêm sempre de serviços de fora, em qualquer placa. Menos de 6 GB: a legenda passa para o modelo pequeno. De 6 a 7,5 GB: funciona; o programa só avisa para usar a legenda no modelo pequeno e preferir vídeos mais curtos. |
| Programa da placa NVIDIA (driver) | 551.76 ou mais novo | Mais velho: o MOTOR MORPH instala no modo PC fraco. A IA pede para **você** atualizar o driver e roda o instalador de novo. Ela não instala driver sozinha. |
| Memória RAM | 16 GB (com 13 GB grava, mas no limite) | Menos de 13 GB: o vídeo grava mesmo assim, mas devagar, e o PC pode travar enquanto grava. A IA avisa e pergunta se você quer instalar mesmo assim. |
| Disco livre | 25 GB livres para instalar (a instalação ocupa cerca de 15 GB), mais 10 GB para os vídeos | Menos de 25 GB (10 GB no modo PC fraco): **a instalação para** até você liberar espaço. |
| Windows | 10 ou 11, de 64 bits | Windows de 32 bits ou muito antigo: **não instala**. |
| Onde fica a pasta | Fora do OneDrive, com caminho curto (ex.: `C:\MOTOR_MORPH`) | A IA pede para mover a pasta antes de instalar. |

Todo o trabalho pesado roda na **placa de vídeo**. Numa placa fora dos requisitos o MOTOR MORPH instala no **modo PC fraco**:
monta o vídeo no processador, sempre preso a 2 núcleos para o PC não travar, e grava o arquivo no chip de vídeo do PC
(AMD, NVIDIA, Intel ou o do Windows) ou, sem nenhum, no processador: mesma qualidade, bem mais devagar (um vídeo de
10 minutos leva de 1 a 3 horas). Se você trocar a placa ou atualizar o driver, é só rodar o instalador de novo: ele
instala o resto.

> **PC abaixo ou no limite do mínimo? Você ainda pode tentar a voz pela API gratuita do Google.**
> A narração pode vir do Google Text-to-Speech em vez do motor de voz da sua placa: **1 milhão de caracteres por mês
> sem pagar** nas vozes mais naturais (Chirp 3 HD e Neural2) e **4 milhões** nas vozes padrão (WaveNet e Standard).
> Você cria a chave (um código que liga o MOTOR MORPH à sua conta do Google) em
> https://console.cloud.google.com/apis/credentials e cola em **Conexões > Vozes por API > Google
> Text-to-Speech**; no vídeo, na etapa **Voz**, escolha **Google · API**. O Google pede uma conta do Google Cloud com o
> faturamento ativado (cartão) e cobra sozinho o que passar da cota do mês. Fish Audio e ElevenLabs também conectam,
> com a sua chave. A voz por API tira da placa **só a narração**: a legenda e a gravação do vídeo continuam nela, então
> a tabela acima continua valendo para instalar.

### Três perfis de computador

Veja em qual coluna o seu computador cai. A IA mede isso sozinha no primeiro passo; sem IA, o botão **Pegar leve neste
PC** (Ajustes > Sistema) faz a mesma conta depois de instalado.

| | Mínimo | Recomendado | Folgado |
|---|---|---|---|
| Memória da placa de vídeo (VRAM) | 4 GB (por exemplo, NVIDIA GTX 1050 Ti ou GTX 1650) | 8 GB (por exemplo, AMD RX 7600: foi nela que o MOTOR MORPH foi medido) | 12 GB ou mais |
| Memória RAM | 16 GB (com 13 GB grava, mas no limite) | 16 a 32 GB | 32 GB ou mais |
| O que o ajuste muda | A legenda passa para o modelo pequeno, que cabe na placa junto com o resto | Nada | Nada |
| O que você faz | Feche navegador, jogos e outros programas enquanto o vídeo grava, e prefira vídeos mais curtos | Com 16 GB de RAM, feche o navegador enquanto o vídeo grava | Nada |

- **O ajuste não acontece sozinho na instalação:** ele só é gravado quando a IA aplica (com o seu "sim") ou quando você
  aperta **Pegar leve neste PC**.
- **Placa de 6 GB** fica entre o mínimo e o recomendado: funciona sem ajuste. O programa só avisa para usar a legenda no
  modelo pequeno e preferir vídeos mais curtos; a troca é sua, em Conexões > Motores no PC (campo Modelo do Whisper).
- **O perfil folgado não tem ajuste extra.** Nenhuma configuração deixa o programa mais rápido: sobra espaço, e só.
- **O tempo de cada etapa** aparece estimado na tela. No começo valem os tempos do computador de referência (a tela
  avisa que são iniciais); depois do primeiro vídeo feito no seu PC, a conta já é a da sua máquina.

## 2. Como usar

O que o computador precisa ter, e o que o instalador baixa sozinho, está em `DEPENDENCIAS.md`.

**Ainda não baixou nada?** Use um assistente de IA que tenha acesso ao seu computador (por exemplo, o Claude Code) e
cole este pedido. Ele cria a pasta própria, baixa o MOTOR MORPH nela e instala:

> Crie uma pasta nova e vazia para o MOTOR MORPH (me diga qual disco você escolheu e espere o meu "sim"). Baixe nela o
> repositório https://origem.invalid/ leia de lá o `INSTALAR-COM-IA.md` e o `DEPENDENCIAS.md` e instale o MOTOR MORPH seguindo a parte
> "Para a IA". Antes de instalar, meça o meu PC e me diga em português simples se ele dá conta.

**Já baixou o MOTOR MORPH?**

1. Descompacte ou baixe o MOTOR MORPH numa pasta fora do OneDrive.
2. Abra o seu assistente de IA **nessa pasta**. No Claude Code: abra o programa, escolha a pasta do MOTOR MORPH e comece
   uma conversa.
3. Copie um dos pedidos abaixo e cole na conversa.

Nos dois caminhos, responda "sim" ou "não" quando a IA perguntar. Ela pergunta antes de baixar, antes de mudar qualquer
coisa e sempre que o seu computador ficar abaixo do mínimo.

### Pedidos prontos (copie e cole)

**Para instalar:**

> Instale o MOTOR MORPH neste computador. Leia `INSTALAR-COM-IA.md` e siga a parte "Para a IA". Antes de instalar, meça
> o meu PC e me diga em português simples se ele dá conta.

**Para ajustar depois de instalado ("como otimizar sozinho no meu PC?"):**

> O MOTOR MORPH já está instalado. Meça o meu computador e ajuste o programa para ele, seguindo `INSTALAR-COM-IA.md`.
> Me diga o que mudou e por quê.

**Quando algo deu errado:**

> O MOTOR MORPH deu erro (ou travou, ou ficou lento). Rode o diagnóstico, me explique o que achou e conserte só o que
> estiver no catálogo de problemas conhecidos, seguindo `INSTALAR-COM-IA.md`.

## 3. O que a IA faz, em ordem

| Passo | O que ela faz | Quanto leva |
|---|---|---|
| 1. Medir | Lê a placa, a memória, o disco e o Windows. Não muda nada. | Menos de 1 minuto |
| 2. Avisar | Compara com o mínimo da tabela acima e conta o que achou. Se algo bloqueia, para aqui. | Na hora |
| 3. Instalar | Baixa cerca de 10 GB das fontes oficiais e monta o programa. | De 10 minutos a 1 hora, conforme a internet |
| 4. Ajustar | Calcula os limites certos para a sua máquina (quanta memória usar, qual modelo de legenda) e grava só o que muda. | Menos de 1 minuto |
| 5. Conferir | Testa a placa, a voz e a gravação do vídeo. Só diz que deu certo depois de ver o resultado. | 1 a 2 minutos |
| 6. IA de texto | Se não houver Claude nem Codex no PC, avisa e deixa a escolha com você, que só precisa de UMA IA (grátis: usa a sua assinatura). Claude: pelo instalador oficial, `irm https://claude.ai/install.ps1 \| iex`, numa janela do PowerShell que você vê. GPT (Codex): copie o comando que a tela Início mostra, `& "<pasta do MOTOR MORPH>\runtime\node\npm.cmd" install -g --prefix "$env:APPDATA\npm" @openai/codex` (usa o npm do próprio MOTOR MORPH, sem instalar Node). Depois, clique em Entrar na minha conta. A IA nunca digita a sua senha. | 2 a 5 minutos |

## 4. O que a IA nunca faz

- Não desliga antivírus, firewall nem nenhuma proteção do Windows, e não roda nada como administrador.
- Não instala driver nem programa no sistema sem perguntar a você.
- Não digita senha, não faz login por você e não lê nem mostra as suas chaves.
- Não joga o trabalho pesado para o processador por conta própria. Só o modo PC fraco, que o instalador liga numa
  placa fora dos requisitos, usa o processador (preso a 2 núcleos).
- Não apaga nada seu e não muda o código do MOTOR MORPH.
- Não inventa conserto: o que não está no catálogo de problemas ela só anota e explica.

---

## Para a IA

Você vai instalar ou ajustar o MOTOR MORPH no computador de uma pessoa que não é programadora. Fale em português do
Brasil, simples, explique as siglas e dê os tempos em minutos. Todo comando roda na pasta do MOTOR MORPH (a que tem este
arquivo), no PowerShell.

Leia, antes de qualquer comando:

1. `DEPENDENCIAS.md`: o que o computador precisa ter, o que o instalador baixa e como conferir cada item só lendo.
2. `instalador/GUIA-DA-IA.md`: a medida da máquina e o ajuste dos limites para ela.
3. `instalador/problemas_conhecidos.json`: os únicos consertos permitidos.

Regras que não mudam:

1. **Com a placa dentro dos requisitos, nada pesado vai para o processador.** Nunca proponha `device="cpu"`, `libx264`,
   `-hwaccel none` nem "plano B no processador". Placa fora dos requisitos: explique os requisitos e o **modo PC fraco**
   e, com o "sim" da pessoa, rode o instalador sem `-Placa`: ele liga o modo sozinho. O vídeo grava assim mesmo, com a
   mesma qualidade e bem mais devagar (de 1 a 3 horas para 10 minutos): a montagem roda no processador, preso a 2
   núcleos, e o arquivo é gravado no chip de vídeo do PC ou, sem ele, no processador. Quem liga o modo é o instalador:
   você não tira o limite de núcleos nem força a placa. Baixar, descompactar e instalar pacotes também usa o
   processador: diga isso à pessoa antes de instalar.
2. **Nunca mexa na segurança do Windows**: antivírus, Windows Defender, SmartScreen, firewall, controle de conta
   (UAC), `Set-ExecutionPolicy`, `Unblock-File`, registro do sistema. O `-ExecutionPolicy Bypass` dos comandos abaixo
   vale só para aquele comando. Nada roda como administrador.
3. **Nunca instale driver nem programa no sistema sem perguntar.** Explique o porquê e deixe a pessoa decidir.
4. **Nunca digite senha** nem faça login por ela. Nunca leia, mostre ou envie chaves do `config.json`.
5. **Anote cada ação** antes de fazer:
   `powershell -NoProfile -ExecutionPolicy Bypass -File instalador\diagnosticar.ps1 -Registrar "o que vou fazer e por quê"`
6. **Nunca reescreva este guia, o catálogo nem o código do MOTOR MORPH.** Problema que o catálogo não conhece: anote,
   explique à pessoa e deixe no diagnóstico. Não invente conserto.
7. **Nunca diga que deu certo sem ver o resultado** (o ✓ do diagnóstico e do `gpu verificar`).
8. Não apague nada da pessoa. Mover pasta, apagar variável de ambiente, reinstalar programa: só com o "sim" dela.
9. Nunca abra um programa que o diagnóstico marcou como quebrado (`programas_invalidos`).
10. O instalador demora mais de 2 minutos: rode em segundo plano, acompanhe pelo `runtime\instalar.log` (são 9
    passos) e nunca rode dois ao mesmo tempo. Não rode o `.bat` (ele espera uma tecla no fim).

**Passo 0 — Criar a pasta própria do MOTOR MORPH.** Só quando a pasta onde você está **não tem** `INSTALAR_MOTOR_MORPH.bat`
(a pessoa ainda não baixou o MOTOR MORPH). Se tiver, pule para o Passo 1. Antes de a pasta existir não há registro (regra 5):
conte à pessoa, em palavras, o que vai fazer.

1. Leia o `DEPENDENCIAS.md` e confira o que ele pede, só lendo.
2. Liste os discos e o espaço livre (só leitura):
   `Get-PSDrive -PSProvider FileSystem | Select-Object Name, @{n='LivreGB';e={[math]::Round($_.Free / 1GB, 1)}}`
3. Proponha `<disco>:\MOTOR_MORPH` no disco com mais espaço livre, desde que tenha **35 GB livres ou mais** (25 para
   instalar e 10 para os vídeos); se só existir o disco `C:`, proponha `C:\MOTOR_MORPH`. Nenhum disco com 35 GB: não
   crie nada, diga quanto falta e o que liberar. A pasta tem de ser **nova e vazia** (se já existir com arquivos,
   proponha outro nome; não apague nada), de **caminho curto**, **fora do OneDrive**, de Arquivos de Programas, da Área
   de Trabalho e de Downloads. Nome simples, sem acento nem espaço: é recomendação, o instalador não exige.
4. Mostre à pessoa o caminho escolhido e o endereço de onde vai baixar (`https://origem.invalid/`), e **espere o "sim"**.
5. Com o "sim", crie a pasta e baixe o MOTOR MORPH nela. Se o Git já estiver instalado (`Get-Command git`), use
   `git clone https://origem.invalid/ <pasta>` (a pasta ganha a atualização de um clique). Se não, baixe o ZIP
   (`curl.exe -L -o MOTOR_MORPH.zip https://origem.invalid/`, dentro da pasta nova) e abra com `tar -xf MOTOR_MORPH.zip`: o ZIP
   traz uma pasta por dentro, então **mova o conteúdo dela para a pasta nova** e apague só o ZIP e a pasta vazia que
   sobrou. Não instale o Git sem o "sim" da pessoa (regra 3). Confira que `INSTALAR_MOTOR_MORPH.bat` está direto na pasta
   nova.
6. **Nunca mova a pasta depois de instalada:** os ambientes guardam o caminho e deixam de abrir. Entre na pasta e siga
   os passos 1 a 6.

Os seis passos (o `instalador/GUIA-DA-IA.md` cita estes números):

**Passo 1 — Medir.** `powershell -NoProfile -ExecutionPolicy Bypass -File instalador\diagnosticar.ps1` (só lê, menos
de 1 minuto; grava `runtime\diagnostico_instalacao.json` com `fatos`, `problemas` e `caminho`). Conte à pessoa, em
poucas linhas: placa, memória da placa, memória RAM, disco livre e os problemas achados.

**Passo 2 — Resolver os problemas.** Para cada item de `problemas` (os `bloqueia` primeiro), explique `sintoma` e
`causa` e faça o que está em `acao_da_ia`; com `precisa_permissao: true`, pergunte antes. `bloqueia`: não instale
enquanto não resolver. `aviso`: só conte. Depois de cada conserto, rode o Passo 1 de novo.

**Passo 3 — Escolher o caminho** pelo `caminho` do JSON: `parar` (vá para o Passo 6), `instalar` (avise antes: baixa
uns 10 GB, leva de 10 min a 1 h conforme a internet, usa o processador só para baixar e instalar pacotes; no modo PC fraco, depois, também para montar o vídeo) ou `conferir` (já instalado:
use `-SoConferir`, que não baixa nada).

**Passo 4 — Instalar**, em segundo plano, com o `caminho.comando` do JSON, que já vem pronto: com `-Placa amd` ou
`-Placa nvidia` numa placa dos requisitos e sem `-Placa` numa placa fora deles (aí o instalador liga o modo PC fraco):
`powershell -NoProfile -ExecutionPolicy Bypass -File instalador\instalar.ps1 -Placa <amd ou nvidia>`. Depois ajuste
para a máquina pelo `instalador/GUIA-DA-IA.md` (ver a recomendação com
`.venv\Scripts\python.exe -m motor_morph.nucleo.perfil_maquina` e aplicar).

**Passo 5 — Conferir:** `.venv\Scripts\python.exe -m motor_morph gpu verificar` e o diagnóstico do Passo 1 de novo.

**Passo 6 — Diagnóstico, sempre (deu certo ou não):** o comando com `-Exportar`, no fim deste guia.

Quando o computador não bate o mínimo:

| O diagnóstico diz | O que você faz |
|---|---|
| `bloqueia` (disco com menos de 25 GB, Windows de 32 bits, versão misturada...) | Não instale. Explique o motivo em uma ou duas frases e diga o que a pessoa precisa trocar ou liberar. |
| `aviso` de placa fora dos requisitos (sem placa compatível, placa com menos de 4 GB, driver NVIDIA velho, AMD mais antiga que a RX 7000) | Explique os requisitos e o modo PC fraco: grava, mas bem mais devagar, e a voz vem da voz grátis do Google (Gemini: a pessoa cria a chave em aistudio.google.com/apikey e cola em Conexões; no plano grátis o Google usa o texto e o áudio), de outra chave ou de um áudio da pessoa. Pergunte se ela quer instalar assim e, com o "sim", rode o instalador **sem `-Placa`**: ele liga o modo sozinho. Só use `-Placa` se ela quiser testar a instalação completa sabendo que a placa provavelmente não vai rodar. |
| Placa de 4 a 8 GB, memória RAM de 13 a 16 GB, placa AMD RX 7000 ou 9000 que não é a RX 7600, ou a voz local não liga na conferência | Além do que as linhas abaixo mandam, conte a alternativa da **voz por API** (quadro logo depois desta tabela). É a pessoa que decide, cria a chave e cola. |
| Memória RAM abaixo de 13 GB (`limite_ram_pct = None`) | Diga que o vídeo grava mesmo assim, mas devagar, e que o PC pode travar enquanto grava; o recomendado é 16 GB. Peça para fechar o navegador e outros programas enquanto grava. Não existe ajuste que resolva a falta de memória, a voz por API também não resolve, e não proponha rodar no processador numa placa compatível. |
| Memória RAM de 13 a 16 GB | Avise para fechar o navegador e outros programas enquanto o vídeo grava. Para a memória RAM a recomendação não grava nada (veja a tabela de adaptação, logo abaixo). |
| Placa com menos de 6 GB | Aplique a recomendação (ela grava o modelo de legenda pequeno) e avise que vídeos longos demoram mais. |
| Placa de 6 a 7,5 GB | A recomendação não grava nada, só avisa: conte o aviso (usar a legenda no modelo pequeno e preferir vídeos mais curtos). |
| `atrapalha` (pasta no OneDrive, caminho comprido, variável de ambiente no lugar errado) | Faça o que o catálogo manda em `acao_da_ia`, pedindo o "sim" quando `precisa_permissao` for verdadeiro. |

**Voz por API: a alternativa para o PC no limite.** O MOTOR MORPH também narra pelo Google Text-to-Speech, pela Fish
Audio ou pela ElevenLabs, com a chave da pessoa. Conte isso nos casos da tabela acima, com estas informações:

- **Google:** 1 milhão de caracteres por mês sem pagar nas vozes Chirp 3 HD e Neural2, 4 milhões nas WaveNet e
  Standard (tabela oficial lida em 09/12/2026; mande a pessoa conferir em
  https://cloud.google.com/text-to-speech/pricing). Um roteiro de 10 minutos tem cerca de 9 mil caracteres. Exige conta
  do Google Cloud com o faturamento ativado (cartão); o que passar da cota é cobrado na conta dela.
- **Onde:** depois de instalado, **Conexões > Vozes por API > Google Text-to-Speech** (a janela traz os botões para
  ativar o faturamento, ativar a API e criar a chave, e o Salvar; o Testar fica no cartão, depois de salvar). No vídeo: etapa **Voz > Quem narra > Google ·
  API**.
- **O que muda:** só a narração sai da placa. A legenda, as imagens e a gravação do vídeo continuam nela, e o
  instalador baixa tudo do mesmo jeito (o motor de voz local fica instalado, sem uso).
- **Você, IA, não cria a conta, não ativa o faturamento, não cola nem lê a chave** (regras 3 e 4). Explique o caminho e
  deixe a pessoa fazer.

**Como adaptar o MOTOR MORPH a este computador (vale para qualquer IA).** O ajuste é pequeno de propósito. Tudo o que
existe está nesta tabela; os comandos estão em `instalador/GUIA-DA-IA.md`.

| O que a máquina tem | O que o programa faz | O que você, IA, faz |
|---|---|---|
| Placa com menos de 6 GB | `perfil_maquina` recomenda `whisper_modelo = openai/whisper-small` | Aplique e conte que a legenda usa o modelo pequeno. |
| Placa de 6 a 7,5 GB | Só avisa (legenda no modelo pequeno e vídeos curtos) | Conte o aviso. Não grave nada por conta própria: se a pessoa quiser a legenda pequena, ela troca em Conexões > Motores no PC (campo Modelo do Whisper). |
| Placa de 8 GB ou mais | Nada a ajustar | Diga que não havia o que mudar. |
| RAM de 16 GB ou mais | O limite de memória já é o padrão (80%, sempre deixando 3 GB para o Windows) | Com 16 GB, repasse o aviso de fechar o navegador. |
| RAM de 13 a 15 GB | Pode calcular um limite menor que o padrão; se calcular, ele volta em `nao_editavel` (a tela ainda não grava esse número) | Não edite o `config.json` à mão: anote no registro (regra 5) e conte à pessoa para fechar os outros programas. |
| Placa AMD que não é a RX 7600 | A voz local na AMD só foi medida na RX 7600 | Conte que a placa dela não foi testada. Se a voz não ligar, é caso para o diagnóstico: não invente valor. |
| Placa NVIDIA | O instalador mede o codificador de vídeo sozinho (`gpu otimizar`) | Nada: confira no Passo 5. |

O que **não existe**, então não proponha: escolher à mão rodar uma etapa no processador (o modo PC fraco faz isso
sozinho, e só numa placa fora dos requisitos); trocar o motor de voz, de legenda ou de
vídeo por outro programa (a voz por API do quadro acima existe: essa você pode contar); baixar modelo que o instalador não baixa; mexer em `nucleos_cpu`, `limite_cpu_pct` ou
`max_paralelo_midia`; prometer tempo por vídeo. Se a pessoa pedir algo assim, explique que o MOTOR MORPH não tem esse
ajuste e deixe anotado no diagnóstico. No fim, conte em poucas linhas: em qual dos três perfis o computador caiu, o
que foi gravado (antes e depois) e o que ela precisa fazer (fechar programas, preferir vídeos curtos).

Pronto é: `gpu verificar` com ✓ em `placa`, `pytorch_placa`, `pytorch_voz` e `codificador`, e o diagnóstico sem
`bloqueia` nem `atrapalha`. No modo PC fraco os itens da placa saem com ✗, e isso é o esperado: pronto é o instalador
terminar com "✓ MOTOR MORPH instalada no modo PC fraco" e o diagnóstico sem `bloqueia`. No máximo três tentativas; na terceira falha, pare e gere o diagnóstico:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File instalador\diagnosticar.ps1 -Exportar
```

Sai um `.zip` na área de trabalho (relatório e registros, sem chaves nem senhas). Mostre o caminho: é ele que a
pessoa usa para pedir ajuda. Instalou? Diga para abrir pelo atalho **MOTOR MORPH** na área de trabalho (se já existia um atalho MOTOR MORPH de outra
instalação, o desta leva o nome da pasta entre parênteses, como **MOTOR MORPH (MOTOR_MORPH-Studio)**: o instalador diz o nome no fim). Depois de abrir,
a pessoa vê a placa em Ajustes > Sistema e confere a IA na tela IA de texto (botão Testar minhas IAs); os vídeos ficam na pasta
`projetos` do MOTOR MORPH.
