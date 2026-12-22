#!/usr/bin/env node
/**
 * ReplayFX Chart MCP Server (Zero-Dependency Stdio JSON-RPC 2.0)
 * Connects Antigravity / Claude Desktop / Cursor / Codex directly to the active
 * ReplayFX chart (/live-terminal or /backtest) through the authenticated Chart Bridge API.
 *
 * Environment variables:
 *   REPLAYFX_API_URL   (default: http://127.0.0.1:5000)
 *   REPLAYFX_API_TOKEN (default: replayfx_secret_token_123)
 */
import readline from 'node:readline';

const API_URL = (process.env.REPLAYFX_API_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
const API_TOKEN =
  process.env.REPLAYFX_API_TOKEN ||
  process.env.REPLAYFX_SECRET_TOKEN ||
  'replayfx_secret_token_123';

async function apiRequest(method, path, body) {
  const url = `${API_URL}${path}`;
  const res = await fetch(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${API_TOKEN}`,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
  }
  if (!res.ok || json.ok === false) {
    throw new Error(json.error || `HTTP ${res.status}`);
  }
  return json;
}

const TOOLS = [
  {
    name: 'chart_get_state',
    description: 'Read live state from the currently open ReplayFX chart (symbol, timeframe, Bid/Ask, balance, open positions, pending orders, drawings, and recent candles).',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'chart_add_drawing',
    description: 'Draw an object directly on the open ReplayFX chart (trendline, hline, rect/zone, text note, fib retracement, long_position, short_position). Times are unix milliseconds.',
    inputSchema: {
      type: 'object',
      required: ['type'],
      properties: {
        type: { type: 'string', enum: ['trendline', 'hline', 'rect', 'text', 'fib', 'long_position', 'short_position'] },
        startTime: { type: 'number', description: 'Unix ms start timestamp' },
        endTime: { type: 'number', description: 'Unix ms end timestamp' },
        time: { type: 'number', description: 'Unix ms timestamp (used by text / vline)' },
        startPrice: { type: 'number' },
        endPrice: { type: 'number' },
        price: { type: 'number', description: 'Used by hline, text, or entry fallback' },
        slPrice: { type: 'number', description: 'Used by long_position / short_position' },
        tpPrice: { type: 'number', description: 'Used by long_position / short_position' },
        text: { type: 'string', description: 'Annotation text content (used by text tool)' },
        fontSize: { type: 'number', description: 'Font size 9-28 (used by text tool)' },
        showBackground: { type: 'boolean', description: 'Show pill background for text tool' },
        showPrice: { type: 'boolean', description: 'Show price beside Fibonacci ratio labels' },
        showFibBg: { type: 'boolean', description: 'Show Fibonacci band background (default false)' },
        fibLevels: {
          type: 'array',
          description: 'Optional custom Fibonacci levels [{value, visible, color}]',
          items: {
            type: 'object',
            properties: {
              value: { type: 'number' },
              visible: { type: 'boolean' },
              color: { type: 'string' },
            },
          },
        },
        color: { type: 'string' },
        label: { type: 'string' },
      },
    },
  },
  {
    name: 'chart_clear_drawings',
    description: 'Clear all drawings currently on the open ReplayFX chart.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'chart_delete_drawing',
    description: 'Delete a specific drawing by id.',
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string' } },
    },
  },
  {
    name: 'chart_apply_plan',
    description: 'Display a visual Long/Short Entry/SL/TP preview on the open ReplayFX chart without executing yet.',
    inputSchema: {
      type: 'object',
      required: ['side', 'entryPrice'],
      properties: {
        side: { type: 'string', enum: ['LONG', 'SHORT'] },
        orderType: { type: 'string', enum: ['MARKET', 'BUY_LIMIT', 'SELL_LIMIT', 'BUY_STOP', 'SELL_STOP'] },
        entryPrice: { type: 'number' },
        slPrice: { type: 'number' },
        tpPrice: { type: 'number' },
        reasoning: { type: 'string' },
      },
    },
  },
  {
    name: 'chart_execute_order',
    description: 'Execute a simulated Market or Pending order inside ReplayFX terminal (read-only MT5 feed stays untouched; zero real broker OrderSend).',
    inputSchema: {
      type: 'object',
      required: ['side'],
      properties: {
        side: { type: 'string', enum: ['LONG', 'SHORT'] },
        orderType: { type: 'string', enum: ['MARKET', 'BUY_LIMIT', 'SELL_LIMIT', 'BUY_STOP', 'SELL_STOP'] },
        entryPrice: { type: 'number' },
        slPrice: { type: 'number' },
        tpPrice: { type: 'number' },
        volume: { type: 'number' },
      },
    },
  },
  {
    name: 'chart_set_symbol_tf',
    description: 'Switch the active chart symbol and/or timeframe (M1, M5, M15, M30, H1, H4, D1).',
    inputSchema: {
      type: 'object',
      properties: {
        symbol: { type: 'string' },
        timeframe: { type: 'string', enum: ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1'] },
      },
    },
  },
  {
    name: 'chart_control_replay',
    description: 'Control playback in Replay / Isolated Live Backtest mode.',
    inputSchema: {
      type: 'object',
      required: ['action'],
      properties: {
        action: { type: 'string', enum: ['play', 'pause', 'step', 'mode_tick', 'mode_bar'] },
      },
    },
  },
  {
    name: 'chart_notify',
    description: 'Send a toast notification with optional sound to the open ReplayFX chart.',
    inputSchema: {
      type: 'object',
      required: ['title', 'message'],
      properties: {
        kind: { type: 'string', enum: ['INFO', 'ENTRY', 'TP', 'SL', 'CLOSE'] },
        title: { type: 'string' },
        message: { type: 'string' },
      },
    },
  },
];

async function handleToolCall(name, args = {}) {
  switch (name) {
    case 'chart_get_state': {
      return apiRequest('GET', '/api/chart-bridge/state?caller=mcp');
    }
    case 'chart_add_drawing': {
      return apiRequest('POST', '/api/chart-bridge/commands', {
        type: 'ADD_DRAWING',
        payload: args,
        source: 'mcp',
      });
    }
    case 'chart_clear_drawings': {
      return apiRequest('POST', '/api/chart-bridge/commands', {
        type: 'CLEAR_DRAWINGS',
        payload: {},
        source: 'mcp',
      });
    }
    case 'chart_delete_drawing': {
      return apiRequest('POST', '/api/chart-bridge/commands', {
        type: 'DELETE_DRAWING',
        payload: { id: args.id },
        source: 'mcp',
      });
    }
    case 'chart_apply_plan': {
      return apiRequest('POST', '/api/chart-bridge/commands', {
        type: 'APPLY_PLAN',
        payload: args,
        source: 'mcp',
      });
    }
    case 'chart_execute_order': {
      return apiRequest('POST', '/api/chart-bridge/commands', {
        type: 'EXECUTE_ORDER',
        payload: args,
        source: 'mcp',
      });
    }
    case 'chart_set_symbol_tf': {
      return apiRequest('POST', '/api/chart-bridge/commands', {
        type: 'SET_SYMBOL_TF',
        payload: args,
        source: 'mcp',
      });
    }
    case 'chart_control_replay': {
      return apiRequest('POST', '/api/chart-bridge/commands', {
        type: 'CONTROL_REPLAY',
        payload: args,
        source: 'mcp',
      });
    }
    case 'chart_notify': {
      return apiRequest('POST', '/api/chart-bridge/commands', {
        type: 'NOTIFY',
        payload: args,
        source: 'mcp',
      });
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    return;
  }
  const { id, method, params } = req;

  if (method === 'initialize') {
    send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: params?.protocolVersion || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'replayfx-chart-mcp', version: '1.0.0' },
      },
    });
    return;
  }
  if (method === 'notifications/initialized' || id === undefined) {
    return;
  }
  if (method === 'tools/list') {
    send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    return;
  }
  if (method === 'tools/call') {
    try {
      const data = await handleToolCall(params?.name, params?.arguments || {});
      send({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        },
      });
    } catch (err) {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: err?.message || String(err) }],
        },
      });
    }
    return;
  }
  send({
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  });
});
