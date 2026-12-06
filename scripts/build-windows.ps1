$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $root
$version = (& node -p 'process.version').Trim()
if ($LASTEXITCODE -ne 0 -or $version -notmatch '^v22\.\d+\.\d+$') { throw 'Node 22 oficial requerido' }
$dist = Join-Path $root 'dist'
$stage = Join-Path $dist 'portable'
$tmp = Join-Path $dist 'runtime-download'
if (Test-Path (Join-Path $stage 'data')) { throw 'A pasta de saída contém dados. Preserve-os fora de dist antes de recompilar.' }
foreach ($p in @($stage,$tmp)) { if (Test-Path $p) { Remove-Item -Recurse -Force $p }; New-Item -ItemType Directory -Path $p -Force | Out-Null }
$name = "node-$version-win-x64.zip"
$base = "https://nodejs.org/dist/$version"
$zip = Join-Path $tmp $name
Invoke-WebRequest -Uri "$base/$name" -OutFile $zip -TimeoutSec 120
$manifest = (Invoke-WebRequest -Uri "$base/SHASUMS256.txt" -TimeoutSec 30).Content
$line = @($manifest -split "`n" | Where-Object { $_.Trim() -match ('^[a-f0-9]{64}\s+' + [regex]::Escape($name) + '$') })
if ($line.Count -ne 1) { throw 'Checksum oficial não localizado' }
$expected = ($line[0].Trim() -split '\s+')[0]
if ((Get-FileHash -Algorithm SHA256 $zip).Hash -ne $expected) { throw 'SHA-256 do runtime divergente' }
Expand-Archive -Path $zip -DestinationPath $tmp
$nodeDir = Join-Path $tmp "node-$version-win-x64"
$runtime = Join-Path $stage 'runtime'
New-Item -ItemType Directory -Path $runtime | Out-Null
Copy-Item (Join-Path $nodeDir 'node.exe') $runtime
Copy-Item (Join-Path $nodeDir 'LICENSE') (Join-Path $runtime 'LICENSE.txt')
foreach ($item in @('server.js','server','frontend','vendor','LICENSE','README.md','docs','package.json')) { Copy-Item (Join-Path $root $item) $stage -Recurse }
$env:GOOS = 'windows'; $env:GOARCH = 'amd64'; $env:CGO_ENABLED = '0'
$launcher = Join-Path $stage 'ChessKing-Host.exe'
& go build -trimpath -ldflags '-s -w' -o $launcher ./launcher/main.go
if ($LASTEXITCODE -ne 0) { throw 'Falha ao compilar lançador' }
& $launcher --check
if ($LASTEXITCODE -ne 0) { throw 'Falha na verificação do executável' }
& (Join-Path $runtime 'node.exe') ./scripts/run-tests.cjs
if ($LASTEXITCODE -ne 0) { throw 'Falha nos testes com o runtime portátil' }
# Exercise the actual packaged launcher and server, without launching a browser.
function Get-FreePort {
  $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
  $listener.Start()
  try { return $listener.LocalEndpoint.Port } finally { $listener.Stop() }
}
$adminPort = Get-FreePort
$viewerPort = Get-FreePort
while ($viewerPort -eq $adminPort) { $viewerPort = Get-FreePort }
$proc = Start-Process -FilePath $launcher -ArgumentList '--lan','--no-browser',"--port=$adminPort","--lan-port=$viewerPort" -PassThru -WorkingDirectory $stage
try {
  $ready = $false
  for ($i=0; $i -lt 40; $i++) {
    if ($proc.HasExited) { throw 'Lançador terminou prematuramente' }
    try {
      $admin = Invoke-RestMethod "http://127.0.0.1:${adminPort}/api/v1/health" -TimeoutSec 1
      $viewer = Invoke-RestMethod "http://127.0.0.1:${viewerPort}/api/v1/health" -TimeoutSec 1
      if ($admin.mode -eq 'admin' -and $viewer.mode -eq 'viewer' -and $admin.version -eq '0.4.3-dev') { $ready = $true; break }
    } catch { Start-Sleep -Milliseconds 250 }
  }
  if (!$ready) { throw 'Servidor portátil não respondeu nas duas portas' }
  $page = Invoke-WebRequest "http://127.0.0.1:${adminPort}/" -TimeoutSec 3
  if ($page.Content -notmatch 'Central de sess') { throw 'Interface não carregou' }
  if (!(Test-Path (Join-Path $stage 'data/chessking-host.db'))) { throw 'SQLite não criado' }
} finally {
  if (!$proc.HasExited) { & taskkill.exe /PID $proc.Id /T /F | Out-Null; $proc.WaitForExit() }
  # Only discard the disposable database generated during this CI test.
  $testData = Join-Path $stage 'data'
  if (Test-Path $testData) { Remove-Item -Recurse -Force $testData }
}
Remove-Item -Recurse -Force $tmp
Write-Host 'Pacote portátil pronto em dist/portable.'
