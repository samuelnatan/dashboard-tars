# Diagnóstico da instalação da MOTOR MORPH (Windows 10/11, PowerShell 5.1, nada para instalar).
# Só LÊ: placa, driver, memória, processador, disco, Windows, programas (sem abrir nenhum), conflitos e o pacote.
# Depois casa o que achou com o catálogo instalador/problemas_conhecidos.json (sintoma → causa → correção).
# Nenhum programa é aberto para "ver a versão": a versão sai do próprio arquivo, e um .exe sem cabeçalho de programa
# do Windows (que abriria o aviso de "programa de 16 bits") só é apontado. Trabalho leve: nada pesado roda aqui.
#
# Uso:  powershell -NoProfile -ExecutionPolicy Bypass -File instalador\diagnosticar.ps1
#       ... -Exportar                 também gera o .zip do diagnóstico na área de trabalho
#       ... -Registrar "texto"        só anota uma ação no runtime\skill_instalar.log (registro da skill)
#       ... -Fatos arquivo.json       (teste) usa estes fatos em vez de medir esta máquina
param([string]$Pasta = "", [string]$Fatos = "", [string]$Saida = "", [switch]$Exportar, [string]$Registrar = "")

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
if (-not $Pasta) { $Pasta = Split-Path -Parent $PSScriptRoot }
$Pasta = [IO.Path]::GetFullPath($Pasta)
$RT = Join-Path $Pasta "runtime"
$LogSkill = Join-Path $RT "skill_instalar.log"
if (-not $Saida) { $Saida = Join-Path $RT "diagnostico_instalacao.json" }
$Catalogo = Join-Path $PSScriptRoot "problemas_conhecidos.json"
$VERSAO_DIAGNOSTICO = 1
. (Join-Path $PSScriptRoot "conferir_pc.ps1")  # medidas e regras em comum com o instalar.ps1 (caminho sem IA)

function Anotar([string]$t) {
    New-Item -ItemType Directory -Force $RT | Out-Null
    Add-Content -LiteralPath $LogSkill -Value "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $t" -Encoding UTF8
}
if ($Registrar) { Anotar $Registrar; exit 0 }

# ------------------------------------------------------------------ medir (só ler)
function ExeValido([string]$c) {
    # MZ + "PE\0\0" no endereço do cabeçalho: é programa de 64/32 bits do Windows. Sem isso o Windows abre um aviso.
    if ([IO.Path]::GetExtension($c).ToLower() -notin @(".exe", ".com")) { return $true }
    try {
        $fs = [IO.File]::OpenRead($c)
        try {
            $b = New-Object byte[] 64
            if ($fs.Read($b, 0, 64) -lt 64 -or $b[0] -ne 0x4D -or $b[1] -ne 0x5A) { return $false }
            $fs.Position = [BitConverter]::ToUInt32($b, 60)
            $pe = New-Object byte[] 4
            if ($fs.Read($pe, 0, 4) -lt 4) { return $false }
            return ($pe[0] -eq 0x50 -and $pe[1] -eq 0x45 -and $pe[2] -eq 0 -and $pe[3] -eq 0)
        } finally { $fs.Dispose() }
    } catch { return $false }
}

function Programa([string[]]$nomes, [string[]]$fixos, [string]$npm) {
    $c = @($fixos | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) })
    foreach ($n in $nomes) { $c += @(Get-Command $n -CommandType Application -All -ErrorAction SilentlyContinue | ForEach-Object { $_.Source }) }
    if ($npm) {  # os .exe que o npm deixou no pacote (o reserva de uma instalação que não terminou é o caso do aviso)
        $d = Join-Path $env:APPDATA "npm\node_modules\$npm"
        if (Test-Path -LiteralPath $d) { $c += @(Get-ChildItem -LiteralPath $d -Recurse -File -Filter *.exe -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName }) }
    }
    $achados = @()
    foreach ($x in ($c | Where-Object { $_ } | Select-Object -Unique)) {
        if ($x -match "\\WindowsApps\\") { $achados += [ordered]@{ caminho = $x; valido = $false; loja = $true; versao = $null }; continue }
        $ok = ExeValido $x
        $v = $null
        if ($ok -and $x -match "\.exe$") { try { $v = (Get-Item -LiteralPath $x).VersionInfo.ProductVersion } catch {} }
        $achados += [ordered]@{ caminho = $x; valido = $ok; loja = $false; versao = $v }
    }
    return ,@($achados)
}

function Coletar {
    $f = [ordered]@{ versao_diagnostico = $VERSAO_DIAGNOSTICO; quando = (Get-Date -Format "yyyy-MM-dd HH:mm:ss"); pasta = [ordered]@{ caminho = $Pasta } }

    $os = Get-CimInstance Win32_OperatingSystem
    $sys32 = Join-Path $env:SystemRoot "System32"
    $f.windows = [ordered]@{ nome = $os.Caption; versao = $os.Version; build = [int]$os.BuildNumber; bits64 = [Environment]::Is64BitOperatingSystem
                             curl = (Test-Path (Join-Path $sys32 "curl.exe")); tar = (Test-Path (Join-Path $sys32 "tar.exe"))
                             caminhos_longos = (Testar-CaminhosLongos) }
    $cpu = @(Get-CimInstance Win32_Processor)[0]
    $f.cpu = [ordered]@{ nome = "$($cpu.Name)".Trim(); nucleos = [int]$cpu.NumberOfCores; threads = [int]$cpu.NumberOfLogicalProcessors }
    $f.ram_gb = Medir-RamGB
    try { $dr = New-Object IO.DriveInfo ([IO.Path]::GetPathRoot($Pasta)); $f.disco = [ordered]@{ letra = $dr.Name.TrimEnd("\\"); livre_gb = [math]::Round($dr.AvailableFreeSpace / 1GB, 1) } }
    catch { $f.disco = [ordered]@{ letra = [IO.Path]::GetPathRoot($Pasta); livre_gb = $null } }

    # memória da placa: o registro do driver (o Win32_VideoController para em 4 GB)
    $mem = @{}
    Get-ChildItem "HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}" -ErrorAction SilentlyContinue | ForEach-Object {
        $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue
        $q = if ($p) { $p."HardwareInformation.qwMemorySize" } else { $null }
        if ($q -is [byte[]]) { $q = [BitConverter]::ToInt64(($q + (New-Object byte[] 8))[0..7], 0) }
        if ($p.DriverDesc -and $q) { $mem["$($p.DriverDesc)"] = [double]$q }
    }
    $f.gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object {
        $b = if ($mem.ContainsKey("$($_.Name)")) { $mem["$($_.Name)"] } else { [double]$_.AdapterRAM }
        [ordered]@{ nome = "$($_.Name)".Trim(); driver_windows = "$($_.DriverVersion)"; vram_gb = [math]::Round($b / 1GB, 1) }
    })

    $f.ambiente = [ordered]@{}
    foreach ($n in @("HSA_OVERRIDE_GFX_VERSION", "PYTHONPATH", "PYTHONHOME")) {
        $v = [Environment]::GetEnvironmentVariable($n, "Process")
        if (-not $v) { $v = [Environment]::GetEnvironmentVariable($n, "User") }
        if (-not $v) { $v = [Environment]::GetEnvironmentVariable($n, "Machine") }
        $f.ambiente[$n.ToLower()] = $v
    }

    $la = $env:LOCALAPPDATA
    $f.programas = [ordered]@{
        python      = Programa @("python", "py") @((Join-Path $RT "python312\python.exe")) ""
        node        = Programa @("node") @((Join-Path $RT "node\node.exe")) ""
        claude      = Programa @("claude") @((Join-Path $HOME ".local\bin\claude.exe")) "@anthropic-ai\claude-code"
        codex       = Programa @("codex") @() "@openai\codex"
        antigravity = Programa @("agy") @((Join-Path $la "agy\bin\agy.exe")) ""
        opencode    = Programa @("opencode") @((Join-Path $la "Programs\@opencodedesktop\resources\opencode-cli.exe"), (Join-Path $la "Programs\ai.opencode.desktop\resources\opencode-cli.exe")) "opencode-ai"  # 1.x e 2.x
    }

    $partes = [ordered]@{ python = "python312\python.exe"; interface = "..\.venv\Scripts\python.exe"; placa = "venv_gpu\Scripts\python.exe"
                          voz = "venv_omnivoice\Scripts\python.exe"; node = "node\node.exe"; navegador = "ms-playwright"; motor_html = "..\motor_html\node_modules" }
    $inst = [ordered]@{ partes = [ordered]@{} }
    foreach ($k in $partes.Keys) { $inst.partes[$k] = Test-Path (Join-Path $RT $partes[$k]) }
    # ambiente copiado/movido: o pyvenv.cfg ainda aponta ("home =") para a pasta/disco antigo do Python
    $inst.venv_quebrados = @()
    foreach ($v in @(@("venv_gpu", (Join-Path $RT "venv_gpu")), @("venv_omnivoice", (Join-Path $RT "venv_omnivoice")), @(".venv", (Join-Path $Pasta ".venv")))) {
        $cfg = Join-Path $v[1] "pyvenv.cfg"
        if (-not (Test-Path -LiteralPath $cfg)) { continue }
        $h = Select-String -LiteralPath $cfg -Pattern '^\s*home\s*=\s*(.+?)\s*$' -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($h -and -not (Test-Path -LiteralPath $h.Matches[0].Groups[1].Value)) { $inst.venv_quebrados += $v[0] }
    }
    $log = Join-Path $RT "instalar.log"
    $inst.log = if (Test-Path $log) { (Get-Content -LiteralPath $log -Tail 400 -Encoding UTF8 -ErrorAction SilentlyContinue) -join "`n" } else { "" }
    $inst.config = Test-Path (Join-Path $Pasta "config.json")
    $f.instalacao = $inst

    $f.torch_pacotes = @()
    $ambs = [ordered]@{ base = "python312\Lib\site-packages"; placa = "venv_gpu\Lib\site-packages"; voz = "venv_omnivoice\Lib\site-packages" }
    foreach ($a in $ambs.GetEnumerator()) {
        $d = Join-Path $RT $a.Value
        if (-not (Test-Path $d)) { continue }
        Get-ChildItem -LiteralPath $d -Directory -Filter "torch*.dist-info" -ErrorAction SilentlyContinue | ForEach-Object {
            if ($_.Name -match "^(torch|torchvision|torchaudio)-(.+)\.dist-info$") { $f.torch_pacotes += [ordered]@{ amb = $a.Key; nome = $Matches[1]; versao = $Matches[2] } }
        }
    }

    # pacote: o MANIFESTO.json (gravado pelo montar_beta) diz o resumo de cada arquivo desta versão
    $pac = [ordered]@{ manifesto = $false; versao = $null; diferentes = @(); sobrando = @() }
    $vt = Join-Path $Pasta "VERSAO.txt"
    if (Test-Path $vt) { $pac.versao = (Get-Content -LiteralPath $vt -Encoding UTF8 -TotalCount 1) }
    $man = Join-Path $Pasta "MANIFESTO.json"
    if (Test-Path $man) {
        $m = Get-Content -LiteralPath $man -Raw -Encoding UTF8 | ConvertFrom-Json
        $pac.manifesto = $true
        $pac.versao = $m.versao
        $lista = @{}
        foreach ($p in $m.arquivos.PSObject.Properties) { $lista[$p.Name] = $p.Value }
        $codigo = "\.(py|pyw|js|mjs|ps1|bat|cmd|html|css)$|^instalador/problemas_conhecidos\.json$|^\.claude/skills/.+\.md$"
        foreach ($nome in $lista.Keys) {
            if ($nome -notmatch $codigo) { continue }
            $arq = Join-Path $Pasta $nome
            if (-not (Test-Path -LiteralPath $arq)) { $pac.diferentes += "$nome (faltando)"; continue }
            if ((Get-FileHash -LiteralPath $arq -Algorithm SHA256).Hash -ne $lista[$nome]) { $pac.diferentes += $nome }
        }
        # sobra de outra versão: código que não é desta (fora o que o programa e o instalador criam)
        # (sem entrar nas pastas enormes: ambientes, pacotes do Node, projetos)
        $pular = @("runtime", ".venv", "projetos", "cache", "vozes", ".git", "node_modules", "__pycache__")
        $fila = New-Object Collections.Queue
        $fila.Enqueue($Pasta)
        $arqs = @()
        while ($fila.Count) {
            $d = $fila.Dequeue()
            try { $arqs += [IO.Directory]::GetFiles($d); foreach ($s in [IO.Directory]::GetDirectories($d)) { if ([IO.Path]::GetFileName($s) -notin $pular) { $fila.Enqueue($s) } } } catch {}
        }
        $arqs | Where-Object { [IO.Path]::GetExtension($_).ToLower() -in @(".py", ".pyw", ".js", ".mjs", ".ps1", ".bat") } | ForEach-Object {
            $rel = $_.Substring($Pasta.Length).TrimStart("\").Replace("\", "/")
            if (-not $lista.ContainsKey($rel)) { $pac.sobrando += $rel }
        }
    }
    # rotas: pasta sem as gavetas abre o estúdio vazio; conta com o Python da base (importar gavetas não carrega o PyTorch); null = não deu para rodar
    $pac.rotas = $null
    $py = Join-Path $RT "python312\python.exe"
    if ((Test-Path -LiteralPath $py) -and (Test-Path -LiteralPath (Join-Path $Pasta "motor_morph"))) {
        try {
            $psi = New-Object Diagnostics.ProcessStartInfo $py
            $psi.Arguments = '-I -B -c "import sys; sys.path.insert(0, \".\"); from motor_morph.nucleo import gavetas; print(len(gavetas.rotas()))"'
            $psi.WorkingDirectory = $Pasta; $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true; $psi.RedirectStandardOutput = $true
            $proc = [Diagnostics.Process]::Start($psi)
            if ($proc.WaitForExit(20000)) { $n = 0; if ($proc.ExitCode -eq 0 -and [int]::TryParse($proc.StandardOutput.ReadToEnd().Trim(), [ref]$n)) { $pac.rotas = $n } }  # Python que não rodou fica null: não é pasta incompleta
            else { try { $proc.Kill() } catch {} }
        } catch {}
    }
    $f.pacote = $pac
    return $f
}

# ------------------------------------------------------------------ entender o que foi medido (regras fixas)
function Familia([string]$n) {
    if ($n -match "NVIDIA") {
        if ($n -match "RTX") { return "rtx" }
        if ($n -match "GTX\s*16\d\d") { return "gtx16" }
        if ($n -match "GTX\s*10[5-8]0") { return "gtx10" }  # piso do produto: GTX 1050 Ti 4 GB (26/11); a memória é conferida em Derivar
        if ($n -match "GeForce|GTX|Quadro|Tesla") { return "nvidia_antiga" }
        return "outra"
    }
    if ($n -match "AMD|Radeon") {
        if ($n -match "RX\s*7\d\d\d") { return "rx7000" }
        if ($n -match "RX\s*9\d\d\d") { return "rx9000" }
        if ($n -match "RX\s*6\d\d\d") { return "rx6000" }
        if ($n -match "Radeon\(TM\) Graphics|Radeon Graphics|Vega \d+|\d{3}M\b") { return "integrada" }
        return "outra"
    }
    if ($n -match "Intel") { return "integrada" }
    return "outra"
}
$COMPATIVEIS = @("rtx", "gtx16", "gtx10", "nvidia_antiga", "rx7000", "rx9000")  # nvidia_antiga: o instalador só reprova por driver e memória (PyTorch CUDA 12.6)
$HSA_POR_MODELO = @{ "RX 7600" = "11.0.0" }  # o mesmo de motor_morph/nucleo/util.py: só a RX 7600 foi medida

function Por([object]$o, [string]$k, $v) { $o | Add-Member -NotePropertyName $k -NotePropertyValue $v -Force }

function Derivar($f) {
    $placas = @($f.gpus | ForEach-Object { [pscustomobject]@{ nome = $_.nome; driver_windows = $_.driver_windows; vram_gb = $_.vram_gb; familia = (Familia $_.nome) } })
    $ordem = @("rtx", "gtx16", "rx9000", "rx7000", "gtx10", "nvidia_antiga", "rx6000", "outra", "integrada")
    $g = $placas | Sort-Object { $ordem.IndexOf($_.familia) } | Select-Object -First 1
    $gpu = [ordered]@{ nome = $null; fabricante = "nenhuma"; familia = "nenhuma"; compativel = $false; vram_gb = $null; driver_windows = $null; driver_nvidia = $null }
    if ($g) {
        $gpu.nome = $g.nome; $gpu.familia = $g.familia; $gpu.vram_gb = $g.vram_gb; $gpu.driver_windows = $g.driver_windows
        # memória não lida (driver sem o valor) não reprova: o instalador mede de novo pela placa
        $gpu.compativel = ($COMPATIVEIS -contains $g.familia) -and (-not $g.vram_gb -or [double]$g.vram_gb -ge $VRAM_MINIMA_GB)
        if ($g.nome -match "NVIDIA") { $gpu.fabricante = "nvidia" } elseif ($g.nome -match "AMD|Radeon") { $gpu.fabricante = "amd" } else { $gpu.fabricante = "outra" }
        # o Windows guarda o driver NVIDIA como 32.0.15.6094: os 5 últimos algarismos são a versão (560.94)
        $dig = "$($g.driver_windows)" -replace "\D", ""
        if ($gpu.fabricante -eq "nvidia" -and $dig.Length -ge 5) { $u = $dig.Substring($dig.Length - 5); $gpu.driver_nvidia = [double]("$($u.Substring(0, 3)).$($u.Substring(3))") }
    }
    # driver NVIDIA velho também tira a placa da lista (o instalador liga o modo PC fraco, como nos outros casos fora do mínimo)
    if ($gpu.fabricante -eq "nvidia" -and $gpu.driver_nvidia -and $gpu.driver_nvidia -lt 551.76) { $gpu.compativel = $false }
    Por $f "gpu" ([pscustomobject]$gpu)

    $esperado = $null
    foreach ($m in $HSA_POR_MODELO.Keys) { if ("$($gpu.nome)" -match [regex]::Escape($m)) { $esperado = $HSA_POR_MODELO[$m] } }
    $hsa = $f.ambiente.hsa_override_gfx_version
    Por $f.ambiente "hsa_esperado" $esperado
    Por $f.ambiente "hsa_errado" ([bool]($gpu.fabricante -eq "amd" -and $hsa -and $hsa -ne $esperado))

    # cada ambiente (placa, voz) enxerga o PyTorch da base, a não ser que tenha um seu por cima: confere o par que vale em cada um
    $prob = $null
    $tp = @($f.torch_pacotes)
    $suf = { param($v) if ("$v" -match "\+(.+)$") { $Matches[1] } else { "" } }
    foreach ($amb in @("placa", "voz")) {
        $vale = @{}
        foreach ($t in ($tp | Where-Object { $_.amb -eq "base" })) { $vale[$t.nome] = "$($t.versao)" }
        foreach ($t in ($tp | Where-Object { $_.amb -eq $amb })) { $vale[$t.nome] = "$($t.versao)" }
        $tt = $vale["torch"]; $tv = $vale["torchvision"]
        $onde = if (@($tp | Where-Object { $_.amb -eq $amb }).Count) { "ambiente '$amb' (tem PyTorch próprio)" } else { "ambiente '$amb' (PyTorch da base)" }
        if (-not $tt) { continue }
        if (-not (& $suf $tt)) { $prob = "${onde}: PyTorch $tt sem placa (é a versão só de processador)" }
        elseif ($gpu.fabricante -eq "amd" -and (& $suf $tt) -notmatch "^rocm") { $prob = "${onde}: PyTorch $tt é de NVIDIA, mas a placa é AMD" }
        elseif ($gpu.fabricante -eq "nvidia" -and (& $suf $tt) -notmatch "^cu") { $prob = "${onde}: PyTorch $tt é de AMD, mas a placa é NVIDIA" }
        elseif ($tv) {
            $mt = [regex]::Match($tt, "^\d+\.(\d+)"); $mv = [regex]::Match($tv, "^\d+\.(\d+)")
            # o torchvision 0.N acompanha o torch 2.(N-15): 0.24 ↔ 2.9
            if (([int]$mv.Groups[1].Value - 15) -ne [int]$mt.Groups[1].Value -or (& $suf $tv) -ne (& $suf $tt)) { $prob = "${onde}: torch $tt e torchvision $tv não são do mesmo par" }
        }
        if ($prob) { break }
    }
    Por $f "torch" ([pscustomobject]@{ problema = $prob })

    $p = $f.instalacao.partes
    $tem = @($p.PSObject.Properties | Where-Object { $_.Value }).Count
    $tot = @($p.PSObject.Properties).Count
    Por $f.instalacao "estado" $(if ($tem -eq 0) { "nao_instalado" } elseif ($tem -eq $tot) { "instalado" } else { "parcial" })
    Por $f.instalacao "faltam" @($p.PSObject.Properties | Where-Object { -not $_.Value } | ForEach-Object { $_.Name })
    $fim = [regex]::Matches("$($f.instalacao.log)", "(✓ MOTOR MORPH (?:Beta )?instalada|✗ A instalação parou[^\r\n]*)")
    $ult = if ($fim.Count) { $fim[$fim.Count - 1].Value } else { "" }
    Por $f.instalacao "ultimo_resultado" $(if (-not $ult) { $null } elseif ($ult -match "^✓") { "ok" } else { "falhou" })
    Por $f.instalacao "ultimo_erro" $(if ($ult -match "^✗") { $ult } else { $null })
    # o registro junta todas as tentativas: o que veio antes da última instalação que deu certo já foi resolvido
    $log = "$($f.instalacao.log)"
    $oks = [regex]::Matches($log, "✓ MOTOR MORPH (?:Beta )?instalada")  # "Beta" = registro de instalação antiga
    $ok = if ($oks.Count) { $oks[$oks.Count - 1].Index } else { -1 }
    Por $f.instalacao "log_recente" $(if ($ok -ge 0) { $log.Substring($ok) } else { $log })

    $invalidos = @()
    foreach ($pr in $f.programas.PSObject.Properties) {
        foreach ($a in @($pr.Value)) { if ($a -and -not $a.valido -and -not $a.loja) { $invalidos += "$($pr.Name): $($a.caminho)" } }
    }
    Por $f "programas_invalidos" $invalidos
    Por $f.pasta "onedrive" (Testar-OneDrive "$($f.pasta.caminho)")
    Por $f.pasta "tamanho" ("$($f.pasta.caminho)".Length)
    Por $f.pacote "misturado" ([bool](@($f.pacote.diferentes).Count -or @($f.pacote.sobrando).Count))
    return $f
}

# ------------------------------------------------------------------ catálogo (Valor e Cumpre vêm do conferir_pc.ps1)
function Casar($f) {
    $cat = Get-Content -LiteralPath $Catalogo -Raw -Encoding UTF8 | ConvertFrom-Json
    $achados = @()
    foreach ($p in $cat.problemas) {
        $porFato = $false
        if ($p.quando) { $porFato = $true; foreach ($c in $p.quando) { if (-not (Cumpre $c $f)) { $porFato = $false; break } } }
        $porLog = [bool]($p.log -and "$($f.instalacao.log_recente)" -match $p.log)
        if ($porFato -or $porLog) {
            $achados += [pscustomobject][ordered]@{ id = $p.id; gravidade = $p.gravidade; sintoma = $p.sintoma; causa = $p.causa; correcao = $p.correcao
                                                    acao_da_ia = $p.acao_da_ia; precisa_permissao = [bool]$p.precisa_permissao; pelo = $(if ($porFato) { "medida" } else { "registro" }) }
        }
    }
    # erro que o catálogo não conhece: vai para o relatório, para entrar no catálogo da próxima versão
    if ($f.instalacao.ultimo_resultado -eq "falhou" -and -not @($achados | Where-Object { $_.pelo -eq "registro" }).Count) {
        $achados += [pscustomobject][ordered]@{ id = "novo"; gravidade = "bloqueia"; sintoma = "$($f.instalacao.ultimo_erro)"; causa = "ainda não está no catálogo"
                                                correcao = "Rodar o instalador de novo uma vez. Se repetir, exportar o diagnóstico e usar ao pedir ajuda."
                                                acao_da_ia = "Não invente conserto fora do catálogo: rode o instalador mais uma vez e, se repetir, exporte o diagnóstico."
                                                precisa_permissao = $false; pelo = "registro" }
    }
    return @($achados)
}

function Caminho($f, $achados) {
    $bloq = @($achados | Where-Object { $_.gravidade -eq "bloqueia" })
    $cmd = "powershell -NoProfile -ExecutionPolicy Bypass -File instalador\instalar.ps1 -Placa $($f.gpu.fabricante)"
    # placa fora do mínimo: o instalador sozinho (sem -Placa) faz a instalação do modo PC fraco; -Placa força a completa, só para testar
    if (-not $f.gpu.compativel) { $cmd = "powershell -NoProfile -ExecutionPolicy Bypass -File instalador\instalar.ps1" }
    if ($bloq.Count) { return [ordered]@{ acao = "parar"; placa = $null; comando = $null; motivo = "resolver antes: " + (($bloq | ForEach-Object { $_.id }) -join ", ") } }
    if ($f.instalacao.estado -eq "instalado") { return [ordered]@{ acao = "conferir"; placa = $f.gpu.fabricante; comando = "$cmd -SoConferir"; motivo = "já instalado: só conferir" } }
    if (-not $f.gpu.compativel) { return [ordered]@{ acao = "instalar"; placa = $null; comando = $cmd; motivo = "placa fora do mínimo: explique os requisitos e o modo PC fraco (grava, bem mais devagar; a voz vem por chave ou de um áudio), pergunte e instale (o instalador liga o modo sozinho)" } }
    $m = if ($f.gpu.familia -in @("nvidia_antiga", "gtx10")) { "NVIDIA antiga: o instalador usa o PyTorch CUDA 12.6" } else { "instalar para $($f.gpu.nome)" }
    return [ordered]@{ acao = "instalar"; placa = $f.gpu.fabricante; comando = $cmd; motivo = $m }
}

# ------------------------------------------------------------------ relatório
function Texto($f, $achados, $cam) {
    $sim = { param($b) if ($b) { "✓" } else { "✗" } }
    $l = @("", "MOTOR MORPH · diagnóstico da instalação ($($f.quando))", "")
    $g = $f.gpu
    $l += "  Placa de vídeo: $(if ($g.nome) { $g.nome } else { 'nenhuma' }) · $($g.vram_gb) GB · driver $(if ($g.driver_nvidia) { $g.driver_nvidia } else { $g.driver_windows })  $(& $sim $g.compativel) $(if ($g.compativel) { 'compatível' } else { 'fora do mínimo (AMD Radeon RX 7000/9000 ou NVIDIA GeForce GTX 1050 Ti 4 GB ou superior, driver 551.76+): o MOTOR MORPH instala no modo PC fraco (grava o vídeo sem a placa, bem mais devagar)' })"
    $l += "  Processador: $($f.cpu.nome) · $($f.cpu.nucleos) núcleos   Memória: $($f.ram_gb) GB   Disco $($f.disco.letra) $($f.disco.livre_gb) GB livres"
    $l += "  Windows: $($f.windows.nome) (build $($f.windows.build))"
    $pr = foreach ($p in $f.programas.PSObject.Properties) {
        $a = @($p.Value | Where-Object { $_ })
        if (-not $a.Count) { "$($p.Name) —" }
        elseif (@($a | Where-Object { $_.valido }).Count) { "$($p.Name) ✓ $((@($a | Where-Object { $_.valido })[0]).versao)".TrimEnd() }
        else { "$($p.Name) ✗ quebrado" }
    }
    $l += "  Programas: " + ($pr -join " · ")
    $l += "  Instalação: $($f.instalacao.estado)$(if (@($f.instalacao.faltam).Count -and $f.instalacao.estado -ne 'nao_instalado') { ' (falta: ' + (@($f.instalacao.faltam) -join ', ') + ')' })"
    $l += "  Pacote: $(if ($f.pacote.versao) { $f.pacote.versao } else { 'sem VERSAO.txt' }) · $(if (-not $f.pacote.manifesto) { 'sem manifesto' } elseif ($f.pacote.misturado) { 'VERSÕES MISTURADAS' } else { 'arquivos conferidos' })"
    $l += "  Rotas: $(if ($null -ne $f.pacote.rotas) { $f.pacote.rotas } else { 'não medidas' })"
    if ($f.torch.problema) { $l += "  PyTorch: $($f.torch.problema)" }
    foreach ($x in @($f.programas_invalidos | Where-Object { $_ })) { $l += "  Programa quebrado (não abrir): $x" }
    foreach ($x in @(@($f.pacote.diferentes) + @($f.pacote.sobrando) | Where-Object { $_ } | Select-Object -First 10)) { $l += "  De outra versão: $x" }
    if ($f.ambiente.hsa_errado) { $l += "  HSA_OVERRIDE_GFX_VERSION no Windows: $($f.ambiente.hsa_override_gfx_version) (esta placa: $(if ($f.ambiente.hsa_esperado) { $f.ambiente.hsa_esperado } else { 'nenhum' }))" }
    $l += ""
    if ($achados.Count) {
        $l += "Problemas ($($achados.Count)):"
        foreach ($a in $achados) { $l += "  ✗ [$($a.gravidade)] $($a.sintoma)"; $l += "      causa: $($a.causa)"; $l += "      o que fazer: $($a.correcao)" }
    } else { $l += "Nenhum problema conhecido." }
    $l += ""
    $l += "Caminho: $($cam.acao) — $($cam.motivo)"
    if ($cam.comando) { $l += "  $($cam.comando)" }
    return $l -join "`n"
}

if ($Fatos) { $f = Get-Content -LiteralPath $Fatos -Raw -Encoding UTF8 | ConvertFrom-Json }
else { $f = Coletar | ConvertTo-Json -Depth 8 | ConvertFrom-Json }
$f = Derivar $f
$achados = @(Casar $f)
$cam = Caminho $f $achados
$f.instalacao.log = "$($f.instalacao.log)".Substring([math]::Max(0, "$($f.instalacao.log)".Length - 4000))  # o fim basta (o registro inteiro vai no .zip)
$f.instalacao.log_recente = "$($f.instalacao.log_recente)".Substring([math]::Max(0, "$($f.instalacao.log_recente)".Length - 4000))
$rel = [ordered]@{ fatos = $f; problemas = $achados; caminho = $cam }
New-Item -ItemType Directory -Force (Split-Path -Parent $Saida) | Out-Null
[IO.File]::WriteAllText($Saida, ($rel | ConvertTo-Json -Depth 8), (New-Object Text.UTF8Encoding $false))
Write-Host (Texto $f $achados $cam)
Write-Host ""
Write-Host "Relatório completo: $Saida"

if ($Exportar) {
    $mesa = [Environment]::GetFolderPath("Desktop")
    if (-not $mesa -or -not (Test-Path $mesa)) { $mesa = $Pasta }
    $zip = Join-Path $mesa "MOTOR_MORPH-diagnostico-instalacao-$(Get-Date -Format 'yyyyMMdd-HHmm').zip"
    $itens = @($Saida, (Join-Path $RT "instalar.log"), $LogSkill, (Join-Path $RT "ajuste_gpu.json")) | Where-Object { Test-Path -LiteralPath $_ }
    # mesma máscara do diagnóstico do estúdio (motor_morph/nucleo/servidor/rotas_beta.py PESSOAL): senha em endereço, Bearer, e-mail e o nome
    # da pessoa em C:\Users\<nome> saem; o resto do registro fica, porque é dele que sai o suporte
    $tmp = Join-Path ([IO.Path]::GetTempPath()) "motor_morph-diag-$PID"
    New-Item -ItemType Directory -Force $tmp | Out-Null
    $limpos = foreach ($i in $itens) {
        $t = [IO.File]::ReadAllText($i, [Text.Encoding]::UTF8)
        $t = $t -replace '(?i)\b([\w-]*?(?:key|token|senha|secret|password|passwd|sig|signature|auth))=[^\s&"'']+', '$1=***'
        $t = $t -replace '(?i)\bbearer\s+[\w.~+/=-]{8,}', 'Bearer ***'
        $t = $t -replace '[\w.+-]+@[\w-]+(\.[\w-]+)+', '***@***'
        $t = $t -replace '(?i)([a-z]:[\\/]+users[\\/]+)(?:[^\\/"''\n]+(?=[\\/])|[^\\/\s"'']+)', '$1***'
        $alvo = Join-Path $tmp ([IO.Path]::GetFileName($i))
        [IO.File]::WriteAllText($alvo, $t, (New-Object Text.UTF8Encoding $false))
        $alvo
    }
    Compress-Archive -LiteralPath $limpos -DestinationPath $zip -Force
    Remove-Item -LiteralPath $tmp -Recurse -Force
    Write-Host "Diagnóstico para pedir ajuda (sem chaves nem senhas): $zip"
}
if (@($achados | Where-Object { $_.gravidade -eq "bloqueia" }).Count) { exit 2 }
exit 0
