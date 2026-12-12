# Ambientes Python do instalador (beta F05) e o que já existe no PC (beta F06). Carregado pelo instalar.ps1; o teste
# testes/test_instalador_venv.py chama estas funções direto, com um ambiente sem pip de verdade.

function Testar-Pip([string]$py) {
    if (-not (Test-Path $py)) { return $false }
    $ErrorActionPreference = "Continue"  # no PowerShell 5.1, texto no canal de erro de um programa viraria exceção
    & $py -m pip --version *> $null
    return ($LASTEXITCODE -eq 0)
}

function Garantir-Venv([string]$base, [string]$pasta, [switch]$Sistema) {
    # F05: um ambiente sem pip (tentativa interrompida, ou criado sem pip) nunca era consertado e o passo 4 parava com
    # "No module named pip". Agora: cria se faltar; sem pip, tenta o ensurepip; ainda sem pip, apaga e recria.
    $py = Join-Path $pasta "Scripts\python.exe"
    $criar = @("-m", "venv") + $(if ($Sistema) { @("--system-site-packages") } else { @() }) + @($pasta)
    $ErrorActionPreference = "Continue"
    if (-not (Test-Path $py)) {
        & $base @criar
        if ($LASTEXITCODE) { throw "não deu para criar o ambiente $pasta" }
    }
    if (Testar-Pip $py) { return $py }
    Write-Host "  o ambiente $(Split-Path $pasta -Leaf) está sem pip: consertando"
    & $py -m ensurepip --upgrade *> $null
    if (Testar-Pip $py) { return $py }
    Write-Host "  ainda sem pip: apagando e criando o ambiente $(Split-Path $pasta -Leaf) de novo"
    Remove-Item -LiteralPath $pasta -Recurse -Force
    & $base @criar
    if ($LASTEXITCODE -or -not (Testar-Pip $py)) { throw "o ambiente $pasta continua sem pip depois de recriado" }
    return $py
}

function Mostrar-Existente {
    # F06: o que o PC já tem. O MOTOR MORPH não usa o PyTorch nem o OmniVoice de fora: ele precisa das versões exatas,
    # conferidas pelo resumo (sha256), no Python dele, e misturar versões quebra os dois lados. Os de fora ficam intactos.
    $ErrorActionPreference = "Continue"
    $achou = $false
    foreach ($c in @(Get-Command python.exe, py.exe -All -ErrorAction SilentlyContinue)) {
        if ($c.Source -match "\\WindowsApps\\") { continue }  # atalho da Loja: abriria a Loja em vez de rodar
        $v = (& $c.Source -c "import importlib.util as u, importlib.metadata as m; print(m.version('torch') if u.find_spec('torch') else '')" 2>$null | Select-Object -First 1)
        if ($LASTEXITCODE -eq 0 -and $v) {
            Write-Host "  · PyTorch $v já está no seu Python ($($c.Source))." -ForegroundColor Yellow
            $achou = $true
        }
        $o = (& $c.Source -c "import importlib.util as u; print('ok' if u.find_spec('omnivoice') else '')" 2>$null | Select-Object -First 1)
        if ($LASTEXITCODE -eq 0 -and $o) {
            Write-Host "  · OmniVoice já está no seu Python ($($c.Source))." -ForegroundColor Yellow
            $achou = $true
        }
    }
    if ($achou) {
        Write-Host "    O MOTOR MORPH não usa esses: ele baixa a versão exata que foi testada (PyTorch 2.9.1, conferido pelo resumo"
        Write-Host "    oficial) para dentro da pasta dele. Misturar versões quebra os dois lados. Os seus continuam intactos."
    } else {
        Write-Host "  · nenhum PyTorch ou OmniVoice no Python do PC: o MOTOR MORPH baixa os dele, dentro da pasta dele."
    }
}
