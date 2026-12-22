# KAFX Journal / ReplayFX Setup (Windows PowerShell)
$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $RootDir

Write-Host "=== KAFX Journal / ReplayFX Setup (Windows) ===" -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "ERROR: Node.js 18+ belum terpasang. Install dari https://nodejs.org" -ForegroundColor Red
    exit 1
}

$NodeMajor = [int](node -p "process.versions.node.split('.')[0]")
if ($NodeMajor -lt 18) {
    Write-Host "ERROR: Diperlukan Node.js 18+." -ForegroundColor Red
    exit 1
}
Write-Host "[1/5] Node.js v$(node -p 'process.versions.node') OK" -ForegroundColor Green

if ((-not (Test-Path "server\.env")) -and (Test-Path "server\.env.example")) {
    Copy-Item "server\.env.example" "server\.env"
    Write-Host "[2/5] Created server\.env dari template."
} else {
    Write-Host "[2/5] server\.env sudah ada (dilewati)."
}

if ((-not (Test-Path "client\.env")) -and (Test-Path "client\.env.example")) {
    Copy-Item "client\.env.example" "client\.env"
    Write-Host "      Created client\.env dari template."
}

Write-Host "[3/5] Installing npm dependencies..."
npm install

Write-Host "[4/5] Generating Prisma client & syncing SQLite database..."
npm run prisma:generate
npm run prisma:push

if (Get-Command python -ErrorAction SilentlyContinue) {
    if (-not (Test-Path ".venv")) {
        Write-Host "[5/5] Membuat Python .venv & memasang requirements.txt..."
        try {
            python -m venv .venv
            .\.venv\Scripts\python.exe -m pip install -q --upgrade pip
            .\.venv\Scripts\python.exe -m pip install -q -r requirements.txt
        } catch {
            Write-Host "      WARNING: Gagal memasang Python deps opsional; fitur Live MT5 tetap bisa jalan." -ForegroundColor Yellow
        }
    } else {
        Write-Host "[5/5] Python .venv sudah ada."
    }
} else {
    Write-Host "[5/5] python tidak ditemukan (opsional, hanya untuk Parquet/Dukascopy Replay)." -ForegroundColor Yellow
}

node --check server/integrations/mcp/replayfx-chart-mcp.mjs
Write-Host ""
Write-Host "Setup selesai!" -ForegroundColor Green
Write-Host "  Jalankan aplikasi : npm run dev"
Write-Host "  Frontend         : http://localhost:3000 (Live Terminal: /live-terminal)"
Write-Host "  Backend API      : http://localhost:5000/api/health"
Write-Host "  MT5 Read-Only EA : salin server\integrations\mt5\ReplayFX_LiveQuoteFeed.mq5 ke <MT5 Data>\MQL5\Experts\ lalu tekan F7"
Write-Host "  Chart MCP Server : node server\integrations\mcp\replayfx-chart-mcp.mjs"
