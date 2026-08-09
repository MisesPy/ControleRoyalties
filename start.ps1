Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$projectRoot = $PSScriptRoot
$venvPython = Join-Path $projectRoot ".venv\Scripts\python.exe"
$frontendIndex = Join-Path $projectRoot "frontend\dist\index.html"
$envFile = Join-Path $projectRoot ".env.local"

if (-not (Test-Path -LiteralPath $venvPython) -or -not (Test-Path -LiteralPath $frontendIndex)) {
    & (Join-Path $projectRoot "setup.ps1")
}
if (-not (Test-Path -LiteralPath $envFile)) {
    throw ".env.local nao encontrado. Execute setup.bat e configure o Supabase."
}

$port = 8795
$portLine = Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^APP_PORT\s*=' } | Select-Object -First 1
if ($portLine) {
    $configuredPort = ($portLine -split '=', 2)[1].Trim()
    if ($configuredPort -match '^\d+$') {
        $port = [int]$configuredPort
    }
}

$url = "http://127.0.0.1:$port"
$healthUrl = "$url/api/health"

try {
    $existing = Invoke-RestMethod -Uri $healthUrl -TimeoutSec 2
    if ($existing.backend -eq "ready") {
        Start-Process $url
        Write-Host "O Razao Cloud ja estava em execucao." -ForegroundColor Green
        exit 0
    }
} catch {
    # O servidor ainda nao esta ativo; a porta e verificada abaixo.
}

$listener = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if ($listener) {
    throw "A porta $port ja esta ocupada por outro programa. Feche-o ou altere APP_PORT no .env.local."
}

$browserJob = Start-Job -ArgumentList $healthUrl, $url -ScriptBlock {
    param($health, $target)
    for ($attempt = 0; $attempt -lt 40; $attempt++) {
        try {
            $response = Invoke-RestMethod -Uri $health -TimeoutSec 1
            if ($response.backend -eq "ready") {
                Start-Process $target
                return
            }
        } catch {
            Start-Sleep -Milliseconds 250
        }
    }
}

Write-Host "Razao Cloud iniciando em $url" -ForegroundColor Cyan
Write-Host "Mantenha esta janela aberta. Pressione Ctrl+C para encerrar." -ForegroundColor DarkGray
Push-Location $projectRoot
try {
    & $venvPython -m uvicorn backend.app.main:app --host 127.0.0.1 --port $port
} finally {
    Stop-Job -Job $browserJob -ErrorAction SilentlyContinue
    Remove-Job -Job $browserJob -Force -ErrorAction SilentlyContinue
    Pop-Location
}
