param(
    [switch]$RebuildFrontend
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$projectRoot = $PSScriptRoot
$venvPython = Join-Path $projectRoot ".venv\Scripts\python.exe"
$requirements = Join-Path $projectRoot "requirements.lock"
$frontendRoot = Join-Path $projectRoot "frontend"
$frontendIndex = Join-Path $frontendRoot "dist\index.html"

Write-Host "Preparando o Razao Cloud..." -ForegroundColor Cyan

if (-not (Test-Path -LiteralPath $venvPython)) {
    $pyLauncher = Get-Command "py.exe" -ErrorAction SilentlyContinue
    $python = Get-Command "python.exe" -ErrorAction SilentlyContinue
    if ($pyLauncher) {
        & $pyLauncher.Source -3.12 -m venv (Join-Path $projectRoot ".venv")
    } elseif ($python) {
        & $python.Source -m venv (Join-Path $projectRoot ".venv")
    } else {
        throw "Python 3.12 ou superior nao foi encontrado. Instale o Python e execute setup.bat novamente."
    }
}

& $venvPython -m pip install --upgrade pip
& $venvPython -m pip install -r $requirements

if ($RebuildFrontend -or -not (Test-Path -LiteralPath $frontendIndex)) {
    $pnpm = Get-Command "pnpm.cmd" -ErrorAction SilentlyContinue
    if (-not $pnpm) {
        $bundledPnpm = Join-Path $env:USERPROFILE ".cache\codex-runtimes\codex-primary-runtime\dependencies\bin\fallback\pnpm.cmd"
        if (Test-Path -LiteralPath $bundledPnpm) {
            $pnpmPath = $bundledPnpm
        } else {
            throw "pnpm nao foi encontrado. Instale Node.js + pnpm ou mantenha a pasta frontend\dist entregue com o projeto."
        }
    } else {
        $pnpmPath = $pnpm.Source
    }
    Push-Location $frontendRoot
    try {
        & $pnpmPath install --frozen-lockfile
        & $pnpmPath run build
    } finally {
        Pop-Location
    }
}

if (-not (Test-Path -LiteralPath (Join-Path $projectRoot ".env.local"))) {
    Copy-Item -LiteralPath (Join-Path $projectRoot ".env.example") -Destination (Join-Path $projectRoot ".env.local")
    Write-Warning "O arquivo .env.local foi criado. Preencha SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY antes de iniciar."
}

Write-Host "Ambiente pronto. Use start.bat para abrir o aplicativo." -ForegroundColor Green
