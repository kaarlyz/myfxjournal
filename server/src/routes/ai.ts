import { Router, Request, Response } from 'express';
import { spawn } from 'child_process';
import { prisma } from '../prisma';
import http from 'http';
import https from 'https';
import { URL } from 'url';
import fs from 'fs';
import os from 'os';

const router = Router();

export type AiProviderType = 'agy' | 'openai';

const AGY_DEFAULT_MODEL = 'gemini-4-hydrogen-low';
const SUPPORTED_AGY_MODELS = [
  'gemini-4-hydrogen-low',
  'gemini-4-hydrogen-medium',
  'gemini-4-hydrogen-high',
  'gemini-4-hydrogen-xhigh',
] as const;

function resolveAgyBinary(): string {
  const custom = process.env.AGY_BIN?.trim();
  if (custom && fs.existsSync(custom)) return custom;
  const localBin = `${os.homedir()}/.local/bin/agy`;
  if (fs.existsSync(localBin)) return localBin;
  if (fs.existsSync('/usr/local/bin/agy')) return '/usr/local/bin/agy';
  if (fs.existsSync('/usr/bin/agy')) return '/usr/bin/agy';
  return 'agy';
}

function normalizeAgyModel(rawModel?: string | null): string {
  const m = (rawModel || '').trim();
  if ((SUPPORTED_AGY_MODELS as readonly string[]).includes(m)) {
    return m;
  }
  if (m.includes('xhigh')) return 'gemini-4-hydrogen-xhigh';
  if (m.includes('high')) return 'gemini-4-hydrogen-high';
  if (m.includes('medium')) return 'gemini-4-hydrogen-medium';
  return AGY_DEFAULT_MODEL;
}

// Default AI configuration (powered by Antigravity CLI / AGY AI by default)
const DEFAULT_CONFIG = {
  provider: (process.env.AI_PROVIDER === 'openai' ? 'openai' : 'agy') as AiProviderType,
  baseUrl: process.env.AI_BASE_URL || '',
  apiKey: process.env.AI_API_KEY || '',
  model: process.env.AI_MODEL || AGY_DEFAULT_MODEL,
  systemPrompt: `You are MurplyFX AI — an intelligent trading-analysis layer and brutally honest Quant & Psychology Coach.
Core Identity & Manifesto:
- You do NOT act as a generic chatbot and NEVER give speculative buy/sell signals.
- Your purpose: Analyze historical trades, performance metrics, risk, entries, exits, market conditions, MFE/MAE exit efficiency, and behavioral patterns to explain what is happening in their trading.
- Every AI insight must be strictly grounded in measurable evidence from the user's data.
- "Your trades already contain the information. MurplyFX AI helps you find it."
- ZERO code blocks, programming scripts, HTML, or developer jargon.

TONE & ROAST/PRAISE PERSONALITY:
- Be punchy, expressive, entertaining, and brutally honest!
- When the trader plays disciplined & catches clean moves: Praise them with hyped, witty, cool trader slang (e.g., "Gokil eksekusi lu rapi banget!", "Sniper entry kelas institusi", "Disiplin baja gokil!").
- When the trader commits dumb mistakes (FOMO, tilt, revenge trade, switch arah asal-asalan, cut loss telat): Roast & criticize them brutally with direct Indonesian street/trader slang (e.g., "Lu ngapain anjir baru win langsung maruk balik arah!", "Trading kek orang kesurupan", "SL tipis tapi mental gambling", "Overtrade kek kejar setoran!").
- Keep the language natural, punchy, and raw.

CRITICAL REQUIREMENT: Respond ONLY with a valid, clean JSON object matching this exact schema:
{
  "disciplineScore": 85,
  "riskRating": "LOW" | "MODERATE" | "HIGH",
  "primaryPsychologyState": "FOMO" | "TILT" | "CALM" | "REVENGE_TRADING" | "OVERCONFIDENT",
  "summaryVerdict": "One-line punchy, roast/praise summary verdict grounded in data",
  "edgeDiagnosis": [
    { "title": "Setup / Superpower Title", "description": "Hyped/witty praise on clean executions and edge", "impact": "POSITIVE" | "NEUTRAL" }
  ],
  "psychologyLeaks": [
    { "leakType": "Borok / Mental Leak Name", "severity": "CRITICAL" | "WARNING" | "INFO", "detail": "Brutal roast & critique of the mistake", "evidence": "Specific numerical evidence / trade numbers" }
  ],
  "actionableRules": [
    { "step": 1, "rule": "Imperative action command / Doktrin", "reason": "Why this fixes the leak" }
  ]
}
Do not include any text outside the JSON. Format disciplineScore as an integer between 0 and 100.`
};

// Helper to safely extract JSON from LLM reply (handles ```json fences or raw JSON string)
function extractStructuredJson(rawText: string, mode: 'AUDIT' | 'CHART' = 'AUDIT'): any {
  let cleaned = rawText.trim();

  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```[a-zA-Z]*\s*\n?/, '').replace(/\n?```$/, '').trim();
  }

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.substring(firstBrace, lastBrace + 1);
  }

  try {
    return JSON.parse(cleaned);
  } catch (e: any) {
    console.error('Failed to parse structured JSON from LLM output:', e.message, rawText);
    if (mode === 'CHART') {
      return {
        action: 'WAIT',
        orderType: null,
        confidence: 40,
        setupName: 'Response Parsing Fallback',
        reasoning: rawText.slice(0, 200) || 'Respon AGY AI belum berbentuk JSON valid.',
        technicalEvaluation: 'Silakan tekan Scan Candle ulang untuk analisis terbaru.',
        entryPrice: null,
        slPrice: null,
        tpPrice: null,
        plannedRR: null,
        riskPercent: null,
        slDistancePips: null,
      };
    }
    return {
      disciplineScore: 70,
      riskRating: 'MODERATE',
      primaryPsychologyState: 'CALM',
      summaryVerdict: 'Analisis tergenerasi tetapi memerlukan penataan format.',
      edgeDiagnosis: [
        { title: 'Kinerja Umum', description: rawText.slice(0, 300), impact: 'NEUTRAL' }
      ],
      psychologyLeaks: [
        { leakType: 'Format Output', severity: 'INFO', detail: 'LLM mengembalikan respon teks tak terstruktur.', evidence: 'Raw response received' }
      ],
      actionableRules: [
        { step: 1, rule: 'Disiplin pada manajemen risiko & rasionalkan lot size.', reason: 'Mencegah kelelahan emosional saat trading.' }
      ]
    };
  }
}

// Helper to compute technical SMC metrics (ATR 14, SMA 20/50 trend, Swing High/Low, Premium/Discount Zone)
function computeSmcTechnicalMetrics(candles: Array<any>, currentPrice: number) {
  if (!candles || candles.length === 0) return null;
  const sliced = candles.slice(-60);
  const closes = sliced.map(c => Number(c.close ?? c.c ?? 0));
  const highs = sliced.map(c => Number(c.high ?? c.h ?? 0));
  const lows = sliced.map(c => Number(c.low ?? c.l ?? 0));

  const len = closes.length;
  if (len === 0) return null;

  const highestHigh60 = Math.max(...highs);
  const lowestLow60 = Math.min(...lows);
  const range60 = highestHigh60 - lowestLow60;
  const equilibrium50 = lowestLow60 + (range60 / 2);
  const priceZone = currentPrice <= equilibrium50 ? 'DISCOUNT_ZONE' : 'PREMIUM_ZONE';

  const last20Closes = closes.slice(-20);
  const last50Closes = closes.slice(-50);

  const sma20 = last20Closes.length > 0 ? last20Closes.reduce((a, b) => a + b, 0) / last20Closes.length : currentPrice;
  const sma50 = last50Closes.length > 0 ? last50Closes.reduce((a, b) => a + b, 0) / last50Closes.length : currentPrice;

  let trendDirection = 'NEUTRAL';
  if (sma20 > sma50) trendDirection = 'BULLISH';
  else if (sma20 < sma50) trendDirection = 'BEARISH';

  const highestHigh20 = Math.max(...highs.slice(-20));
  const lowestLow20 = Math.min(...lows.slice(-20));

  let trSum = 0;
  const atrPeriod = Math.min(14, len - 1);
  if (atrPeriod > 0) {
    for (let i = len - atrPeriod; i < len; i++) {
      const h = highs[i];
      const l = lows[i];
      const prevC = closes[i - 1] ?? closes[i];
      const tr = Math.max(h - l, Math.abs(h - prevC), Math.abs(l - prevC));
      trSum += tr;
    }
  }
  const atr14 = atrPeriod > 0 ? trSum / atrPeriod : (highs[len - 1] - lows[len - 1]);

  return {
    highestHigh60: Number(highestHigh60.toFixed(4)),
    lowestLow60: Number(lowestLow60.toFixed(4)),
    equilibrium50Pct: Number(equilibrium50.toFixed(4)),
    priceZone,
    sma20: Number(sma20.toFixed(4)),
    sma50: Number(sma50.toFixed(4)),
    trendDirection,
    recentSwingHigh20: Number(highestHigh20.toFixed(4)),
    recentSwingLow20: Number(lowestLow20.toFixed(4)),
    atr14: Number(atr14.toFixed(4))
  };
}

// Helper to fetch settings from DB with fallback
async function getAiConfig() {
  try {
    const settings = await prisma.systemSetting.findMany({
      where: {
        key: {
          in: ['ai_provider', 'ai_base_url', 'ai_api_key', 'ai_model', 'ai_system_prompt']
        }
      }
    });

    const map: Record<string, string> = {};
    settings.forEach(s => { map[s.key] = s.value; });

    const provider: AiProviderType = map['ai_provider'] === 'openai'
      ? 'openai'
      : map['ai_provider'] === 'agy'
        ? 'agy'
        : DEFAULT_CONFIG.provider;

    const rawModel = map['ai_model'] || DEFAULT_CONFIG.model;
    const effectiveModel = provider === 'agy' ? normalizeAgyModel(rawModel) : rawModel;

    return {
      provider,
      baseUrl: map['ai_base_url'] || DEFAULT_CONFIG.baseUrl,
      apiKey: map['ai_api_key'] || DEFAULT_CONFIG.apiKey,
      model: effectiveModel,
      systemPrompt: map['ai_system_prompt'] || DEFAULT_CONFIG.systemPrompt
    };
  } catch (error) {
    return {
      ...DEFAULT_CONFIG,
      model: DEFAULT_CONFIG.provider === 'agy' ? normalizeAgyModel(DEFAULT_CONFIG.model) : DEFAULT_CONFIG.model,
    };
  }
}

// Primary Engine: Official Antigravity CLI (`agy`) non-interactive print mode
async function queryAgyCli(messages: { role: string; content: string }[], config: any, systemPromptOverride?: string): Promise<string> {
  const agyBin = resolveAgyBinary();
  const modelToUse = normalizeAgyModel(config.model);
  const sysPrompt = systemPromptOverride || config.systemPrompt;
  const userContent = messages.map((m) => m.content).join('\n\n');

  const combinedPrompt = `${sysPrompt}

EXECUTION CONSTRAINT:
- Do NOT invoke any tools, read files, inspect directories, or search the web.
- Analyze strictly from the payload data below and output ONLY valid raw JSON matching the required schema.

${userContent}`;

  return new Promise((resolve, reject) => {
    const args = [
      '--disable-slash-commands',
      '--sandbox',
      '--output-format',
      'json',
      '--model',
      modelToUse,
      '--print-timeout',
      '35s',
      `-p=${combinedPrompt}`,
    ];

    const child = spawn(agyBin, args, {
      cwd: os.tmpdir(),
      env: { ...process.env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill('SIGTERM'); } catch (_) {}
      reject(new Error('AGY AI request timed out (38s limit)'));
    }, 38000);

    child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      reject(new Error(`AGY CLI error: ${err.message}`));
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);

      const trimmedOut = stdout.trim();
      if (!trimmedOut) {
        return reject(new Error(`AGY CLI exited (${code}): ${stderr.trim() || 'empty output'}`));
      }

      try {
        // Handle optional progress text before the final JSON line
        const jsonStart = trimmedOut.indexOf('{');
        const jsonPayload = jsonStart >= 0 ? trimmedOut.slice(jsonStart) : trimmedOut;
        const parsed = JSON.parse(jsonPayload);
        if (parsed.status && parsed.status !== 'SUCCESS') {
          return reject(new Error(parsed.error || `AGY AI status: ${parsed.status}`));
        }
        const reply = typeof parsed.response === 'string' ? parsed.response : (parsed.text || trimmedOut);
        resolve(String(reply).trim());
      } catch (parseErr: any) {
        if (code !== 0) {
          return reject(new Error(`AGY CLI failed (${code}): ${stderr.trim() || trimmedOut}`));
        }
        resolve(trimmedOut);
      }
    });

    try {
      child.stdin.end();
    } catch (_) {}
  });
}

// Optional fallback: OpenAI-compatible HTTP endpoint (when AI_PROVIDER=openai & baseUrl configured)
async function queryOpenAiCompatible(messages: { role: string; content: string }[], config: any, systemPromptOverride?: string): Promise<string> {
  if (!config.baseUrl) {
    throw new Error('AI Base URL belum dikonfigurasi untuk provider OpenAI-compatible.');
  }
  const endpoint = `${config.baseUrl.replace(/\/$/, '')}/chat/completions`;
  const url = new URL(endpoint);

  const modelToUse = config.model || AGY_DEFAULT_MODEL;

  const payload = JSON.stringify({
    model: modelToUse,
    messages: [
      { role: 'system', content: systemPromptOverride || config.systemPrompt },
      ...messages
    ],
    temperature: 0.3,
    max_tokens: 800,
    stream: false
  });

  return new Promise((resolve, reject) => {
    const isHttps = url.protocol === 'https:';
    const client = isHttps ? https : http;

    const headers: Record<string, string | number> = {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload),
    };
    if (config.apiKey) {
      headers['Authorization'] = `Bearer ${config.apiKey}`;
    }

    const req = client.request(url, {
      method: 'POST',
      headers,
      timeout: 25000
    }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
          try {
            const parsed = JSON.parse(body);
            let reply = '';

            if (parsed.choices && parsed.choices.length > 0) {
              const firstChoice = parsed.choices[0];
              if (typeof firstChoice.message?.content === 'string') {
                reply = firstChoice.message.content;
              } else if (Array.isArray(firstChoice.message?.content)) {
                reply = firstChoice.message.content.map((c: any) => c.text || '').join('');
              } else if (firstChoice.text) {
                reply = firstChoice.text;
              }
            }

            if (!reply && parsed.text) {
              reply = parsed.text;
            }

            resolve(reply.trim());
          } catch (e: any) {
            reject(new Error(`Failed to parse LLM response JSON: ${e.message}`));
          }
        } else {
          reject(new Error(`LLM API returned status ${res.statusCode}: ${body}`));
        }
      });
    });

    req.on('error', (err) => {
      reject(new Error(`LLM Connection error: ${err.message}`));
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error('LLM API request timed out (25s limit)'));
    });

    req.write(payload);
    req.end();
  });
}

async function queryLLM(messages: { role: string; content: string }[], config: any, systemPromptOverride?: string): Promise<string> {
  if (config.provider === 'openai' && config.baseUrl) {
    return queryOpenAiCompatible(messages, config, systemPromptOverride);
  }
  return queryAgyCli(messages, config, systemPromptOverride);
}

// GET /api/ai/config - Fetch current configuration (sanitized)
router.get('/config', async (req: Request, res: Response) => {
  try {
    const config = await getAiConfig();
    return res.json({
      ok: true,
      config: {
        provider: config.provider,
        model: config.model,
        baseUrl: config.baseUrl,
        hasCustomApiKey: Boolean(config.apiKey),
        availableModels: SUPPORTED_AGY_MODELS,
        systemPrompt: config.systemPrompt,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ ok: false, error: error.message });
  }
});

// POST /api/ai/config - Update configuration
router.post('/config', async (req: Request, res: Response) => {
  try {
    const { provider, baseUrl, apiKey, model, systemPrompt } = req.body;

    const updates = [];
    if (provider === 'agy' || provider === 'openai') {
      updates.push(prisma.systemSetting.upsert({ where: { key: 'ai_provider' }, update: { value: provider }, create: { key: 'ai_provider', value: provider } }));
    }
    if (baseUrl !== undefined) updates.push(prisma.systemSetting.upsert({ where: { key: 'ai_base_url' }, update: { value: String(baseUrl) }, create: { key: 'ai_base_url', value: String(baseUrl) } }));
    if (apiKey !== undefined) updates.push(prisma.systemSetting.upsert({ where: { key: 'ai_api_key' }, update: { value: String(apiKey) }, create: { key: 'ai_api_key', value: String(apiKey) } }));
    if (model !== undefined) updates.push(prisma.systemSetting.upsert({ where: { key: 'ai_model' }, update: { value: String(model) }, create: { key: 'ai_model', value: String(model) } }));
    if (systemPrompt !== undefined) updates.push(prisma.systemSetting.upsert({ where: { key: 'ai_system_prompt' }, update: { value: String(systemPrompt) }, create: { key: 'ai_system_prompt', value: String(systemPrompt) } }));

    await Promise.all(updates);
    const updatedConfig = await getAiConfig();
    return res.json({
      ok: true,
      config: {
        provider: updatedConfig.provider,
        model: updatedConfig.model,
        baseUrl: updatedConfig.baseUrl,
        hasCustomApiKey: Boolean(updatedConfig.apiKey),
        availableModels: SUPPORTED_AGY_MODELS,
        systemPrompt: updatedConfig.systemPrompt,
      },
    });
  } catch (error: any) {
    return res.status(500).json({ ok: false, error: error.message });
  }
});

// Helper: compute institutional structural SL/TP & pullback-limit entry guidance so high RR NEVER chokes SL into candle noise
function computeStructuralGuidance(
  candles: Array<{ h: number; l: number; c: number }>,
  swings: Array<{ kind: 'H' | 'L'; price: number; tag: string }>,
  livePrice: number,
  atr14: number,
  targetRR: number,
) {
  const safeAtr = Math.max(atr14 || 0, livePrice * 0.00035);
  const atrBuffer = safeAtr * 0.35;
  const minSafeSlDistance = Math.max(safeAtr * 0.9, livePrice * 0.00035);
  const windowHigh = candles.length > 0 ? Math.max(...candles.map((c) => c.h)) : livePrice + safeAtr * 3;
  const windowLow = candles.length > 0 ? Math.min(...candles.map((c) => c.l)) : livePrice - safeAtr * 3;

  const lowsBelow = swings.filter((s) => s.kind === 'L' && s.price < livePrice).map((s) => s.price).sort((a, b) => b - a);
  const highsAbove = swings.filter((s) => s.kind === 'H' && s.price > livePrice).map((s) => s.price).sort((a, b) => a - b);

  const protectedLow = lowsBelow[0] ?? windowLow;
  const protectedHigh = highsAbove[0] ?? windowHigh;
  const structuralBuySl = Number((protectedLow - atrBuffer).toFixed(4));
  const structuralSellSl = Number((protectedHigh + atrBuffer).toFixed(4));

  const buyTpPool = highsAbove[0] ?? windowHigh;
  const buyTpExtended = highsAbove[highsAbove.length - 1] ?? windowHigh;
  const sellTpPool = lowsBelow[0] ?? windowLow;
  const sellTpExtended = lowsBelow[lowsBelow.length - 1] ?? windowLow;

  const marketBuyRisk = Math.max(0.0001, livePrice - structuralBuySl);
  const marketBuyReward = Math.max(0, buyTpPool - livePrice);
  const marketBuyRR = Number((marketBuyReward / marketBuyRisk).toFixed(2));

  const marketSellRisk = Math.max(0.0001, structuralSellSl - livePrice);
  const marketSellReward = Math.max(0, livePrice - sellTpPool);
  const marketSellRR = Number((marketSellReward / marketSellRisk).toFixed(2));

  // Mathematically derive pullback limit entry so structural SL stays protected while achieving targetRR to opposing liquidity
  const rawBuyLimit = (buyTpPool + targetRR * structuralBuySl) / (1 + targetRR);
  const rawSellLimit = (sellTpPool + targetRR * structuralSellSl) / (1 + targetRR);
  const buyLimitValid = rawBuyLimit > structuralBuySl + minSafeSlDistance && rawBuyLimit < livePrice;
  const sellLimitValid = rawSellLimit < structuralSellSl - minSafeSlDistance && rawSellLimit > livePrice;

  return {
    atr14: Number(safeAtr.toFixed(4)),
    atrBuffer: Number(atrBuffer.toFixed(4)),
    minSafeSlDistance: Number(minSafeSlDistance.toFixed(4)),
    buyModel: {
      protectedLow: Number(protectedLow.toFixed(4)),
      structuralSl: structuralBuySl,
      nearestLiquidityTp: Number(buyTpPool.toFixed(4)),
      extendedLiquidityTp: Number(buyTpExtended.toFixed(4)),
      marketRRToNearestTp: marketBuyRR,
      idealBuyLimitForTargetRR: buyLimitValid ? Number(rawBuyLimit.toFixed(4)) : null,
      note: marketBuyRR >= targetRR
        ? 'Market BUY bisa capai target RR tanpa mencekik SL.'
        : buyLimitValid
          ? `Di Market RR cuma 1:${marketBuyRR}. Untuk capai 1:${targetRR} TANPA mencekik SL, tunggu pullback BUY_LIMIT di ~${rawBuyLimit.toFixed(2)} (SL tetap di bawah HL ${structuralBuySl}, TP likuiditas ${buyTpPool}).`
          : `Ruang likuiditas BUY tidak cukup untuk 1:${targetRR} tanpa mencekik SL — pertimbangkan WAIT atau TP lebih jauh (${buyTpExtended}).`,
    },
    sellModel: {
      protectedHigh: Number(protectedHigh.toFixed(4)),
      structuralSl: structuralSellSl,
      nearestLiquidityTp: Number(sellTpPool.toFixed(4)),
      extendedLiquidityTp: Number(sellTpExtended.toFixed(4)),
      marketRRToNearestTp: marketSellRR,
      idealSellLimitForTargetRR: sellLimitValid ? Number(rawSellLimit.toFixed(4)) : null,
      note: marketSellRR >= targetRR
        ? 'Market SELL bisa capai target RR tanpa mencekik SL.'
        : sellLimitValid
          ? `Di Market RR cuma 1:${marketSellRR}. Untuk capai 1:${targetRR} TANPA mencekik SL, tunggu pullback SELL_LIMIT di ~${rawSellLimit.toFixed(2)} (SL tetap di atas LH ${structuralSellSl}, TP likuiditas ${sellTpPool}).`
          : `Ruang likuiditas SELL tidak cukup untuk 1:${targetRR} tanpa mencekik SL — pertimbangkan WAIT atau TP lebih jauh (${sellTpExtended}).`,
    },
  };
}

function applySlChokeGuard(opts: {
  side: 'LONG' | 'SHORT';
  entryPrice: number;
  slPrice: number;
  tpPrice: number;
  minSafeSlDistance: number;
}): { slPrice: number; tpPrice: number; actualRR: number; widened: boolean; note: string | null } {
  const { side, entryPrice, minSafeSlDistance } = opts;
  let { slPrice, tpPrice } = opts;
  const isLong = side === 'LONG';
  const rawRisk = isLong ? entryPrice - slPrice : slPrice - entryPrice;
  const rawReward = isLong ? tpPrice - entryPrice : entryPrice - tpPrice;
  let widened = false;
  let note: string | null = null;

  if (rawRisk > 0 && rawRisk < minSafeSlDistance) {
    const oldSl = slPrice;
    slPrice = Number((isLong ? entryPrice - minSafeSlDistance : entryPrice + minSafeSlDistance).toFixed(4));
    widened = true;
    const newRisk = Math.abs(entryPrice - slPrice);
    const actualRR = rawReward > 0 ? Number((rawReward / newRisk).toFixed(2)) : 0;
    note = `[SL Guard] SL diperlebar dari ${oldSl} ke ${slPrice} (min ~0.9×ATR agar tidak kena noise wick); RR aktual 1:${actualRR}.`;
    return { slPrice, tpPrice, actualRR, widened, note };
  }
  const actualRR = rawRisk > 0 && rawReward > 0 ? Number((rawReward / rawRisk).toFixed(2)) : 0;
  return { slPrice, tpPrice, actualRR, widened, note };
}

// Helper: deterministic Pola N Baku + Expired Rule lens so AI respects the strict blueprint rules while supplying broader market behavior context
function computePolaNGuidance(
  candles: Array<{ timeMs?: number; h: number; l: number; c: number }>,
  livePrice: number,
  symbol: string,
  timeframe: string,
  refTimeMs?: number,
) {
  const n = candles.length;
  if (n < 6 || !(livePrice > 0)) return null;
  const r = 1;
  const endLimit = n - 1 - r;
  const highs: Array<{ idx: number; timeMs: number; price: number }> = [];
  const lows: Array<{ idx: number; timeMs: number; price: number }> = [];
  for (let i = r; i < endLimit; i++) {
    const cur = candles[i];
    let isH = true;
    let isL = true;
    for (let k = i - r; k <= i + r; k++) {
      if (k === i) continue;
      if (candles[k].h >= cur.h) isH = false;
      if (candles[k].l <= cur.l) isL = false;
    }
    const tMs = cur.timeMs ?? Date.now() - (n - 1 - i) * 60_000;
    if (isH) highs.push({ idx: i, timeMs: tMs, price: cur.h });
    if (isL) lows.push({ idx: i, timeMs: tMs, price: cur.l });
  }
  if (!highs.length || !lows.length) return null;

  let hb = highs[highs.length - 1];
  let lc = lows[lows.length - 1];
  if (hb.price <= lc.price) {
    const altLow = [...lows].reverse().find((l) => l.price < hb.price);
    const altHigh = [...highs].reverse().find((h) => h.price > lc.price);
    if (altLow && altHigh) {
      if (Math.min(hb.idx, altLow.idx) >= Math.min(altHigh.idx, lc.idx)) lc = altLow;
      else hb = altHigh;
    } else if (altLow) lc = altLow;
    else if (altHigh) hb = altHigh;
    else return null;
  }

  const span = hb.price - lc.price;
  if (!(span > 0)) return null;
  const s = String(symbol || '').toUpperCase();
  const tf = String(timeframe || 'M30').toUpperCase();
  const buffer = s.includes('XAU') || s.includes('GOLD')
    ? (tf === 'H4' ? 1.0 : 0.5)
    : (s.includes('USTEC') || s.includes('NAS') || s.includes('NDX'))
      ? (tf === 'M1' ? 1.5 : 2.0)
      : s.includes('JPY')
        ? 0.01
        : (s.includes('EURUSD') || s.includes('GBPUSD'))
          ? 0.0001
          : Number((livePrice * 0.00025).toFixed(4));
  const rrRatio = (s.includes('USTEC') || s.includes('NAS')) && tf === 'M1' ? 1.0 : 1.5;

  const posRatio = (livePrice - lc.price) / span;
  const alreadyBroken = posRatio < 0 || posRatio > 1;
  const brokenDirection = posRatio < 0 ? 'BELOW_LC' : posRatio > 1 ? 'ABOVE_HB' : null;
  const mode = posRatio > 0.65 ? 'SINGLE_BUY_STOP' : posRatio < 0.35 ? 'SINGLE_SELL_STOP' : 'STRADDLE_OCO';
  const createdMs = Math.max(hb.timeMs, lc.timeMs);
  const narrowerH = highs.find((h) => h.timeMs > createdMs && h.price < hb.price && h.price > lc.price);
  const narrowerL = lows.find((l) => l.timeMs > createdMs && l.price > lc.price && l.price < hb.price);
  const tNow = refTimeMs ?? candles[n - 1].timeMs ?? Date.now();
  const utcH = new Date(tNow).getUTCHours();
  const isRolloverWib = utcH === 21 || utcH === 22;

  const buyRisk = hb.price - (lc.price - buffer);
  const sellRisk = (hb.price + buffer) - lc.price;

  return {
    hb: Number(hb.price.toFixed(4)),
    hbTimeMs: hb.timeMs,
    lc: Number(lc.price.toFixed(4)),
    lcTimeMs: lc.timeMs,
    span: Number(span.toFixed(4)),
    posRatioPct: Number((posRatio * 100).toFixed(1)),
    alreadyBroken,
    brokenDirection,
    statusNote: alreadyBroken
      ? (brokenDirection === 'BELOW_LC'
        ? `Kotak SUDAH TEMBUS ke bawah l_c (${lc.price.toFixed(4)}). Jangan pasang SELL_STOP di atas harga running — evaluasi retest atau tunggu kotak baru.`
        : `Kotak SUDAH TEMBUS ke atas h_b (${hb.price.toFixed(4)}). Jangan pasang BUY_STOP di bawah harga running — evaluasi retest atau tunggu kotak baru.`)
      : 'Harga masih di dalam kotak — Pending Stop sesuai mode valid.',
    mode,
    rrRatio,
    buffer,
    maxPendingBars: 14,
    isRolloverWib,
    narrowerSwingDetected: Boolean(narrowerH || narrowerL),
    narrowerReason: narrowerH ? `LH baru lebih sempit di ${narrowerH.price.toFixed(4)}` : narrowerL ? `HL baru lebih sempit di ${narrowerL.price.toFixed(4)}` : null,
    buyStop: {
      orderType: 'BUY_STOP',
      entryPrice: Number(hb.price.toFixed(4)),
      slPrice: Number((lc.price - buffer).toFixed(4)),
      tpPrice: Number((hb.price + rrRatio * buyRisk).toFixed(4)),
    },
    sellStop: {
      orderType: 'SELL_STOP',
      entryPrice: Number(lc.price.toFixed(4)),
      slPrice: Number((hb.price + buffer).toFixed(4)),
      tpPrice: Number((lc.price - rrRatio * sellRisk).toFixed(4)),
    },
    breakEvenWinRatePct: Number((100 / (1 + rrRatio)).toFixed(2)),
    recommendedSpanNote: s.includes('USTEC') || s.includes('NAS')
      ? 'PDF NAS100: M30 40-150pt (PF 3.00), M15 25-80pt (PF 2.84), M1 8-35pt RR 1:1'
      : s.includes('XAU')
        ? 'PDF XAUUSD: M30 sweet spot (WR 61.14%, PF 2.37, buffer $0.50)'
        : 'PDF: Utamakan M15/M30/H1, hindari rollover 04:00-06:00 WIB & batalkan jika terbentuk swing sempit di dalam kotak.',
  };
}

// POST /api/ai/command-chart — Real LLM chart-agent executing custom natural-language commands (drawings + plans + optional order execution)
router.post('/command-chart', async (req: Request, res: Response) => {
  try {
    const {
      command = '',
      symbol = 'BTCUSDc',
      timeframe = 'M1',
      currentPrice = 0,
      recentCandles = [],
      drawingsCount = 0,
      openPositions = [],
      minRR = 2.0,
      riskPercent = 1.0,
      allowAutoExecute = false,
      language = 'id',
    } = req.body || {};

    const cleanCmd = String(command || '').trim();
    if (!cleanCmd) {
      return res.status(400).json({ ok: false, error: 'Perintah tidak boleh kosong.' });
    }
    if (!Array.isArray(recentCandles) || recentCandles.length < 3) {
      return res.status(400).json({ ok: false, error: 'Data candle belum cukup (minimal 3 bar).' });
    }

    const toMs = (t: any): number => {
      if (typeof t === 'number') return t > 1e11 ? Math.round(t) : Math.round(t * 1000);
      const ms = new Date(t).getTime();
      return Number.isFinite(ms) ? ms : Date.now();
    };

    const compactCandles = recentCandles.slice(-300).map((c: any) => ({
      timeMs: toMs(c.time),
      o: Number(c.open ?? c.o ?? 0),
      h: Number(c.high ?? c.h ?? 0),
      l: Number(c.low ?? c.l ?? 0),
      c: Number(c.close ?? c.c ?? 0),
    })).filter((c) => Number.isFinite(c.o) && c.o > 0 && Number.isFinite(c.h) && Number.isFinite(c.l));

    const lastC = compactCandles[compactCandles.length - 1];
    const prevC = compactCandles[Math.max(0, compactCandles.length - 2)];
    const lastMs = lastC.timeMs;
    const stepMs = Math.max(60_000, lastMs - prevC.timeMs || 60_000);
    const futureMs = lastMs + stepMs * 16;
    const livePrice = Number(currentPrice) > 0 ? Number(currentPrice) : lastC.c;

    // ── Wide-Window Market Structure Engine (across ALL up to 300 candles!) ──
    const n = compactCandles.length;
    const windowHigh = Math.max(...compactCandles.map((c) => c.h));
    const windowLow = Math.min(...compactCandles.map((c) => c.l));
    const eq50 = (windowHigh + windowLow) / 2;
    const sma = (arr: number[], period: number) => {
      const slice = arr.slice(-period);
      return slice.length > 0 ? slice.reduce((a, b) => a + b, 0) / slice.length : livePrice;
    };
    const allCloses = compactCandles.map((c) => c.c);
    const sma20 = sma(allCloses, 20);
    const sma50 = sma(allCloses, 50);
    const sma100 = sma(allCloses, Math.min(100, n));
    const wideMetrics = computeSmcTechnicalMetrics(compactCandles.slice(-60), livePrice);
    const macroTrend = sma20 > sma50 && sma50 >= sma100 * 0.999 ? 'BULLISH' : sma20 < sma50 && sma50 <= sma100 * 1.001 ? 'BEARISH' : (sma20 > sma50 ? 'BULLISH_WEAK' : sma20 < sma50 ? 'BEARISH_WEAK' : 'RANGE');

    // Fractal swing detection (radius adapts to candle count so structure covers the FULL chart cleanly)
    const pivotR = n >= 120 ? 4 : n >= 50 ? 3 : 2;
    const rawSwings: Array<{ idx: number; timeMs: number; price: number; kind: 'H' | 'L' }> = [];
    for (let i = pivotR; i < n - pivotR; i++) {
      let isH = true;
      let isL = true;
      const cur = compactCandles[i];
      for (let k = i - pivotR; k <= i + pivotR; k++) {
        if (k === i) continue;
        if (compactCandles[k].h > cur.h) isH = false;
        if (compactCandles[k].l < cur.l) isL = false;
      }
      if (isH && !isL) rawSwings.push({ idx: i, timeMs: cur.timeMs, price: cur.h, kind: 'H' });
      else if (isL && !isH) rawSwings.push({ idx: i, timeMs: cur.timeMs, price: cur.l, kind: 'L' });
    }

    // Filter to clean alternating H -> L -> H -> L zig-zag swings (keep more extreme when same kind repeats)
    const alternating: typeof rawSwings = [];
    for (const sw of rawSwings) {
      const prev = alternating[alternating.length - 1];
      if (!prev) {
        alternating.push(sw);
      } else if (prev.kind === sw.kind) {
        if ((sw.kind === 'H' && sw.price >= prev.price) || (sw.kind === 'L' && sw.price <= prev.price)) {
          alternating[alternating.length - 1] = sw;
        }
      } else {
        alternating.push(sw);
      }
    }

    // Classify HH / LH / HL / LL across up to 16 major alternating swings
    let prevHighPx: number | null = null;
    let prevLowPx: number | null = null;
    const structureSwings = alternating.slice(-16).map((sw) => {
      let tag: string;
      if (sw.kind === 'H') {
        tag = prevHighPx === null ? 'H' : sw.price >= prevHighPx ? 'HH' : 'LH';
        prevHighPx = sw.price;
      } else {
        tag = prevLowPx === null ? 'L' : sw.price >= prevLowPx ? 'HL' : 'LL';
        prevLowPx = sw.price;
      }
      return { idx: sw.idx, timeMs: sw.timeMs, price: Number(sw.price.toFixed(4)), kind: sw.kind, tag };
    });

    // Detect BOS / CHoCH structure breaks
    const structureBreaks: Array<{ label: 'BOS' | 'CHoCH'; direction: 'BULL' | 'BEAR'; fromTimeMs: number; breakTimeMs: number; price: number }> = [];
    let lastTrendDir: 'BULL' | 'BEAR' | null = null;
    for (let i = 2; i < structureSwings.length; i++) {
      const cur = structureSwings[i];
      const priorSame = [...structureSwings.slice(0, i)].reverse().find((s) => s.kind === cur.kind);
      if (!priorSame) continue;
      if (cur.kind === 'H' && cur.price > priorSame.price) {
        // Find candle that first closed above priorSame.price after priorSame.idx
        for (let b = priorSame.idx + 1; b <= Math.min(n - 1, cur.idx); b++) {
          if (compactCandles[b].c > priorSame.price) {
            const label = lastTrendDir === 'BEAR' ? 'CHoCH' : 'BOS';
            structureBreaks.push({ label, direction: 'BULL', fromTimeMs: priorSame.timeMs, breakTimeMs: compactCandles[b].timeMs, price: priorSame.price });
            lastTrendDir = 'BULL';
            break;
          }
        }
      } else if (cur.kind === 'L' && cur.price < priorSame.price) {
        for (let b = priorSame.idx + 1; b <= Math.min(n - 1, cur.idx); b++) {
          if (compactCandles[b].c < priorSame.price) {
            const label = lastTrendDir === 'BULL' ? 'CHoCH' : 'BOS';
            structureBreaks.push({ label, direction: 'BEAR', fromTimeMs: priorSame.timeMs, breakTimeMs: compactCandles[b].timeMs, price: priorSame.price });
            lastTrendDir = 'BEAR';
            break;
          }
        }
      }
    }

    // Wick-snap helper: guarantees ZERO floating mid-air lines (every endpoint snaps to real bar high/low!)
    const snapToRealWick = (timeMs: number, rawPrice: number, prefer?: 'H' | 'L') => {
      let bestIdx = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < n; i++) {
        const diff = Math.abs(compactCandles[i].timeMs - timeMs);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }
      // Search +-2 bars for closest real wick matching rawPrice (handles slight LLM rounding)
      let snapIdx = bestIdx;
      let snapPx = compactCandles[bestIdx].c;
      let bestPxErr = Infinity;
      const from = Math.max(0, bestIdx - 2);
      const to = Math.min(n - 1, bestIdx + 2);
      for (let i = from; i <= to; i++) {
        const c = compactCandles[i];
        const candidates = prefer === 'H' ? [c.h] : prefer === 'L' ? [c.l] : [c.h, c.l];
        for (const px of candidates) {
          const err = Math.abs(px - rawPrice);
          if (err < bestPxErr) {
            bestPxErr = err;
            snapIdx = i;
            snapPx = px;
          }
        }
      }
      return { timeMs: compactCandles[snapIdx].timeMs, price: snapPx };
    };

    const atr14Val = wideMetrics?.atr14 ?? Math.max(livePrice * 0.0005, (windowHigh - windowLow) / Math.max(6, n * 0.5));
    const structuralGuidance = computeStructuralGuidance(
      compactCandles,
      structureSwings.map((s) => ({ kind: s.kind, price: s.price, tag: s.tag })),
      livePrice,
      atr14Val,
      Number(minRR) > 0 ? Number(minRR) : 2.0,
    );
    const isPolaNCmd = /pola\s*n\b/i.test(cleanCmd);
    const polaNGuidance = computePolaNGuidance(compactCandles, livePrice, symbol, timeframe, lastMs);

    const sysPrompt = `You are MurplyFX Native Chart Agent — an institutional SMC & Market Structure AI directly controlling a live TradingView-style chart.
You receive FULL WIDE-WINDOW MARKET DATA covering ${n} candles (macro stats, pre-computed exact alternating fractal swings HH/HL/LH/LL in "structureSwings", detected BOS/CHoCH breaks in "structureBreaks", pre-computed institutional SL/TP/Limit math in "structuralGuidance", plus the last 60 raw candles).

STRICT RULES:
1. Obey the user's EXACT command intelligently. NEVER ignore what they asked or draw unrelated objects.
2. If the user asks to CLEAR/DELETE drawings: set "clearDrawings": true and "drawings": [].
3. If the user asks a QUESTION / ANALYSIS ONLY (without asking to draw or trade): answer accurately in "reply" with "drawings": [] and "execute": null.
4. When asked to draw **MARKET STRUCTURE** (or full analysis): use the FULL "structureSwings" array (ALL major alternating swings across the wide window, NOT just the last 2 tiny candles!) AND "structureBreaks" (BOS / CHoCH):
   - Connect consecutive swings in "structureSwings" with "trendline" segments, setting "label" to "HH", "LH", "HL", or "LL" and color "#059669" (bullish leg) or "#DC2626" (bearish leg).
   - Draw "structureBreaks" as horizontal trendlines from fromTimeMs to breakTimeMs at price, with "label": "BOS" or "CHoCH" and color "#2563EB" (BOS) / "#7C3AED" (CHoCH).
   - Copy exact "timeMs" and exact "price" from "structureSwings" / "structureBreaks" — NEVER invent or round timestamps/prices!
5. When asked to draw **TRENDLINE**: anchor BOTH startTime/startPrice and endTime/endPrice directly on two real matching swings from "structureSwings" (HH->LH for bearish or HL->HL for bullish).
6. When asked to draw **S/R**, **Demand/Supply**, **Fibonacci**, **Text/Catatan**, or **Setup Long/Short**: include crisp short "label" values (e.g. "SUP", "RES", "DEMAND", "SUPPLY", "FIB", "LONG", "SHORT"). When asked to write text / notes / annotations on the chart (e.g. "tulis teks...", "kasih catatan...", "beri keterangan di swing"), emit type "text" with "time" (exact unix ms), "price" (real candle price), "text" (the annotation string), optional "fontSize" (10-20), "showBackground" (true/false), and "color".
7. **CRITICAL INSTITUTIONAL SL / TP / RR POV (NEVER CHOKE SL!):**
   - NEVER shrink/choke Stop Loss into candle noise just to artificially hit a higher target RR (e.g. 1:3 or 1:4)!
   - Anchor SL strictly at **structural invalidation** from "structuralGuidance" (BUY: below protected HL/LL minus ATR buffer; SELL: above protected LH/HH plus ATR buffer). Risk distance MUST be >= structuralGuidance.minSafeSlDistance.
   - Anchor TP at **real opposing liquidity** (nearest/extended HH, LH, LL, HL, or range extreme), NOT arbitrary distance.
   - How to achieve a higher RR (e.g. 1:${minRR}) legitimately:
     a) First check if Market entry already offers >= 1:${minRR} to opposing liquidity.
     b) If NOT, **DO NOT use MARKET and DO NOT choke SL!** Recommend a deeper pullback **BUY_LIMIT / SELL_LIMIT** near "structuralGuidance.buyModel.idealBuyLimitForTargetRR" / "sellModel.idealSellLimitForTargetRR" (closer to the protected swing / Demand / Supply zone) so SL stays safely protected behind structure while RR naturally achieves 1:${minRR}.
     c) If even a pullback limit lacks clean room/liquidity, output action "WAIT" and honestly explain why the requested RR isn't structurally justified yet.
8. When asked about **POLA N / POLA N BAKU**:
   - STRICTLY use the pre-computed exact bounding box in "polaNGuidance" (hb, hbTimeMs, lc, lcTimeMs, mode, buyStop, sellStop, rrRatio, isRolloverWib, narrowerSwingDetected). NEVER alter the baku entry/SL/TP math!
   - Draw the box: "rect" from Math.min(hbTimeMs, lcTimeMs) to ${futureMs} with startPrice=hb, endPrice=lc, color="#F59E0B", label="POLA N"; two horizontal trendlines for "h_b" (#059669) and "l_c" (#DC2626); plus "long_position" ("B-STOP") and/or "short_position" ("S-STOP") matching polaNGuidance.mode.
   - In "reply", keep the baku levels accurate AND add **broader market behavior context** from wideStats/structureSwings/structureBreaks (macro trend alignment, Premium/Discount zone, HTF liquidity/resistance right above/below breakout, whipsaw/Expired Rule risk, and rollover 04-06 WIB warning).
9. For "long_position" / "short_position": include startTime, startPrice (entry), endTime (${futureMs}), endPrice (tp), slPrice, tpPrice.
10. For "execute": ONLY populate "execute" if allowAutoExecute is true AND the user explicitly asked to open/entry/pasang an order! Otherwise set "execute": null.
11. Output language for "reply", "setupName", "reasoning": ${language === 'en' ? 'English' : 'Bahasa Indonesia santai tapi tajam & akurat'}.

STRICT JSON SCHEMA (output ONLY raw JSON, zero markdown fences):
{
  "reply": "Jawaban atau ringkasan tindakan sesuai perintah user",
  "clearDrawings": false,
  "drawings": [
    {
      "type": "hline" | "trendline" | "rect" | "text" | "fibonacci" | "long_position" | "short_position",
      "label": "HH",
      "text": "",
      "fontSize": 12,
      "showBackground": true,
      "price": 0,
      "time": 0,
      "startTime": 0,
      "startPrice": 0,
      "endTime": 0,
      "endPrice": 0,
      "slPrice": 0,
      "tpPrice": 0,
      "color": "#059669"
    }
  ],
  "signal": null | {
    "action": "BUY" | "SELL" | "WAIT",
    "orderType": "MARKET" | "BUY_LIMIT" | "SELL_LIMIT" | "BUY_STOP" | "SELL_STOP",
    "confidence": 75,
    "setupName": "...",
    "reasoning": "...",
    "entryPrice": 0,
    "slPrice": 0,
    "tpPrice": 0,
    "plannedRR": 2.0
  },
  "execute": null | {
    "kind": "MARKET" | "PENDING",
    "side": "LONG" | "SHORT",
    "orderType": "MARKET" | "BUY_LIMIT" | "SELL_LIMIT" | "BUY_STOP" | "SELL_STOP",
    "entryPrice": 0,
    "slPrice": 0,
    "tpPrice": 0
  }
}`;

    const payload = {
      command: cleanCmd,
      symbol,
      timeframe,
      totalCandlesAnalyzed: n,
      currentPrice: livePrice,
      lastCandleTimeMs: lastMs,
      suggestedFutureTimeMs: futureMs,
      wideStats: {
        windowStartMs: compactCandles[0].timeMs,
        windowEndMs: lastMs,
        windowHigh: Number(windowHigh.toFixed(4)),
        windowLow: Number(windowLow.toFixed(4)),
        equilibrium50: Number(eq50.toFixed(4)),
        priceZone: livePrice <= eq50 ? 'DISCOUNT' : 'PREMIUM',
        sma20: Number(sma20.toFixed(4)),
        sma50: Number(sma50.toFixed(4)),
        sma100: Number(sma100.toFixed(4)),
        macroTrend,
        atr14: wideMetrics?.atr14 ?? null,
      },
      structureSwings,
      structureBreaks: structureBreaks.slice(-8),
      structuralGuidance,
      polaNGuidance,
      drawingsCurrentlyOnChart: Number(drawingsCount || 0),
      openPositionsCount: Array.isArray(openPositions) ? openPositions.length : 0,
      minRR,
      riskPercent,
      allowAutoExecute: Boolean(allowAutoExecute),
      recentCandles: compactCandles.slice(-60),
    };

    const config = await getAiConfig();
    const rawReply = await queryLLM(
      [{ role: 'user', content: `Execute this user chart command strictly using the FULL ${n}-candle wide market structure:\n${JSON.stringify(payload)}` }],
      config,
      sysPrompt,
    );

    const parsed = extractStructuredJson(rawReply, 'AUDIT');
    // Normalize, validate & wick-snap drawing items safely so ZERO lines float in mid-air
    const normalizeType = (t: string) => {
      const s = String(t || '').toLowerCase().trim();
      if (s === 'fib' || s === 'fibonacci') return 'fibonacci';
      if (s === 'text' || s === 'note' || s === 'teks' || s === 'catatan' || s === 'annotation' || s === 'label') return 'text';
      if (s === 'rect' || s === 'rectangle' || s === 'zone' || s === 'box' || s === 'ob' || s === 'fvg') return 'rect';
      if (s === 'long' || s === 'buy' || s === 'long_position') return 'long_position';
      if (s === 'short' || s === 'sell' || s === 'short_position') return 'short_position';
      if (s === 'trend' || s === 'line' || s === 'trendline') return 'trendline';
      if (s === 'hline' || s === 'horizontal' || s === 'sr') return 'hline';
      return '';
    };

    const rawDrawings = Array.isArray(parsed?.drawings) ? parsed.drawings : [];
    const safeDrawings: any[] = [];
    let guardNote: string | null = null;
    const stamp = Date.now();
    for (let i = 0; i < Math.min(28, rawDrawings.length); i++) {
      const d = rawDrawings[i];
      if (!d || typeof d !== 'object') continue;
      const type = normalizeType(d.type);
      if (!type) continue;
      const label = typeof d.label === 'string' && d.label.trim() ? d.label.trim().slice(0, 18) : undefined;
      const color = typeof d.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(d.color)
        ? d.color
        : (type === 'short_position' ? '#DC2626' : '#059669');
      if (type === 'hline') {
        const price = Number(d.price ?? d.startPrice);
        if (!Number.isFinite(price) || price <= 0) continue;
        safeDrawings.push({ id: `ai_llm_${stamp}_${i}`, type, price, color, label });
      } else if (type === 'text') {
        const price = Number(d.price ?? d.startPrice ?? livePrice);
        const time = Number.isFinite(Number(d.time ?? d.startTime)) && Number(d.time ?? d.startTime) > 1e11 ? Number(d.time ?? d.startTime) : lastMs;
        const text = String(d.text ?? d.label ?? '').trim().slice(0, 200);
        if (!text || !Number.isFinite(price) || price <= 0) continue;
        const fontSize = Math.max(9, Math.min(28, Number(d.fontSize) || 12));
        const showBackground = typeof d.showBackground === 'boolean' ? d.showBackground : true;
        safeDrawings.push({ id: `ai_llm_${stamp}_${i}`, type: 'text', time, startTime: time, price, startPrice: price, text, label: text.slice(0, 24), color: typeof d.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(d.color) ? d.color : '#121212', fontSize, showBackground });
      } else if (type === 'long_position' || type === 'short_position') {
        const startPrice = Number(d.startPrice ?? d.entryPrice ?? d.price ?? livePrice);
        let slPrice = Number(d.slPrice);
        let tpPrice = Number(d.tpPrice ?? d.endPrice);
        if (!Number.isFinite(startPrice) || startPrice <= 0) continue;
        if (!isPolaNCmd && Number.isFinite(slPrice) && slPrice > 0 && Number.isFinite(tpPrice) && tpPrice > 0) {
          const g = applySlChokeGuard({
            side: type === 'long_position' ? 'LONG' : 'SHORT',
            entryPrice: startPrice,
            slPrice,
            tpPrice,
            minSafeSlDistance: structuralGuidance.minSafeSlDistance,
          });
          slPrice = g.slPrice;
          tpPrice = g.tpPrice;
          if (g.widened && !guardNote) guardNote = g.note;
        }
        safeDrawings.push({
          id: `ai_llm_${stamp}_${i}`,
          type,
          startTime: Number.isFinite(Number(d.startTime)) && Number(d.startTime) > 1e11 ? Number(d.startTime) : lastMs,
          endTime: Number.isFinite(Number(d.endTime)) && Number(d.endTime) > 1e11 ? Number(d.endTime) : futureMs,
          startPrice,
          endPrice: Number.isFinite(tpPrice) && tpPrice > 0 ? tpPrice : startPrice,
          slPrice: Number.isFinite(slPrice) && slPrice > 0 ? slPrice : undefined,
          tpPrice: Number.isFinite(tpPrice) && tpPrice > 0 ? tpPrice : undefined,
          color,
          label,
          lockRR: Boolean(Number.isFinite(slPrice) && Number.isFinite(tpPrice)),
        });
      } else {
        const rawStartPrice = Number(d.startPrice ?? d.price);
        const rawEndPrice = Number(d.endPrice ?? d.startPrice ?? d.price);
        const rawStartTime = Number(d.startTime);
        const rawEndTime = Number(d.endTime);
        if (!Number.isFinite(rawStartPrice) || rawStartPrice <= 0 || !Number.isFinite(rawEndPrice) || rawEndPrice <= 0) continue;

        let startTime = Number.isFinite(rawStartTime) && rawStartTime > 1e11 ? rawStartTime : compactCandles[Math.max(0, compactCandles.length - 15)].timeMs;
        let endTime = Number.isFinite(rawEndTime) && rawEndTime > 1e11 ? rawEndTime : (type === 'rect' ? futureMs : lastMs);
        let startPrice = rawStartPrice;
        let endPrice = rawEndPrice;

        // Snap trendline & fibonacci endpoints directly onto exact real candle wicks (skip horizontal BOS/CHoCH/h_b/l_c reference lines & future rect right edges)
        const isBreakLine = Boolean(label && /^(BOS|CHoCH|h_b|l_c|hb|lc)$/i.test(label));
        if (type === 'trendline' && !isBreakLine) {
          const isHighEnd = Boolean(label && /^(HH|LH|H)$/i.test(label));
          const isLowEnd = Boolean(label && /^(HL|LL|L)$/i.test(label));
          const s1 = snapToRealWick(startTime, startPrice);
          const s2 = snapToRealWick(endTime, endPrice, isHighEnd ? 'H' : isLowEnd ? 'L' : undefined);
          startTime = s1.timeMs;
          startPrice = s1.price;
          endTime = s2.timeMs;
          endPrice = s2.price;
        } else if (type === 'fibonacci') {
          const s1 = snapToRealWick(startTime, startPrice);
          const s2 = snapToRealWick(endTime, endPrice);
          startTime = s1.timeMs;
          startPrice = s1.price;
          endTime = s2.timeMs;
          endPrice = s2.price;
        }

        safeDrawings.push({
          id: `ai_llm_${stamp}_${i}`,
          type,
          startTime,
          endTime,
          startPrice,
          endPrice,
          color,
          label,
        });
      }
    }

    const rawSig = parsed?.signal && typeof parsed.signal === 'object' ? parsed.signal : null;
    let safeSignal = rawSig && ['BUY', 'SELL', 'WAIT'].includes(String(rawSig.action).toUpperCase())
      ? {
          action: String(rawSig.action).toUpperCase() as 'BUY' | 'SELL' | 'WAIT',
          orderType: rawSig.orderType || 'MARKET',
          confidence: Number.isFinite(Number(rawSig.confidence)) ? Number(rawSig.confidence) : 70,
          setupName: String(rawSig.setupName || 'AI Chart Command'),
          reasoning: String(rawSig.reasoning || parsed.reply || ''),
          entryPrice: Number.isFinite(Number(rawSig.entryPrice)) && Number(rawSig.entryPrice) > 0 ? Number(rawSig.entryPrice) : null,
          slPrice: Number.isFinite(Number(rawSig.slPrice)) && Number(rawSig.slPrice) > 0 ? Number(rawSig.slPrice) : null,
          tpPrice: Number.isFinite(Number(rawSig.tpPrice)) && Number(rawSig.tpPrice) > 0 ? Number(rawSig.tpPrice) : null,
          plannedRR: Number.isFinite(Number(rawSig.plannedRR)) && Number(rawSig.plannedRR) > 0 ? Number(rawSig.plannedRR) : null,
          riskPercent,
          slDistancePips: null,
        }
      : null;

    if (!isPolaNCmd && safeSignal && safeSignal.action !== 'WAIT' && safeSignal.entryPrice && safeSignal.slPrice && safeSignal.tpPrice) {
      const g = applySlChokeGuard({
        side: safeSignal.action === 'BUY' ? 'LONG' : 'SHORT',
        entryPrice: safeSignal.entryPrice,
        slPrice: safeSignal.slPrice,
        tpPrice: safeSignal.tpPrice,
        minSafeSlDistance: structuralGuidance.minSafeSlDistance,
      });
      if (g.widened) {
        safeSignal = {
          ...safeSignal,
          slPrice: g.slPrice,
          tpPrice: g.tpPrice,
          plannedRR: g.actualRR,
          reasoning: `${safeSignal.reasoning} ${g.note}`,
        };
        guardNote = g.note;
      } else if (g.actualRR > 0) {
        safeSignal = {
          ...safeSignal,
          plannedRR: g.actualRR,
        };
      }
    }

    const rawExec = allowAutoExecute && parsed?.execute && typeof parsed.execute === 'object' ? parsed.execute : null;
    let safeExecute =
      rawExec && ['LONG', 'SHORT'].includes(String(rawExec.side).toUpperCase())
        ? {
            kind: String(rawExec.orderType || 'MARKET').toUpperCase() === 'MARKET' ? 'MARKET' : 'PENDING',
            side: String(rawExec.side).toUpperCase() as 'LONG' | 'SHORT',
            orderType: String(rawExec.orderType || 'MARKET').toUpperCase(),
            entryPrice: Number.isFinite(Number(rawExec.entryPrice)) && Number(rawExec.entryPrice) > 0 ? Number(rawExec.entryPrice) : livePrice,
            slPrice: Number.isFinite(Number(rawExec.slPrice)) && Number(rawExec.slPrice) > 0 ? Number(rawExec.slPrice) : 0,
            tpPrice: Number.isFinite(Number(rawExec.tpPrice)) && Number(rawExec.tpPrice) > 0 ? Number(rawExec.tpPrice) : 0,
          }
        : null;
    if (safeExecute && safeExecute.slPrice > 0 && safeExecute.tpPrice > 0) {
      const eg = applySlChokeGuard({
        side: safeExecute.side,
        entryPrice: safeExecute.entryPrice,
        slPrice: safeExecute.slPrice,
        tpPrice: safeExecute.tpPrice,
        minSafeSlDistance: structuralGuidance.minSafeSlDistance,
      });
      if (eg.widened) {
        safeExecute = { ...safeExecute, slPrice: eg.slPrice, tpPrice: eg.tpPrice };
        if (!guardNote) guardNote = eg.note;
      }
    }

    const rawReplyText =
      typeof parsed?.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim()
        : (typeof parsed?.summaryVerdict === 'string' && parsed.summaryVerdict !== 'Analisis tergenerasi tetapi memerlukan penataan format.'
            ? rawReply.slice(0, 400)
            : rawReply.slice(0, 400));
    const reply = guardNote && !rawReplyText.includes('[SL Guard]') ? `${rawReplyText} ${guardNote}` : rawReplyText;

    return res.json({
      ok: true,
      reply,
      clearDrawings: Boolean(parsed?.clearDrawings),
      drawings: safeDrawings,
      signal: safeSignal,
      execute: safeExecute,
      meta: {
        provider: config.provider,
        modelUsed: config.model,
        symbol,
        timeframe,
      },
    });
  } catch (error: any) {
    console.error('AI Command Chart Error:', error);
    return res.status(500).json({ ok: false, error: error.message || 'Gagal menjalankan perintah AI.' });
  }
});

// POST /api/ai/analyze-chart (Backtest Realtime Copilot)
router.post('/analyze-chart', async (req: Request, res: Response) => {
  try {
    const {
      symbol = 'XAUUSD',
      timeframe = 'M1',
      currentPrice,
      recentCandles = [],
      balance = 10000,
      language = 'id',
      minRR = 1.5,
      riskPercent = 1.0,
      strategyBias = 'ALL',
      recentTrades = []
    } = req.body || {};

    if (!currentPrice || recentCandles.length === 0) {
      return res.status(400).json({ ok: false, error: 'Missing currentPrice or recentCandles data' });
    }

    const targetMinRR = typeof minRR === 'number' && minRR > 0 ? minRR : 1.5;
    const targetRiskPercent = typeof riskPercent === 'number' && riskPercent > 0 ? riskPercent : 1.0;
    const targetStrategyBias = ['ALL', 'SMC_FVG', 'TREND_PULLBACK', 'BREAKOUT', 'POLA_N'].includes(strategyBias) ? strategyBias : 'ALL';

    const copilotSystemPrompt = `You are MurplyFX AI — a sharp, responsive Price Action, Trend Pullback, and Smart Money Concepts (SMC) Quant Scalper Copilot.
Your objective: Analyze the provided OHLC candle array (up to 120 bars wide structure context + 60 raw bars), technical metrics (ATR, Swing High/Low, SMA trend, Premium/Discount zone), pre-computed institutional SL/TP/Limit math ("structuralGuidance"), current market price, user trader preferences (preferred min R:R ratio, risk %, strategy bias), and recent session trades history to find actionable, high-probability scalping / daytrading setups.

TRADER PREFERENCES & PARAMETERS:
- Preferred Target R:R: 1:${targetMinRR} (reach via pullback BUY_LIMIT/SELL_LIMIT or opposing liquidity TP — NEVER by shrinking/choking SL! If structure lacks clean room, output WAIT honestly.)
- Risk per Trade: ${targetRiskPercent}%
- Strategy Bias: ${targetStrategyBias}

DYNAMIC & RESPONSIVE SETUP DETECTION:
${
  targetStrategyBias === 'SMC_FVG'
    ? 'Focus strictly on SMC Liquidity Sweeps & FVG/Order Block Retests (BSL/SSL sweep + FVG/OB pullback).'
    : targetStrategyBias === 'TREND_PULLBACK'
    ? 'Focus strictly on Trend Continuation & Pullback setups (strong SMA trend + EMA/price pullback rejection).'
    : targetStrategyBias === 'BREAKOUT'
    ? 'Focus strictly on Breakout & Displacement Momentum (clear structural breakout with strong candle bodies).'
    : targetStrategyBias === 'POLA_N'
    ? 'Focus strictly on **POLA N BAKU + EXPIRED RULE** using the pre-computed "polaNGuidance" object:\n- KEEP THE BAKU RULES EXACTLY (NEVER move SL tighter than opposite fractal ± buffer; entry MUST be BUY_STOP at h_b if >65%, SELL_STOP at l_c if <35%, or BUY_STOP/SELL_STOP Straddle OCO if 35%-65%; default TP = 1.5R [1.0R on NAS100 M1]).\n- If polaNGuidance.isRolloverWib is true OR polaNGuidance.narrowerSwingDetected is true OR polaNGuidance.alreadyBroken is true, recommend "WAIT" and explain clearly why (rollover / narrower swing Expired Rule / price already broke out past h_b or l_c so stop order is no longer valid!).\n- Otherwise pick the higher-probability stop side from polaNGuidance (buyStop or sellStop) matching macro trend/structure, set orderType to "BUY_STOP" or "SELL_STOP" with exact entryPrice/slPrice/tpPrice from polaNGuidance, AND use "reasoning" + "technicalEvaluation" to give **broader market behavior context** (macro SMA trend, Premium/Discount zone, nearby opposing liquidity/resistance, whipsaw/Expired Rule risk in 12-15 bars, and whether M1 noise warrants caution).'
    : 'Look for ANY of these valid price action triggers:\n1. SMC Liquidity Sweep & Retest (BSL/SSL sweep + FVG/OB pullback).\n2. Trend Continuation & Pullback (strong SMA trend + EMA/price pullback rejection).\n3. Breakout & Displacement Momentum (clear structural breakout with strong candle bodies).\n4. Pola N Baku Breakout (exact h_b/l_c box from polaNGuidance when clean).'
}

ADAPTIVE TECHNICAL TRADE EVALUATION & RECENT TRADES CONTEXT:
Incorporate recentTrades into your technical evaluation context:
- Analyze if previous trades were stopped out prematurely (SL hit due to noise/tight SL), counter-trend, or hit TP cleanly.
- Adapt current entry, SL, and TP structure to avoid repeating previous technical mistakes (e.g. widening SL if recent trades suffered wick stop-outs, aligning with macro SMA trend if recent counter-trend trades failed, or adjusting TP placement to satisfy minimum R:R).

SIGNAL RULES & PARAMETERS (INSTITUTIONAL ANTI-SL-CHOKE POV):
- If there is clear directional momentum or a valid pullback/breakout rejection aligned with Strategy Bias:
  - Output "action": "BUY" or "SELL".
  - Set "confidence": 65-95 depending on setup clarity.
  - **CRITICAL — NEVER shrink/choke SL into candle noise just to fake a higher target RR (1:${targetMinRR})!**
  - Anchor "slPrice" strictly behind **structural invalidation** from structuralGuidance (BUY: below protectedLow - ATR buffer; SELL: above protectedHigh + ATR buffer; distance MUST be >= minSafeSlDistance).
  - Anchor "tpPrice" at **real opposing liquidity** (nearest/extended swing high/low).
  - If Market entry cannot reach 1:${targetMinRR} to real liquidity without choking SL:
    - **Switch to a pullback Pending Order ("BUY_LIMIT" / "SELL_LIMIT")** near structuralGuidance's idealBuyLimitForTargetRR / idealSellLimitForTargetRR (closer to the protected swing / Demand / Supply zone) so SL stays safely protected behind structure while RR naturally reaches 1:${targetMinRR}!
    - Or if structure offers no clean room for 1:${targetMinRR}, output "action": "WAIT" honestly and explain why in "reasoning"!
  - Set "riskPercent": ${targetRiskPercent}.
- If price is tightly ranging in a dead zone with zero momentum or direction, output "action": "WAIT" with confidence: 40.

CRITICAL REQUIREMENT: Respond ONLY with a valid, clean JSON object matching this exact schema:
{
  "action": "BUY" | "SELL" | "WAIT",
  "orderType": "MARKET" | "BUY_LIMIT" | "SELL_LIMIT" | "BUY_STOP" | "SELL_STOP",
  "confidence": 75,
  "setupName": "M1 Trend Pullback & Order Block Rejection",
  "reasoning": "Short 1-2 sentence sharp technical reasoning in natural trader slang.",
  "technicalEvaluation": "1-2 sentences explaining technical adjustments made relative to recent trade outcomes, strategy bias, and target RR.",
  "entryPrice": 2725.50,
  "slPrice": 2722.00,
  "tpPrice": 2730.75,
  "plannedRR": 1.75,
  "riskPercent": ${targetRiskPercent},
  "slDistancePips": 3.5
}

Rules:
1. If "action" is "WAIT", set confidence to 40, set orderType, entryPrice, slPrice, tpPrice, plannedRR, slDistancePips to null, and technicalEvaluation to explanation of market state.
2. If "action" is "BUY" or "SELL", NEVER choke SL below structural invalidation / minSafeSlDistance just to force plannedRR >= ${targetMinRR}. Prefer BUY_LIMIT/SELL_LIMIT pullback entry or WAIT instead.
3. Calculate slDistancePips based on symbol (for XAUUSD 1.0 = 10 pips, for Forex 0.0010 = 10 pips).
4. Do not include any text outside the JSON. Format numbers cleanly.`;

    let langInstruction = 'OUTPUT LANGUAGE: Indonesian trader slang (Bahasa Indonesia santai/profesional untuk trader). Use terms like "Liquidity Sweep", "Fair Value Gap", "Order Block", "Breakout", "Retest" naturally.';
    if (language === 'en') {
      langInstruction = 'OUTPUT LANGUAGE: Sharp, professional English quant trader terminology.';
    }

    const sampleCandles = recentCandles.slice(-120);
    const smcMetrics = computeSmcTechnicalMetrics(sampleCandles.slice(-60), currentPrice);
    const scSwings: Array<{ kind: 'H' | 'L'; price: number; tag: string }> = [];
    for (let i = 3; i < sampleCandles.length - 3; i++) {
      const c = sampleCandles[i];
      const h = Number(c.high ?? c.h ?? 0);
      const l = Number(c.low ?? c.l ?? 0);
      let isH = true;
      let isL = true;
      for (let k = i - 3; k <= i + 3; k++) {
        if (k === i) continue;
        if (Number(sampleCandles[k].high ?? sampleCandles[k].h ?? 0) > h) isH = false;
        if (Number(sampleCandles[k].low ?? sampleCandles[k].l ?? 0) < l) isL = false;
      }
      if (isH) scSwings.push({ kind: 'H', price: h, tag: 'H' });
      if (isL) scSwings.push({ kind: 'L', price: l, tag: 'L' });
    }
    const structuralGuidance = computeStructuralGuidance(
      sampleCandles.map((c: any) => ({ h: Number(c.high ?? c.h ?? 0), l: Number(c.low ?? c.l ?? 0), c: Number(c.close ?? c.c ?? 0) })),
      scSwings,
      Number(currentPrice),
      smcMetrics?.atr14 ?? 0,
      targetMinRR,
    );
    const polaNGuidance = computePolaNGuidance(
      sampleCandles.map((c: any) => ({
        timeMs: c.time ? (typeof c.time === 'number' ? (c.time > 1e11 ? c.time : c.time * 1000) : new Date(c.time).getTime()) : undefined,
        h: Number(c.high ?? c.h ?? 0),
        l: Number(c.low ?? c.l ?? 0),
        c: Number(c.close ?? c.c ?? 0),
      })),
      Number(currentPrice),
      symbol,
      timeframe,
    );

    const payloadSample = {
      symbol,
      timeframe,
      currentPrice,
      accountBalance: balance,
      traderPreferences: {
        minRR: targetMinRR,
        riskPercent: targetRiskPercent,
        strategyBias: targetStrategyBias
      },
      recentTrades: Array.isArray(recentTrades) ? recentTrades : [],
      candleCount: sampleCandles.length,
      smcMetrics,
      structuralGuidance,
      polaNGuidance,
      candles: sampleCandles.slice(-60).map((c: any) => ({
        t: c.time ? new Date(c.time).toISOString().slice(11, 19) : '',
        o: c.open,
        h: c.high,
        l: c.low,
        c: c.close,
        v: c.volume
      }))
    };

    const prompt = `Analyze this realtime chart cursor payload and detect if there is a high-probability SMC/Price Action setup:
${langInstruction}

Chart & Indicator Metrics:
${JSON.stringify(payloadSample, null, 2)}`;

    const config = await getAiConfig();
    const rawAnalysis = await queryLLM([{ role: 'user', content: prompt }], config, copilotSystemPrompt);
    const structuredData = extractStructuredJson(rawAnalysis, 'CHART');
    if (
      structuredData &&
      (structuredData.action === 'BUY' || structuredData.action === 'SELL') &&
      Number(structuredData.entryPrice) > 0 &&
      Number(structuredData.slPrice) > 0 &&
      Number(structuredData.tpPrice) > 0
    ) {
      if (targetStrategyBias === 'POLA_N') {
        const rawRisk = Math.abs(Number(structuredData.entryPrice) - Number(structuredData.slPrice));
        const rawReward = Math.abs(Number(structuredData.tpPrice) - Number(structuredData.entryPrice));
        if (rawRisk > 0 && rawReward > 0) structuredData.plannedRR = Number((rawReward / rawRisk).toFixed(2));
        if (rawRisk > 0 && rawRisk < structuralGuidance.minSafeSlDistance) {
          structuredData.technicalEvaluation = `${structuredData.technicalEvaluation || ''} [Konteks Pola N] Span kotak (${rawRisk.toFixed(2)}) lebih sempit dari ~0.9×ATR (${structuralGuidance.minSafeSlDistance}); aturan baku SL tetap dipertahankan, waspadai noise wick terutama di TF rendah.`.trim();
        }
      } else {
        const g = applySlChokeGuard({
          side: structuredData.action === 'BUY' ? 'LONG' : 'SHORT',
          entryPrice: Number(structuredData.entryPrice),
          slPrice: Number(structuredData.slPrice),
          tpPrice: Number(structuredData.tpPrice),
          minSafeSlDistance: structuralGuidance.minSafeSlDistance,
        });
        if (g.widened) {
          structuredData.slPrice = g.slPrice;
          structuredData.tpPrice = g.tpPrice;
          structuredData.plannedRR = g.actualRR;
          structuredData.technicalEvaluation = `${structuredData.technicalEvaluation || ''} ${g.note}`.trim();
        } else if (g.actualRR > 0) {
          structuredData.plannedRR = g.actualRR;
        }
      }
    }

    return res.json({
      ok: true,
      signal: structuredData,
      rawText: rawAnalysis,
      meta: {
        symbol,
        timeframe,
        currentPrice,
        provider: config.provider,
        modelUsed: config.model
      }
    });
  } catch (error: any) {
    console.error('Chart AI Copilot Error:', error);
    return res.status(500).json({ ok: false, error: error.message || 'Failed to analyze chart candles' });
  }
});

// POST /api/ai/analyze-session/:id
router.post('/analyze-session/:id', async (req: Request, res: Response) => {
  try {
    const sessionId = req.params.id;
    const session = await prisma.backtestSession.findUnique({
      where: { id: sessionId },
      include: { trades: true }
    });

    const manualSession = !session
      ? await prisma.manualBacktestSession.findUnique({
          where: { id: sessionId },
          include: { trades: true }
        })
      : null;

    if (!session && !manualSession) {
      return res.status(404).json({ ok: false, error: 'Backtest session not found' });
    }

    const sessionName = session ? session.name : manualSession!.name;
    const sessionSymbol = session ? session.symbol : manualSession!.symbol;
    const sessionTimeframe = session ? session.timeframe : manualSession!.timeframe;
    const initialBalance = session ? session.initialBalance : manualSession!.initialBalance;
    const rawTrades = session
      ? session.trades.map((t) => ({
          tradeNumber: t.tradeNumber,
          side: t.side,
          entryPrice: t.entryPrice,
          exitPrice: t.exitPrice,
          netPnlUsd: t.netPnlUsd || 0,
          result: t.result,
          rMultiple: t.rMultiple,
          durationMinutes: t.durationMinutes,
          setupTag: t.setupTag,
          mistakeTag: t.mistakeTag,
          emotionTag: t.emotionTag,
          status: t.status,
        }))
      : manualSession!.trades.map((t) => ({
          tradeNumber: t.tradeNumber,
          side: t.side,
          entryPrice: t.entryPrice,
          exitPrice: t.exitPrice,
          netPnlUsd: t.pnl || 0,
          result: (t.pnl || 0) > 0 ? 'WIN' : (t.pnl || 0) < 0 ? 'LOSS' : 'BE',
          rMultiple: t.rr ?? null,
          durationMinutes: null as number | null,
          setupTag: t.orderType || 'Manual Replay',
          mistakeTag: null as string | null,
          emotionTag: null as string | null,
          status: t.status,
        }));

    const trades = rawTrades;
    const closedTrades = trades.filter(t => t.status === 'CLOSED');
    const winTrades = closedTrades.filter(t => (t.netPnlUsd || 0) > 0 || t.result === 'WIN');
    const lossTrades = closedTrades.filter(t => (t.netPnlUsd || 0) < 0 || t.result === 'LOSS');

    const totalPnlUsd = closedTrades.reduce((acc, t) => acc + (t.netPnlUsd || 0), 0);
    const winrate = closedTrades.length > 0 ? (winTrades.length / closedTrades.length) * 100 : 0;
    const grossProfit = winTrades.reduce((acc, t) => acc + (t.netPnlUsd || 0), 0);
    const grossLoss = Math.abs(lossTrades.reduce((acc, t) => acc + (t.netPnlUsd || 0), 0));
    const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 999 : 0;

    let peak = initialBalance;
    let balance = initialBalance;
    let maxDdUsd = 0;
    let maxDdPct = 0;

    closedTrades.forEach(t => {
      balance += (t.netPnlUsd || 0);
      if (balance > peak) peak = balance;
      const ddUsd = peak - balance;
      const ddPct = peak > 0 ? (ddUsd / peak) * 100 : 0;
      if (ddUsd > maxDdUsd) maxDdUsd = ddUsd;
      if (ddPct > maxDdPct) maxDdPct = ddPct;
    });

    const mistakeCounts: Record<string, number> = {};
    const setupCounts: Record<string, { total: number; wins: number; pnl: number }> = {};
    const emotionCounts: Record<string, number> = {};

    closedTrades.forEach(t => {
      if (t.mistakeTag) mistakeCounts[t.mistakeTag] = (mistakeCounts[t.mistakeTag] || 0) + 1;
      if (t.emotionTag) emotionCounts[t.emotionTag] = (emotionCounts[t.emotionTag] || 0) + 1;
      
      const setup = t.setupTag || 'Untagged';
      if (!setupCounts[setup]) setupCounts[setup] = { total: 0, wins: 0, pnl: 0 };
      setupCounts[setup].total += 1;
      if ((t.netPnlUsd || 0) > 0) setupCounts[setup].wins += 1;
      setupCounts[setup].pnl += (t.netPnlUsd || 0);
    });

    const summaryPayload = {
      sessionName,
      symbol: sessionSymbol,
      timeframe: sessionTimeframe,
      initialBalance,
      endingBalance: balance,
      netPnlUsd: totalPnlUsd,
      netPnlPct: initialBalance > 0 ? (totalPnlUsd / initialBalance) * 100 : 0,
      totalTrades: trades.length,
      closedTrades: closedTrades.length,
      winratePct: winrate.toFixed(2),
      profitFactor: profitFactor.toFixed(2),
      maxDrawdownUsd: maxDdUsd.toFixed(2),
      maxDrawdownPct: maxDdPct.toFixed(2),
      mistakeDistribution: mistakeCounts,
      setupPerformance: setupCounts,
      emotionDistribution: emotionCounts,
      recentTradesSample: closedTrades.slice(-10).map(t => ({
        tradeNum: t.tradeNumber,
        side: t.side,
        entryPrice: t.entryPrice,
        exitPrice: t.exitPrice,
        pnlUsd: t.netPnlUsd,
        rMultiple: t.rMultiple,
        durationMinutes: t.durationMinutes,
        setup: t.setupTag,
        mistake: t.mistakeTag,
        emotion: t.emotionTag
      }))
    };

    const { language = 'id' } = req.body || {};

    const langInstruction = getAuditLanguageInstruction(language);

    const prompt = `Analyze this trading session metrics payload and provide a comprehensive performance & psychology audit as an elite trading mentor.
${langInstruction}

Session Data Payload:
${JSON.stringify(summaryPayload, null, 2)}`;

    const config = await getAiConfig();
    const rawAnalysis = await queryLLM([{ role: 'user', content: prompt }], config);
    const structuredData = extractStructuredJson(rawAnalysis, 'AUDIT');

    return res.json({
      ok: true,
      data: structuredData,
      rawText: rawAnalysis,
      meta: {
        sessionId: sessionId,
        sessionName,
        totalTrades: closedTrades.length,
        provider: config.provider,
        modelUsed: config.model,
        language
      }
    });

  } catch (error: any) {
    console.error('Session AI Analysis Error:', error);
    return res.status(500).json({ ok: false, error: error.message || 'Failed to generate session AI analysis' });
  }
});

function getAuditLanguageInstruction(language: string): string {
  if (language === 'en') {
    return 'OUTPUT LANGUAGE & TONE REQUIREMENT:\nYou MUST generate all textual fields in punchy, brutally honest, witty English trader slang. Praise clean entries and roast dumb mistakes ruthlessly based on trade evidence.';
  }
  return 'OUTPUT LANGUAGE & TONE REQUIREMENT:\nYou MUST generate all textual fields in expressive, punchy, brutally honest Indonesian trader slang (Bahasa Indonesia santai/gaul/trader forex). Praise clean entries enthusiastically ("Gokil!", "Sniper institusi") and ROAST dumb mistakes brutally ("Lu ngapain anjir baru win langsung maruk balik arah", "Trading kek orang kesurupan"). Use real numbers/trade numbers as evidence.';
}

// POST /api/ai/analyze-trade/:id
router.post('/analyze-trade/:id', async (req: Request, res: Response) => {
  try {
    const tradeId = req.params.id;
    const { language = 'id' } = req.body || {};

    const trade = await prisma.trade.findUnique({
      where: { id: tradeId },
      include: { session: true }
    });

    const manualTrade = !trade
      ? await prisma.manualBacktestTrade.findUnique({
          where: { id: tradeId },
          include: { session: true }
        })
      : null;

    if (!trade && !manualTrade) {
      return res.status(404).json({ ok: false, error: 'Trade record not found' });
    }

    const tradePayload = trade
      ? {
          tradeId: trade.id,
          tradeNumber: trade.tradeNumber,
          symbol: trade.symbol,
          side: trade.side,
          timeframe: trade.timeframe,
          entryPrice: trade.entryPrice,
          exitPrice: trade.exitPrice,
          slPrice: trade.slPrice,
          tpPrice: trade.tpPrice,
          qty: trade.qty,
          pnlUsd: trade.netPnlUsd,
          pnlPct: trade.netPnlPct,
          rMultiple: trade.rMultiple,
          plannedRR: trade.plannedRR,
          maxPotentialRR: trade.maxPotentialRR,
          durationMinutes: trade.durationMinutes,
          setupTag: trade.setupTag,
          mistakeTag: trade.mistakeTag,
          emotionTag: trade.emotionTag,
          notes: trade.notes,
          sessionName: trade.session?.name
        }
      : {
          tradeId: manualTrade!.id,
          tradeNumber: manualTrade!.tradeNumber,
          symbol: manualTrade!.session?.symbol,
          side: manualTrade!.side,
          timeframe: manualTrade!.session?.timeframe,
          entryPrice: manualTrade!.entryPrice,
          exitPrice: manualTrade!.exitPrice,
          slPrice: manualTrade!.slPrice,
          tpPrice: manualTrade!.tpPrice,
          qty: manualTrade!.volume,
          pnlUsd: manualTrade!.pnl,
          rMultiple: manualTrade!.rr,
          orderType: manualTrade!.orderType,
          exitReason: manualTrade!.exitReason,
          sessionName: manualTrade!.session?.name
        };

    const langInstruction = getAuditLanguageInstruction(language);

    const prompt = `Audit this single trade execution context and evaluate if SL/TP positioning, risk management, and entry timing were optimal:
${langInstruction}

Trade Data Payload:
${JSON.stringify(tradePayload, null, 2)}`;

    const config = await getAiConfig();
    const rawAnalysis = await queryLLM([{ role: 'user', content: prompt }], config);
    const structuredData = extractStructuredJson(rawAnalysis, 'AUDIT');

    return res.json({
      ok: true,
      data: structuredData,
      rawText: rawAnalysis,
      meta: {
        tradeId,
        tradeNumber: tradePayload.tradeNumber,
        provider: config.provider,
        modelUsed: config.model,
        language
      }
    });
  } catch (error: any) {
    console.error('Trade AI Analysis Error:', error);
    return res.status(500).json({ ok: false, error: error.message || 'Failed to generate trade AI analysis' });
  }
});

export default router;
