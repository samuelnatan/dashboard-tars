# Abre o Oraculo: liga o servidor escondido e usa o navegador padrao de quem esta no PC.
# Navegador da familia Chromium abre em janela propria (--app); os outros abrem numa aba normal.
$url = 'http://127.0.0.1:4173/'
Set-Location $PSScriptRoot
# o Node do MOTOR MORPH primeiro (a pessoa nao precisa ter Node instalado); sem ele, o do PC
$node = Join-Path $PSScriptRoot '..\runtime\node\node.exe'
if (-not (Test-Path $node)) { $node = 'node' }
Start-Process $node -ArgumentList 'server.mjs' -WindowStyle Hidden   # se o servidor ja estiver ligado, este sai sozinho
Start-Sleep -Milliseconds 800
$id = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\http\UserChoice' -ErrorAction SilentlyContinue).ProgId
$cmd = if ($id) { (Get-ItemProperty "Registry::HKEY_CLASSES_ROOT\$id\shell\open\command" -ErrorAction SilentlyContinue).'(default)' }
$exe = if ($cmd -match '^\s*"([^"]+)"') { $Matches[1] } elseif ($cmd -match '^\s*(\S+\.exe)') { $Matches[1] }
if ($exe -and (Test-Path $exe) -and ((Split-Path $exe -Leaf) -match '^(brave|msedge|chrome|vivaldi|chromium)\.exe$')) {
  Start-Process $exe -ArgumentList "--app=$url"
} else {
  Start-Process $url
}