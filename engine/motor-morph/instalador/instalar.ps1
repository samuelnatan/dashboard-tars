# Instalador da MOTOR MORPH (Windows 10/11). Baixa tudo das fontes oficiais para dentro da pasta do MOTOR_MORPH
# (só o atalho da área de trabalho fica fora da pasta; nada no registro): Python, PyTorch da placa, FFmpeg com NVENC e AMF, Node, navegador sem janela e
# modelos. Pode rodar de novo: o que já está pronto é pulado e um download que caiu continua de onde parou.
# Downloads e instalação de pacotes usam o processador (inevitável); nada pesado roda aqui.
# A placa de vídeo NÃO para a instalação (11/12/2026): fora dos requisitos, instala no modo PC fraco ("leve": grava no processador limitado) e avisa.
# Uso: INSTALAR_MOTOR_MORPH.bat   (teste: -Placa nvidia|amd força a placa; -SoConferir só confere uma instalação pronta)
param([string]$Placa = "", [switch]$SoConferir)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$Raiz = Split-Path -Parent $PSScriptRoot
$RT = Join-Path $Raiz "runtime"
$Down = Join-Path $RT "_downloads"
New-Item -ItemType Directory -Force $RT, $Down | Out-Null
Start-Transcript -Path (Join-Path $RT "instalar.log") -Append | Out-Null

$PyBase = Join-Path $RT "python312\python.exe"
$PyMain = Join-Path $Raiz ".venv\Scripts\python.exe"
$PyGpu = Join-Path $RT "venv_gpu\Scripts\python.exe"
$PyVoz = Join-Path $RT "venv_omnivoice\Scripts\python.exe"
$Node = Join-Path $RT "node"

. (Join-Path $PSScriptRoot "venv.ps1")  # Garantir-Venv (beta F05) e Mostrar-Existente (beta F06)
. (Join-Path $PSScriptRoot "conferir_pc.ps1")  # mesmas medidas, limites e textos do diagnosticar.ps1
function Passo([string]$n, [string]$txt) { Write-Host ""; Write-Host "[$n/9] $txt" -ForegroundColor Cyan }
function Parar([string]$txt) { Write-Host ""; Write-Host "✗ $txt" -ForegroundColor Red; Stop-Transcript | Out-Null; exit 1 }
# o que a pessoa pode aceitar: sem IA, para antes de baixar; com -Placa (a IA já mediu e tem o "sim" dela), só avisa
function Barrar([string]$txt) { if ($forcada) { Write-Host "  ⚠ $txt" -ForegroundColor Yellow } else { Parar "$txt Nada foi baixado." } }
# requisitos mínimos (os mesmos de motor_morph/nucleo/requisitos.py): recomendação com aviso honesto, nunca uma trava de instalação
function Mostrar-Requisitos([string]$motivo, [bool]$leve) {
    Write-Host ""
    Write-Host "  ⚠ ESTA PLACA DE VÍDEO NÃO ESTÁ NOS REQUISITOS MÍNIMOS DO MOTOR MORPH" -ForegroundColor Yellow
    Write-Host "    Motivo: $motivo" -ForegroundColor Yellow
    Write-Host "    O que o MOTOR MORPH pede: Windows 10 ou 11 de 64 bits; placa AMD Radeon RX 7000/9000 ou NVIDIA GeForce GTX 1050 Ti com 4 GB ou melhor" -ForegroundColor Yellow
    Write-Host "    (na NVIDIA, driver 551.76 ou mais novo); 16 GB de memória RAM (com menos de 13 GB grava devagar e o PC pode travar); 25 GB livres no disco." -ForegroundColor Yellow
    if ($leve) {
        Write-Host "    O que acontece agora: a instalação segue no MODO PC FRACO. O MOTOR MORPH monta o vídeo no processador e grava o arquivo no chip de vídeo do PC" -ForegroundColor Yellow
        Write-Host "    (sempre limitado a 2 núcleos, para o PC não travar), bem mais devagar: um vídeo de 10 minutos leva de 1 a 3 horas. A voz local não roda aqui:" -ForegroundColor Yellow
        Write-Host "    narre com a voz grátis do Google (Gemini, chave em aistudio.google.com/apikey), outra voz por chave ou um áudio seu. Depois de trocar a placa ou atualizar o driver, rode o instalador de novo: ele instala o resto." -ForegroundColor Yellow
    } else {
        Write-Host "    Instalação completa pedida com -Placa (teste): ela pode não gravar vídeo nesta placa." -ForegroundColor Yellow
    }
}
# grava no config.json se a placa serve (placa_compativel) e por que não (placa_aviso); o estúdio lê isto para avisar na tela.
# Placa fora do mínimo = modo PC fraco ligado e o juiz de imagens (só da placa) desligado (motor_morph/nucleo/pc_fraco.py, 11/12)
function Gravar-Placa([bool]$compat, [string]$motivo) {
    $env:MOTOR_MORPH_INST_COMPAT = if ($compat) { "1" } else { "0" }
    $env:MOTOR_MORPH_INST_AVISO = $(if ($compat) { "" } else { $motivo })
    Rodar $PyMain @("-c", "import json,os,pathlib,sys; a=pathlib.Path(sys.argv[1]); c=json.loads(a.read_text(encoding='utf-8')) if a.exists() else {}; c.update(beta=True, placa=sys.argv[2], placa_compativel=os.environ.get('MOTOR_MORPH_INST_COMPAT')=='1', placa_aviso=os.environ.get('MOTOR_MORPH_INST_AVISO',''), modo_pc_fraco=os.environ.get('MOTOR_MORPH_INST_COMPAT')!='1', juiz_gpu=os.environ.get('MOTOR_MORPH_INST_COMPAT')=='1', **({'voz_motor': 'gemini_tts'} if os.environ.get('MOTOR_MORPH_INST_COMPAT')!='1' and c.get('voz_motor', 'vozlab')=='vozlab' else {})); a.write_text(json.dumps(c, ensure_ascii=False, indent=2), encoding='utf-8')", (Join-Path $Raiz "config.json"), $Placa)
}
function Pasta-Do-Atalho([string]$lnk) {  # pasta de trabalho de um atalho ("" se não existe ou está vazia)
    if (-not (Test-Path -LiteralPath $lnk)) { return "" }
    try { return ([string](New-Object -ComObject WScript.Shell).CreateShortcut($lnk).WorkingDirectory).TrimEnd("\") }
    catch { return "" }  # atalho ilegível conta como de outra instalação: fica como está
}
function Rodar([string]$exe, [string[]]$argumentos) {
    & $exe @argumentos
    if ($LASTEXITCODE) { throw "falhou ($LASTEXITCODE): $exe $($argumentos -join ' ')" }
}
# B20 (Beta): resumo oficial de cada download grande (NuGet: SHA512 do pacote; Node: SHASUMS256.txt; PyTorch: o
# sha256 do índice download.pytorch.org; ROCm: medido da fonte oficial em 10/11, o repo.radeon.com não publica)
$Resumo = @{
    "python.3.12.10.nupkg" = "bbda4dcf688a94211b62d50968a91b38f305d0b8d1ecd90269f74a86f8a0a4fcebb7ca162a0753a47691eb3df0c964009bd3d8194c6fd19afae8d5fd01e1cc0f"
    "node-v22.23.4-win-x64.zip" = "cbc74b5e0982c9dbb41525fd8fb5dcd32fbee237863f7829072f4639a1ce5f20"
    "torch-2.9.1+cu128-cp312-cp312-win_amd64.whl" = "3a01f0b64c10a82d444d9fd06b3e8c567b1158b76b2764b8f51bfd8f535064b0"
    "torchvision-0.24.1+cu128-cp312-cp312-win_amd64.whl" = "33ecea57afa1daeedfed443a8a0cb8e4b0b403fdf18c2a328ba6f9069d403384"
    "torchaudio-2.9.1+cu128-cp312-cp312-win_amd64.whl" = "88896c7bfa486102439fab6c85ac834176617e9c06eb0be9074c07ee1183b47d"
    "torch-2.9.1+cu126-cp312-cp312-win_amd64.whl" = "f2f1c68c7957ed8b6b56fc450482eb3fa53947fb74838b03834a1760451cf60f"
    "torchvision-0.24.1+cu126-cp312-cp312-win_amd64.whl" = "54c1902bad62bd113f66dd3cc0368aa4d0005837100d3ab9dc823aebf945ead0"
    "torchaudio-2.9.1+cu126-cp312-cp312-win_amd64.whl" = "7ba65b9bdf3fb124689c8f9050ff2cd0697f8083dd5e64b47a75e7b797418448"
    "torch-2.9.1+cpu-cp312-cp312-win_amd64.whl" = "a4e06b4f441675d26b462123c8a83e77c55f1ec8ebc081203be2db1ea8054add"
    "torchvision-0.24.1+cpu-cp312-cp312-win_amd64.whl" = "af904a34b563c302fa4583a4746f3108bafdc5823a67c912d6023a8fe9b01c51"
    "torchaudio-2.9.1+cpu-cp312-cp312-win_amd64.whl" = "53dd3155b794019e8de2dc49d044f410e6bce081d23a0e6548c156f37dfc9d0d"
    "rocm_sdk_core-7.2.1-py3-none-win_amd64.whl" = "f68989d48df71cbfc3cb68bf705dc37c0f56e9666feddb59a1a0f5ff7539fe1c"
    "rocm_sdk_libraries_custom-7.2.1-py3-none-win_amd64.whl" = "c7fe0b0731af8896093ff69e11496830d3cb6a4aed73e895c60b7cbdc200be92"
    "rocm-7.2.1.tar.gz" = "9084902eaa69213a00a90784ad89e6e5fe73c702df0cc6cc3a70d777c7a6142b"
    "torch-2.9.1+rocm7.2.1-cp312-cp312-win_amd64.whl" = "e88bf270163b48f7f27f7ea3db5ffb3be4ba107301933022bcb3c6ddedfeeabb"
    "torchvision-0.24.1+rocm7.2.1-cp312-cp312-win_amd64.whl" = "b5c34d76a2f01fb97e1e0f224bd97fc3a58ec1ee1ef2376af2d72086e9aca34c"
    "torchaudio-2.9.1+rocm7.2.1-cp312-cp312-win_amd64.whl" = "62835605995c7812a3224733abf08e222afddb7a487c493521e613ca46e578ab"
}
function Baixar([string]$url, [string]$nome) {
    $arq = Join-Path $Down $nome
    if (-not (Test-Path $arq)) {
        Write-Host "  baixando $nome…"
        & curl.exe -L --fail --retry 5 --retry-delay 5 -C - --progress-bar -o "$arq.parcial" $url  # -C -: continua download que caiu
        if ($LASTEXITCODE) { throw "download falhou: $url" }
        $esperado = $Resumo[$nome]
        if (-not $esperado) { throw "sem resumo conferido para $nome (B20): atualize a lista `$Resumo do instalador" }
        $alg = if ($esperado.Length -eq 128) { "SHA512" } else { "SHA256" }
        if ((Get-FileHash "$arq.parcial" -Algorithm $alg).Hash -ne $esperado) {
            Remove-Item "$arq.parcial" -Force
            throw "o arquivo baixado não é o original ($nome, $alg diferente): apagado; rode o instalador de novo"
        }
        Move-Item "$arq.parcial" $arq
    } else {  # já baixado antes (outra tentativa): confere o resumo de novo antes de usar
        $esperado = $Resumo[$nome]
        $alg = if ($esperado.Length -eq 128) { "SHA512" } else { "SHA256" }
        if (-not $esperado -or (Get-FileHash $arq -Algorithm $alg).Hash -ne $esperado) {
            Remove-Item $arq -Force
            throw "o arquivo $nome que já estava baixado não confere com o original: apagado; rode o instalador de novo"
        }
    }
    return $arq
}

try {
    # ---------------------------------------------------------------- 1. placa de vídeo
    Passo 1 "Procurando a placa de vídeo"
    $nomes = @(Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name })
    Write-Host "  o Windows vê: $($nomes -join ' · ')"
    $forcada = [bool]$Placa  # -Placa: testador ou IA que já mediu; força a instalação completa mesmo com a placa fora do mínimo
    if ($forcada -and $Placa -notin @("nvidia", "amd")) { Parar "-Placa só aceita nvidia ou amd." }
    if (-not $Placa) {
        $todos = ($nomes -join " ").ToLower()
        if ($todos -match "nvidia") { $Placa = "nvidia" } elseif ($todos -match "amd|radeon") { $Placa = "amd" }
    }
    # a placa não para a instalação: fora do mínimo, instala no modo PC fraco e avisa
    $Compativel = $true; $Motivo = ""; $Antiga = $false; $VramMB = 0
    if ($Placa -notin @("nvidia", "amd")) {
        $Compativel = $false; $Motivo = "o Windows não mostra nenhuma placa NVIDIA nem AMD Radeon neste PC."
        $Placa = "nenhuma"
    } elseif ($Placa -eq "nvidia") {
        $smi = Get-Command nvidia-smi.exe -ErrorAction SilentlyContinue
        $driver = ""
        if ($smi) { try { $driver = ([string](& $smi.Source --query-gpu=driver_version --format=csv,noheader | Select-Object -First 1)).Trim() } catch { } }
        # 551.76: mínimo do NVENC do FFmpeg 7.1 (nv-codec-headers 12.2); o PyTorch CUDA 12.8 roda nele pela compatibilidade 12.x
        # nvidia-smi com driver quebrado imprime uma frase no lugar do número: só vale o que começa com versão
        $okDriver = $driver -match '^\d+\.\d+'
        if (-not $okDriver -or [double]$Matches[0] -lt 551.76) {
            $Compativel = $false
            $Motivo = "o driver da NVIDIA ($(if ($okDriver) { $driver } else { 'não achado' })) é antigo ou não foi achado: o MOTOR MORPH precisa do 551.76 ou mais novo (atualize pela NVIDIA App)."
        } else { Write-Host "  ✓ NVIDIA, driver $driver" }
        if ($smi) {
            # o PyTorch CUDA 12.8 não traz mais Pascal (GTX 10, compute 6.x) nem Volta (7.0): essas placas usam o CUDA 12.6
            $cc = ""
            try {
                $cc = ([string](& $smi.Source --query-gpu=compute_cap --format=csv,noheader 2>$null | Select-Object -First 1)).Trim()
                $VramMB = [int](([string](& $smi.Source --query-gpu=memory.total --format=csv,noheader,nounits 2>$null | Select-Object -First 1)).Trim())
            } catch { }
            $Antiga = ($cc -match "^\d+\.\d+$") -and ([double]$cc -lt 7.5)
        }
        $vramGB = [math]::Round($VramMB / 1024, 1)
        if ($Compativel -and $VramMB -and $vramGB -lt $VRAM_MINIMA_GB) {
            $Compativel = $false
            $p = Ler-Problema "placa_com_menos_de_4gb"
            $Motivo = "$($p.sintoma) Esta tem $("{0:N1}" -f $vramGB) GB. $($p.causa)"
        }
        if ($Antiga) { Write-Host "  ✓ placa antiga (compute $cc, $VramMB MB): PyTorch CUDA 12.6" -ForegroundColor Yellow }
    } else {
        # a Beta só foi testada na RX 7000/9000 (mesma regra de Familia no diagnosticar.ps1); o ROCm do Windows só traz código para elas
        if (-not ($nomes -match "RX\s*[79]\d\d\d")) {
            $Compativel = $false
            $Motivo = "a placa AMD ($($nomes -join ' · ')) não é uma Radeon RX 7000 nem RX 9000, as únicas que o ROCm do Windows atende nesta versão (a placa integrada e a RX 6000 ou mais antiga ficam de fora)."
        }
        # memória da placa pelo registro do driver (o Win32_VideoController para em 4 GB), a mesma fonte de motor_morph/nucleo/util.py
        Get-ItemProperty "HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\0*" -ErrorAction SilentlyContinue |
            Where-Object { $_.DriverDesc -match "AMD|Radeon" } | ForEach-Object {
                $q = $_."HardwareInformation.qwMemorySize"
                if ($q -is [byte[]]) { $q = [BitConverter]::ToInt64(($q + (New-Object byte[] 8))[0..7], 0) }
                if ($q) { $VramMB = [math]::Max($VramMB, [int]([double]$q / 1MB)) }
            }
        Write-Host "  AMD (ROCm + AMF), $VramMB MB de memória na placa"
        $env:ROCM_SDK_TARGET_FAMILY = "custom"  # única família do ROCm no Windows: evita o aviso "offload-arch" a cada import do torch
    }
    # Leve = modo PC fraco: PyTorch do processador, sem a voz local e, dos modelos, só os detectores de cabeça (rodar de novo depois de trocar a placa)
    # -SoConferir de uma instalação completa que já existe (feita com -Placa) continua conferindo tudo; a marca é a voz
    # local, porque o modo PC fraco também cria o venv_gpu
    $Leve = (-not $Compativel) -and (-not $forcada) -and -not ($SoConferir -and (Test-Path $PyVoz))
    if (-not $Compativel) { Mostrar-Requisitos $Motivo $Leve }
    Write-Host "  O que já existe no seu PC:"
    Mostrar-Existente
    $livre = [math]::Round((Get-PSDrive ($Raiz.Substring(0, 1))).Free / 1GB, 1)
    $precisoGB = if ($Leve) { 10 } else { 25 }
    if (-not $SoConferir -and $livre -lt $precisoGB) {
        Parar "Só $("{0:N1}" -f $livre) GB livres no disco $($Raiz.Substring(0, 1)):. A instalação $(if ($Leve) { 'do modo PC fraco' } else { 'completa' }) precisa de uns $precisoGB GB (mais o espaço dos vídeos)."
    }
    # atalho da área de trabalho: o MOTOR_MORPH.lnk de outra instalação não é tocado (nome alternativo); -SoConferir só procura o que existe
    $Mesa = [Environment]::GetFolderPath("Desktop")
    $PastaAtual = $Raiz.TrimEnd("\")
    $NomeAtalho = "MOTOR MORPH"
    $PastaAntiga = Pasta-Do-Atalho (Join-Path $Mesa "MOTOR_MORPH.lnk")
    if ($SoConferir) {
        $NomeAtalho = $null
        foreach ($l in @(Get-ChildItem -LiteralPath $Mesa -Filter "MOTOR MORPH*.lnk" -ErrorAction SilentlyContinue)) { if (-not $NomeAtalho -and (Pasta-Do-Atalho $l.FullName) -ieq $PastaAtual) { $NomeAtalho = $l.BaseName } }
    } elseif ((Test-Path -LiteralPath (Join-Path $Mesa "MOTOR_MORPH.lnk")) -and $PastaAntiga -ine $PastaAtual) {
        $NomeAtalho = "MOTOR MORPH ($((Split-Path $PastaAtual -Leaf) -replace '[\\/:*?"<>|]', ''))"  # o nome da pasta diz qual instalação o atalho abre
    }
    if (-not $SoConferir) {  # memória e pasta, pelas regras do catálogo (as mesmas do diagnosticar.ps1)
        $Medida = @{ ram_gb = (Medir-RamGB); pasta = @{ onedrive = (Testar-OneDrive $Raiz); tamanho = $Raiz.Length }
                     windows = @{ caminhos_longos = (Testar-CaminhosLongos) } }
        if ($Medida.ram_gb -lt 13) {  # motor_morph/nucleo/perfil_maquina.py: com menos, o Windows e a gravação não cabem juntos
            Write-Host "  ⚠ Este PC tem $("{0:N1}" -f $Medida.ram_gb) GB de memória RAM. O recomendado é 16 GB ou mais (a partir de 13 GB grava sem aperto). Com menos, o MOTOR MORPH grava mesmo assim, mas a gravação fica lenta e o PC pode travar enquanto grava. A instalação segue." -ForegroundColor Yellow
        } elseif ($p = Achar-Problema "pouca_memoria" $Medida) {
            Write-Host "  ⚠ $($p.sintoma) Este PC tem $("{0:N1}" -f $Medida.ram_gb) GB. $($p.correcao)" -ForegroundColor Yellow
        }
        if ($p = Achar-Problema "pasta_onedrive" $Medida) { Barrar "$($p.sintoma) $($p.causa) $($p.correcao)" }
        if ($p = Achar-Problema "caminho_longo" $Medida) {
            Write-Host "  ⚠ $($p.sintoma) $($p.correcao) A instalação segue: se parar com esse erro, mova a pasta e rode de novo." -ForegroundColor Yellow
        }
    }

    if (-not $SoConferir) {
        # ------------------------------------------------------------ 2. Python 3.12 (pacote oficial do python.org no NuGet)
        Passo 2 "Python 3.12"
        if (-not (Test-Path $PyBase)) {
            $pkg = Baixar "https://api.nuget.org/v3-flatcontainer/python/3.12.10/python.3.12.10.nupkg" "python.3.12.10.nupkg"
            $tmp = Join-Path $Down "python_pkg"
            New-Item -ItemType Directory -Force $tmp | Out-Null
            Rodar "tar.exe" @("-xf", $pkg, "-C", $tmp)
            Move-Item (Join-Path $tmp "tools") (Join-Path $RT "python312")
            Remove-Item $tmp -Recurse -Force
            & $PyBase -m ensurepip --upgrade | Out-Null  # a saída do ensurepip só confunde; o erro continua parando
            if ($LASTEXITCODE) { throw "falhou ($LASTEXITCODE): ensurepip" }
        }
        Rodar $PyBase @("-m", "pip", "install", "--quiet", "--no-cache-dir", "--disable-pip-version-check", "--no-warn-script-location", "--upgrade", "pip")

        # ------------------------------------------------------------ 3. PyTorch da placa, um só no Python base
        Passo 3 $(if ($Leve) { "PyTorch do processador (modo PC fraco, ~200 MB)" } else { "PyTorch para $Placa (o maior download: ~2,7 GB na NVIDIA, ~2 GB na AMD)" })
        if ($Leve -or $Placa -eq "nvidia") {
            # mesmas versões; só a variante muda (CUDA na NVIDIA; no modo PC fraco, a do processador)
            $cu = if ($Leve) { "cpu" } elseif ($Antiga) { "cu126" } else { "cu128" }
            $sufixo = $cu
            $base = "https://download.pytorch.org/whl/$cu"
            $rodas = @("torch-2.9.1%2B$cu-cp312-cp312-win_amd64.whl", "torchvision-0.24.1%2B$cu-cp312-cp312-win_amd64.whl",
                       "torchaudio-2.9.1%2B$cu-cp312-cp312-win_amd64.whl")
        } else {
            $base = "https://repo.radeon.com/rocm/windows/rocm-rel-7.2.1"
            $sufixo = "rocm7.2.1"
            $rodas = @("rocm_sdk_core-7.2.1-py3-none-win_amd64.whl", "rocm_sdk_libraries_custom-7.2.1-py3-none-win_amd64.whl",
                       "rocm-7.2.1.tar.gz", "torch-2.9.1%2Brocm7.2.1-cp312-cp312-win_amd64.whl",
                       "torchvision-0.24.1%2Brocm7.2.1-cp312-cp312-win_amd64.whl", "torchaudio-2.9.1%2Brocm7.2.1-cp312-cp312-win_amd64.whl")
        }
        # rodar de novo (depois de atualizar) não baixa o que já está instalado: o passo 9 apaga os arquivos baixados,
        # e sem esta conferência os ~2 GB vinham outra vez
        $tem = & $PyBase -c "import importlib.util as u, importlib.metadata as m; print(' '.join(m.version(p) if u.find_spec(p) else '-' for p in ('torch', 'torchvision', 'torchaudio')))"
        if ("$tem".Trim() -eq "2.9.1+$sufixo 0.24.1+$sufixo 2.9.1+$sufixo") {
            Write-Host "  ✓ o PyTorch desta placa já está instalado nesta pasta: nada a baixar"
        } else {
            $arqs = $rodas | ForEach-Object { Baixar "$base/$_" ($_ -replace "%2B", "+") }
            Rodar $PyBase (@("-m", "pip", "install", "--quiet", "--no-cache-dir", "--no-warn-script-location", "--disable-pip-version-check") + $arqs)
        }

        # ------------------------------------------------------------ 4. ambientes do MOTOR_MORPH
        Passo 4 "Ambientes do MOTOR MORPH (interface, placa e voz)"
        Write-Host "  instalando o ambiente principal (interface e ferramentas)…"
        $null = Garantir-Venv $PyBase (Join-Path $Raiz ".venv")  # F05: sem pip é consertado ou recriado
        Rodar $PyMain @("-m", "pip", "install", "--quiet", "--no-cache-dir", "--no-warn-script-location", "--disable-pip-version-check", "-r", (Join-Path $Raiz "requirements.txt"))
        if ($Leve) { Write-Host "  (modo PC fraco: o ambiente da voz local é pulado; ela só roda na placa)" }
        $Ambientes = @(@{py = $PyGpu; dir = "venv_gpu"; req = "requisitos_gpu.txt"; msg = $(if ($Leve) { "instalando o ambiente de cálculo (cenas, áudio e legenda no processador)…" } else { "instalando o ambiente da placa de vídeo (legenda, rostos e texto nas imagens)…" })})
        if (-not $Leve) { $Ambientes += @{py = $PyVoz; dir = "venv_omnivoice"; req = "requisitos_omnivoice.txt"; msg = "instalando o ambiente da voz (é o mais demorado: pode levar vários minutos e não está travado)…"} }
        foreach ($v in $Ambientes) {
            Write-Host "  $($v.msg)"
            # --system-site-packages: os dois enxergam o PyTorch do Python base (economiza ~5 GB)
            $null = Garantir-Venv $PyBase (Join-Path $RT $v.dir) -Sistema
            Rodar $v.py @("-m", "pip", "install", "--quiet", "--no-cache-dir", "--no-warn-script-location", "--disable-pip-version-check", "-r", (Join-Path $PSScriptRoot $v.req))
        }
        Write-Host "  instalando o detector de rostos…"
        Rodar $PyGpu @("-m", "pip", "install", "--quiet", "--no-cache-dir", "--no-warn-script-location", "--disable-pip-version-check", "--no-deps", "facenet-pytorch==2.6.0")
        # detecção de cabeças na placa (DirectML: AMD e NVIDIA); pasta própria para não brigar com outro ONNX Runtime
        Rodar $PyGpu @("-m", "pip", "install", "--quiet", "--no-cache-dir", "--no-warn-script-location", "--disable-pip-version-check", "--no-deps", "--upgrade", "--target", (Join-Path $RT "ort_dml"), "onnxruntime-directml==1.24.4")

        # ------------------------------------------------------------ 5. Node + motor HTML + navegador sem janela
        Passo 5 "Node, motor HTML e navegador sem janela"
        if (-not (Test-Path (Join-Path $Node "node.exe"))) {
            $z = Baixar "https://nodejs.org/dist/v22.23.4/node-v22.23.4-win-x64.zip" "node-v22.23.4-win-x64.zip"
            Rodar "tar.exe" @("-xf", $z, "-C", $Down)
            Move-Item (Join-Path $Down "node-v22.23.4-win-x64") $Node
        }
        $env:Path = "$Node;$env:Path"
        $env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $RT "ms-playwright"
        $env:npm_config_cache = Join-Path $Down "npm_cache"  # o cache do npm fica na pasta que o passo 9 apaga, não no perfil do Windows
        $env:npm_config_update_notifier = "false"  # sem o aviso em inglês de "nova versão do npm"
        Push-Location (Join-Path $Raiz "motor_html")
        try {
            Rodar (Join-Path $Node "npm.cmd") @("ci", "--no-audit", "--no-fund")
            # o playwright-core que o npm ci acabou de pôr já sabe baixar o navegador (mesma versão do package.json)
            Rodar (Join-Path $Node "node.exe") @("node_modules\playwright-core\cli.js", "install", "chromium-headless-shell")
        } finally { Pop-Location }
        # GSAP: os estilos de motion animam com ele (na gratuita, todos). Tem licença própria (licencas/GSAP.md) e por isso não vem no
        # repositório público: sai do pacote oficial do npm, na versão que os estilos usam; o npm confere a assinatura
        # do registro (integrity). A versão paga já traz os arquivos e pula este trecho.
        $Vendor = Join-Path $Raiz "motion_pacotes\_vendor"
        $Gsap = @("gsap.min.js", "DrawSVGPlugin.min.js", "MotionPathPlugin.min.js", "SplitText.min.js")
        if ($Gsap | Where-Object { -not (Test-Path (Join-Path $Vendor $_)) }) {
            Write-Host "  baixando o GSAP 3.14.2 (biblioteca de animação dos estilos)…"
            $TmpGsap = Join-Path $Down "gsap"
            New-Item -ItemType Directory -Force $TmpGsap, $Vendor | Out-Null
            Push-Location $TmpGsap
            try { Rodar (Join-Path $Node "npm.cmd") @("pack", "gsap@3.14.2", "--silent", "--no-audit", "--no-fund") } finally { Pop-Location }
            Rodar "tar.exe" @("-xzf", (Join-Path $TmpGsap "gsap-3.14.2.tgz"), "-C", $TmpGsap)
            foreach ($a in $Gsap) { Copy-Item (Join-Path $TmpGsap "package\dist\$a") (Join-Path $Vendor $a) -Force }
        }

        # ------------------------------------------------------------ 6. modelos
        Passo 6 "Modelos de IA (voz, legenda, juiz visual, rostos e texto nas imagens) — ~7 GB"
        $env:PYTHONIOENCODING = "utf-8"
        if ($Leve) {
            Write-Host "  (modo PC fraco: só os detectores de cabeça, 4 MB; a voz local e o juiz de imagens são da placa. Sem a chave do Gemini ou do Groq, a legenda baixa o Whisper pequeno, ~1 GB, no primeiro vídeo)"
            Rodar $PyGpu @((Join-Path $PSScriptRoot "baixar_modelos.py"), "--leve")
        } else { Rodar $PyGpu @((Join-Path $PSScriptRoot "baixar_modelos.py")) }

        # ------------------------------------------------------------ 7. configuração (sem chaves: cada amigo usa o login da própria IA)
        Passo 7 "Configuração"
        Gravar-Placa (-not $Leve) $Motivo  # placa_compativel e placa_aviso (rodar de novo numa placa boa grava true; forçada vale true até a sonda do passo 8 dizer o contrário)
        if (Test-Path (Join-Path $Raiz "pacotes/vozes-prontas.zip")) {  # versão grátis: as 10 vozes vêm no repositório (não é download)
            Push-Location $Raiz
            # as vozes são um extra: se o pacote falhar, a instalação segue e avisa (dá para importar depois, na tela Voz)
            try { Rodar $PyMain @("-c", "from motor_morph.nucleo.voz.omnivoice import vozes; print('  vozes prontas novas na biblioteca:', vozes.importar_prontas())") }
            catch { Write-Host "  ⚠ As vozes prontas não entraram ($($_.Exception.Message)). Depois, na tela Voz: Importar pacote .zip com pacotes\vozes-prontas.zip." -ForegroundColor Yellow }
            finally { Pop-Location }
        }
        if ($NomeAtalho -ne "MOTOR MORPH") {
            $onde = if ($PastaAntiga) { $PastaAntiga } else { "pasta não informada" }
            Write-Host "  ⚠ Já existe um atalho MOTOR MORPH que abre outra instalação ($onde). Ele ficou como estava. O atalho desta instalação se chama '$NomeAtalho'." -ForegroundColor Yellow
        }
        $atalho = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $Mesa "$NomeAtalho.lnk"))
        $atalho.TargetPath = Join-Path $Raiz "ABRIR_ESTUDIO.bat"
        $atalho.Arguments = ""  # um atalho regravado por cima não pode manter os argumentos de outra instalação
        $atalho.WorkingDirectory = $Raiz
        $atalho.IconLocation = Join-Path $Raiz "motor_morph.ico"
        $atalho.Save()
    }

    # ---------------------------------------------------------------- 8. conferência dos dois ambientes (conflito de versão)
    Passo 8 "Conferindo os ambientes e ajustando para a sua placa"
    $SemPlaca = $false  # só vira verdadeiro numa instalação completa forçada (-Placa) em que a placa não responde
    if ($Leve) {  # modo PC fraco: o ambiente de cálculo abre o PyTorch do processador, e o FFmpeg acha o chip que grava
        $ErrorActionPreference = "Continue"
        $saida = (& $PyGpu -m pip check 2>&1 | Out-String)
        $ErrorActionPreference = "Stop"
        $ruins = @($saida -split "`r?`n" | Where-Object { $_ -and $_ -notmatch "^facenet-pytorch|No broken requirements" })
        if ($ruins.Count) { throw "conflito de versão em $PyGpu :`n$($ruins -join "`n")" }
        Rodar $PyGpu @("-c", "import torch, transformers, cv2; torch.ones(8).sum()")
        Push-Location $Raiz
        try { Rodar $PyMain @("-c", "from motor_morph.nucleo.pc_fraco import gravador; print('  ✓ modo PC fraco: o vídeo grava no', gravador()['nome'])") }
        finally { Pop-Location }
    } else {
        foreach ($py in @($PyGpu, $PyVoz)) {
            $ErrorActionPreference = "Continue"  # no PowerShell 5.1, texto do pip no canal de erro viraria exceção
            $saida = (& $py -m pip check 2>&1 | Out-String)
            $ErrorActionPreference = "Stop"
            $ruins = @($saida -split "`r?`n" | Where-Object { $_ -and $_ -notmatch "^facenet-pytorch|No broken requirements" })
            if ($ruins.Count) { throw "conflito de versão em $py :`n$($ruins -join "`n")" }
        }
        Rodar $PyGpu @("-c", "import transformers, easyocr, facenet_pytorch, cv2")
        # o pydub, dentro do omnivoice, avisa que não acha o ffmpeg do PATH; ele só mexe em áudio na memória, então só essa frase é calada
        Rodar $PyVoz @("-W", "ignore:Couldn't find ffmpeg or avconv:RuntimeWarning", "-c", "import omnivoice, fastapi, uvicorn, transformers")
        # sonda de verdade: um kernel pequeno na placa (instalador\sonda_placa.py); a linha "SEM PLACA" é a que o diagnóstico procura
        foreach ($py in @($PyGpu, $PyVoz)) {
            $ErrorActionPreference = "Continue"
            $saida = (& $py (Join-Path $PSScriptRoot "sonda_placa.py") 2>&1 | Out-String).Trim()
            $codigo = $LASTEXITCODE  # qualquer saída que não seja 0 (inclusive queda do programa) conta como placa que não responde
            $ErrorActionPreference = "Stop"
            Write-Host $saida
            if ($codigo -and -not $SemPlaca) {
                if ($Compativel) { throw "falhou ($codigo): o PyTorch não roda na placa ($py)" }
                $SemPlaca = $true  # placa fora do mínimo e instalação forçada: não é erro, vira aviso na tela do estúdio
            }
        }
        if ($SemPlaca) {
            $Motivo = "$Motivo O PyTorch instalado não conseguiu rodar nesta placa."
            if (-not $SoConferir) { Gravar-Placa $false $Motivo }
            Write-Host "  ⚠ o PyTorch não roda nesta placa: o MOTOR MORPH liga o modo PC fraco (grava sem a placa, bem mais devagar)." -ForegroundColor Yellow
        } else {
            $enc = if ($Placa -eq "nvidia") { "h264_nvenc" } else { "h264_amf" }
            $ff = (& $PyMain -c "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())").Trim()
            if (-not ((& $ff -hide_banner -encoders) -match $enc)) { throw "o FFmpeg não tem o codificador $enc" }
            Write-Host "  ✓ FFmpeg com $enc"
        }
    }
    $faltaGsap = @("gsap.min.js", "DrawSVGPlugin.min.js", "MotionPathPlugin.min.js", "SplitText.min.js") |
        Where-Object { -not (Test-Path (Join-Path $Raiz "motion_pacotes\_vendor\$_")) }
    if ($faltaGsap) { throw "falta o GSAP em motion_pacotes\_vendor ($($faltaGsap -join ', ')): os estilos de motion não gravariam" }
    Write-Host "  ✓ GSAP dos estilos"
    # ajuste da placa (guias/otimizar-gpu.md): AMD = caminho já medido; NVIDIA = mede os presets do NVENC e grava o melhor
    if ($SoConferir) {  # auditoria do amigo: só conferir não mexe no ajuste da placa (a otimização usa a placa)
        Write-Host "  (só conferindo: o ajuste da placa não roda; para refazer, rode o instalador sem -SoConferir)"
    } elseif ($Leve -or $SemPlaca) {
        Write-Host "  (o ajuste da placa não roda: esta placa não grava vídeo no MOTOR MORPH; o modo PC fraco grava sem ela)"
    } else {
        Push-Location $Raiz
        try { Rodar $PyMain @("-m", "motor_morph", "gpu", "otimizar") } finally { Pop-Location }
    }

    # ---------------------------------------------------------------- 9. limpeza
    Passo 9 "Limpando os arquivos baixados"
    if (-not $SoConferir) {
        Remove-Item $Down -Recurse -Force -ErrorAction SilentlyContinue
        Remove-Item (Join-Path $RT "modelos\xet") -Recurse -Force -ErrorAction SilentlyContinue  # cache de download do Hugging Face
    }
    $gb = [math]::Round(((Get-ChildItem $Raiz -Recurse -File -Force -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum) / 1GB, 1)
    Write-Host ""
    $abrir = if ($NomeAtalho) { "Abra pelo atalho '$NomeAtalho' na área de trabalho." } else { "Abra por ABRIR_ESTUDIO.bat, nesta pasta." }
    if ($SemPlaca) {
        Write-Host "✓ MOTOR MORPH instalada ($gb GB), mas o PyTorch não roda nesta placa: ela fica no modo PC fraco (grava sem a placa, bem mais devagar). $abrir" -ForegroundColor Green
        Mostrar-Requisitos $Motivo $false
    } elseif (-not $Leve) {
        Write-Host "✓ MOTOR MORPH instalada ($gb GB). $abrir" -ForegroundColor Green
        Write-Host "  Depois de abrir, veja a placa em Ajustes > Sistema e confira a sua IA na tela IA de texto (Testar minhas IAs)."
    } else {
        Write-Host "✓ MOTOR MORPH instalada no modo PC fraco ($gb GB): grava vídeo sem a placa, bem mais devagar. $abrir" -ForegroundColor Green
        Mostrar-Requisitos $Motivo $true
    }
    # sem IA de texto o MOTOR MORPH abre mas não escreve roteiro: avisa agora, em vez de a pessoa descobrir no meio do primeiro vídeo
    $temIA = (Get-Command claude -ErrorAction SilentlyContinue) -or (Test-Path (Join-Path $env:USERPROFILE ".local\bin\claude.exe")) -or
             (Get-Command codex -ErrorAction SilentlyContinue) -or (Test-Path (Join-Path $env:APPDATA "npm\codex.cmd"))
    if (-not $temIA) {
        Write-Host ""
        Write-Host "PRONTO, FALTA 1 COISA: conectar uma IA de texto. Abra o MOTOR MORPH: a tela Inicio mostra o botao que resolve." -ForegroundColor Yellow
    }
    # relatório do PC (pedido de 11/12): o que foi medido, o veredito e o passo a passo (motor_morph/nucleo/relatorio_pc.py).
    # Sai com 3 quando há ajuste que não pede chave: o "Aplicar" pergunta antes. Falhar aqui não desfaz a instalação.
    Write-Host ""
    $RelPC = Join-Path $Raiz "RELATORIO_DO_PC.txt"
    $env:PYTHONIOENCODING = "utf-8"
    $codConsole = [Console]::OutputEncoding
    Push-Location $Raiz
    try {
        [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false  # acentos certos mesmo fora do .bat (chcp 65001)
        & $PyMain -m motor_morph.nucleo.relatorio_pc --gravar $RelPC
        $cod = $LASTEXITCODE
        if ($cod -ne 0 -and $cod -ne 3) {
            Write-Host "  ⚠ O relatório do PC não saiu (código $cod); a instalação está completa." -ForegroundColor Yellow
        } else {
            if ($cod -eq 3 -and -not $SoConferir) {
                $resp = ""
                try { $resp = Read-Host "Aplicar agora os ajustes marcados com Pegar leve? (S/N)" } catch { $resp = "" }  # sem console: não aplica
                if ($resp -match '^\s*[sS]') {
                    & $PyMain -m motor_morph.nucleo.relatorio_pc --aplicar
                    if ($LASTEXITCODE -ne 0) { Write-Host "  ⚠ Os ajustes não foram aplicados; faça em Ajustes > Sistema > Pegar leve neste PC." -ForegroundColor Yellow }
                } else { Write-Host "  Sem problema: os mesmos ajustes ficam em Ajustes > Sistema > Pegar leve neste PC." }
            }
            Write-Host "  (este relatório fica salvo em $RelPC)"
        }
    } catch {
        Write-Host "  ⚠ O relatório do PC não saiu ($($_.Exception.Message)); a instalação está completa." -ForegroundColor Yellow
    } finally {
        try { [Console]::OutputEncoding = $codConsole } catch {}  # sem console a troca falha de novo: a instalação já está pronta
        Pop-Location
    }
    Stop-Transcript | Out-Null
    exit 0
} catch {
    Write-Host ""
    Write-Host "✗ A instalação parou: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "  Rode o instalador de novo (ele continua de onde parou). Se repetir, guarde o arquivo runtime\instalar.log: ele mostra onde parou (use-o ao pedir ajuda)."
    Stop-Transcript | Out-Null
    exit 1
}
