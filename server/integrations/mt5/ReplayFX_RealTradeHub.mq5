//+------------------------------------------------------------------+
//|                                      ReplayFX_RealTradeHub.mq5   |
//|  UNIFIED MT5 Real Trade Executor + Live Quote/History Hub (v3.00)|
//|  Attach ONCE to ANY single chart — serves ALL broker pairs,      |
//|  deep history (CopyRates), real ticks (CopyTicksRange),          |
//|  real account/position/pending/deal sync, AND guarded CTrade     |
//|  execution (Manual + Grid/Martingale + Pola N Baku).             |
//|                                                                  |
//|  SAFETY DEFAULTS:                                                |
//|    InpEnableTrading    = false  (wajib diubah ke true manual)    |
//|    InpAllowRealAccount = false  (wajib diubah ke true utk REAL)  |
//+------------------------------------------------------------------+
#property copyright "ReplayFX / KAFX Journal"
#property version   "3.10"
#property strict
#property description "Unified ReplayFX MT5 Hub v3.10: live quotes, broker catalog, CopyRates, CopyTicksRange, real account/positions/pending/deals sync, dynamic web-synced guards, and CTrade execution."

#include <Trade\Trade.mqh>

//--- Backend Connection
input string InpApiUrl              = "http://127.0.0.1:5000";     // ReplayFX Backend URL
input string InpApiKey              = "replayfx_secret_token_123"; // REPLAYFX_SECRET_TOKEN / SystemSetting secretToken

//--- REAL EXECUTION SAFETY GUARDS (Hard-enforced inside MT5 EA!)
input bool   InpEnableTrading       = false;                       // [SAFETY] Aktifkan eksekusi order dari web
input bool   InpAllowRealAccount    = false;                       // [SAFETY] Izinkan akun REAL (bukan hanya Demo)
input long   InpMagicNumber         = 20261224;                    // Magic Number khusus order web ReplayFX
input double InpMaxLotPerOrder      = 0.05;                        // Batas keras lot per order
input double InpMaxTotalLot         = 0.50;                        // Batas keras total lot terbuka (Magic ini)
input int    InpMaxOpenPositions    = 10;                          // Batas keras posisi terbuka (Magic ini)
input double InpMaxDailyLossAccount = 0.0;                         // Batas rugi harian (mata uang akun, 0=off)
input int    InpMaxSpreadPoints     = 0;                           // Batas spread order market (points, 0=off)
input int    InpMaxSlippagePoints   = 30;                          // Maks slippage / deviation (points)
input string InpAllowedSymbols      = "";                          // Kosong=semua pair, atau mis: BTCUSDc,USTECc
input int    InpStatePushMs         = 250;                         // Interval sync akun/posisi & poll order (ms)

//--- Live Feed & History Parameters
input string InpSymbols             = "";                          // Kosong = pair chart aktif sebagai default awal
input int    InpIntervalMs          = 100;                         // Timer push quote interval (ms, min 50)
input int    InpSeedBars            = 1500;                        // Jumlah candle awal cepat per timeframe
input int    InpDeepChunkBars       = 2000;                        // Ukuran batch download riwayat dalam (bars)
input int    InpDeepM1Bars          = 0;                           // Target maks M1 (0 = tanpa batas / mentok broker)
input int    InpDeepM5Bars          = 0;                           // Target maks M5 (0 = tanpa batas / mentok broker)
input int    InpDeepM15Bars         = 0;                           // Target maks M15 (0 = tanpa batas / mentok broker)
input int    InpDeepM30Bars         = 0;                           // Target maks M30 (0 = tanpa batas / mentok broker)
input int    InpDeepH1Bars          = 0;                           // Target maks H1 (0 = tanpa batas / mentok broker)
input int    InpDeepH4Bars          = 0;                           // Target maks H4 (0 = tanpa batas / mentok broker)
input int    InpDeepD1Bars          = 0;                           // Target maks D1 (0 = tanpa batas / mentok broker)
input int    InpDeepTickDays        = 0;                           // Default rentang hari tick (0 = semua arsip broker)
input int    InpDeepTickChunk       = 2000;                        // Ukuran batch POST tick historis
input int    InpDeepTickMax         = 0;                           // Batas maks tick per tarikan (0 = tanpa batas)
input int    InpHeartbeatMs         = 2000;                        // Heartbeat walau harga belum berubah (ms)
input int    InpSpecRefreshMs       = 15000;                       // Refresh spec statis simbol (ms)
input int    InpValRefreshMs        = 2000;                        // Refresh tickValue/margin dinamis (ms)
input int    InpCatalogChunkSize    = 60;                          // Jumlah simbol per batch POST catalog
input int    InpMaxActiveSymbols    = 50;                          // Maks pair aktif di-stream serentak

CTrade   g_trade;

// Runtime dynamic risk guards (initialized from EA inputs, synced live from web via SYNC_GUARDS)
double   g_maxLotPerOrder      = 0.05;
double   g_maxTotalLot         = 0.50;
int      g_maxOpenPositions    = 10;
double   g_maxDailyLossAccount = 0.0;
int      g_maxSpreadPoints     = 0;
int      g_maxSlippagePoints   = 30;

// Active quote symbol slots
string   g_symbols[];
double   g_lastBid[];
double   g_lastAsk[];
long     g_lastTickMsc[];

// Cached static symbol metadata
int      g_digits[];
double   g_pointSize[];
double   g_tickSize[];
double   g_contractSize[];
double   g_swapLong[];
double   g_swapShort[];
double   g_minLot[];
double   g_lotStep[];
double   g_maxLot[];
string   g_currProfit[];
ulong    g_lastSpecMs[];

// Cached dynamic broker conversion values
double   g_tickValProfit[];
double   g_tickValLoss[];
double   g_marginPerLot[];
double   g_valRefPrice[];
ulong    g_lastValMs[];

// Pending dynamic seed queue
string   g_seedQueue[];
int      g_seedRetries[];
ulong    g_seedNextAttemptMs[];

// Pending chunked deep broker bar history queue ("BTCUSDc:M1")
string   g_deepSym[];
string   g_deepTf[];
int      g_deepOffset[];
int      g_deepTarget[];
int      g_deepRetries[];
ulong    g_deepNextMs[];
ulong    g_lastDeepChunkMs = 0;

// Pending chunked historical Bid/Ask tick queue ("BTCUSDc:7")
string   g_tickSym[];
long     g_tickToMsc[];
long     g_tickFromMsc[];
int      g_tickDays[];
int      g_tickLoaded[];
int      g_tickEmptyWindows[];
int      g_tickRetries[];
ulong    g_tickNextMs[];
ulong    g_lastTickChunkMs = 0;

// Idempotency ring buffer for executed command IDs
string   g_processedCmdIds[256];
int      g_processedCmdHead = 0;

// Cached terminal/account metadata
long     g_cachedOffsetSec = 0;
ulong    g_lastOffsetMs    = 0;
string   g_broker          = "";
string   g_server          = "";
string   g_acctCurr        = "";
long     g_leverage        = 0;
double   g_stopOutLvl      = 0.0;
ulong    g_lastAcctMs      = 0;

ulong    g_lastSentAtMs    = 0;
ulong    g_lastStatePushMs = 0;
bool     g_forceStatePush  = true;
ulong    g_lastErrLogMs    = 0;
ulong    g_lastPushRttMs   = 0;
bool     g_hasPushRtt      = false;
bool     g_needCatalogPush = true;

//+------------------------------------------------------------------+
//| JSON & Time Helpers                                              |
//+------------------------------------------------------------------+
string JsonEscape(string s)
{
   StringReplace(s, "\\", "\\\\");
   StringReplace(s, "\"", "\\\"");
   StringReplace(s, "\r", " ");
   StringReplace(s, "\n", " ");
   return s;
}

bool JsonGetBool(string json, string key, bool defaultVal)
{
   string needle = "\"" + key + "\":";
   int pos = StringFind(json, needle);
   if(pos < 0) return defaultVal;
   int start = pos + StringLen(needle);
   int len = StringLen(json);
   while(start < len && (StringSubstr(json, start, 1) == " " || StringSubstr(json, start, 1) == "\t")) start++;
   if(StringSubstr(json, start, 4) == "true") return true;
   if(StringSubstr(json, start, 5) == "false") return false;
   return defaultVal;
}

string JsonGetString(string json, string key)
{
   string needle = "\"" + key + "\":";
   int pos = StringFind(json, needle);
   if(pos < 0) return "";
   int start = pos + StringLen(needle);
   int len = StringLen(json);
   while(start < len && (StringSubstr(json, start, 1) == " " || StringSubstr(json, start, 1) == "\t")) start++;
   if(start >= len || StringSubstr(json, start, 1) != "\"") return "";
   start++;
   string out = "";
   for(int i = start; i < len; i++)
   {
      string ch = StringSubstr(json, i, 1);
      if(ch == "\\" && i + 1 < len)
      {
         out += StringSubstr(json, i + 1, 1);
         i++;
         continue;
      }
      if(ch == "\"") break;
      out += ch;
   }
   return out;
}

string JsonGetRawNumber(string json, string key)
{
   string needle = "\"" + key + "\":";
   int pos = StringFind(json, needle);
   if(pos < 0) return "";
   int start = pos + StringLen(needle);
   int len = StringLen(json);
   while(start < len && (StringSubstr(json, start, 1) == " " || StringSubstr(json, start, 1) == "\t")) start++;
   if(start >= len) return "";
   string out = "";
   for(int i = start; i < len; i++)
   {
      string ch = StringSubstr(json, i, 1);
      if(ch == "," || ch == "}" || ch == "]" || ch == " " || ch == "\r" || ch == "\n" || ch == "\t") break;
      out += ch;
   }
   return out;
}

double JsonGetDouble(string json, string key, double defaultVal)
{
   string raw = JsonGetRawNumber(json, key);
   if(StringLen(raw) == 0 || raw == "null") return defaultVal;
   return StringToDouble(raw);
}

long JsonGetLong(string json, string key, long defaultVal)
{
   string raw = JsonGetRawNumber(json, key);
   if(StringLen(raw) == 0 || raw == "null") return defaultVal;
   return (long)StringToInteger(raw);
}

// Extracts top-level JSON objects inside `"commands":[ {...}, {...} ]` safely
int ExtractCommandObjects(string json, string &outObjs[])
{
   ArrayResize(outObjs, 0);
   string needle = "\"commands\":";
   int pos = StringFind(json, needle);
   if(pos < 0) return 0;
   int len = StringLen(json);
   int i = pos + StringLen(needle);
   while(i < len && StringSubstr(json, i, 1) != "[")
   {
      if(StringSubstr(json, i, 1) == "}" || StringSubstr(json, i, 1) == "n") return 0;
      i++;
   }
   if(i >= len) return 0;
   i++; // skip '['

   int count = 0;
   while(i < len)
   {
      string ch = StringSubstr(json, i, 1);
      if(ch == "]") break;
      if(ch == "{")
      {
         int start = i;
         int depth = 0;
         bool inStr = false;
         bool esc = false;
         for(; i < len; i++)
         {
            string c = StringSubstr(json, i, 1);
            if(inStr)
            {
               if(esc) esc = false;
               else if(c == "\\") esc = true;
               else if(c == "\"") inStr = false;
            }
            else
            {
               if(c == "\"") inStr = true;
               else if(c == "{") depth++;
               else if(c == "}")
               {
                  depth--;
                  if(depth == 0)
                  {
                     ArrayResize(outObjs, count + 1);
                     outObjs[count] = StringSubstr(json, start, i - start + 1);
                     count++;
                     break;
                  }
               }
            }
         }
      }
      i++;
   }
   return count;
}

bool HasProcessedCmd(string cmdId)
{
   if(StringLen(cmdId) == 0) return false;
   for(int i = 0; i < 256; i++)
   {
      if(g_processedCmdIds[i] == cmdId) return true;
   }
   return false;
}

void MarkProcessedCmd(string cmdId)
{
   if(StringLen(cmdId) == 0) return;
   g_processedCmdIds[g_processedCmdHead] = cmdId;
   g_processedCmdHead = (g_processedCmdHead + 1) % 256;
}

long GetServerToUtcOffsetSec(bool forceRefresh)
{
   ulong nowMs = GetTickCount64();
   if(!forceRefresh && g_lastOffsetMs > 0 && (nowMs - g_lastOffsetMs) < 60000)
      return g_cachedOffsetSec;

   datetime tc = TimeCurrent();
   datetime tg = TimeGMT();
   if(tc <= 0 || tg <= 0)
      return g_cachedOffsetSec;

   long raw = (long)(tc - tg);
   if(raw < -43200 || raw > 50400)
      return g_cachedOffsetSec;

   g_cachedOffsetSec = (long)(MathRound((double)raw / 900.0) * 900.0);
   g_lastOffsetMs = nowMs;
   return g_cachedOffsetSec;
}

string GetTradeModeString()
{
   long mode = AccountInfoInteger(ACCOUNT_TRADE_MODE);
   if(mode == ACCOUNT_TRADE_MODE_REAL) return "REAL";
   if(mode == ACCOUNT_TRADE_MODE_DEMO) return "DEMO";
   if(mode == ACCOUNT_TRADE_MODE_CONTEST) return "CONTEST";
   return "UNKNOWN";
}

bool IsRealAccount()
{
   return (AccountInfoInteger(ACCOUNT_TRADE_MODE) == ACCOUNT_TRADE_MODE_REAL);
}

void RefreshAccountMetaIfNeeded(ulong nowMs, bool force)
{
   if(!force && g_lastAcctMs > 0 && (nowMs - g_lastAcctMs) < (ulong)MathMax(2000, InpSpecRefreshMs))
      return;
   g_broker     = AccountInfoString(ACCOUNT_COMPANY);
   g_server     = AccountInfoString(ACCOUNT_SERVER);
   g_acctCurr   = AccountInfoString(ACCOUNT_CURRENCY);
   g_leverage   = AccountInfoInteger(ACCOUNT_LEVERAGE);
   g_stopOutLvl = AccountInfoDouble(ACCOUNT_MARGIN_SO_SO);
   g_lastAcctMs = nowMs;
}

int HttpPostJson(string endpoint, string jsonBody, ulong &rttMsOut, string &respBodyOut, int timeoutMs = 1500)
{
   string url = InpApiUrl;
   while(StringLen(url) > 0 && StringSubstr(url, StringLen(url) - 1, 1) == "/")
      url = StringSubstr(url, 0, StringLen(url) - 1);
   url += endpoint;

   string headers = "Content-Type: application/json\r\nAuthorization: Bearer " + InpApiKey + "\r\n";
   char postData[];
   char resultData[];
   string resultHeaders = "";

   int utf8Len = StringToCharArray(jsonBody, postData, 0, WHOLE_ARRAY, CP_UTF8);
   if(utf8Len > 0) ArrayResize(postData, utf8Len - 1);

   ResetLastError();
   ulong t0 = GetTickCount64();
   int status = WebRequest("POST", url, headers, timeoutMs, postData, resultData, resultHeaders);
   rttMsOut = GetTickCount64() - t0;

   respBodyOut = (ArraySize(resultData) > 0) ? CharArrayToString(resultData, 0, WHOLE_ARRAY, CP_UTF8) : "";

   if(status < 0)
   {
      ulong nowMs = GetTickCount64();
      if(nowMs - g_lastErrLogMs >= 10000)
      {
         g_lastErrLogMs = nowMs;
         int err = GetLastError();
         if(err == 4014)
            Print("[ReplayFX Hub v3.00] WebRequest blocked (4014). Tambahkan '", InpApiUrl,
                  "' di Tools -> Options -> Expert Advisors -> Allow WebRequest.");
         else
            Print("[ReplayFX Hub v3.00] POST gagal ", url, " err=", err);
      }
   }
   else if(status >= 400)
   {
      ulong nowMs = GetTickCount64();
      if(nowMs - g_lastErrLogMs >= 10000)
      {
         g_lastErrLogMs = nowMs;
         Print("[ReplayFX Hub v3.00] HTTP ", status, " dari ", url, ": ", respBodyOut);
      }
   }
   return status;
}

//+------------------------------------------------------------------+
//| Risk & Symbol Helpers for Real Execution                         |
//+------------------------------------------------------------------+
bool IsSymbolAllowedForTrading(string sym)
{
   string wl = InpAllowedSymbols;
   StringTrimLeft(wl);
   StringTrimRight(wl);
   if(StringLen(wl) == 0) return true;

   string upperSym = sym;
   StringToUpper(upperSym);
   string parts[];
   int cnt = StringSplit(wl, ',', parts);
   for(int i = 0; i < cnt; i++)
   {
      string item = parts[i];
      StringTrimLeft(item);
      StringTrimRight(item);
      StringToUpper(item);
      if(item == upperSym) return true;
   }
   return false;
}

void AutoConfigureFilling(string sym)
{
   long fillFlags = SymbolInfoInteger(sym, SYMBOL_FILLING_MODE);
   if((fillFlags & SYMBOL_FILLING_FOK) == SYMBOL_FILLING_FOK)
      g_trade.SetTypeFilling(ORDER_FILLING_FOK);
   else if((fillFlags & SYMBOL_FILLING_IOC) == SYMBOL_FILLING_IOC)
      g_trade.SetTypeFilling(ORDER_FILLING_IOC);
   else
      g_trade.SetTypeFilling(ORDER_FILLING_RETURN);
}

double NormalizeTradeVolume(string sym, double vol)
{
   double minVol  = SymbolInfoDouble(sym, SYMBOL_VOLUME_MIN);
   double maxVol  = SymbolInfoDouble(sym, SYMBOL_VOLUME_MAX);
   double stepVol = SymbolInfoDouble(sym, SYMBOL_VOLUME_STEP);
   if(minVol <= 0.0) minVol = 0.01;
   if(maxVol <= 0.0) maxVol = 100.0;
   if(stepVol <= 0.0) stepVol = 0.01;

   double clamped = MathMax(minVol, MathMin(maxVol, vol));
   double stepped = MathFloor((clamped + 1e-9) / stepVol) * stepVol;
   if(stepped < minVol) stepped = minVol;
   int volDigits = (stepVol < 0.001) ? 4 : (stepVol < 0.01) ? 3 : (stepVol < 0.1) ? 2 : (stepVol < 1.0) ? 1 : 0;
   return NormalizeDouble(stepped, volDigits);
}

void ComputeMagicExposure(int &posCountOut, double &totalLotOut)
{
   posCountOut = 0;
   totalLotOut = 0.0;
   int total = PositionsTotal();
   for(int i = 0; i < total; i++)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if(PositionGetInteger(POSITION_MAGIC) != InpMagicNumber) continue;
      posCountOut++;
      totalLotOut += PositionGetDouble(POSITION_VOLUME);
   }
}

void ComputeTodayClosedStats(double &closedPnlOut, int &closedCountOut)
{
   closedPnlOut = 0.0;
   closedCountOut = 0;
   datetime nowSrv = TimeCurrent();
   if(nowSrv <= 0) return;
   datetime dayStartSrv = nowSrv - (nowSrv % 86400);
   if(!HistorySelect(dayStartSrv, nowSrv + 60)) return;
   int dealsTotal = HistoryDealsTotal();
   for(int i = 0; i < dealsTotal; i++)
   {
      ulong dealTicket = HistoryDealGetTicket(i);
      if(dealTicket == 0) continue;
      long entry = HistoryDealGetInteger(dealTicket, DEAL_ENTRY);
      if(entry != DEAL_ENTRY_OUT && entry != DEAL_ENTRY_INOUT) continue;
      long dType = HistoryDealGetInteger(dealTicket, DEAL_TYPE);
      if(dType != DEAL_TYPE_BUY && dType != DEAL_TYPE_SELL) continue;
      double pnl = HistoryDealGetDouble(dealTicket, DEAL_PROFIT)
                 + HistoryDealGetDouble(dealTicket, DEAL_SWAP)
                 + HistoryDealGetDouble(dealTicket, DEAL_COMMISSION)
                 + HistoryDealGetDouble(dealTicket, DEAL_FEE);
      closedPnlOut += pnl;
      closedCountOut++;
   }
}

void ReportCommandResult(string cmdId, string status, long retcode, string retDesc, ulong ticket, ulong deal, double price, double volume, string errMsg)
{
   if(StringLen(cmdId) == 0) return;
   string json = "{\"cmdId\":\"" + JsonEscape(cmdId) + "\""
               + ",\"status\":\"" + JsonEscape(status) + "\""
               + ",\"retcode\":" + IntegerToString(retcode)
               + ",\"retcodeDesc\":\"" + JsonEscape(retDesc) + "\""
               + ",\"ticket\":" + IntegerToString((long)ticket)
               + ",\"deal\":" + IntegerToString((long)deal)
               + ",\"price\":" + DoubleToString(price, 8)
               + ",\"volume\":" + DoubleToString(volume, 4)
               + ",\"error\":\"" + JsonEscape(errMsg) + "\""
               + "}";
   ulong rtt = 0;
   string resp = "";
   HttpPostJson("/api/mt5-trade/commands/result", json, rtt, resp, 2500);
}

void ExecuteOneCommand(string obj)
{
   string cmdId = JsonGetString(obj, "id");
   string action = JsonGetString(obj, "action");
   StringToUpper(action);
   if(StringLen(cmdId) == 0 || StringLen(action) == 0) return;

   if(HasProcessedCmd(cmdId))
   {
      Print("[ReplayFX Hub v3.00] Skip duplicate cmdId=", cmdId);
      return;
   }
   MarkProcessedCmd(cmdId);

   // Check command expiry TTL (UTC ms)
   long expiresAtMs = JsonGetLong(obj, "expiresAtMs", 0);
   long nowUtcMs = (long)TimeGMT() * 1000;
   if(expiresAtMs > 0 && nowUtcMs > expiresAtMs)
   {
      ReportCommandResult(cmdId, "EXPIRED", 0, "Command TTL expired before execution", 0, 0, 0.0, 0.0, "TTL expired");
      return;
   }

   // Hard EA safety gates
   if(!InpEnableTrading)
   {
      ReportCommandResult(cmdId, "REJECTED", 0, "InpEnableTrading=false in MT5 EA", 0, 0, 0.0, 0.0, "Trading disabled in EA inputs");
      return;
   }
   if(IsRealAccount() && !InpAllowRealAccount)
   {
      ReportCommandResult(cmdId, "REJECTED", 0, "InpAllowRealAccount=false on REAL account", 0, 0, 0.0, 0.0, "Real account blocked in EA inputs");
      return;
   }
   if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED))
   {
      ReportCommandResult(cmdId, "REJECTED", 0, "Algo Trading button is OFF in MT5", 0, 0, 0.0, 0.0, "Enable Algo Trading in MT5 toolbar");
      return;
   }
   if(!AccountInfoInteger(ACCOUNT_TRADE_ALLOWED))
   {
      ReportCommandResult(cmdId, "REJECTED", 0, "Account trade permission disabled", 0, 0, 0.0, 0.0, "Account trade not allowed");
      return;
   }

   g_trade.SetExpertMagicNumber((ulong)InpMagicNumber);
   g_trade.SetDeviationInPoints((ulong)MathMax(0, g_maxSlippagePoints));
   g_trade.SetAsyncMode(false);

   //--- Dynamic risk guard sync from web UI (never changes InpEnableTrading / InpAllowRealAccount / Magic!)
   if(action == "SYNC_GUARDS")
   {
      double nMaxLot = JsonGetDouble(obj, "maxLotPerOrder", g_maxLotPerOrder);
      double nMaxTotal = JsonGetDouble(obj, "maxTotalLot", g_maxTotalLot);
      long nMaxPos = JsonGetLong(obj, "maxOpenPositions", g_maxOpenPositions);
      double nDaily = JsonGetDouble(obj, "maxDailyLossAccount", g_maxDailyLossAccount);
      long nSpread = JsonGetLong(obj, "maxSpreadPoints", g_maxSpreadPoints);
      long nSlip = JsonGetLong(obj, "maxSlippagePoints", g_maxSlippagePoints);

      if(nMaxLot >= 0.0) g_maxLotPerOrder = nMaxLot;
      if(nMaxTotal >= 0.0) g_maxTotalLot = nMaxTotal;
      if(nMaxPos >= 0) g_maxOpenPositions = (int)nMaxPos;
      if(nDaily >= 0.0) g_maxDailyLossAccount = nDaily;
      if(nSpread >= 0) g_maxSpreadPoints = (int)nSpread;
      if(nSlip >= 0) g_maxSlippagePoints = (int)nSlip;
      g_trade.SetDeviationInPoints((ulong)MathMax(0, g_maxSlippagePoints));

      Print("[ReplayFX Hub v3.10] SYNC_GUARDS applied | MaxLot=", DoubleToString(g_maxLotPerOrder, 4),
            " | MaxTotal=", DoubleToString(g_maxTotalLot, 4),
            " | MaxPos=", g_maxOpenPositions,
            " | DailyLoss=", DoubleToString(g_maxDailyLossAccount, 2),
            " | MaxSpread=", g_maxSpreadPoints,
            " | Slippage=", g_maxSlippagePoints);
      ReportCommandResult(cmdId, "FILLED", 0, "Dynamic guards synced", 0, 0, 0.0, g_maxLotPerOrder, "");
      g_forceStatePush = true;
      return;
   }

   //--- Risk-reducing commands (always allowed even if max lot/daily loss reached)
   if(action == "CLOSE_POSITION")
   {
      ulong ticket = (ulong)JsonGetLong(obj, "ticket", 0);
      if(ticket == 0 || !PositionSelectByTicket(ticket))
      {
         ReportCommandResult(cmdId, "REJECTED", 0, "Position ticket not found", ticket, 0, 0.0, 0.0, "Ticket not found");
         return;
      }
      string pSym = PositionGetString(POSITION_SYMBOL);
      AutoConfigureFilling(pSym);
      bool ok = g_trade.PositionClose(ticket);
      ReportCommandResult(cmdId, ok ? "FILLED" : "REJECTED", g_trade.ResultRetcode(), g_trade.ResultRetcodeDescription(),
                          ticket, g_trade.ResultDeal(), g_trade.ResultPrice(), g_trade.ResultVolume(), ok ? "" : g_trade.ResultComment());
      g_forceStatePush = true;
      return;
   }

   if(action == "CLOSE_SIDE" || action == "CLOSE_ALL")
   {
      string symFilter = JsonGetString(obj, "symbol");
      string sideFilter = JsonGetString(obj, "side");
      StringToUpper(sideFilter);
      string commentPrefix = JsonGetString(obj, "commentPrefix");
      bool onlyMagic = JsonGetBool(obj, "onlyMagic", true);

      ulong tickets[];
      int tCount = 0;
      int total = PositionsTotal();
      for(int i = 0; i < total; i++)
      {
         ulong t = PositionGetTicket(i);
         if(t == 0) continue;
         if(onlyMagic && PositionGetInteger(POSITION_MAGIC) != InpMagicNumber) continue;
         string ps = PositionGetString(POSITION_SYMBOL);
         if(StringLen(symFilter) > 0 && ps != symFilter) continue;
         long pType = PositionGetInteger(POSITION_TYPE);
         if(action == "CLOSE_SIDE")
         {
            if(sideFilter == "BUY" && pType != POSITION_TYPE_BUY) continue;
            if(sideFilter == "SELL" && pType != POSITION_TYPE_SELL) continue;
         }
         if(StringLen(commentPrefix) > 0)
         {
            string cm = PositionGetString(POSITION_COMMENT);
            if(StringFind(cm, commentPrefix) != 0) continue;
         }
         ArrayResize(tickets, tCount + 1);
         tickets[tCount++] = t;
      }

      int closedOk = 0;
      long lastRet = 0;
      string lastDesc = "";
      double lastPx = 0.0;
      for(int k = 0; k < tCount; k++)
      {
         if(!PositionSelectByTicket(tickets[k])) continue;
         AutoConfigureFilling(PositionGetString(POSITION_SYMBOL));
         if(g_trade.PositionClose(tickets[k]))
         {
            closedOk++;
            lastPx = g_trade.ResultPrice();
         }
         lastRet = g_trade.ResultRetcode();
         lastDesc = g_trade.ResultRetcodeDescription();
      }
      string summary = "closed=" + IntegerToString(closedOk) + "/" + IntegerToString(tCount);
      ReportCommandResult(cmdId, (closedOk > 0 || tCount == 0) ? "FILLED" : "REJECTED", lastRet,
                          tCount == 0 ? "No matching positions" : (lastDesc + " (" + summary + ")"),
                          tCount > 0 ? tickets[0] : 0, 0, lastPx, (double)closedOk, "");
      g_forceStatePush = true;
      return;
   }

   if(action == "CANCEL_ORDER")
   {
      ulong ticket = (ulong)JsonGetLong(obj, "ticket", 0);
      if(ticket == 0 || !OrderSelect(ticket))
      {
         ReportCommandResult(cmdId, "REJECTED", 0, "Pending order ticket not found", ticket, 0, 0.0, 0.0, "Order not found");
         return;
      }
      bool ok = g_trade.OrderDelete(ticket);
      ReportCommandResult(cmdId, ok ? "FILLED" : "REJECTED", g_trade.ResultRetcode(), g_trade.ResultRetcodeDescription(),
                          ticket, 0, 0.0, 0.0, ok ? "" : g_trade.ResultComment());
      g_forceStatePush = true;
      return;
   }

   if(action == "CANCEL_ALL_PENDING")
   {
      string symFilter = JsonGetString(obj, "symbol");
      string commentPrefix = JsonGetString(obj, "commentPrefix");
      bool onlyMagic = JsonGetBool(obj, "onlyMagic", true);

      ulong tickets[];
      int tCount = 0;
      int total = OrdersTotal();
      for(int i = 0; i < total; i++)
      {
         ulong t = OrderGetTicket(i);
         if(t == 0) continue;
         if(onlyMagic && OrderGetInteger(ORDER_MAGIC) != InpMagicNumber) continue;
         string os = OrderGetString(ORDER_SYMBOL);
         if(StringLen(symFilter) > 0 && os != symFilter) continue;
         if(StringLen(commentPrefix) > 0)
         {
            string cm = OrderGetString(ORDER_COMMENT);
            if(StringFind(cm, commentPrefix) != 0) continue;
         }
         ArrayResize(tickets, tCount + 1);
         tickets[tCount++] = t;
      }
      int delOk = 0;
      long lastRet = 0;
      string lastDesc = "";
      for(int k = 0; k < tCount; k++)
      {
         if(g_trade.OrderDelete(tickets[k])) delOk++;
         lastRet = g_trade.ResultRetcode();
         lastDesc = g_trade.ResultRetcodeDescription();
      }
      ReportCommandResult(cmdId, (delOk > 0 || tCount == 0) ? "FILLED" : "REJECTED", lastRet,
                          tCount == 0 ? "No pending orders" : (lastDesc + " (deleted=" + IntegerToString(delOk) + "/" + IntegerToString(tCount) + ")"),
                          tCount > 0 ? tickets[0] : 0, 0, 0.0, (double)delOk, "");
      g_forceStatePush = true;
      return;
   }

   if(action == "MODIFY_POSITION")
   {
      ulong ticket = (ulong)JsonGetLong(obj, "ticket", 0);
      if(ticket == 0 || !PositionSelectByTicket(ticket))
      {
         ReportCommandResult(cmdId, "REJECTED", 0, "Position not found", ticket, 0, 0.0, 0.0, "Position not found");
         return;
      }
      string sym = PositionGetString(POSITION_SYMBOL);
      int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
      double sl = JsonGetDouble(obj, "sl", -1.0);
      double tp = JsonGetDouble(obj, "tp", -1.0);
      double finalSl = (sl >= 0.0) ? (sl > 0.0 ? NormalizeDouble(sl, digits) : 0.0) : PositionGetDouble(POSITION_SL);
      double finalTp = (tp >= 0.0) ? (tp > 0.0 ? NormalizeDouble(tp, digits) : 0.0) : PositionGetDouble(POSITION_TP);
      bool ok = g_trade.PositionModify(ticket, finalSl, finalTp);
      ReportCommandResult(cmdId, ok ? "FILLED" : "REJECTED", g_trade.ResultRetcode(), g_trade.ResultRetcodeDescription(),
                          ticket, 0, PositionGetDouble(POSITION_PRICE_OPEN), PositionGetDouble(POSITION_VOLUME), ok ? "" : g_trade.ResultComment());
      g_forceStatePush = true;
      return;
   }

   if(action == "MODIFY_ORDER")
   {
      ulong ticket = (ulong)JsonGetLong(obj, "ticket", 0);
      if(ticket == 0 || !OrderSelect(ticket))
      {
         ReportCommandResult(cmdId, "REJECTED", 0, "Order not found", ticket, 0, 0.0, 0.0, "Order not found");
         return;
      }
      string sym = OrderGetString(ORDER_SYMBOL);
      int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
      double price = JsonGetDouble(obj, "price", 0.0);
      double sl = JsonGetDouble(obj, "sl", -1.0);
      double tp = JsonGetDouble(obj, "tp", -1.0);
      double finalPx = (price > 0.0) ? NormalizeDouble(price, digits) : OrderGetDouble(ORDER_PRICE_OPEN);
      double finalSl = (sl >= 0.0) ? (sl > 0.0 ? NormalizeDouble(sl, digits) : 0.0) : OrderGetDouble(ORDER_SL);
      double finalTp = (tp >= 0.0) ? (tp > 0.0 ? NormalizeDouble(tp, digits) : 0.0) : OrderGetDouble(ORDER_TP);
      bool ok = g_trade.OrderModify(ticket, finalPx, finalSl, finalTp, ORDER_TIME_GTC, 0);
      ReportCommandResult(cmdId, ok ? "FILLED" : "REJECTED", g_trade.ResultRetcode(), g_trade.ResultRetcodeDescription(),
                          ticket, 0, finalPx, OrderGetDouble(ORDER_VOLUME_CURRENT), ok ? "" : g_trade.ResultComment());
      g_forceStatePush = true;
      return;
   }

   //--- Risk-increasing commands (OPEN_MARKET / PLACE_PENDING): enforce ALL hard EA caps!
   if(action == "OPEN_MARKET" || action == "PLACE_PENDING")
   {
      string sym = JsonGetString(obj, "symbol");
      string side = JsonGetString(obj, "side");
      string orderType = JsonGetString(obj, "orderType");
      string comment = JsonGetString(obj, "comment");
      StringToUpper(side);
      StringToUpper(orderType);
      if(StringLen(comment) == 0) comment = "RFX";
      if(StringLen(comment) > 28) comment = StringSubstr(comment, 0, 28);

      if(StringLen(sym) == 0 || !SymbolSelect(sym, true))
      {
         ReportCommandResult(cmdId, "REJECTED", 0, "Invalid/unavailable symbol", 0, 0, 0.0, 0.0, sym);
         return;
      }
      if(!IsSymbolAllowedForTrading(sym))
      {
         ReportCommandResult(cmdId, "REJECTED", 0, "Symbol blocked by InpAllowedSymbols", 0, 0, 0.0, 0.0, sym);
         return;
      }

      double reqVol = JsonGetDouble(obj, "volume", 0.0);
      if(reqVol <= 0.0)
      {
         ReportCommandResult(cmdId, "REJECTED", 0, "Invalid volume", 0, 0, 0.0, 0.0, "volume <= 0");
         return;
      }
      double vol = NormalizeTradeVolume(sym, reqVol);
      if(g_maxLotPerOrder > 0.0 && vol > g_maxLotPerOrder + 1e-9)
      {
         ReportCommandResult(cmdId, "REJECTED", 0, "Volume exceeds MaxLotPerOrder", 0, 0, 0.0, vol,
                             DoubleToString(vol, 4) + " > " + DoubleToString(g_maxLotPerOrder, 4));
         return;
      }

      int openCnt = 0;
      double openLot = 0.0;
      ComputeMagicExposure(openCnt, openLot);
      if(g_maxOpenPositions > 0 && openCnt >= g_maxOpenPositions)
      {
         ReportCommandResult(cmdId, "REJECTED", 0, "Reached MaxOpenPositions", 0, 0, 0.0, vol, IntegerToString(openCnt));
         return;
      }
      if(g_maxTotalLot > 0.0 && (openLot + vol) > g_maxTotalLot + 1e-9)
      {
         ReportCommandResult(cmdId, "REJECTED", 0, "Would exceed MaxTotalLot", 0, 0, 0.0, vol,
                             DoubleToString(openLot + vol, 4) + " > " + DoubleToString(g_maxTotalLot, 4));
         return;
      }

      if(g_maxDailyLossAccount > 0.0)
      {
         double closedToday = 0.0;
         int cntToday = 0;
         ComputeTodayClosedStats(closedToday, cntToday);
         double totalDayPnl = closedToday + AccountInfoDouble(ACCOUNT_PROFIT);
         if(totalDayPnl <= -MathAbs(g_maxDailyLossAccount))
         {
            ReportCommandResult(cmdId, "REJECTED", 0, "Reached MaxDailyLossAccount", 0, 0, 0.0, vol,
                                DoubleToString(totalDayPnl, 2));
            return;
         }
      }

      int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
      double pt = SymbolInfoDouble(sym, SYMBOL_POINT);
      double slRaw = JsonGetDouble(obj, "sl", 0.0);
      double tpRaw = JsonGetDouble(obj, "tp", 0.0);
      double sl = (slRaw > 0.0) ? NormalizeDouble(slRaw, digits) : 0.0;
      double tp = (tpRaw > 0.0) ? NormalizeDouble(tpRaw, digits) : 0.0;

      AutoConfigureFilling(sym);

      if(action == "OPEN_MARKET")
      {
         MqlTick tk;
         if(!SymbolInfoTick(sym, tk) || tk.bid <= 0.0 || tk.ask <= 0.0)
         {
            ReportCommandResult(cmdId, "REJECTED", 0, "No live tick for symbol", 0, 0, 0.0, vol, sym);
            return;
         }
         long curSpreadPts = (pt > 0.0) ? (long)MathRound((tk.ask - tk.bid) / pt) : 0;
         if(g_maxSpreadPoints > 0 && curSpreadPts > g_maxSpreadPoints)
         {
            ReportCommandResult(cmdId, "REJECTED", 0, "Spread exceeds MaxSpreadPoints", 0, 0, 0.0, vol,
                                IntegerToString(curSpreadPts) + " > " + IntegerToString(g_maxSpreadPoints));
            return;
         }

         bool ok = false;
         if(side == "BUY" || side == "LONG")
            ok = g_trade.Buy(vol, sym, 0.0, sl, tp, comment);
         else if(side == "SELL" || side == "SHORT")
            ok = g_trade.Sell(vol, sym, 0.0, sl, tp, comment);
         else
         {
            ReportCommandResult(cmdId, "REJECTED", 0, "Unknown side", 0, 0, 0.0, vol, side);
            return;
         }
         Print("[ReplayFX Hub v3.00] OPEN_MARKET ", sym, " ", side, " ", vol, "L sl=", sl, " tp=", tp,
               " ok=", (ok ? "true" : "false"), " ret=", g_trade.ResultRetcode(), " ", g_trade.ResultRetcodeDescription());
         ReportCommandResult(cmdId, ok ? "FILLED" : "REJECTED", g_trade.ResultRetcode(), g_trade.ResultRetcodeDescription(),
                             g_trade.ResultOrder(), g_trade.ResultDeal(), g_trade.ResultPrice(), g_trade.ResultVolume(),
                             ok ? "" : g_trade.ResultComment());
         g_forceStatePush = true;
         return;
      }

      // PLACE_PENDING
      double pxRaw = JsonGetDouble(obj, "price", 0.0);
      if(pxRaw <= 0.0)
      {
         ReportCommandResult(cmdId, "REJECTED", 0, "Invalid pending price", 0, 0, 0.0, vol, "price <= 0");
         return;
      }
      double px = NormalizeDouble(pxRaw, digits);
      bool ok = false;
      if(orderType == "BUY_LIMIT")
         ok = g_trade.BuyLimit(vol, px, sym, sl, tp, ORDER_TIME_GTC, 0, comment);
      else if(orderType == "SELL_LIMIT")
         ok = g_trade.SellLimit(vol, px, sym, sl, tp, ORDER_TIME_GTC, 0, comment);
      else if(orderType == "BUY_STOP")
         ok = g_trade.BuyStop(vol, px, sym, sl, tp, ORDER_TIME_GTC, 0, comment);
      else if(orderType == "SELL_STOP")
         ok = g_trade.SellStop(vol, px, sym, sl, tp, ORDER_TIME_GTC, 0, comment);
      else
      {
         ReportCommandResult(cmdId, "REJECTED", 0, "Unknown orderType", 0, 0, px, vol, orderType);
         return;
      }
      Print("[ReplayFX Hub v3.00] PLACE_PENDING ", sym, " ", orderType, " ", vol, "L @ ", px,
            " ok=", (ok ? "true" : "false"), " ret=", g_trade.ResultRetcode(), " ", g_trade.ResultRetcodeDescription());
      ReportCommandResult(cmdId, ok ? "FILLED" : "REJECTED", g_trade.ResultRetcode(), g_trade.ResultRetcodeDescription(),
                          g_trade.ResultOrder(), g_trade.ResultDeal(), px, vol,
                          ok ? "" : g_trade.ResultComment());
      g_forceStatePush = true;
      return;
   }

   ReportCommandResult(cmdId, "REJECTED", 0, "Unknown command action", 0, 0, 0.0, 0.0, action);
}

//+------------------------------------------------------------------+
//| Push Full Real Account, Positions, Pending, Deals & Poll Orders  |
//+------------------------------------------------------------------+
void PushAccountStateAndPollCommands(ulong nowMs, bool force)
{
   int interval = MathMax(100, InpStatePushMs);
   if(!force && g_lastStatePushMs > 0 && (nowMs - g_lastStatePushMs) < (ulong)interval)
      return;

   g_lastStatePushMs = nowMs;
   g_forceStatePush = false;
   RefreshAccountMetaIfNeeded(nowMs, force);
   long serverOffsetMs = GetServerToUtcOffsetSec(false) * 1000;

   double todayClosedPnl = 0.0;
   int todayClosedCount = 0;
   ComputeTodayClosedStats(todayClosedPnl, todayClosedCount);

   long login = AccountInfoInteger(ACCOUNT_LOGIN);
   string accName = AccountInfoString(ACCOUNT_NAME);
   double balance = AccountInfoDouble(ACCOUNT_BALANCE);
   double equity = AccountInfoDouble(ACCOUNT_EQUITY);
   double margin = AccountInfoDouble(ACCOUNT_MARGIN);
   double freeMargin = AccountInfoDouble(ACCOUNT_MARGIN_FREE);
   double marginLevel = AccountInfoDouble(ACCOUNT_MARGIN_LEVEL);
   double profit = AccountInfoDouble(ACCOUNT_PROFIT);
   bool termTradeOk = (TerminalInfoInteger(TERMINAL_TRADE_ALLOWED) != 0);
   bool acctTradeOk = (AccountInfoInteger(ACCOUNT_TRADE_ALLOWED) != 0);

   string json = "{\"account\":{"
               + "\"login\":" + IntegerToString(login)
               + ",\"name\":\"" + JsonEscape(accName) + "\""
               + ",\"broker\":\"" + JsonEscape(g_broker) + "\""
               + ",\"server\":\"" + JsonEscape(g_server) + "\""
               + ",\"currency\":\"" + JsonEscape(g_acctCurr) + "\""
               + ",\"leverage\":" + IntegerToString(g_leverage)
               + ",\"tradeMode\":\"" + GetTradeModeString() + "\""
               + ",\"balance\":" + DoubleToString(balance, 2)
               + ",\"equity\":" + DoubleToString(equity, 2)
               + ",\"margin\":" + DoubleToString(margin, 2)
               + ",\"freeMargin\":" + DoubleToString(freeMargin, 2)
               + ",\"marginLevel\":" + DoubleToString(marginLevel, 2)
               + ",\"profit\":" + DoubleToString(profit, 2)
               + ",\"stopOutLevel\":" + DoubleToString(g_stopOutLvl, 2)
               + ",\"todayClosedPnl\":" + DoubleToString(todayClosedPnl, 2)
               + ",\"todayClosedCount\":" + IntegerToString(todayClosedCount)
               + ",\"eaVersion\":\"3.10\""
               + ",\"tradingEnabled\":" + (InpEnableTrading ? "true" : "false")
               + ",\"allowRealAccount\":" + (InpAllowRealAccount ? "true" : "false")
               + ",\"terminalTradeAllowed\":" + (termTradeOk ? "true" : "false")
               + ",\"accountTradeAllowed\":" + (acctTradeOk ? "true" : "false")
               + ",\"magicNumber\":" + IntegerToString(InpMagicNumber)
               + ",\"maxLotPerOrder\":" + DoubleToString(g_maxLotPerOrder, 4)
               + ",\"maxTotalLot\":" + DoubleToString(g_maxTotalLot, 4)
               + ",\"maxOpenPositions\":" + IntegerToString(g_maxOpenPositions)
               + ",\"maxDailyLossAccount\":" + DoubleToString(g_maxDailyLossAccount, 2)
               + ",\"maxSpreadPoints\":" + IntegerToString(g_maxSpreadPoints)
               + ",\"maxSlippagePoints\":" + IntegerToString(g_maxSlippagePoints)
               + ",\"allowedSymbols\":\"" + JsonEscape(InpAllowedSymbols) + "\""
               + "}";

   // Open Positions
   json += ",\"positions\":[";
   int pTotal = PositionsTotal();
   int pEmit = 0;
   for(int i = 0; i < pTotal; i++)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      string sym = PositionGetString(POSITION_SYMBOL);
      int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
      string side = (PositionGetInteger(POSITION_TYPE) == POSITION_TYPE_BUY) ? "BUY" : "SELL";
      long openMs = (long)PositionGetInteger(POSITION_TIME_MSC) - serverOffsetMs;
      if(pEmit > 0) json += ",";
      json += "{\"ticket\":" + IntegerToString((long)ticket)
            + ",\"symbol\":\"" + JsonEscape(sym) + "\""
            + ",\"side\":\"" + side + "\""
            + ",\"volume\":" + DoubleToString(PositionGetDouble(POSITION_VOLUME), 4)
            + ",\"openPrice\":" + DoubleToString(PositionGetDouble(POSITION_PRICE_OPEN), digits)
            + ",\"currentPrice\":" + DoubleToString(PositionGetDouble(POSITION_PRICE_CURRENT), digits)
            + ",\"sl\":" + DoubleToString(PositionGetDouble(POSITION_SL), digits)
            + ",\"tp\":" + DoubleToString(PositionGetDouble(POSITION_TP), digits)
            + ",\"profit\":" + DoubleToString(PositionGetDouble(POSITION_PROFIT), 2)
            + ",\"swap\":" + DoubleToString(PositionGetDouble(POSITION_SWAP), 2)
            + ",\"magic\":" + IntegerToString(PositionGetInteger(POSITION_MAGIC))
            + ",\"openTimeMs\":" + IntegerToString(openMs)
            + ",\"comment\":\"" + JsonEscape(PositionGetString(POSITION_COMMENT)) + "\""
            + "}";
      pEmit++;
   }
   json += "]";

   // Pending Orders
   json += ",\"orders\":[";
   int oTotal = OrdersTotal();
   int oEmit = 0;
   for(int i = 0; i < oTotal; i++)
   {
      ulong ticket = OrderGetTicket(i);
      if(ticket == 0) continue;
      string sym = OrderGetString(ORDER_SYMBOL);
      int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
      long oType = OrderGetInteger(ORDER_TYPE);
      string tLabel = "OTHER";
      if(oType == ORDER_TYPE_BUY_LIMIT) tLabel = "BUY_LIMIT";
      else if(oType == ORDER_TYPE_SELL_LIMIT) tLabel = "SELL_LIMIT";
      else if(oType == ORDER_TYPE_BUY_STOP) tLabel = "BUY_STOP";
      else if(oType == ORDER_TYPE_SELL_STOP) tLabel = "SELL_STOP";
      else if(oType == ORDER_TYPE_BUY_STOP_LIMIT) tLabel = "BUY_STOP";
      else if(oType == ORDER_TYPE_SELL_STOP_LIMIT) tLabel = "SELL_STOP";
      long setupMs = (long)OrderGetInteger(ORDER_TIME_SETUP_MSC) - serverOffsetMs;
      if(oEmit > 0) json += ",";
      json += "{\"ticket\":" + IntegerToString((long)ticket)
            + ",\"symbol\":\"" + JsonEscape(sym) + "\""
            + ",\"orderType\":\"" + tLabel + "\""
            + ",\"volume\":" + DoubleToString(OrderGetDouble(ORDER_VOLUME_CURRENT), 4)
            + ",\"openPrice\":" + DoubleToString(OrderGetDouble(ORDER_PRICE_OPEN), digits)
            + ",\"sl\":" + DoubleToString(OrderGetDouble(ORDER_SL), digits)
            + ",\"tp\":" + DoubleToString(OrderGetDouble(ORDER_TP), digits)
            + ",\"magic\":" + IntegerToString(OrderGetInteger(ORDER_MAGIC))
            + ",\"setupTimeMs\":" + IntegerToString(setupMs)
            + ",\"comment\":\"" + JsonEscape(OrderGetString(ORDER_COMMENT)) + "\""
            + "}";
      oEmit++;
   }
   json += "]";

   // Recent Closed Deals (last 48h, max 60 newest)
   json += ",\"deals\":[";
   datetime nowSrv = TimeCurrent();
   if(nowSrv > 0 && HistorySelect(nowSrv - 172800, nowSrv + 60))
   {
      int dTotal = HistoryDealsTotal();
      int dEmit = 0;
      for(int i = dTotal - 1; i >= 0 && dEmit < 60; i--)
      {
         ulong dt = HistoryDealGetTicket(i);
         if(dt == 0) continue;
         long entry = HistoryDealGetInteger(dt, DEAL_ENTRY);
         if(entry != DEAL_ENTRY_OUT && entry != DEAL_ENTRY_INOUT) continue;
         long dType = HistoryDealGetInteger(dt, DEAL_TYPE);
         if(dType != DEAL_TYPE_BUY && dType != DEAL_TYPE_SELL) continue;
         string sym = HistoryDealGetString(dt, DEAL_SYMBOL);
         int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
         // Closing BUY deal closes a SELL position; closing SELL deal closes a BUY position
         string closedSide = (dType == DEAL_TYPE_SELL) ? "BUY" : "SELL";
         long tMs = (long)HistoryDealGetInteger(dt, DEAL_TIME_MSC) - serverOffsetMs;
         double netPnl = HistoryDealGetDouble(dt, DEAL_PROFIT)
                       + HistoryDealGetDouble(dt, DEAL_SWAP)
                       + HistoryDealGetDouble(dt, DEAL_COMMISSION)
                       + HistoryDealGetDouble(dt, DEAL_FEE);
         if(dEmit > 0) json += ",";
         json += "{\"deal\":" + IntegerToString((long)dt)
               + ",\"positionId\":" + IntegerToString(HistoryDealGetInteger(dt, DEAL_POSITION_ID))
               + ",\"symbol\":\"" + JsonEscape(sym) + "\""
               + ",\"side\":\"" + closedSide + "\""
               + ",\"volume\":" + DoubleToString(HistoryDealGetDouble(dt, DEAL_VOLUME), 4)
               + ",\"price\":" + DoubleToString(HistoryDealGetDouble(dt, DEAL_PRICE), digits)
               + ",\"profit\":" + DoubleToString(netPnl, 2)
               + ",\"swap\":" + DoubleToString(HistoryDealGetDouble(dt, DEAL_SWAP), 2)
               + ",\"commission\":" + DoubleToString(HistoryDealGetDouble(dt, DEAL_COMMISSION), 2)
               + ",\"magic\":" + IntegerToString(HistoryDealGetInteger(dt, DEAL_MAGIC))
               + ",\"timeMs\":" + IntegerToString(tMs)
               + ",\"comment\":\"" + JsonEscape(HistoryDealGetString(dt, DEAL_COMMENT)) + "\""
               + "}";
         dEmit++;
      }
   }
   json += "]}";

   ulong rtt = 0;
   string resp = "";
   int st = HttpPostJson("/api/mt5-trade/state", json, rtt, resp, 2000);
   if(st >= 200 && st < 300 && StringLen(resp) > 0)
   {
      string cmds[];
      int cnt = ExtractCommandObjects(resp, cmds);
      for(int i = 0; i < cnt; i++)
      {
         ExecuteOneCommand(cmds[i]);
      }
   }
}

//+------------------------------------------------------------------+
//| Quote / Catalog / History / Tick Engine (from v2.12)             |
//+------------------------------------------------------------------+
int FindSymbolIndex(string sym)
{
   int n = ArraySize(g_symbols);
   for(int i = 0; i < n; i++)
      if(g_symbols[i] == sym) return i;
   return -1;
}

void ResetSlotDefaults(int idx)
{
   g_lastBid[idx]       = 0.0;
   g_lastAsk[idx]       = 0.0;
   g_lastTickMsc[idx]   = 0;
   g_digits[idx]        = 2;
   g_pointSize[idx]     = 0.01;
   g_tickSize[idx]      = 0.01;
   g_contractSize[idx]  = 0.01;
   g_swapLong[idx]      = 0.0;
   g_swapShort[idx]     = 0.0;
   g_minLot[idx]        = 0.01;
   g_lotStep[idx]       = 0.01;
   g_maxLot[idx]        = 200.0;
   g_currProfit[idx]    = "USD";
   g_lastSpecMs[idx]    = 0;
   g_tickValProfit[idx] = 0.0;
   g_tickValLoss[idx]   = 0.0;
   g_marginPerLot[idx]  = 0.0;
   g_valRefPrice[idx]   = 0.0;
   g_lastValMs[idx]     = 0;
}

void ResizeAllSymbolArrays(int n)
{
   ArrayResize(g_symbols, n);
   ArrayResize(g_lastBid, n);
   ArrayResize(g_lastAsk, n);
   ArrayResize(g_lastTickMsc, n);
   ArrayResize(g_digits, n);
   ArrayResize(g_pointSize, n);
   ArrayResize(g_tickSize, n);
   ArrayResize(g_contractSize, n);
   ArrayResize(g_swapLong, n);
   ArrayResize(g_swapShort, n);
   ArrayResize(g_minLot, n);
   ArrayResize(g_lotStep, n);
   ArrayResize(g_maxLot, n);
   ArrayResize(g_currProfit, n);
   ArrayResize(g_lastSpecMs, n);
   ArrayResize(g_tickValProfit, n);
   ArrayResize(g_tickValLoss, n);
   ArrayResize(g_marginPerLot, n);
   ArrayResize(g_valRefPrice, n);
   ArrayResize(g_lastValMs, n);
}

void RefreshStaticSpecIfNeeded(int idx, ulong nowMs, bool force)
{
   if(!force && g_lastSpecMs[idx] > 0 && (nowMs - g_lastSpecMs[idx]) < (ulong)MathMax(5000, InpSpecRefreshMs))
      return;
   string sym = g_symbols[idx];
   int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
   double pointSize = SymbolInfoDouble(sym, SYMBOL_POINT);
   if(pointSize <= 0.0) pointSize = MathPow(10.0, -MathMax(0, digits));
   double tickSize = SymbolInfoDouble(sym, SYMBOL_TRADE_TICK_SIZE);
   if(tickSize <= 0.0) tickSize = pointSize;
   g_digits[idx]       = digits;
   g_pointSize[idx]    = pointSize;
   g_tickSize[idx]     = tickSize;
   g_contractSize[idx] = SymbolInfoDouble(sym, SYMBOL_TRADE_CONTRACT_SIZE);
   g_swapLong[idx]     = SymbolInfoDouble(sym, SYMBOL_SWAP_LONG);
   g_swapShort[idx]    = SymbolInfoDouble(sym, SYMBOL_SWAP_SHORT);
   g_minLot[idx]       = SymbolInfoDouble(sym, SYMBOL_VOLUME_MIN);
   g_lotStep[idx]      = SymbolInfoDouble(sym, SYMBOL_VOLUME_STEP);
   g_maxLot[idx]       = SymbolInfoDouble(sym, SYMBOL_VOLUME_MAX);
   g_currProfit[idx]   = SymbolInfoString(sym, SYMBOL_CURRENCY_PROFIT);
   g_lastSpecMs[idx]   = nowMs;
}

int EnsureActiveSymbol(string sym)
{
   StringTrimLeft(sym);
   StringTrimRight(sym);
   if(StringLen(sym) == 0) return -1;
   int existing = FindSymbolIndex(sym);
   if(existing >= 0) return existing;
   if(!SymbolSelect(sym, true)) return -1;
   int n = ArraySize(g_symbols);
   int maxActive = MathMax(1, MathMin(25, InpMaxActiveSymbols));
   if(n >= maxActive)
   {
      for(int i = 0; i < n - 1; i++)
      {
         g_symbols[i]       = g_symbols[i + 1];
         g_lastBid[i]       = g_lastBid[i + 1];
         g_lastAsk[i]       = g_lastAsk[i + 1];
         g_lastTickMsc[i]   = g_lastTickMsc[i + 1];
         g_digits[i]        = g_digits[i + 1];
         g_pointSize[i]     = g_pointSize[i + 1];
         g_tickSize[i]      = g_tickSize[i + 1];
         g_contractSize[i]  = g_contractSize[i + 1];
         g_swapLong[i]      = g_swapLong[i + 1];
         g_swapShort[i]     = g_swapShort[i + 1];
         g_minLot[i]        = g_minLot[i + 1];
         g_lotStep[i]       = g_lotStep[i + 1];
         g_maxLot[i]        = g_maxLot[i + 1];
         g_currProfit[i]    = g_currProfit[i + 1];
         g_lastSpecMs[i]    = g_lastSpecMs[i + 1];
         g_tickValProfit[i] = g_tickValProfit[i + 1];
         g_tickValLoss[i]   = g_tickValLoss[i + 1];
         g_marginPerLot[i]  = g_marginPerLot[i + 1];
         g_valRefPrice[i]   = g_valRefPrice[i + 1];
         g_lastValMs[i]     = g_lastValMs[i + 1];
      }
      int lastIdx = n - 1;
      g_symbols[lastIdx] = sym;
      ResetSlotDefaults(lastIdx);
      RefreshStaticSpecIfNeeded(lastIdx, GetTickCount64(), true);
      return lastIdx;
   }
   ResizeAllSymbolArrays(n + 1);
   g_symbols[n] = sym;
   ResetSlotDefaults(n);
   RefreshStaticSpecIfNeeded(n, GetTickCount64(), true);
   return n;
}

void ApplyActiveListFromCsv(string csv)
{
   StringTrimLeft(csv); StringTrimRight(csv);
   if(StringLen(csv) == 0) return;
   string parts[];
   int cnt = StringSplit(csv, ',', parts);
   int maxActive = MathMax(1, MathMin(25, InpMaxActiveSymbols));
   for(int i = 0; i < cnt && i < maxActive; i++)
   {
      StringTrimLeft(parts[i]); StringTrimRight(parts[i]);
      if(StringLen(parts[i]) > 0) EnsureActiveSymbol(parts[i]);
   }
}

void EnqueueSeed(string sym)
{
   StringTrimLeft(sym); StringTrimRight(sym);
   if(StringLen(sym) == 0) return;
   int qLen = ArraySize(g_seedQueue);
   for(int i = 0; i < qLen; i++)
   {
      if(g_seedQueue[i] == sym) { g_seedRetries[i] = 0; g_seedNextAttemptMs[i] = 0; return; }
   }
   ArrayResize(g_seedQueue, qLen + 1);
   ArrayResize(g_seedRetries, qLen + 1);
   ArrayResize(g_seedNextAttemptMs, qLen + 1);
   g_seedQueue[qLen] = sym; g_seedRetries[qLen] = 0; g_seedNextAttemptMs[qLen] = 0;
}

void EnqueueSeedFromCsv(string csv)
{
   StringTrimLeft(csv); StringTrimRight(csv);
   if(StringLen(csv) == 0) return;
   string parts[];
   int cnt = StringSplit(csv, ',', parts);
   for(int i = 0; i < cnt; i++) EnqueueSeed(parts[i]);
}

ENUM_TIMEFRAMES ParseTfLabel(string tfLabel)
{
   if(tfLabel == "M1") return PERIOD_M1;
   if(tfLabel == "M5") return PERIOD_M5;
   if(tfLabel == "M15") return PERIOD_M15;
   if(tfLabel == "M30") return PERIOD_M30;
   if(tfLabel == "H1") return PERIOD_H1;
   if(tfLabel == "H4") return PERIOD_H4;
   if(tfLabel == "D1") return PERIOD_D1;
   return PERIOD_CURRENT;
}

int GetDeepTargetForTf(string tfLabel)
{
   int raw = 0;
   if(tfLabel == "M1")       raw = InpDeepM1Bars;
   else if(tfLabel == "M5")  raw = InpDeepM5Bars;
   else if(tfLabel == "M15") raw = InpDeepM15Bars;
   else if(tfLabel == "M30") raw = InpDeepM30Bars;
   else if(tfLabel == "H1")  raw = InpDeepH1Bars;
   else if(tfLabel == "H4")  raw = InpDeepH4Bars;
   else if(tfLabel == "D1")  raw = InpDeepD1Bars;
   else                      return MathMax(1000, InpSeedBars);
   return (raw <= 0) ? 2000000000 : MathMax(200, raw);
}

void EnqueueDeepSeed(string sym, string tfLabel)
{
   StringTrimLeft(sym); StringTrimRight(sym);
   StringTrimLeft(tfLabel); StringTrimRight(tfLabel);
   StringToUpper(tfLabel);
   if(StringLen(sym) == 0 || ParseTfLabel(tfLabel) == PERIOD_CURRENT) return;
   int qLen = ArraySize(g_deepSym);
   for(int i = 0; i < qLen; i++)
   {
      if(g_deepSym[i] == sym && g_deepTf[i] == tfLabel)
      { g_deepOffset[i] = 0; g_deepRetries[i] = 0; g_deepNextMs[i] = 0; return; }
   }
   ArrayResize(g_deepSym, qLen + 1); ArrayResize(g_deepTf, qLen + 1);
   ArrayResize(g_deepOffset, qLen + 1); ArrayResize(g_deepTarget, qLen + 1);
   ArrayResize(g_deepRetries, qLen + 1); ArrayResize(g_deepNextMs, qLen + 1);
   g_deepSym[qLen] = sym; g_deepTf[qLen] = tfLabel; g_deepOffset[qLen] = 0;
   g_deepTarget[qLen] = GetDeepTargetForTf(tfLabel); g_deepRetries[qLen] = 0; g_deepNextMs[qLen] = 0;
}

void EnqueueDeepSeedFromCsv(string csv)
{
   StringTrimLeft(csv); StringTrimRight(csv);
   if(StringLen(csv) == 0) return;
   string parts[];
   int cnt = StringSplit(csv, ',', parts);
   for(int i = 0; i < cnt; i++)
   {
      string pair = parts[i]; StringTrimLeft(pair); StringTrimRight(pair);
      int colon = StringFind(pair, ":");
      if(colon > 0) EnqueueDeepSeed(StringSubstr(pair, 0, colon), StringSubstr(pair, colon + 1));
      else if(StringLen(pair) > 0) EnqueueDeepSeed(pair, "M1");
   }
}

void RemoveDeepQueueItem(int pos)
{
   int n = ArraySize(g_deepSym);
   for(int i = pos; i < n - 1; i++)
   {
      g_deepSym[i] = g_deepSym[i + 1]; g_deepTf[i] = g_deepTf[i + 1];
      g_deepOffset[i] = g_deepOffset[i + 1]; g_deepTarget[i] = g_deepTarget[i + 1];
      g_deepRetries[i] = g_deepRetries[i + 1]; g_deepNextMs[i] = g_deepNextMs[i + 1];
   }
   ArrayResize(g_deepSym, n - 1); ArrayResize(g_deepTf, n - 1);
   ArrayResize(g_deepOffset, n - 1); ArrayResize(g_deepTarget, n - 1);
   ArrayResize(g_deepRetries, n - 1); ArrayResize(g_deepNextMs, n - 1);
}

void EnqueueDeepTicks(string sym, int days)
{
   StringTrimLeft(sym); StringTrimRight(sym);
   if(StringLen(sym) == 0) return;
   int targetDays = (days >= 0) ? days : InpDeepTickDays;
   if(targetDays < 0) targetDays = 0;
   long nowSrvMsc = (long)TimeCurrent() * 1000 + 60000;
   long fromSrvMsc = (targetDays <= 0) ? 0 : (nowSrvMsc - (long)targetDays * 86400 * 1000);
   int qLen = ArraySize(g_tickSym);
   for(int i = 0; i < qLen; i++)
   {
      if(g_tickSym[i] == sym)
      {
         g_tickToMsc[i] = nowSrvMsc; g_tickFromMsc[i] = fromSrvMsc; g_tickDays[i] = targetDays;
         g_tickLoaded[i] = 0; g_tickEmptyWindows[i] = 0; g_tickRetries[i] = 0; g_tickNextMs[i] = 0;
         return;
      }
   }
   ArrayResize(g_tickSym, qLen + 1); ArrayResize(g_tickToMsc, qLen + 1);
   ArrayResize(g_tickFromMsc, qLen + 1); ArrayResize(g_tickDays, qLen + 1);
   ArrayResize(g_tickLoaded, qLen + 1); ArrayResize(g_tickEmptyWindows, qLen + 1);
   ArrayResize(g_tickRetries, qLen + 1); ArrayResize(g_tickNextMs, qLen + 1);
   g_tickSym[qLen] = sym; g_tickToMsc[qLen] = nowSrvMsc; g_tickFromMsc[qLen] = fromSrvMsc;
   g_tickDays[qLen] = targetDays; g_tickLoaded[qLen] = 0; g_tickEmptyWindows[qLen] = 0;
   g_tickRetries[qLen] = 0; g_tickNextMs[qLen] = 0;
}

void EnqueueDeepTicksFromCsv(string csv)
{
   StringTrimLeft(csv); StringTrimRight(csv);
   if(StringLen(csv) == 0) return;
   string parts[];
   int cnt = StringSplit(csv, ',', parts);
   for(int i = 0; i < cnt; i++)
   {
      string pair = parts[i]; StringTrimLeft(pair); StringTrimRight(pair);
      int colon = StringFind(pair, ":");
      if(colon > 0)
      {
         int d = (int)StringToInteger(StringSubstr(pair, colon + 1));
         EnqueueDeepTicks(StringSubstr(pair, 0, colon), d >= 0 ? d : InpDeepTickDays);
      }
      else if(StringLen(pair) > 0) EnqueueDeepTicks(pair, InpDeepTickDays);
   }
}

void RemoveTickQueueItem(int pos)
{
   int n = ArraySize(g_tickSym);
   for(int i = pos; i < n - 1; i++)
   {
      g_tickSym[i] = g_tickSym[i + 1]; g_tickToMsc[i] = g_tickToMsc[i + 1];
      g_tickFromMsc[i] = g_tickFromMsc[i + 1]; g_tickDays[i] = g_tickDays[i + 1];
      g_tickLoaded[i] = g_tickLoaded[i + 1]; g_tickEmptyWindows[i] = g_tickEmptyWindows[i + 1];
      g_tickRetries[i] = g_tickRetries[i + 1]; g_tickNextMs[i] = g_tickNextMs[i + 1];
   }
   ArrayResize(g_tickSym, n - 1); ArrayResize(g_tickToMsc, n - 1);
   ArrayResize(g_tickFromMsc, n - 1); ArrayResize(g_tickDays, n - 1);
   ArrayResize(g_tickLoaded, n - 1); ArrayResize(g_tickEmptyWindows, n - 1);
   ArrayResize(g_tickRetries, n - 1); ArrayResize(g_tickNextMs, n - 1);
}

void ProcessOneDeepTickChunk(ulong nowMs)
{
   int n = ArraySize(g_tickSym);
   if(n == 0 || (g_lastTickChunkMs > 0 && (nowMs - g_lastTickChunkMs) < 200)) return;
   for(int i = 0; i < n; i++)
   {
      if(nowMs < g_tickNextMs[i]) continue;
      string sym = g_tickSym[i];
      int idx = EnsureActiveSymbol(sym);
      if(idx < 0) { RemoveTickQueueItem(i); return; }
      long winTo = g_tickToMsc[i];
      long winFrom = MathMax(g_tickFromMsc[i], winTo - 3600 * 1000);
      long serverOffsetMs = GetServerToUtcOffsetSec(false) * 1000;
      int digits = g_digits[idx]; double pointSize = g_pointSize[idx]; double contractSize = g_contractSize[idx];
      int maxChunk = MathMax(250, MathMin(5000, InpDeepTickChunk));
      bool unlimitedTicks = (InpDeepTickMax <= 0);
      bool unlimitedDays = (g_tickDays[i] <= 0);
      int emptyStop = unlimitedDays ? 240 : 72;
      MqlTick ticks[];
      ResetLastError();
      g_lastTickChunkMs = nowMs;
      int copied = CopyTicksRange(sym, ticks, COPY_TICKS_INFO, (ulong)winFrom, (ulong)winTo);
      int err = GetLastError();
      if(copied < 0)
      {
         if((err == 4401 || err == 4403) && g_tickRetries[i] < 6) { g_tickRetries[i]++; g_tickNextMs[i] = nowMs + 800; return; }
         string dj = "{\"symbol\":\"" + JsonEscape(sym) + "\",\"targetDays\":" + IntegerToString(g_tickDays[i]) + ",\"done\":true,\"ticks\":[]}";
         ulong rttD = 0; string respD = ""; HttpPostJson("/api/live-quotes/ticks/seed", dj, rttD, respD, 2500);
         RemoveTickQueueItem(i); return;
      }
      g_tickRetries[i] = 0;
      if(copied == 0)
      {
         g_tickEmptyWindows[i]++;
         if(winFrom <= g_tickFromMsc[i] || g_tickEmptyWindows[i] >= emptyStop)
         {
            string dj = "{\"symbol\":\"" + JsonEscape(sym) + "\",\"targetDays\":" + IntegerToString(g_tickDays[i]) + ",\"done\":true,\"ticks\":[]}";
            ulong rttD = 0; string respD = ""; HttpPostJson("/api/live-quotes/ticks/seed", dj, rttD, respD, 2500);
            RemoveTickQueueItem(i);
         }
         else { g_tickToMsc[i] = winFrom - 1; g_tickNextMs[i] = nowMs + 100; }
         return;
      }
      g_tickEmptyWindows[i] = 0;
      int remaining = unlimitedTicks ? maxChunk : MathMax(0, InpDeepTickMax - g_tickLoaded[i]);
      int sentCount = 0;
      long oldestSentMsc = 0;
      string arr = "";
      int k = copied - 1;
      for(; k >= 0 && sentCount < maxChunk && sentCount < remaining; k--)
      {
         if(ticks[k].bid <= 0.0 || ticks[k].ask <= 0.0) continue;
         long tMsc = (long)ticks[k].time_msc;
         long utcMs = tMsc - serverOffsetMs;
         long spreadPts = (pointSize > 0) ? (long)MathRound((ticks[k].ask - ticks[k].bid) / pointSize) : 0;
         if(sentCount > 0) arr += ",";
         arr += "{\"timeMs\":" + IntegerToString(utcMs) + ",\"bid\":" + DoubleToString(ticks[k].bid, digits)
              + ",\"ask\":" + DoubleToString(ticks[k].ask, digits) + ",\"spreadPoints\":" + IntegerToString(spreadPts) + "}";
         oldestSentMsc = tMsc;
         sentCount++;
      }
      g_tickLoaded[i] += sentCount;
      bool exhaustedHour = (k < 0);
      bool hitMaxTicks = (!unlimitedTicks && g_tickLoaded[i] >= InpDeepTickMax);
      bool isDone = (exhaustedHour && winFrom <= g_tickFromMsc[i]) || hitMaxTicks;
      long nextToMsc = exhaustedHour
         ? (winFrom - 1)
         : ((oldestSentMsc > 0 && oldestSentMsc < winTo) ? (oldestSentMsc - 1) : (winTo - 1));
      string json = "{\"symbol\":\"" + JsonEscape(sym) + "\",\"digits\":" + IntegerToString(digits)
                  + ",\"pointSize\":" + DoubleToString(pointSize, 8) + ",\"contractSize\":" + DoubleToString(contractSize, 6)
                  + ",\"targetDays\":" + IntegerToString(g_tickDays[i]) + ",\"done\":" + (isDone ? "true" : "false")
                  + ",\"ticks\":[" + arr + "]}";
      ulong rtt = 0; string resp = "";
      int stTick = HttpPostJson("/api/live-quotes/ticks/seed", json, rtt, resp, 3500);
      if(stTick >= 200 && stTick < 300)
      {
         if(isDone) RemoveTickQueueItem(i);
         else { g_tickToMsc[i] = nextToMsc; g_tickNextMs[i] = nowMs + 180; }
      }
      else
      {
         g_tickRetries[i]++;
         if(g_tickRetries[i] >= 5) RemoveTickQueueItem(i);
         else g_tickNextMs[i] = nowMs + 900;
      }
      return;
   }
}

bool PostDeepBarsChunk(int idx, ENUM_TIMEFRAMES tf, string tfLabel, int offset, int count, int targetBars, long serverOffsetSec, bool &isDoneOut, int &copiedOut)
{
   isDoneOut = false; copiedOut = 0;
   string sym = g_symbols[idx];
   MqlRates rates[]; ArraySetAsSeries(rates, false);
   ResetLastError();
   int copied = CopyRates(sym, tf, offset, count, rates);
   int err = GetLastError();
   copiedOut = copied;
   int brokerTotal = (int)SeriesInfoInteger(sym, tf, SERIES_BARS_COUNT);
   int digits = g_digits[idx]; double pointSize = g_pointSize[idx]; double contractSize = g_contractSize[idx];
   int spreadPts = (int)SymbolInfoInteger(sym, SYMBOL_SPREAD);
   string currProfit = g_currProfit[idx];
   if(copied <= 0)
   {
      if(err == 4401) return false;
      isDoneOut = true;
      string dj = "{\"symbol\":\"" + JsonEscape(sym) + "\",\"timeframe\":\"" + tfLabel + "\",\"deep\":true,\"done\":true,\"targetBars\":"
                + IntegerToString(MathMax(1, offset)) + ",\"brokerTotalBars\":" + IntegerToString(MathMax(0, brokerTotal)) + ",\"bars\":[]}";
      ulong rtt = 0; string resp = ""; HttpPostJson("/api/live-quotes/seed", dj, rtt, resp, 2500);
      return true;
   }
   int nextOffset = offset + copied;
   isDoneOut = (copied < count) || (nextOffset >= targetBars);
   string json = "{\"symbol\":\"" + JsonEscape(sym) + "\",\"timeframe\":\"" + tfLabel + "\",\"digits\":" + IntegerToString(digits)
               + ",\"pointSize\":" + DoubleToString(pointSize, 8) + ",\"contractSize\":" + DoubleToString(contractSize, 6)
               + ",\"spreadPoints\":" + IntegerToString(spreadPts) + ",\"currencyProfit\":\"" + JsonEscape(currProfit) + "\""
               + ",\"deep\":true,\"done\":" + (isDoneOut ? "true" : "false")
               + ",\"targetBars\":" + IntegerToString((targetBars >= 2000000000 && brokerTotal > 0) ? brokerTotal : targetBars)
               + ",\"brokerTotalBars\":" + IntegerToString(MathMax(0, brokerTotal)) + ",\"bars\":[";
   for(int i = 0; i < copied; i++)
   {
      if(i > 0) json += ",";
      json += "{\"time\":" + IntegerToString((long)rates[i].time - serverOffsetSec)
            + ",\"open\":" + DoubleToString(rates[i].open, digits)
            + ",\"high\":" + DoubleToString(rates[i].high, digits)
            + ",\"low\":" + DoubleToString(rates[i].low, digits)
            + ",\"close\":" + DoubleToString(rates[i].close, digits)
            + ",\"volume\":" + IntegerToString((long)rates[i].tick_volume) + "}";
   }
   json += "]}";
   ulong rttMs = 0; string resp = "";
   int st = HttpPostJson("/api/live-quotes/seed", json, rttMs, resp, 3500);
   return (st >= 200 && st < 300);
}

void ProcessOneDeepSeedChunk(ulong nowMs)
{
   int n = ArraySize(g_deepSym);
   if(n == 0 || (g_lastDeepChunkMs > 0 && (nowMs - g_lastDeepChunkMs) < 150)) return;
   for(int i = 0; i < n; i++)
   {
      if(nowMs < g_deepNextMs[i]) continue;
      string sym = g_deepSym[i]; string tfLabel = g_deepTf[i];
      ENUM_TIMEFRAMES tf = ParseTfLabel(tfLabel);
      int idx = EnsureActiveSymbol(sym);
      if(idx < 0 || tf == PERIOD_CURRENT) { RemoveDeepQueueItem(i); return; }
      long offsetSec = GetServerToUtcOffsetSec(false);
      int chunk = MathMax(250, MathMin(5000, InpDeepChunkBars));
      int reqCount = MathMin(chunk, MathMax(1, g_deepTarget[i] - g_deepOffset[i]));
      bool isDone = false; int copied = 0;
      g_lastDeepChunkMs = nowMs;
      if(PostDeepBarsChunk(idx, tf, tfLabel, g_deepOffset[i], reqCount, g_deepTarget[i], offsetSec, isDone, copied))
      {
         g_deepRetries[i] = 0;
         if(isDone) RemoveDeepQueueItem(i);
         else { g_deepOffset[i] += copied; g_deepNextMs[i] = nowMs + 150; }
      }
      else
      {
         g_deepRetries[i]++;
         if(g_deepRetries[i] >= 5)
         {
            string dj = "{\"symbol\":\"" + JsonEscape(sym) + "\",\"timeframe\":\"" + tfLabel + "\",\"deep\":true,\"done\":true,\"targetBars\":"
                      + IntegerToString(MathMax(1, g_deepOffset[i])) + ",\"bars\":[]}";
            ulong rtt = 0; string resp = ""; HttpPostJson("/api/live-quotes/seed", dj, rtt, resp, 2500);
            RemoveDeepQueueItem(i);
         }
         else g_deepNextMs[i] = nowMs + 900;
      }
      return;
   }
}

void GetExactTickValues(string sym, double ask, double tickSize, double &tickValProfit, double &tickValLoss)
{
   tickValProfit = SymbolInfoDouble(sym, SYMBOL_TRADE_TICK_VALUE_PROFIT);
   tickValLoss   = SymbolInfoDouble(sym, SYMBOL_TRADE_TICK_VALUE_LOSS);
   if(tickSize > 0.0 && ask > 0.0)
   {
      double move = tickSize * 100.0; double profitOut = 0.0; double lossOut = 0.0;
      if(OrderCalcProfit(ORDER_TYPE_BUY, sym, 1.0, ask, ask + move, profitOut) && profitOut > 0.0) tickValProfit = profitOut / 100.0;
      if(OrderCalcProfit(ORDER_TYPE_BUY, sym, 1.0, ask, ask - move, lossOut) && lossOut < 0.0) tickValLoss = MathAbs(lossOut) / 100.0;
   }
   if(tickValLoss <= 0.0) tickValLoss = tickValProfit;
   if(tickValProfit <= 0.0) tickValProfit = tickValLoss;
}

double GetExactMarginPerLot(string sym, double ask)
{
   double marginOut = 0.0;
   if(ask > 0.0 && OrderCalcMargin(ORDER_TYPE_BUY, sym, 1.0, ask, marginOut) && marginOut > 0.0) return marginOut;
   return 0.0;
}

void RefreshDynamicValuesIfNeeded(int idx, double ask, ulong nowMs, bool force)
{
   bool priceMoved = (g_valRefPrice[idx] <= 0.0) || (MathAbs(ask - g_valRefPrice[idx]) / g_valRefPrice[idx] > 0.002);
   if(!force && !priceMoved && g_lastValMs[idx] > 0 && (nowMs - g_lastValMs[idx]) < (ulong)MathMax(500, InpValRefreshMs)) return;
   double tvp = 0.0, tvl = 0.0;
   GetExactTickValues(g_symbols[idx], ask, g_tickSize[idx], tvp, tvl);
   double marginPerLot = GetExactMarginPerLot(g_symbols[idx], ask);
   if(tvp > 0.0) g_tickValProfit[idx] = tvp;
   if(tvl > 0.0) g_tickValLoss[idx]   = tvl;
   if(marginPerLot > 0.0) g_marginPerLot[idx] = marginPerLot;
   g_valRefPrice[idx] = ask; g_lastValMs[idx] = nowMs;
}

int SeedTimeframeBars(int idx, ENUM_TIMEFRAMES tf, string tfLabel, long serverOffsetSec)
{
   if(InpSeedBars <= 0) return 0;
   string sym = g_symbols[idx];
   MqlRates rates[]; ArraySetAsSeries(rates, false);
   int copied = CopyRates(sym, tf, 0, InpSeedBars, rates);
   if(copied <= 0) return 0;
   int digits = g_digits[idx]; double pointSize = g_pointSize[idx]; double contractSize = g_contractSize[idx];
   int spreadPts = (int)SymbolInfoInteger(sym, SYMBOL_SPREAD);
   string json = "{\"symbol\":\"" + JsonEscape(sym) + "\",\"timeframe\":\"" + tfLabel + "\",\"digits\":" + IntegerToString(digits)
               + ",\"pointSize\":" + DoubleToString(pointSize, 8) + ",\"contractSize\":" + DoubleToString(contractSize, 6)
               + ",\"spreadPoints\":" + IntegerToString(spreadPts) + ",\"currencyProfit\":\"" + JsonEscape(g_currProfit[idx]) + "\",\"bars\":[";
   for(int i = 0; i < copied; i++)
   {
      if(i > 0) json += ",";
      json += "{\"time\":" + IntegerToString((long)rates[i].time - serverOffsetSec)
            + ",\"open\":" + DoubleToString(rates[i].open, digits)
            + ",\"high\":" + DoubleToString(rates[i].high, digits)
            + ",\"low\":" + DoubleToString(rates[i].low, digits)
            + ",\"close\":" + DoubleToString(rates[i].close, digits)
            + ",\"volume\":" + IntegerToString((long)rates[i].tick_volume) + "}";
   }
   json += "]}";
   ulong rttMs = 0; string resp = "";
   int st = HttpPostJson("/api/live-quotes/seed", json, rttMs, resp, 2500);
   return (st >= 200 && st < 300) ? copied : 0;
}

void RemoveSeedQueueItem(int pos)
{
   int n = ArraySize(g_seedQueue);
   for(int i = pos; i < n - 1; i++)
   { g_seedQueue[i] = g_seedQueue[i + 1]; g_seedRetries[i] = g_seedRetries[i + 1]; g_seedNextAttemptMs[i] = g_seedNextAttemptMs[i + 1]; }
   ArrayResize(g_seedQueue, n - 1); ArrayResize(g_seedRetries, n - 1); ArrayResize(g_seedNextAttemptMs, n - 1);
}

void ProcessOnePendingSeed(ulong nowMs)
{
   int n = ArraySize(g_seedQueue);
   if(n == 0) return;
   for(int i = 0; i < n; i++)
   {
      if(nowMs < g_seedNextAttemptMs[i]) continue;
      string sym = g_seedQueue[i];
      int idx = EnsureActiveSymbol(sym);
      if(idx < 0) { RemoveSeedQueueItem(i); return; }
      long offsetSec = GetServerToUtcOffsetSec(false);
      int m1 = SeedTimeframeBars(idx, PERIOD_M1, "M1", offsetSec);
      int m5 = SeedTimeframeBars(idx, PERIOD_M5, "M5", offsetSec);
      int m15 = SeedTimeframeBars(idx, PERIOD_M15, "M15", offsetSec);
      int h1 = SeedTimeframeBars(idx, PERIOD_H1, "H1", offsetSec);
      if(m1 > 0 || m5 > 0 || m15 > 0 || h1 > 0)
      {
         g_lastTickMsc[idx] = 0; g_lastValMs[idx] = 0;
         EnqueueDeepSeed(sym, "M1"); EnqueueDeepSeed(sym, "M5");
         RemoveSeedQueueItem(i);
      }
      else
      {
         g_seedRetries[i]++;
         if(g_seedRetries[i] >= 6) RemoveSeedQueueItem(i);
         else g_seedNextAttemptMs[i] = nowMs + 1000;
      }
      return;
   }
}

void PushBrokerCatalog()
{
   int total = SymbolsTotal(false);
   if(total <= 0) { g_needCatalogPush = false; return; }
   RefreshAccountMetaIfNeeded(GetTickCount64(), true);
   int chunk = MathMax(20, MathMin(150, InpCatalogChunkSize));
   int totalBatches = (total + chunk - 1) / chunk;
   for(int b = 0; b < totalBatches; b++)
   {
      int start = b * chunk;
      int end = MathMin(total, start + chunk);
      string json = "{\"broker\":\"" + JsonEscape(g_broker) + "\",\"server\":\"" + JsonEscape(g_server)
                  + "\",\"accountCurrency\":\"" + JsonEscape(g_acctCurr) + "\",\"leverage\":" + IntegerToString(g_leverage)
                  + ",\"reset\":" + (b == 0 ? "true" : "false") + ",\"batchIndex\":" + IntegerToString(b)
                  + ",\"totalBatches\":" + IntegerToString(totalBatches) + ",\"totalSymbols\":" + IntegerToString(total) + ",\"symbols\":[";
      int emitted = 0;
      for(int i = start; i < end; i++)
      {
         string sym = SymbolName(i, false);
         if(StringLen(sym) == 0) continue;
         int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
         double pointSize = SymbolInfoDouble(sym, SYMBOL_POINT);
         if(pointSize <= 0.0) pointSize = MathPow(10.0, -MathMax(0, digits));
         if(emitted > 0) json += ",";
         json += "{\"symbol\":\"" + JsonEscape(sym) + "\",\"path\":\"" + JsonEscape(SymbolInfoString(sym, SYMBOL_PATH))
               + "\",\"description\":\"" + JsonEscape(SymbolInfoString(sym, SYMBOL_DESCRIPTION))
               + "\",\"digits\":" + IntegerToString(digits) + ",\"pointSize\":" + DoubleToString(pointSize, 8)
               + ",\"contractSize\":" + DoubleToString(SymbolInfoDouble(sym, SYMBOL_TRADE_CONTRACT_SIZE), 6)
               + ",\"currencyProfit\":\"" + JsonEscape(SymbolInfoString(sym, SYMBOL_CURRENCY_PROFIT))
               + "\",\"currencyBase\":\"" + JsonEscape(SymbolInfoString(sym, SYMBOL_CURRENCY_BASE))
               + "\",\"spreadPoints\":" + IntegerToString(SymbolInfoInteger(sym, SYMBOL_SPREAD))
               + ",\"tradeMode\":" + IntegerToString(SymbolInfoInteger(sym, SYMBOL_TRADE_MODE))
               + ",\"visible\":" + (SymbolInfoInteger(sym, SYMBOL_SELECT) != 0 ? "true" : "false") + "}";
         emitted++;
      }
      json += "]}";
      ulong rttMs = 0; string resp = "";
      int st = HttpPostJson("/api/live-quotes/catalog", json, rttMs, resp, 3000);
      if(st < 200 || st >= 300) break;
   }
   g_needCatalogPush = false;
}

void PushQuotesIfNeeded(bool forceHeartbeat)
{
   int n = ArraySize(g_symbols);
   if(n == 0) return;
   ulong nowMs = GetTickCount64();
   long serverOffsetMs = GetServerToUtcOffsetSec(false) * 1000;
   RefreshAccountMetaIfNeeded(nowMs, forceHeartbeat);
   long pingUs = TerminalInfoInteger(TERMINAL_PING_LAST);
   string pingJson = (pingUs > 0) ? DoubleToString((double)pingUs / 1000.0, 1) : "null";
   string eaPushJson = g_hasPushRtt ? IntegerToString((long)g_lastPushRttMs) : "null";
   bool anyChanged = false;
   string ticksJson = "";
   int count = 0;
   for(int i = 0; i < n; i++)
   {
      string sym = g_symbols[i];
      MqlTick tick;
      if(!SymbolInfoTick(sym, tick) || tick.bid <= 0 || tick.ask <= 0) continue;
      bool changed = (tick.bid != g_lastBid[i]) || (tick.ask != g_lastAsk[i]) || (tick.time_msc != g_lastTickMsc[i]);
      if(changed) anyChanged = true;
      if(!changed && !forceHeartbeat) continue;
      g_lastBid[i] = tick.bid; g_lastAsk[i] = tick.ask; g_lastTickMsc[i] = tick.time_msc;
      RefreshStaticSpecIfNeeded(i, nowMs, false);
      RefreshDynamicValuesIfNeeded(i, tick.ask, nowMs, forceHeartbeat);
      int digits = g_digits[i]; double pointSize = g_pointSize[i];
      long spreadPts = (pointSize > 0) ? (long)MathRound((tick.ask - tick.bid) / pointSize) : 0;
      long utcTimeMs = (long)tick.time_msc - serverOffsetMs;
      double vol = (tick.volume_real > 0.0) ? tick.volume_real : (double)tick.volume;
      if(count > 0) ticksJson += ",";
      ticksJson += "{\"symbol\":\"" + JsonEscape(sym) + "\",\"bid\":" + DoubleToString(tick.bid, digits)
                 + ",\"ask\":" + DoubleToString(tick.ask, digits) + ",\"spreadPoints\":" + IntegerToString(spreadPts)
                 + ",\"pointSize\":" + DoubleToString(pointSize, 8) + ",\"tickSize\":" + DoubleToString(g_tickSize[i], 8)
                 + ",\"tickValueProfit\":" + DoubleToString(g_tickValProfit[i], 6)
                 + ",\"tickValueLoss\":" + DoubleToString(g_tickValLoss[i], 6)
                 + ",\"marginPerLot\":" + DoubleToString(g_marginPerLot[i], 4)
                 + ",\"swapLong\":" + DoubleToString(g_swapLong[i], 4) + ",\"swapShort\":" + DoubleToString(g_swapShort[i], 4)
                 + ",\"minLot\":" + DoubleToString(g_minLot[i], 4) + ",\"lotStep\":" + DoubleToString(g_lotStep[i], 4)
                 + ",\"maxBrokerLot\":" + DoubleToString(g_maxLot[i], 4)
                 + ",\"stopOutLevelPct\":" + DoubleToString(g_stopOutLvl, 2) + ",\"digits\":" + IntegerToString(digits)
                 + ",\"contractSize\":" + DoubleToString(g_contractSize[i], 6)
                 + ",\"currencyProfit\":\"" + JsonEscape(g_currProfit[i]) + "\",\"volume\":" + DoubleToString(vol, 4)
                 + ",\"pingMs\":" + pingJson + ",\"eaPushMs\":" + eaPushJson
                 + ",\"timeMs\":" + IntegerToString(utcTimeMs) + "}";
      count++;
   }
   if(count == 0 || (!anyChanged && !forceHeartbeat)) return;
   string payload = "{\"broker\":\"" + JsonEscape(g_broker) + "\",\"server\":\"" + JsonEscape(g_server)
                  + "\",\"accountCurrency\":\"" + JsonEscape(g_acctCurr) + "\",\"leverage\":" + IntegerToString(g_leverage)
                  + ",\"pingMs\":" + pingJson + ",\"eaPushMs\":" + eaPushJson + ",\"ticks\":[" + ticksJson + "]}";
   ulong rttMs = 0; string resp = "";
   int st = HttpPostJson("/api/live-quotes/tick", payload, rttMs, resp, 1500);
   if(st >= 200 && st < 300)
   {
      g_lastSentAtMs = GetTickCount64();
      g_lastPushRttMs = rttMs;
      g_hasPushRtt = true;
      if(StringLen(resp) > 0)
      {
         if(JsonGetBool(resp, "syncCatalog", false)) g_needCatalogPush = true;
         string activeCsv = JsonGetString(resp, "active");
         if(StringLen(activeCsv) > 0) ApplyActiveListFromCsv(activeCsv);
         string seedCsv = JsonGetString(resp, "seed");
         if(StringLen(seedCsv) > 0) EnqueueSeedFromCsv(seedCsv);
         string deepCsv = JsonGetString(resp, "deepSeed");
         if(StringLen(deepCsv) > 0) EnqueueDeepSeedFromCsv(deepCsv);
         string deepTicksCsv = JsonGetString(resp, "deepTicks");
         if(StringLen(deepTicksCsv) > 0) EnqueueDeepTicksFromCsv(deepTicksCsv);
      }
   }
}

//+------------------------------------------------------------------+
//| Lifecycle                                                        |
//+------------------------------------------------------------------+
int OnInit()
{
   ResizeAllSymbolArrays(0);
   ArrayResize(g_seedQueue, 0); ArrayResize(g_seedRetries, 0); ArrayResize(g_seedNextAttemptMs, 0);
   ArrayResize(g_deepSym, 0); ArrayResize(g_deepTf, 0); ArrayResize(g_deepOffset, 0);
   ArrayResize(g_deepTarget, 0); ArrayResize(g_deepRetries, 0); ArrayResize(g_deepNextMs, 0);
   ArrayResize(g_tickSym, 0); ArrayResize(g_tickToMsc, 0); ArrayResize(g_tickFromMsc, 0);
   ArrayResize(g_tickDays, 0); ArrayResize(g_tickLoaded, 0); ArrayResize(g_tickEmptyWindows, 0);
   ArrayResize(g_tickRetries, 0); ArrayResize(g_tickNextMs, 0);
   for(int i = 0; i < 256; i++) g_processedCmdIds[i] = "";
   g_processedCmdHead = 0;

   g_maxLotPerOrder      = MathMax(0.0, InpMaxLotPerOrder);
   g_maxTotalLot         = MathMax(0.0, InpMaxTotalLot);
   g_maxOpenPositions    = MathMax(0, InpMaxOpenPositions);
   g_maxDailyLossAccount = MathMax(0.0, InpMaxDailyLossAccount);
   g_maxSpreadPoints     = MathMax(0, InpMaxSpreadPoints);
   g_maxSlippagePoints   = MathMax(0, InpMaxSlippagePoints);

   g_trade.SetExpertMagicNumber((ulong)InpMagicNumber);
   g_trade.SetDeviationInPoints((ulong)MathMax(0, g_maxSlippagePoints));
   g_trade.SetAsyncMode(false);

   string rawList = InpSymbols;
   StringTrimLeft(rawList); StringTrimRight(rawList);
   if(StringLen(rawList) == 0) rawList = _Symbol;
   ApplyActiveListFromCsv(rawList);
   int n = ArraySize(g_symbols);
   if(n == 0) return(INIT_FAILED);

   RefreshAccountMetaIfNeeded(GetTickCount64(), true);
   GetServerToUtcOffsetSec(true);
   PushBrokerCatalog();
   for(int i = 0; i < n; i++) EnqueueSeed(g_symbols[i]);
   PushQuotesIfNeeded(true);
   PushAccountStateAndPollCommands(GetTickCount64(), true);

   int interval = MathMax(50, InpIntervalMs);
   EventSetMillisecondTimer(interval);
   Print("[ReplayFX Hub v3.10] Started UNIFIED hub | Mode=", GetTradeModeString(),
         " | Trading=", (InpEnableTrading ? "ENABLED" : "DISABLED"),
         " | AllowReal=", (InpAllowRealAccount ? "YES" : "NO"),
         " | Magic=", InpMagicNumber,
         " | MaxLot=", DoubleToString(g_maxLotPerOrder, 4),
         " | MaxTotal=", DoubleToString(g_maxTotalLot, 4),
         " | MaxPos=", g_maxOpenPositions,
         " | DailyLoss=", DoubleToString(g_maxDailyLossAccount, 2),
         " | Symbols=", n, "/", SymbolsTotal(false),
         " -> ", InpApiUrl);
   return(INIT_SUCCEEDED);
}

void OnDeinit(const int reason)
{
   EventKillTimer();
   Print("[ReplayFX Hub v3.00] Stopped. reason=", reason);
}

void OnTick()
{
   PushQuotesIfNeeded(false);
}

void OnTradeTransaction(const MqlTradeTransaction &trans, const MqlTradeRequest &request, const MqlTradeResult &result)
{
   g_forceStatePush = true;
}

void OnTimer()
{
   ulong nowMs = GetTickCount64();
   bool forceHb = (g_lastSentAtMs == 0) || (nowMs - g_lastSentAtMs >= (ulong)MathMax(500, InpHeartbeatMs));
   PushQuotesIfNeeded(forceHb);
   PushAccountStateAndPollCommands(nowMs, g_forceStatePush);
   if(g_needCatalogPush) PushBrokerCatalog();
   if(ArraySize(g_seedQueue) > 0) ProcessOnePendingSeed(nowMs);
   if(ArraySize(g_deepSym) > 0) ProcessOneDeepSeedChunk(nowMs);
   if(ArraySize(g_tickSym) > 0) ProcessOneDeepTickChunk(nowMs);
}
//+------------------------------------------------------------------+
