<div align="center">

<img src="pict.jpeg" alt="KAFX Journal" width="100%" />

# KAFX Journal

### Professional Trading Journal & Analytics Platform

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Prisma](https://img.shields.io/badge/Prisma-ORM-2D3748?style=flat-square&logo=prisma&logoColor=white)](https://www.prisma.io)
[![SQLite](https://img.shields.io/badge/SQLite-embedded-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://sqlite.org)
[![i18n](https://img.shields.io/badge/i18n-ID%20%7C%20EN-1040C0?style=flat-square)](https://www.i18next.com)

> **KAFX Journal** adalah trading journal yang dibangun khusus untuk trader aktif — mendukung backtest TradingView, live monitoring MT5, integrasi Telegram & WhatsApp, EA signal approval, Monte Carlo simulation, dan Prop Firm challenge tracking — semua dalam satu aplikasi lokal yang berjalan di mesinmu sendiri.

[Fitur](#-fitur-utama) · [🏗 Arsitektur](#-arsitektur) · [🚀 Quick Start](#-quick-start) · [📡 API Reference](#-api-reference) · [🌍 Multi-Bahasa](#-multi-bahasa)

</div>

---

## Fitur Utama

### ⚡ Live Terminal (`/live-terminal`) & MT5 Universal Hub
| Fitur | Deskripsi |
|-------|-----------|
| **Universal Read-Only MT5 EA (`v2.12`)** | Cukup pasang **1 kali di 1 chart** (`server/integrations/mt5/ReplayFX_LiveQuoteFeed.mq5`), otomatis memindai semua pair broker (`SymbolsTotal(false)`), streaming Bid/Ask, spec akun `1:1` (tick value, margin, swap, stop-out), menarik riwayat candle dalam hingga **`250.000` bar M1** (`CopyRates`), serta **tick Bid/Ask historis** (`CopyTicksRange`) — **100% read-only (tanpa `OrderSend`)** |
| **Compact CSV History Storage** | Riwayat live disimpan lokal dalam `.meta.json` + `.{TF}.bars.csv` (`server/data/live-history/`, otomatis di-ignore Git) lengkap dengan **Download Progress Monitor** (`%`, progress bar, `bar/dtk`, `ETA`, `Chunk #`, antrean multi-TF `M1–D1`, tanggal tertua, dan pengingat compile `F7`) |
| **Isolated Live Backtest + Session Setup** | Klik **`Backtest`** atau **double-tap/double-click candle → `Set Replay Start`** untuk masuk simulasi terisolasi (tanpa mengubah akun/trade SQLite live). Lengkap dengan **Setup Sesi** (nama, tipe akun `IDC/USC/USD`, saldo awal, strategi awal `Manual/Grid/Pola N`, daftar otomatis di Dashboard), mode **`TICK`/`BAR`**, **switch timeframe tanpa lookahead (`M1–D1`)**, dan **`Lanjut Backtest`** dari Dashboard/`/sessions` |
| **Unified `Bot Grid` + `Pola N Baku`** | Switcher strategi terpadu **`GRID / MARTI` | `POLA N BAKU`** di atas `OrderPanel`. Mendukung Martingale + **Grid Buy/Sell Stop searah** serta **engine deterministik Pola N Baku** (indikator box `h_b/l_c` + zona `35%/65%` native Canvas2D, `OCO Straddle`, *Expired Rule*, jam rollover WIB, bar `long_position`/`short_position` tracking real-time) |
| **Realtime Equity Strip & Mobile Split View** | Bar khusus **`Equity Realtime`** selalu tampil di atas chart (tanpa perlu scroll ke kanan!) dengan warna dinamis hijau/merah saat floating + baris `Saldo`, `Float`, dan `Pola N` yang rapi. Di **HP (`< md`)**, default mode **`Split`** menampilkan **chart di atas + panel Grid/Pola N/Order di bawah secara bersamaan** (plus opsi `Chart Full` & `Panel Full`) |
| **Drawing Tools: Teks & Fibonacci OTE** | Tool **`Teks / Catatan`** (`X`) editable (multiline, warna bebas, ukuran, background ON/OFF) dan **Fibonacci Retracement** (`F`) standar TradingView: **`0` di ujung tarikan `P2`, `1` di titik awal `P1`** (otomatis benar saat tarik bawah→atas maupun atas→bawah, plus toggle **`Balik 0↔1`**), **tanpa background** default, label **samping kanan**, default **`0 / 0.618 / 0.705 / 1`**, dan popover setting tersimpan otomatis |
| **Mobile-First `QuickTradePill`** | Pill putih draggable (`[::: BUY SELL v]`, minimize ke `ORDER`) identik di `/live-terminal` dan `/backtest`, dengan toolbar mobile ringkas & drawing bottom-sheet bebas overflow |
| **Live Forward vs Live Backtest Dashboard** | Akun Forward Test tersimpan di `TradingAccount` + `LiveTrade` (badge **`LIVE FORWARD`**), sedangkan sesi simulasi backtest terisolasi disimpan terpisah lewat **`Simpan→Dash`** (badge **`LIVE BACKTEST`**) |
| **Sound & Browser Notifications** | Synthesizer Web Audio offline (chime naik saat **TP**, nada turun saat **SL**, ping saat **Entry**, blip saat **AI/MCP**) + notifikasi browser saat tab di background, tombol mute/unmute di toolbar, dan tombol **`Tes TP` / `Tes SL`** |

### 🤖 MurplyFX AI Copilot, Native Charting & MCP Bridge
| Fitur | Deskripsi |
|-------|-----------|
| **Perintah Custom AI (Chart & Entry)** | Ketik perintah bahasa Indonesia/Inggris (mis. `"gambar S/R"`, `"gambar trendline"`, `"gambar demand supply"`, `"gambar fibonacci"`, `"tulis catatan ..."`, `"evaluasi Pola N"`, `"cari setup buy RR 1:2"`, `"hapus semua gambar"`) atau klik chip cepat — AI langsung menggambar objek native draggable termasuk anotasi **`text`** dan struktur pasar luas |
| **Safety Toggle `Auto-Entry`** | Default **`OFF`** di mode LIVE (hanya menggambar & mengisi preview); aktifkan untuk auto-eksekusi simulasi order |
| **Real-time SMC Scan & Auto-Pilot** | Analisis confluence SMC/Price Action, 1-click execution, smart R:R recalibration, dan Auto-Pilot Backtest |
| **MCP Chart Bridge (`replayfx-chart-mcp.mjs`)** | Server MCP stdio zero-dependency untuk menghubungkan **Antigravity / Claude Desktop / Cursor / Codex** langsung ke chart terbuka (`chart_get_state`, `chart_add_drawing`, `chart_delete_drawing`, `chart_clear_drawings`, `chart_apply_plan`, `chart_execute_order`, `chart_set_symbol_tf`, `chart_control_replay`, `chart_notify`) |
| **AI Performance Audit** | Evaluasi psikologi trading & borok eksekusi (FOMO, Tilt, Revenge Trade) dengan personality Quant Mentor (Bilingual ID & EN) |

### 📊 Backtest Analytics
| Fitur | Deskripsi |
|-------|-----------|
| **Import CSV** | Import langsung dari TradingView Strategy Tester dengan mode Replace / Append / Smart Merge |
| **Import MT5 XLSX** | Parse report Strategy Tester MT5 format XLSX secara otomatis |
| **Dashboard Analisa** | 6 tab analitik: Overview, Risk Recalc, RR Lab, Timing, Streaks, Pair Breakdown |
| **Journal Calendar** | Kalender bulanan dengan snapshot PnL harian bertanda `+/-`, badge jumlah trade per bulan vs total sesi, dan catatan jurnal persisten per hari |
| **Compare Sessions** | Bandingkan 2 sesi backtest side-by-side dengan synchronized crosshair Recharts |
| **Report Print** | Export laporan profesional siap cetak ke PDF |
| **Setup Review** | Filter dan review trade berdasarkan setup tag |

### Chart Replay (ReplayFX)
| Fitur | Deskripsi |
|---|---|
| **Tick-Accurate Replay** | Replay M1–D1 dari 725jt+ raw tick Dukascopy via DuckDB streaming Parquet (2003–2026), tanpa look-ahead bias |
| **TradingView-Grade Aesthetics** | Single continuous spine wick, half-pixel anti-aliasing snapping, dan palet presisi (#089981 / #F23645) |
| **Pre-Aggregated Parquet & 0% CPU Spike** | Multi-timeframe Parquet layer (M1 s/d D1) dengan latency switch instan (<30 ms) |
| **IndexedDB Offline Client Cache** | Caching candle lokal browser client (`KAFX_MarketData_Cache`) dengan instant render zero-delay |
| **Interactive Visual Order** | Drag & drop batas Entry, Stop Loss, dan Take Profit interaktif dengan live preview Risk:Reward |
| **Dynamic Milestone Timeline** | Scrubber timeline 23 tahun (2003–2026) dengan auto-spacing milestone tahun anti-tabrakan teks |
| **Custom Symbol Picker** | Bottom-sheet picker di mobile + popover desktop (provider, jumlah candle, range tanggal) |
| **Atomic Order Fill** | Pending order (Limit/Stop) terpicu otomatis menjadi posisi terbuka dalam satu batch render |
| **Server Compression (Gzip)** | Payload candle JSON terkompresi otomatis, hemat bandwidth 75% di jaringan tunnel/HP |

### Live Trading & MT5
| Fitur | Deskripsi |
|-------|-----------|
| **Live Journal** | Pantau posisi terbuka & histori trade dari akun MT5 real/demo secara real-time |
| **Trading Accounts** | Kelola multiple akun MT5 (Real, Demo, Prop Firm, Cent) |
| **MT5 Sync** | Sinkronisasi otomatis balance, equity, margin, floating PnL per akun |
| **Portfolio Overview** | Aggregasi balance, equity, dan floating dari semua akun tersambung |

### Integrations & Automation
| Fitur | Deskripsi |
|-------|-----------|
| **TradingView Webhook** | Terima sinyal dari TradingView Alert via webhook lokal (butuh tunnel untuk akses publik) |
| **EA Control Center** | Approve/reject sinyal dari MT5 Expert Advisor secara manual dengan riwayat keputusan |
| **Telegram Bot** | Notifikasi trade dan monitoring balance/equity via bot Telegram (polling mode) |
| **WhatsApp (Twilio)** | Notifikasi monitoring via WhatsApp menggunakan Twilio API |
| **Webhook Monitor** | Pantau, debug, dan test semua sinyal masuk secara real-time via SSE |

### Tools & Simulator
| Fitur | Deskripsi |
|-------|-----------|
| **Risk Calculator** | Kalkulasi lot size, SL dalam pips, dan risk dalam USD/persen real-time |
| **Monte Carlo Simulator** | Simulasi ribuan skenario berdasarkan histori trade, hitung Risk of Ruin, Best/Worst Case |
| **Prop Firm Simulator** | Cek apakah histori backtest lulus aturan prop firm (FTMO, MFF, The5ers, dll.) |
| **Quick Logger** | Catat trade manual dengan cepat tanpa perlu membuat sesi terlebih dahulu |

---

## Arsitektur

```
myfxjournal/
├── client/                       # React + Vite frontend (port 3000)
│   └── src/
│       ├── App.tsx               # Router, layout, AnimatePresence
│       ├── pages/                # 18 halaman aplikasi
│       │   ├── Home.tsx                  # Dashboard utama + session list
│       │   ├── Dashboard.tsx             # Analitik backtest 6-tab
│       │   ├── LiveJournal.tsx           # Live MT5 monitoring
│       │   ├── Accounts.tsx              # Kelola akun trading
│       │   ├── EAControlCenter.tsx       # Approve/reject EA signals
│       │   ├── Integrations.tsx          # Setup semua integrasi
│       │   ├── WebhookMonitor.tsx        # Monitor sinyal masuk
│       │   ├── MonteCarlo.tsx            # Monte Carlo simulator
│       │   ├── PropFirmSimulator.tsx     # Prop firm challenge sim
│       │   ├── MT5ReportDashboard.tsx    # MT5 XLSX analytics
│       │   ├── CSVImport.tsx             # Import + merge CSV
│       │   ├── CreateSession.tsx         # Buat sesi baru
│       │   ├── CompareSessions.tsx       # Bandingkan 2 sesi
│       │   ├── Settings.tsx              # Pengaturan app
│       │   ├── QuickLogger.tsx           # Input trade cepat
│       │   ├── SetupReview.tsx           # Review by setup tag
│       │   └── ReportPrint.tsx           # Print-ready report
│       ├── components/           # Komponen reusable
│       │   ├── AiAdvisorAudit.tsx        # Modal AI Behavioral & Performance Audit
│       │   ├── backtest/
│       │   │   ├── AiReplayCopilot.tsx   # AI SMC Copilot Modal & Auto-Pilot Panel
│       │   │   ├── CandlestickChart.tsx  # Canvas chart + drawing & floating bars
│       │   │   └── ReplayControls.tsx    # Bar replay control toolbar
│       │   ├── Sidebar.tsx               # Navigasi utama + LanguageSwitcher
│       │   ├── DashboardCharts.tsx       # Recharts analytics (6 tab)
│       │   ├── TradeTable.tsx            # Tabel trade interaktif + filter
│       │   ├── JournalCalendar.tsx       # Kalender PnL bulanan
│       │   ├── LanguageSwitcher.tsx      # Toggle bahasa ID/EN
│       │   ├── RiskCalculator.tsx        # Kalkulator risiko inline
│       │   ├── TradeDetailModal.tsx      # Modal detail trade
│       │   ├── WidgetErrorBoundary.tsx   # Error isolation per widget
│       │   ├── MetricCard.tsx            # Kartu metrik ringkasan
│       │   └── ui/                       # Primitives: Button, Input, dll.
│       ├── store/                # Zustand global state
│       │   ├── useJournalStore.ts        # Session & backtest state
│       │   └── useLiveJournalStore.ts    # Live account state
│       ├── i18n/                 # Internationalization
│       │   ├── config.ts                 # i18next + LanguageDetector setup
│       │   └── locales/
│       │       ├── id/                   # 18 namespace JSON (Bahasa Indonesia)
│       │       └── en/                   # 18 namespace JSON (English)
│       ├── hooks/                # Custom React hooks
│       └── utils/                # Helper: numberUtils, calendarStats, dll.
│
├── server/                       # Express.js + Prisma backend (port 5000)
│   └── src/
│       ├── index.ts              # Entry point, middleware, route mounting
│       ├── prisma.ts             # Prisma client singleton
│       └── routes/               # 18 route modules
│           ├── ai.ts                     # AI SMC Copilot & Quant Behavioral Audit
│           ├── sessions.ts               # CRUD backtest sessions + CSV import
│           ├── trades.ts                 # CRUD individual trades
│           ├── accounts.ts               # Trading account management
│           ├── live-trades.ts            # MT5 live position snapshot
│           ├── webhook.ts                # TradingView webhook receiver
│           ├── tradingview.ts            # TradingView integration settings
│           ├── ea-control.ts             # EA signal approval workflow
│           ├── telegram.ts               # Telegram bot + polling
│           ├── whatsapp.ts               # WhatsApp via Twilio
│           ├── mt5-integration.ts        # MT5 sync service
│           ├── mt5-reports.ts            # XLSX report parser
│           ├── integration-settings.ts   # Konfigurasi integrasi
│           ├── journal-notes.ts          # Daily journal notes
│           ├── settings.ts               # App settings
│           ├── events.ts                 # SSE stream untuk real-time
│           └── integration-logs.ts       # Log semua event integrasi
│
├── shared/
│   └── types.ts                  # TypeScript types shared client & server
│
└── package.json                  # Root: dev, prisma:push, prisma:studio
```

### Tech Stack

| Layer | Teknologi |
|-------|-----------|
| **Frontend Framework** | React 18 + TypeScript 5 + Vite 5 |
| **Styling** | Tailwind CSS v3 (Bauhaus design system) |
| **Animations** | Framer Motion (page transitions + micro-animations) |
| **Charts** | Recharts (equity curves, bar charts, scatter plots) |
| **Routing** | React Router v7 |
| **State Management** | Zustand |
| **Internationalization** | react-i18next + i18next-browser-languagedetector |
| **Backend** | Node.js 18 + Express.js |
| **ORM** | Prisma |
| **Database** | SQLite (embedded, zero config, file-based) |
| **Bot** | node-telegram-bot-api |
| **Notifications** | Twilio SDK (WhatsApp) |
| **CSV Parser** | PapaParse |

---

## 🚀 Quick Start

### Prerequisites

- **Node.js 18+** — [download](https://nodejs.org)
- **npm 9+**

### 1. Clone & 1-Command Setup (Semua OS)

Cukup clone lalu jalankan satu script setup — otomatis cek Node.js 18+, menyalin `server/.env.example` & `client/.env.example`, install seluruh dependencies, generate Prisma client, sync database SQLite, dan menyiapkan `.venv` Python opsional:

```bash
git clone https://github.com/kaarlyz/myfxjournal.git
cd myfxjournal

# Linux / macOS
chmod +x scripts/setup.sh && ./scripts/setup.sh
# atau: npm run setup:unix

# Windows (PowerShell)
.\scripts\setup.ps1
# atau: npm run setup:win
```

Setelah setup selesai, jalankan:

```bash
npm run dev
```

| Service | URL |
|---------|-----|
| 🖥 Frontend (React) | http://localhost:3000 |
| ⚡ Live Terminal (MT5 Hub) | http://localhost:3000/live-terminal |
| 🎬 Chart Replay (Parquet) | http://localhost:3000/backtest |
| 🔌 Backend API (Express) | http://localhost:5000 |
| 🏥 Health Check | http://localhost:5000/api/health |

> **Akses dari HP lewat Wi-Fi LAN:** Vite sudah bind ke `0.0.0.0:3000` dan `api.ts` otomatis memakai proxy `/api` untuk IP privat (`192.168.*`, `10.*`, `172.16–31.*`, `*.local`). Jika HP belum bisa akses (firewall aktif di Linux), jalankan:
> ```bash
> sudo ufw allow from 192.168.1.0/24 to any port 3000 proto tcp
> ```

### 2. Setup MT5 Live Feed EA (Read-Only, 1x Pasang)

1. Buka MetaTrader 5 → menu **`File → Open Data Folder`** → masuk ke `MQL5/Experts/`.
2. Salin file **`server/integrations/mt5/ReplayFX_LiveQuoteFeed.mq5`** ke folder tersebut.
3. Buka di MetaEditor lalu tekan **`F7` (Compile)** (versi **v2.11** mendukung target hingga `250.000` bar M1 dan **100% read-only** — tanpa `OrderSend` / `CTrade`).
4. Di MT5 → **`Tools → Options → Expert Advisors`** → centang **`Allow WebRequest for listed URL`** dan tambahkan:
   ```text
   http://127.0.0.1:5000
   ```
5. Attach EA ke **1 chart mana saja** (isi `InpApiKey` sesuai `REPLAYFX_SECRET_TOKEN` di `server/.env`, default lokal: `replayfx_secret_token_123`).
6. Buka **`http://localhost:3000/live-terminal`** → pilih pair mana pun dari dropdown broker → klik **`Unduh Semua`** atau **`Backtest → Unduh Semua TF`** untuk menarik riwayat lengkap dengan progress bar live.

### 3. Integrasi MCP Langsung ke Chart (Antigravity / Claude / Cursor / Codex)

Terminal memiliki server MCP stdio bawaan (`server/integrations/mcp/replayfx-chart-mcp.mjs`, zero-dependency) agar agent AI bisa langsung membaca state chart, menggambar S/R/trendline/zona/fib/posisi, mengatur plan order, atau mengontrol replay.

Cara pakai paling mudah: buka **`AI Copilot → tab MCP & Audio`**, aktifkan **`MCP Chart Bridge`**, lalu klik **`Salin JSON`** (path repo mesin Anda otomatis terisi dinamis). Format config-nya:

```json
{
  "mcpServers": {
    "replayfx-chart": {
      "command": "node",
      "args": ["<PATH_TO_REPO>/server/integrations/mcp/replayfx-chart-mcp.mjs"],
      "env": {
        "REPLAYFX_API_URL": "http://127.0.0.1:5000",
        "REPLAYFX_API_TOKEN": "replayfx_secret_token_123"
      }
    }
  }
}
```

> Untuk keamanan saat deploy publik atau sharing, ganti `JWT_SECRET` dan `REPLAYFX_SECRET_TOKEN` di `server/.env`, lalu samakan token pada `InpApiKey` MT5 EA dan `REPLAYFX_API_TOKEN` di config MCP.

### 4. Setup Manual (Tanpa Script) & Environment Variables

Jika lebih suka langkah manual:

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
npm install
npm run prisma:generate
npm run prisma:push
```

Lihat komentar lengkap di [server/.env.example](server/.env.example) dan [client/.env.example](client/.env.example) untuk opsi Telegram, Twilio WhatsApp, custom AI provider, dan path Python/Dukascopy.

### 5. Panduan Menyiapkan Data Harga & Tick (ReplayFX Parquet)

ReplayFX menggunakan engine background **Python + DuckDB** yang membaca langsung file `.parquet` (mampu query jutaan bar/tick dalam hitungan milidetik) dengan auto-resampling otomatis ke `M5`, `M15`, `M30`, `H1`, `H4`, dan `D1`.

Downloader utama sekarang terintegrasi langsung dengan repo standalone **[`dukascopydownload`](https://github.com/kaarlyz/dukascopydownload)** (5 source: `Dukascopy`, `HistData`, `Binance Spot`, `Binance Futures`, `Yahoo Finance`, sudah dilengkapi **Cloudflare DoH** bawaan & cross-OS auto-setup).

#### Langkah 1: Buat Python Virtual Environment (`.venv`) & Install Dependencies

Agar library Python tidak bentrok dengan sistem OS (PEP 668), buat `.venv` di **root folder project** (`myfxjournal/`). Backend Node.js (`parquetDataProvider.ts`) dan script workflow otomatis mendeteksi `.venv/bin/python` (Linux/macOS) maupun `.venv\Scripts\python.exe` (Windows):

```bash
# 1. Dari root project (myfxjournal/)
python3 -m venv .venv

# 2. Install library wajib dari requirements.txt (duckdb + pyarrow)
.venv/bin/python -m pip install -r requirements.txt           # Linux / macOS
# .venv\Scripts\python.exe -m pip install -r requirements.txt # Windows
```

*(Opsional: jika Python berada di lokasi lain, set `PYTHON_BIN=/path/ke/python` di `server/.env`. Jika repo `dukascopydownload` tidak ditaruh sejajar di `../dukascopydownload`, set `DUKASCOPY_DOWNLOADER_DIR=/path/ke/dukascopydownload` di `server/.env` atau gunakan flag `--downloader-dir`.)*

#### Langkah 2A (Otomatis): Download + Konversi + Validasi via `dukascopydownload`

Pastikan repo `dukascopydownload` sudah di-clone sejajar dengan `myfxjournal/`:

```bash
git clone https://github.com/kaarlyz/dukascopydownload.git ../dukascopydownload
```

Lalu jalankan satu perintah — script `market_data_workflow.py` akan menjalankan `dukascopydownload/run.py --cli` (dalam UTC + `csv.gz` + Cloudflare DoH), memantau event error/quality, mengonversi secara atomik ke Parquet (`.part` → `.parquet`), dan memvalidasi hasilnya dengan DuckDB:

```bash
# Download BTCUSD M1 dari Dukascopy (atau pakai --source auto untuk fallback otomatis)
npm run data:fetch -- --source dukascopy --instrument btcusd --timeframe m1 --from 2025-12-20 --to 2026-12-20

# Contoh simpan arsip mentah csv.gz di server/data/market-data/raw/ agar nanti bisa --append
npm run data:fetch -- --source auto --instrument xauusd --timeframe m1 --from 2025-01-01 --to 2026-12-20 --keep-raw

# Contoh pakai proxy HTTP lokal (opsional, mis. Cloudflare WARP mode proxy)
npm run data:fetch -- --source dukascopy --instrument eurusd --timeframe tick --from 2026-12-01 --to 2026-12-07 --proxy http://127.0.0.1:40000
```

> Jika download atau konversi gagal, script keluar dengan kode error (`1`/`2`), menampilkan penyebab error secara jelas, dan **file `.parquet` lama tidak tersentuh**.

#### Langkah 2B (Manual): Import File CSV / CSV.GZ / Parquet yang Sudah Didownload

Jika Anda sudah mendownload file lewat TUI `dukascopydownload` (misalnya `~/Downloads/market_data/btcusd_dukascopy_m1_bid_wib_2025-12-20_2026-12-20.csv`), atau export dari HistData/MT5/Tickstory:

```bash
# Otomatis deteksi symbol (BTCUSD), timeframe (M1), dan timezone (WIB -> UTC) dari nama file
npm run data:import -- ~/Downloads/market_data/btcusd_dukascopy_m1_bid_wib_2025-12-20_2026-12-20.csv

# Atau tentukan manual (wajib jika nama file tidak memuat info symbol/timeframe/timezone)
npm run data:import -- /path/ke/file.csv --symbol NSXUSD --timeframe M1 --timezone utc
npm run data:import -- /path/ke/file_tick.csv.gz --symbol XAUUSD --timeframe Tick --timezone wib
```

Script `server/src/services/data_converter.py` (dipanggil otomatis oleh `npm run data:import`) mendukung:
1. Input **`.csv`**, **`.csv.gz`**, dan **`.parquet`**, delimiter otomatis (`,`, `;`, tab, `|`), dan format timestamp (ISO, Unix ms/s, datetime biasa).
2. Normalisasi timezone otomatis (`auto`, `utc`, `wib`, `wita`, `wit`, `est`, `edt`, atau offset seperti `+7` / `-5`) → disimpan dalam **UTC** di skema ReplayFX (`dt`, `timestamp_ms`, `open`, `high`, `low`, `close`, `tickVolume` untuk OHLC; `timestamp_ms`, `ask`, `bid` untuk Tick).
3. Penulisan **atomik** (`.part` → `.parquet`) + validasi pasca-konversi **DuckDB** (cek skema, jumlah baris > 0, tidak ada harga NULL/NaN/≤ 0, rentang tanggal UTC & WIB).
4. Penyimpanan standar di:
   ```text
   server/data/market-data/{SYMBOL}_{TIMEFRAME}.parquet
   ```
   Contoh: `server/data/market-data/BTCUSD_M1.parquet` atau `server/data/market-data/XAUUSD_Tick.parquet` (folder ini otomatis di-ignore Git).

> **Catatan Timezone:** File hasil `dukascopydownload` dengan mode `wib` mengandung token `_wib_` pada nama file sehingga otomatis dikonversi dari `UTC+7` ke **UTC** agar waktu di chart browser (WIB) tampil tepat tanpa geser +7 jam. Satu file `*_M1.parquet` sudah cukup untuk semua timeframe (`M1` s/d `D1`).

#### Langkah 3: Cek Status Dataset & Koneksi Sumber Data

```bash
# Validasi seluruh file .parquet di server/data/market-data/ + versi duckdb/pyarrow
npm run data:status

# Sekaligus jalankan health check live ke 5 sumber data + Cloudflare DoH
npm run data:status -- --check-sources

# Tambah --json jika dipakai untuk otomasi / CI
npm run data:status -- --json
```

| Exit Code | Arti |
| :--- | :--- |
| `0` | Sukses (dataset valid; peringatan minor tetap ditampilkan) |
| `1` | Gagal saat download, konversi, atau validasi DuckDB |
| `2` | Prasyarat belum lengkap (`.venv`/paket Python kurang, file tidak ditemukan, atau repo `dukascopydownload` tidak terdeteksi) |

#### Langkah 4: Restart Server & Mulai Replay

Jika server sudah terlanjur menyala sebelum import selesai, hentikan (`Ctrl+C`) lalu jalankan ulang agar katalog instrumen & daemon DuckDB memuat dataset baru:

```bash
npm run dev
```

Setelah itu buka `http://localhost:3000/backtest`, pilih instrumen (misalnya `BTCUSD`, `NSXUSD`, atau `XAUUSD`), lalu klik **Chart Replay** atau **Jump to Date**.

---

#### 💡 Sumber Data Harga & Tick Gratis:
- **[`dukascopydownload`](https://github.com/kaarlyz/dukascopydownload) (Direkomendasikan & Terintegrasi)**: TUI & CLI 5 source (Dukascopy, HistData, Binance Spot, Binance Futures, Yahoo Finance) dengan Cloudflare DoH bawaan & cross-OS auto-setup.
- **Alternatif manual**: HistData.com, QuantDataManager, MetaTrader 5 (`Export Bars`/`Export Ticks`), atau Tickstory (lalu import via `npm run data:import -- ...`).
- Script lama `server/src/services/dukascopy_direct_downloader.py` sudah **deprecated** (memakai IP hardcode lama); gunakan `npm run data:fetch`.

#### 💡 Lokasi File Kustom (Opsional):
Jika Anda meletakkan file `.parquet` di folder lain di luar project, tentukan lokasinya di file `server/.env`:
```env
# server/.env
PARQUET_TICK_PATH="/path/ke/file_anda.parquet"
DUKASCOPY_DOWNLOADER_DIR="/path/ke/dukascopydownload"
```

---

### 5. Jalankan Development Server

```bash
npm run dev
```

| Service | URL |
|---------|-----|
| 🖥 Frontend (React) | http://localhost:3000 |
| 🔌 Backend API (Express) | http://localhost:5000 |
| 🏥 Health Check | http://localhost:5000/api/health |

---

## 📡 API Reference

### Sessions & Trades
```http
GET    /api/sessions              # Daftar semua sesi backtest
POST   /api/sessions              # Buat sesi baru
GET    /api/sessions/:id          # Detail sesi lengkap + trades
PUT    /api/sessions/:id          # Update nama / catatan sesi
DELETE /api/sessions/:id          # Hapus sesi beserta semua tradenya
POST   /api/sessions/:id/import   # Import CSV ke sesi (replace/append/smart-merge)

GET    /api/trades/:sessionId     # Semua trade dalam sesi
POST   /api/trades                # Tambah trade manual
PUT    /api/trades/:id            # Update trade
DELETE /api/trades/:id            # Hapus trade
```

### Accounts & Live Trading
```http
GET    /api/accounts              # Daftar akun trading
POST   /api/accounts              # Tambah akun baru
PUT    /api/accounts/:id          # Update detail akun
DELETE /api/accounts/:id          # Hapus akun

POST   /api/live-trades/sync/:id  # Trigger snapshot sync dari MT5
GET    /api/live-trades/:id       # Posisi terbuka + histori trade akun
```

### Integrations
```http
GET    /api/webhook               # Status webhook server
POST   /api/webhook/tradingview   # Endpoint penerima sinyal TradingView

GET    /api/integrations/settings # Baca semua konfigurasi integrasi
PUT    /api/integrations/settings # Simpan konfigurasi integrasi

POST   /api/integrations/telegram/test      # Test koneksi Telegram bot
POST   /api/integrations/whatsapp/test      # Test koneksi WhatsApp
POST   /api/integrations/mt5/sync/:id       # Trigger MT5 sync manual
GET    /api/integrations/logs               # Log event semua integrasi

GET    /api/events                # SSE stream untuk real-time updates
```

### EA Control Center
```http
GET    /api/ea-control/signals              # Daftar pending signals
POST   /api/ea-control/signals/:id/decide  # Approve / reject signal
DELETE /api/ea-control/signals              # Clear semua pending signals
```

### Live Terminal, Deep History & Backtest Sessions
```http
GET    /api/live-quotes/symbols                        # Daftar pair aktif & metadata MT5
GET    /api/live-quotes/catalog                        # Katalog seluruh pair broker
POST   /api/live-quotes/subscribe                      # Subscribe pair on-demand tanpa attach ulang EA
GET    /api/live-quotes/snapshot                       # Snapshot quote + candle + progress unduhan
GET    /api/live-quotes/stream                         # SSE real-time tick, bar, & progress unduhan
GET    /api/live-quotes/history/list                   # Cakupan bar/tick tersimpan di disk (.csv/.jsonl)
POST   /api/live-quotes/history/pull                   # Antre unduh riwayat dalam dari MT5 EA
GET    /api/live-quotes/history/status?symbol=&all=1   # Progress detail per TF (%, bar/dtk, ETA, brokerTotalBars)
GET    /api/live-quotes/history/older                  # Lazy-load candle lama saat scroll kiri
GET    /api/live-quotes/history/replay                 # Data lengkap untuk isolated backtest

POST   /api/live-terminal/account/ensure               # Buat/ambil akun Forward Test persisten
GET    /api/live-terminal/state                        # Muat posisi terbuka, history, & session ID
POST   /api/live-terminal/trade/open                   # Simpan entry Forward Test
POST   /api/live-terminal/trade/modify                 # Update SL/TP Forward Test
POST   /api/live-terminal/trade/close                  # Tutup posisi & update saldo atomik
POST   /api/live-terminal/sync-to-dashboard            # Sinkron akun LIVE FORWARD ke Dashboard
POST   /api/live-terminal/backtest-session/save        # Simpan sesi LIVE BACKTEST terpisah ke Dashboard
GET    /api/live-terminal/backtest-sessions            # Daftar sesi LIVE FORWARD & LIVE BACKTEST
GET    /api/live-terminal/drawings/:symbol             # Muat drawing persisten per pair
PUT    /api/live-terminal/drawings/:symbol             # Simpan drawing persisten per pair
```

### MCP Chart Bridge
```http
POST   /api/chart-bridge/state                         # Browser publish snapshot chart aktif
GET    /api/chart-bridge/state?caller=mcp              # MCP server baca state chart aktif
GET    /api/chart-bridge/status                        # Status koneksi, path MCP dinamis, & log perintah
POST   /api/chart-bridge/commands                      # Antre perintah MCP ke chart terbuka
GET    /api/chart-bridge/commands/pending              # Browser ambil perintah MCP terbaru
POST   /api/chart-bridge/commands/:id/ack              # Konfirmasi hasil eksekusi perintah
```

### AI Copilot & Performance Advisor
```http
POST   /api/ai/analyze-chart       # Real-time SMC Chart Analysis & Copilot Signal
POST   /api/ai/analyze-session/:id # AI Performance & Behavioral Audit untuk Sesi Backtest
POST   /api/ai/analyze-trade/:id   # AI Behavioral Audit untuk Trade Tunggal
GET    /api/ai/config              # Baca konfigurasi AI & LLM Model
POST   /api/ai/config              # Update konfigurasi AI & LLM Model
```

### Misc
```http
GET    /api/journal-notes/:scope/:contextId/:dateKey  # Baca catatan harian
POST   /api/journal-notes                             # Simpan catatan harian
GET    /api/settings                                  # Baca app settings
PUT    /api/settings                                  # Update app settings
GET    /api/health                                    # Health check
```

---

## 🌍 Multi-Bahasa

KAFX Journal mendukung:
- 🇮🇩 **Bahasa Indonesia** (default)
- 🇺🇸 **English**

Ganti bahasa via tombol **🇮🇩 ID / 🇺🇸 EN** di pojok kiri bawah sidebar. Pilihan tersimpan otomatis.

Locale files ada di `client/src/i18n/locales/` — 18 namespace JSON per bahasa:

```
locales/
├── id/  (Indonesian)    └── en/  (English)
    ├── common.json           ├── common.json
    ├── home.json             ├── home.json
    ├── sidebar.json          ├── sidebar.json
    ├── dashboard.json        ├── dashboard.json
    ├── settings.json         ├── settings.json
    ├── accounts.json         ├── accounts.json
    ├── createSession.json    ├── createSession.json
    ├── csvImport.json        ├── csvImport.json
    ├── liveJournal.json      ├── liveJournal.json
    ├── eaControl.json        ├── eaControl.json
    ├── webhook.json          ├── webhook.json
    ├── integrations.json     ├── integrations.json
    ├── monteCarlo.json       ├── monteCarlo.json
    ├── propFirm.json         ├── propFirm.json
    ├── compareSessions.json  ├── compareSessions.json
    ├── mt5.json              ├── mt5.json
    ├── tradeModal.json       ├── tradeModal.json
    └── quickLogger.json      └── quickLogger.json
```

---

## 🗄 Database Schema

```prisma
model Session {
  id, name, symbol, timeframe, accountMode, initialBalance
  notes, tags, createdAt, trades Trade[]
}

model Trade {
  id, sessionId, symbol, side, lots
  entryPrice, exitPrice, entryTime, exitTime
  sl, tp, pnl, commission, swap, netPnlUsd
  setupTag, notes, status
}

model TradingAccount {
  id, name, accountNumber, broker, server
  accountType (DEMO/REAL/PROP), currency, leverage
  balance, equity, margin, floatingPnl, lastSync
}

model LiveTrade {
  id, accountId, symbol, type, lots
  openPrice, currentPrice, sl, tp
  floatingPnl, openTime, status
}

model EASignal {
  id, symbol, action, price, sl, tp, lots
  status (PENDING/APPROVED/REJECTED/DISMISSED)
  receivedAt, decidedAt
}

model IntegrationSetting { key, value }
model DailyJournalNote   { scope, contextId, dateKey, content }
model IntegrationLog     { id, source, message, level, createdAt }
model MT5Report          { id, filename, rawData, createdAt }
```

---

## Chart UX Audit

Backtest chart sudah ditata ulang untuk fokus interaksi, bukan dekorasi. Perubahan utama:
- zoom mouse tetap cursor-centered
- pinch pakai focal point yang sama
- swipe horizontal touchpad jadi pan saja
- page scroll di luar chart tetap normal
- viewport prepend dan append dijaga supaya tidak lompat
- label mode replay dipertegas jadi Chart Replay

### Verification status
- AUTOMATED VERIFIED: build dan lint setelah perubahan
- NOT VERIFIED: browser manual, touchpad hardware, real-browser zoom QA
- NOT VERIFIED: flow pengguna end-to-end di browser

---

## 🛠 Scripts

```bash
# Setup otomatis (sekali setelah clone)
npm run setup:unix         # Linux / macOS (scripts/setup.sh)
npm run setup:win          # Windows PowerShell (scripts/setup.ps1)

# Development (server + client bersamaan via concurrently)
npm run dev

# Verification / CI lokal
npm run check              # Type-check server + build client + cek syntax MCP
npm run check:server       # npx tsc --noEmit (server)
npm run check:client       # npx tsc --noEmit + vite build (client)
npm run check:mcp          # Cek syntax server MCP stdio

# MCP Chart Server (stdio JSON-RPC 2.0)
npm run mcp:chart

# Database management
npm run prisma:generate    # Regenerate Prisma client (wajib setelah clone)
npm run prisma:push        # Apply schema changes ke database
npm run prisma:studio      # Buka Prisma Studio (database GUI visual)

# Market data workflow (ReplayFX Parquet + dukascopydownload integration)
npm run data:status                           # Cek dataset .parquet & Python deps
npm run data:status -- --check-sources        # Sekaligus cek 5 source + Cloudflare DoH
npm run data:import -- /path/ke/file.csv      # Konversi CSV/CSV.GZ/Parquet + validasi DuckDB
npm run data:fetch -- --source auto --instrument btcusd --timeframe m1 --from 2025-12-20 --to 2026-12-20
```

---

## 🔒 Security & Privacy

| Aspek | Status |
|-------|--------|
| Data tersimpan lokal (SQLite + CSV) | ✅ Tidak ada cloud; `*.db`, `.env`, `server/data/market-data/`, dan `server/data/live-history/` otomatis di-ignore Git |
| MT5 Live Feed EA (`ReplayFX_LiveQuoteFeed.mq5`) | ✅ 100% read-only (dicek otomatis oleh GitHub Actions CI `.github/workflows/ci.yml`) |
| Auth endpoint `/api/*` | ✅ Wajib Bearer token (`JWT` web atau `REPLAYFX_SECRET_TOKEN`) |
| Remote trade execution | ❌ Sengaja dinonaktifkan |
| EA signal auto-execution | ❌ Selalu butuh approve manual |
| Tracking / analytics | ❌ Tidak ada |
| Webhook akses publik | ⚠️ Butuh tunnel (cloudflared / ngrok) — ganti `JWT_SECRET` & `REPLAYFX_SECRET_TOKEN` dulu |

---

## 📦 Changelog

| Versi | Perubahan |
|-------|-----------|
| v2.4 | Live Terminal (`/live-terminal`) universal read-only MT5 EA v2.11 (`250k` M1 bars, compact CSV storage, `DownloadProgressCard` multi-TF), isolated Live Backtest (`TICK`/`BAR` smooth replay `1x–25x`, double-tap `Set Replay Start`, `Simpan→Dash`), unified `Bot Grid` Martingale + Pyramid Buy/Sell Stop, shared draggable `QuickTradePill`, Native AI Chart Agent + custom commands, zero-dependency MCP Chart Bridge (`replayfx-chart-mcp.mjs`), Web Audio SL/TP sound & browser notifications, cross-OS setup scripts (`setup.sh` / `setup.ps1`), `.env.example`, dan GitHub Actions CI |
| v2.3 | MurplyFX AI Copilot & Performance Advisor (Real-time SMC Chart Analysis, 1-Click Execution, Smart R:R Recalibration, Auto-Pilot Backtest Mode, Quant Behavioral Audit) |
| v2.2 | ReplayFX mobile UX (compact header, symbol bottom-sheet, pill anti-overlap), atomic order fill, auto-recenter canvas, GPU drag, symbols API cache, MT5/EA/Telegram/WhatsApp/PropFirm/MonteCarlo docs |
| v2.1 | Multi-bahasa ID/EN (react-i18next), LanguageSwitcher, 36 locale files |
| v2.0 | Bauhaus Design System, full page migration dari dark ke flat light |
| v1.9 | EA Control Center improvements, signal dismiss & clear all |
| v1.8 | Journal Calendar, Daily Notes persistence via SQLite |
| v1.7 | Framer Motion page transitions, cross-filtering charts, scatter plots |
| v1.6 | MT5 Report Analyzer, XLSX import, MT5 equity curve dashboard |
| v1.5 | Onboarding flow, Compare Sessions, synchronized crosshair |
| v1.0 | Initial release: CSV import, backtest analytics, live journal |

---

## 👤 Author

**Eka Restu Syahputra**


---

<div align="center">

**KAFX Journal v2.4** · React + Express + SQLite + Prisma + Live MT5 Hub + MurplyFX AI & MCP  
*ngapain ngoding mending scrool fesnuk*

</div>

