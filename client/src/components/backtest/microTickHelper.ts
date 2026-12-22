export interface OhlcBarLike {
  time: number | Date | string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

/**
 * Generates deterministic, smooth intrabar price path touching exact Open -> Extreme1 -> Extreme2 -> Close.
 * For bullish candles: O -> L -> H -> C
 * For bearish candles: O -> H -> L -> C
 */
export function buildSyntheticCandlePath(bar: OhlcBarLike, totalSteps = 16, digits = 2): number[] {
  const safeSteps = Math.max(4, Math.min(48, Math.round(totalSteps)));
  const isBull = bar.close >= bar.open;
  const w1 = bar.open;
  const w2 = isBull ? bar.low : bar.high;
  const w3 = isBull ? bar.high : bar.low;
  const w4 = bar.close;

  // Divide totalSteps across the 3 legs: ~20% O->ext1, ~50% ext1->ext2, ~30% ext2->C
  const seg1 = Math.max(1, Math.round(safeSteps * 0.2));
  const seg3 = Math.max(1, Math.round(safeSteps * 0.25));
  const seg2 = Math.max(1, safeSteps - seg1 - seg3);

  const scale = Math.pow(10, Math.max(0, Math.min(8, digits)));
  const round = (v: number) => Math.round(v * scale) / scale;

  const out: number[] = [];
  const pushLeg = (from: number, to: number, count: number, seedBase: number) => {
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      // Subtle organic jitter inside the leg without breaking [low, high] or endpoints
      const amp = Math.abs(to - from) * (i === count ? 0 : 0.08);
      const wave = Math.sin((seedBase + i * 2.37) * 1.7) * amp;
      const raw = from + (to - from) * t + wave;
      const clamped = Math.max(bar.low, Math.min(bar.high, raw));
      out.push(round(i === count ? to : clamped));
    }
  };

  const tNum = typeof bar.time === 'number' ? bar.time : new Date(bar.time).getTime();
  const seed = (Number.isFinite(tNum) ? tNum : 0) % 997;

  pushLeg(w1, w2, seg1, seed);
  pushLeg(w2, w3, seg2, seed + 19);
  pushLeg(w3, w4, seg3, seed + 47);

  // Guarantee final tick lands exactly on candle close
  out[out.length - 1] = w4;
  return out;
}
