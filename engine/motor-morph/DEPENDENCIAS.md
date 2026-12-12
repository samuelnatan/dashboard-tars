# O que o MOTOR MORPH precisa para instalar e rodar

Este guia é para quem **não é programador**. Ele diz o que precisa existir no computador antes de instalar, o que o
instalador baixa sozinho e o que costuma atrapalhar. Uma IA que esteja ajudando você a instalar também lê este arquivo
(a última parte é para ela).

Resumo em uma linha: **Windows 10 ou 11 de 64 bits, uma placa de vídeo NVIDIA ou AMD compatível com o driver em dia,
16 GB de memória RAM, 25 GB livres no disco, internet e uma conta de IA de texto.** O resto o instalador baixa e guarda
dentro da pasta do MOTOR MORPH.

## 1. O que precisa existir no computador antes de instalar

O instalador **não instala nenhum item desta tabela**. Se faltar algo, ele para antes de baixar, ou avisa. A placa de vídeo é só recomendação: fora dela o MOTOR MORPH instala no modo PC fraco, que grava no processador, bem mais devagar, e avisa na tela.

| Item | Para que serve | O instalador confere? | O que acontece se faltar | Como conseguir |
|---|---|---|---|---|
| Windows 10 (versão 1803 ou mais nova) ou 11, de 64 bits, com PowerShell 5.1, `curl.exe` e `tar.exe` | O instalador usa o PowerShell para rodar e o `curl.exe` e o `tar.exe` para baixar e abrir arquivos. Tudo isso já vem no Windows. | **Não, no instalador de duplo clique.** Só o diagnóstico (o caminho com IA) confere a versão do Windows, os 64 bits, o `curl.exe` e o `tar.exe`. | Com o diagnóstico: ele avisa "Falta o curl.exe ou o tar.exe do Windows (Windows 10 antigo)" ou "Windows de 32 bits". No duplo clique: o instalador para com a mensagem do próprio Windows, depois de "A instalação parou:". | Atualizar o Windows pelo Windows Update. O Windows de 32 bits não serve: precisa de 10 ou 11 de 64 bits. |
| Placa de vídeo **NVIDIA** GeForce GTX 1050 Ti (4 GB) ou melhor, com driver 551.76 ou mais novo | Toda a parte pesada (voz, legenda, imagens, vídeo) roda na placa. Sem ela, só o modo PC fraco usa o processador, sempre preso a 2 núcleos. | **Sim.** Confere a placa, os 4 GB e a versão do driver. | Sem placa compatível, driver velho ou placa com menos de 4 GB: o instalador **não para**. Ele mostra um aviso amarelo com o motivo e os requisitos e instala no modo PC fraco (uns 10 GB livres): o vídeo grava no processador, bem mais devagar, e a voz vem por chave ou de um áudio seu. Depois de trocar a placa ou atualizar o driver, rode o instalador de novo para instalar o resto. | Programa NVIDIA App (Game Ready ou Studio), no site da NVIDIA. |
| Placa de vídeo **AMD** Radeon RX 7000 ou RX 9000 | Igual à NVIDIA. | **Em parte.** Só aceita RX 7000 e 9000 pelo nome. **Não confere a versão do driver nem a memória da placa.** | Placa AMD de outra série (RX 5000/6000, integrada): o mesmo aviso e o modo PC fraco. | Driver mais novo do site da AMD. Não existe uma versão mínima confirmada: use sempre a mais nova. |
| Memória RAM: 16 GB recomendados | O vídeo é montado na memória do computador. Com 13 a 15 GB grava, mas no limite. | **Sim.** | Menos de 13 GB: o instalador avisa que o vídeo grava mesmo assim, mas devagar, e que o PC pode travar enquanto grava, e segue. De 13 a 15 GB: só avisa. | Fechar outros programas ajuda, mas não aumenta a memória: abaixo de 13 GB, para gravar sem aperto, só trocando o computador ou colocando mais memória. |
| Disco livre: 25 GB para instalar, mais 10 GB para os vídeos | A instalação ocupa cerca de 15 GB; os 25 GB pedidos dão folga para os arquivos baixados, que são apagados no fim. Os vídeos ficam dentro da pasta do MOTOR MORPH. | **Sim**, no disco da pasta onde o MOTOR MORPH está. Não confere os 10 GB dos vídeos antes de instalar; avisa depois, se sobrar pouco. | Menos de 25 GB livres: "A instalação completa precisa de uns 25 GB (mais o espaço dos vídeos)." e para sem baixar nada (a do modo PC fraco, numa placa fora do mínimo, pede uns 10 GB). | Liberar espaço ou escolher outra pasta, em outro disco. |
| Internet | A instalação baixa cerca de 10 GB (de 10 minutos a 1 hora, conforme a sua conexão). | **Não confere.** | O download para no meio. Rode o instalador de novo: ele continua de onde parou. Um arquivo baixado pela metade ou estragado é apagado e baixado outra vez. | Conexão estável. Se algo bloquear algum endereço da seção 2, o download não termina. |
| Um programa de IA de texto, com a sua conta | É a "IA de texto": escreve o roteiro e a direção. Sem ele o MOTOR MORPH não escreve nem dirige. | **Não instala nem confere na instalação.** O MOTOR MORPH procura o programa quando você usa e mostra um aviso se não achar. | Por exemplo: "Claude CLI não encontrado. Instale o Claude Code ou defina 'claude_exe' em config.json." ou "Codex CLI não encontrado. Instale com 'npm i -g @openai/codex' e entre com 'codex login'." | **Claude Code** (o padrão) e **Codex** são os recomendados. Claude Code: no PowerShell, `irm https://claude.ai/install.ps1 \| iex`, depois abra `claude` uma vez e entre com a sua conta (o login é seu). O Claude Code que vem dentro do aplicativo Claude (desktop) **não vale**. O Codex (GPT) se instala com o npm que o próprio MOTOR MORPH traz, sem instalar Node: no PowerShell, `& "<pasta do MOTOR MORPH>\runtime\node\npm.cmd" install -g --prefix "$env:APPDATA\npm" @openai/codex` (a tela Início mostra esse comando pronto, com o botão Copiar comando); depois clique em Entrar na minha conta. Você só precisa de UMA IA, grátis: usa a sua assinatura. Se o instalador não achar nenhuma, termina com "PRONTO, FALTA 1 COISA: conectar uma IA de texto". O código também procura OpenCode Desktop e Antigravity (`agy`), mas isso não foi conferido nesta versão. Depois de abrir o MOTOR MORPH: IA de texto > Testar minhas IAs. |
| Pasta própria do MOTOR MORPH, nova e vazia, com 25 GB livres | O MOTOR MORPH grava tudo dentro dela: programas, modelos, projetos e vídeos. | **Em parte.** O instalador para se a pasta estiver no OneDrive. Se o caminho passar de 80 letras e o Windows não aceitar caminhos longos, avisa e segue. | OneDrive: "O MOTOR MORPH está numa pasta do OneDrive: arquivos somem, ficam só na nuvem ou travam" e para sem baixar nada. Caminho comprido: pode falhar mais tarde com "caminho não encontrado". | Veja a seção 3. |

### Opcionais

| Item | Para que serve | Se faltar |
|---|---|---|
| Git | Só para atualizar com um clique (`ATUALIZAR_MOTOR_MORPH.bat`), e só vale se a pasta veio de `git clone`. Não é preciso para instalar nem para abrir. | O atualizador diz "Falta o programa git neste PC." Quem baixou o ZIP atualiza baixando o ZIP novo e copiando por cima. Site oficial: git-scm.com. O instalador não instala o Git. |
| Chave de uma voz por API: Google Text-to-Speech, Fish Audio ou ElevenLabs | Narrar sem usar o motor de voz da placa. Serve para o PC no limite do mínimo ou quando a voz local não roda na sua placa. No Google: 1 milhão de caracteres por mês sem pagar nas vozes Chirp 3 HD e Neural2 e 4 milhões nas WaveNet e Standard, com conta do Google Cloud e faturamento ativado (cartão). | A narração usa o motor de voz local, na placa. Com a chave: cole em Conexões > Vozes por API e, no vídeo, escolha Google · API na etapa Voz. Só a narração sai da placa; a legenda e a gravação do vídeo continuam nela. Chave do Google: console.cloud.google.com/apis/credentials. |
| Navegador Brave, Edge ou Chrome | A janela do estúdio abre nele. O Edge já vem no Windows 10 e 11. | Abre no navegador padrão do Windows, sem erro. O Chrome só é achado se estiver instalado para todos os usuários do computador. |

## 2. O que o instalador baixa sozinho, para dentro da pasta

Você **não precisa instalar nada** desta tabela antes. O instalador baixa das fontes oficiais e guarda dentro da pasta do
MOTOR_MORPH (em `runtime` e em `motion_pacotes`). Nada vai para o registro do Windows. **A única coisa que fica fora da
pasta é o atalho do MOTOR MORPH na área de trabalho.**

| O que | Para que serve |
|---|---|
| Python 3.12 (o do computador não é usado) | Roda o programa. |
| PyTorch 2.9.1 para a sua placa (CUDA na NVIDIA, ROCm na AMD) | A IA roda na placa de vídeo. |
| FFmpeg (vem junto com os pacotes do Python) | Monta e codifica o vídeo na placa (NVENC na NVIDIA, AMF na AMD). |
| Node.js 22, motor de motion e navegador sem janela | Gravam os quadros dos estilos de motion. |
| GSAP 3.14.2 | Biblioteca de animação dos estilos. |
| Modelos de IA, cerca de 7 GB | Voz, legenda, juiz visual, rostos e texto nas imagens. |

Endereços que o instalador acessa (útil se o antivírus ou a rede bloquear): `api.nuget.org`, `download.pytorch.org`
(NVIDIA), `repo.radeon.com` (AMD), `nodejs.org`, o registro de pacotes do npm e do Python, o Hugging Face e o GitHub.

O instalador não pede administrador e **ninguém deve rodá-lo como administrador**.

## 3. A pasta do MOTOR_MORPH

| Regra | Por quê |
|---|---|
| Pasta **nova e vazia**, só do MOTOR MORPH. Exemplo: `C:\MOTOR_MORPH`. | Misturar com outros arquivos complica a atualização e a limpeza. |
| Num disco com **35 GB livres ou mais** (25 para instalar e 10 para os vídeos). | Veja a seção 1. |
| **Caminho curto** (menos de 80 letras). | Em caminho comprido o Windows pode falhar ao instalar o navegador e os pacotes. |
| **Fora do OneDrive.** | O instalador para: o OneDrive faz arquivos sumirem, ficarem só na nuvem ou travarem. |
| Fora de Arquivos de Programas, da Área de Trabalho e de Downloads. | O MOTOR MORPH precisa de uma pasta só dele. (Arquivos de Programas não foi conferido: veja a seção 5.) |
| Nome simples, sem acento nem espaço. | É só uma recomendação: o instalador não exige, e uma instalação de teste com acento e espaço funcionou. |
| **Não mova a pasta depois de instalada.** | Os ambientes guardam o caminho antigo e deixam de abrir. Se mudou de lugar, rode `INSTALAR_MOTOR_MORPH.bat` de novo naquela pasta. |

## 4. Coisas do Windows que atrapalham

O diagnóstico procura estas. Se achar, a IA pede o seu "sim" antes de mexer.

| O que | Por que atrapalha |
|---|---|
| Variável de ambiente `HSA_OVERRIDE_GFX_VERSION` com valor errado para a placa AMD | Um valor diferente do que a placa espera atrapalha o PyTorch da AMD. |
| Variável `PYTHONPATH` ligada | Atrapalha os ambientes do Python do MOTOR MORPH. |
| Variável `PYTHONHOME` ligada | Atrapalha os ambientes do Python do MOTOR MORPH. |
| Pasta dentro do OneDrive | Veja a seção 3. |

## 5. O que ainda não foi conferido

Estes pontos **não foram verificados**: o MOTOR MORPH não os confere, e este guia não promete solução.

- **Visual C++ da Microsoft:** nenhum arquivo do projeto fala dele. Não se sabe se falta em algum Windows.
- **Antivírus:** não se sabe se algum bloqueia o PyTorch, o Node ou o navegador sem janela. O MOTOR MORPH nunca manda desligar o antivírus.
- **Conta sem permissão de escrita no disco**, ou pasta protegida (como Arquivos de Programas): o instalador não trata esse caso e pode falhar com "acesso negado".
- **Versão mínima do PowerShell:** o código não testa; o PowerShell 5.1 que vem no Windows foi o usado na instalação de teste.
- **Pasta em rede ou disco sem letra:** o espaço livre é medido pela letra do disco.
- **Driver AMD:** não há versão mínima confirmada.
- **Acentos e espaços no caminho:** funcionaram em uma instalação de teste; em outros computadores não foi testado.

## Para a IA

Você está ajudando uma pessoa que não é programadora. Fale em português simples. As regras de segurança estão no
`INSTALAR-COM-IA.md` e valem aqui: **você nunca instala driver nem programa (Git, Claude Code, Codex, navegador)
sem o "sim" explícito da pessoa**, nunca mexe na segurança do Windows e nunca digita senha por ela. Aqui você só **lê**.

Como conferir cada item, só lendo (PowerShell):

```powershell
# Windows: versão, número da build (1803 = 17134) e 64 bits
Get-CimInstance Win32_OperatingSystem | Select-Object Caption, BuildNumber, OSArchitecture
# curl.exe e tar.exe (devem existir)
Get-Command curl.exe, tar.exe -ErrorAction SilentlyContinue | Select-Object Name, Source
# Placa de vídeo e driver (no Windows aparece o nome e a versão do driver)
Get-CimInstance Win32_VideoController | Select-Object Name, DriverVersion
# NVIDIA: versão do driver e memória da placa (só se o nvidia-smi existir)
nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv
# Memória RAM em GB
[math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB, 1)
# Discos e espaço livre em GB
Get-PSDrive -PSProvider FileSystem | Select-Object Name, @{n='LivreGB';e={[math]::Round($_.Free / 1GB, 1)}}
# Variáveis que atrapalham (devem estar vazias)
foreach ($v in 'HSA_OVERRIDE_GFX_VERSION','PYTHONPATH','PYTHONHOME') { "$v = " + [Environment]::GetEnvironmentVariable($v, 'User') + [Environment]::GetEnvironmentVariable($v, 'Machine') }
# Caminhos longos ligados no Windows (1 = ligado)
(Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -ErrorAction SilentlyContinue).LongPathsEnabled
# Programas de IA e Git
Get-Command claude, codex, agy, opencode, git -ErrorAction SilentlyContinue | Select-Object Name, Source
Test-Path "$env:USERPROFILE\.local\bin\claude.exe"
# Navegador (Edge, Chrome ou Brave para todos os usuários)
Test-Path "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "$env:ProgramFiles\BraveSoftware\Brave-Browser\Application\brave.exe"
```

Depois que a pasta existir, o `instalador\diagnosticar.ps1` mede tudo isso de uma vez, sem mudar nada.

O que dizer à pessoa, em poucas linhas, para cada item que falta:

1. O que é e para que serve, sem sigla solta.
2. Se o instalador para por causa disso ou só avisa.
3. Onde conseguir, pelo nome do site oficial (NVIDIA, AMD, Microsoft, Anthropic, OpenAI, Git).
4. Que **ela** decide e instala, e que você espera. Só depois do "sim" e da instalação feita por ela você confere de novo.

Não invente conserto: o que a seção 5 lista como não conferido você só anota e conta à pessoa.
