# Régua comum do instalar.ps1 (duplo clique, sem IA) e do diagnosticar.ps1 (caminho com IA): as mesmas medidas e as
# mesmas regras do catálogo problemas_conhecidos.json, que guarda os limites e os textos para a pessoa. Só lê a máquina.
# O teste testes/test_instalador_confere_pc.py chama estas funções direto.

$VRAM_MINIMA_GB = 3.9  # placa de 4 GB (o driver informa um pouco menos); abaixo disso o MOTOR MORPH não é oferecido

function Medir-RamGB { [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB, 1) }
function Testar-CaminhosLongos { (Get-ItemProperty "HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem" -ErrorAction SilentlyContinue).LongPathsEnabled -eq 1 }
function Testar-OneDrive([string]$caminho) { [bool]($caminho -match "\\OneDrive") }

function Ler-Problema([string]$id) {
    $cat = Get-Content -LiteralPath (Join-Path $PSScriptRoot "problemas_conhecidos.json") -Raw -Encoding UTF8 | ConvertFrom-Json
    return @($cat.problemas | Where-Object { $_.id -eq $id })[0]
}

# devolve o problema do catálogo quando todas as condições dele ("quando") valem para estes fatos; senão, nada
function Achar-Problema([string]$id, $f) {
    $p = Ler-Problema $id
    if ($p.quando -and -not @($p.quando | Where-Object { -not (Cumpre $_ $f) }).Count) { return $p }
}

function Valor($o, [string]$campo) {
    $v = $o
    foreach ($p in $campo.Split(".")) { if ($null -eq $v) { return $null }; $v = $v.$p }
    return $v
}
function Cumpre($c, $f) {
    $v = Valor $f $c.campo
    $ops = @($c.PSObject.Properties.Name)
    if ($ops -contains "igual") { return "$v" -eq "$($c.igual)" }
    if ($ops -contains "diferente") { return "$v" -ne "$($c.diferente)" }
    if ($ops -contains "menor") { return ($null -ne $v -and "$v" -ne "" -and [double]$v -lt [double]$c.menor) }
    if ($ops -contains "maior") { return ($null -ne $v -and "$v" -ne "" -and [double]$v -gt [double]$c.maior) }
    if ($ops -contains "regex") { return ("$v" -match $c.regex) }
    if ($ops -contains "nao_vazio") { return ([bool](@($v | Where-Object { $_ }).Count) -eq [bool]$c.nao_vazio) }
    throw "condição sem operação no catálogo: $($c | ConvertTo-Json -Compress)"
}
