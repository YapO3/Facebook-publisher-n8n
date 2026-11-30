$ErrorActionPreference = 'SilentlyContinue'
$projectRoot = $PSScriptRoot
$pidFile = Join-Path $projectRoot 'logs\server.pid'

foreach ($port in @(3011)) {
    try { Invoke-WebRequest -Uri "http://localhost:$port/shutdown" -UseBasicParsing -TimeoutSec 3 | Out-Null } catch {}
}
Start-Sleep -Seconds 2

if (Test-Path $pidFile) {
    $pidValue = [int](Get-Content -LiteralPath $pidFile | Select-Object -First 1)
    $process = Get-Process -Id $pidValue
    if ($process -and $process.ProcessName -match 'node') { Stop-Process -Id $pidValue -Force }
    Remove-Item -LiteralPath $pidFile -Force
}
Write-Host 'FB Publisher SnapPost Ver server stopped.'
