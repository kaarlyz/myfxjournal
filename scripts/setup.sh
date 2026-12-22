#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "=== KAFX Journal / ReplayFX Setup (Linux / macOS) ==="

if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: Node.js 18+ belum terpasang. Install dari https://nodejs.org"
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "ERROR: Diperlukan Node.js 18+ (terdeteksi v$(node -p 'process.versions.node'))."
  exit 1
fi
echo "[1/5] Node.js v$(node -p 'process.versions.node') OK"

if [ ! -f server/.env ] && [ -f server/.env.example ]; then
  cp server/.env.example server/.env
  echo "[2/5] Created server/.env dari template (silakan ganti JWT_SECRET / token jika dipakai publik)."
else
  echo "[2/5] server/.env sudah ada (dilewati)."
fi

if [ ! -f client/.env ] && [ -f client/.env.example ]; then
  cp client/.env.example client/.env
  echo "      Created client/.env dari template."
fi

echo "[3/5] Installing npm dependencies (root, server, client)..."
npm install

echo "[4/5] Generating Prisma client & syncing SQLite database..."
npm run prisma:generate
npm run prisma:push

if command -v python3 >/dev/null 2>&1; then
  if [ ! -d .venv ]; then
    echo "[5/5] Membuat Python .venv & memasang requirements.txt (DuckDB + PyArrow untuk Parquet Replay)..."
    python3 -m venv .venv && .venv/bin/python -m pip install -q --upgrade pip && .venv/bin/python -m pip install -q -r requirements.txt || echo "      WARNING: Gagal memasang Python deps opsional; fitur Live MT5 tetap bisa jalan."
  else
    echo "[5/5] Python .venv sudah ada."
  fi
else
  echo "[5/5] python3 tidak ditemukan (opsional, hanya diperlukan untuk Parquet/Dukascopy Replay)."
fi

node --check server/integrations/mcp/replayfx-chart-mcp.mjs
echo ""
echo "✅ Setup selesai!"
echo "   Jalankan aplikasi : npm run dev"
echo "   Frontend         : http://localhost:3000 (Live Terminal: /live-terminal)"
echo "   Backend API      : http://localhost:5000/api/health"
echo "   MT5 Read-Only EA : salin server/integrations/mt5/ReplayFX_LiveQuoteFeed.mq5 ke <MT5 Data>/MQL5/Experts/ lalu tekan F7"
echo "   Chart MCP Server : node server/integrations/mcp/replayfx-chart-mcp.mjs"
