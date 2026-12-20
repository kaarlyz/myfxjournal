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

### 🤖 MurplyFX AI Copilot & Performance Advisor
| Fitur | Deskripsi |
|-------|-----------|
| **Real-time Chart Analysis** | Analisis Price Action & SMC Confluence (Liquidity Sweep, FVG, MSS/CHoCH, Premium/Discount Zone) langsung dari data candle real-time |
| **1-Click Execution** | Eksekusi 1-click langsung untuk Market Entry atau Pending Order (Limit/Stop) dari sinyal AI |
| **Smart R:R Protection** | Deteksi live R:R rusak saat harga lari + opsi Auto-Recalibrate TP untuk menjaga rasio Risk:Reward target |
| **Auto-Pilot Backtest Mode** | Mode otomatis yang melangkah bar replay, memanggil AI scan di setiap candle, mengeksekusi order, dan memantau trade hingga TP/SL tanpa klik manual |
| **AI Performance Audit** | Evaluasi psikologi trading & borok eksekusi (FOMO, Tilt, Revenge Trade) dengan personality Quant Mentor (Roast & Hype / Bilingual ID & EN) |

### 📊 Backtest Analytics
| Fitur | Deskripsi |
|-------|-----------|
| **Import CSV** | Import langsung dari TradingView Strategy Tester dengan mode Replace / Append / Smart Merge |
| **Import MT5 XLSX** | Parse report Strategy Tester MT5 format XLSX secara otomatis |
| **Dashboard Analisa** | 6 tab analitik: Overview, Risk Recalc, RR Lab, Timing, Streaks, Pair Breakdown |
| **Journal Calendar** | Kalender bulanan dengan snapshot PnL harian dan catatan jurnal persisten per hari |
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

### 1. Clone & Install

```bash
git clone https://github.com/kaarlyz/myfxjournal.git
cd myfxjournal
npm install
```

> Script `postinstall` secara otomatis menginstall dependencies untuk `client/` dan `server/`.

### 2. Setup Database

```bash
# Generate Prisma client (wajib setelah clone pertama kali)
npm run prisma:generate

# Apply schema ke SQLite (file database dibuat otomatis di server/prisma/dev.db)
npm run prisma:push
```

### 3. Environment Variables (Opsional)

Buat file `server/.env` untuk mengaktifkan integrasi eksternal:

```env
# Server port (default: 5000)
PORT=5000

#database
DATABASE_URL="file:./dev.db"


# Telegram Bot (opsional — dari @BotFather)
TELEGRAM_BOT_TOKEN=your_bot_token_here

# Twilio WhatsApp (opsional)
TWILIO_ACCOUNT_SID=your_sid
TWILIO_AUTH_TOKEN=your_token
TWILIO_WHATSAPP_FROM=whatsapp:+14155238886
```

### 4. Panduan Menyiapkan Data Harga & Tick (ReplayFX)

ReplayFX menggunakan engine background **Python + DuckDB** yang membaca langsung file `.parquet` (mampu query jutaan bar/tick dalam hitungan milidetik) dengan auto-resampling otomatis ke `M5`, `M15`, `M30`, `H1`, `H4`, dan `D1`.

#### Langkah 1: Buat Python Virtual Environment (`.venv`) & Install Dependencies

Agar library Python tidak bentrok dengan sistem OS (terutama di Linux modern yang memblokir `pip install` global / PEP 668), buat `.venv` di **root folder project** (`myfxjournal/`). Backend Node.js (`parquetDataProvider.ts`) **otomatis mendeteksi** `.venv/bin/python3` maupun `server/.venv/bin/python3`:

```bash
# 1. Pastikan berada di root project (mis. myfxjournal/)
python3 -m venv .venv

# 2. Aktifkan virtual environment
source .venv/bin/activate        # Linux / macOS
# .venv\Scripts\activate         # Windows PowerShell / CMD

# 3. Install library wajib (duckdb untuk query cepat, pyarrow untuk konverter Parquet)
pip install duckdb pyarrow
```

*(Opsional: jika Anda menggunakan binary Python di lokasi berbeda, set `PYTHON_BIN=/path/ke/python` di `server/.env`).*

#### Langkah 2: Konversi Data CSV ke Format `.parquet`

Jika Anda sudah memiliki file histori harga berformat **CSV** (misalnya export dari HistData, MetaTrader, Dukascopy, atau Tickstory) seperti `server/data/market-data/nsxusd-m1-bid-....csv`:

Gunakan script konverter bawaan **`server/src/services/data_converter.py`** (jalankan saat `.venv` aktif):

```bash
# Untuk data OHLC M1 (contoh: NSXUSD)
.venv/bin/python3 server/src/services/data_converter.py server/data/market-data/NAMA_FILE_ANDA.csv NSXUSD --timeframe M1

# Untuk data Tick mentah (jika kolom CSV berisi Ask/Bid)
.venv/bin/python3 server/src/services/data_converter.py server/data/market-data/NAMA_FILE_TICK.csv XAUUSD --timeframe Tick
```

Script di atas akan otomatis:
1. Mendeteksi delimiter CSV (`,`, `;`, tab), header/tanpa header, serta format tanggal (`datetime`, `timestamp_ms`, dll.).
2. Menstandarkan kolom ke skema ReplayFX (`dt`, `timestamp_ms`, `open`, `high`, `low`, `close`, `tickVolume` untuk OHLC; `timestamp_ms`, `ask`, `bid` untuk Tick).
3. Menyimpan hasil akhir ke:
   ```text
   server/data/market-data/{SYMBOL}_{TIMEFRAME}.parquet
   ```
   Contoh: `server/data/market-data/NSXUSD_M1.parquet` atau `server/data/market-data/XAUUSD_Tick.parquet`.

> **Catatan Timezone:** Pastikan timestamp CSV Anda dalam UTC (atau standar `timestamp_ms` Unix) agar tampil akurat sebagai waktu lokal di chart (mis. WIB `UTC+7` di browser). Satu file `*_M1.parquet` sudah cukup untuk semua timeframe (`M1` s/d `D1`) karena backend otomatis melakukan resampling.

#### Langkah 3: Restart Server & Mulai Replay

Jika server sudah terlanjur menyala sebelum konversi selesai, hentikan (`Ctrl+C`) lalu jalankan ulang agar katalog instrumen & daemon DuckDB memuat dataset baru:

```bash
npm run dev
```

Setelah itu buka `http://localhost:3000/backtest`, pilih instrumen (misalnya `NSXUSD` atau `XAUUSD`), lalu klik **Chart Replay** atau **Jump to Date**.

---

#### 💡 Sumber Data Harga & Tick Gratis:
- **HistData.com**: Histori M1 CSV untuk Forex & Indeks (`NSXUSD`, `XAUUSD`, `EURUSD`, dll.).
- **QuantDataManager (Gratis & Direkomendasikan)**: Download histori tick Dukascopy dari tahun 2003 sampai sekarang.
- **MetaTrader 5**: Buka menu `View -> Symbols -> Bar/Ticks`, lalu klik `Export Bars` atau `Export Ticks`.
- **Tickstory**: Export data Dukascopy ke format Parquet atau CSV.

#### 💡 Lokasi File Kustom (Opsional):
Jika Anda meletakkan file `.parquet` di folder lain di luar project, tentukan lokasinya di file `server/.env`:
```env
# server/.env
PARQUET_TICK_PATH="/path/ke/file_anda.parquet"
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
# Development (server + client bersamaan via concurrently)
npm run dev

# Database management
npm run prisma:generate    # Regenerate Prisma client (wajib setelah clone)
npm run prisma:push        # Apply schema changes ke database
npm run prisma:studio      # Buka Prisma Studio (database GUI visual)

# Build
cd client && npm run build   # Build React app ke dist/
cd server && npm run build   # Compile TypeScript server
```

---

## 🔒 Security & Privacy

| Aspek | Status |
|-------|--------|
| Data tersimpan lokal (SQLite) | ✅ Tidak ada cloud |
| Remote trade execution | ❌ Sengaja dinonaktifkan |
| EA signal auto-execution | ❌ Selalu butuh approve manual |
| Tracking / analytics | ❌ Tidak ada |
| Webhook akses publik | ⚠️ Butuh tunnel (cloudflared / ngrok) |

---

## 📦 Changelog

| Versi | Perubahan |
|-------|-----------|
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

**KAFX Journal v2.3** · React + Express + SQLite + Prisma + MurplyFX AI  
*ngapain ngoding mending scrool fesnuk*

</div>

