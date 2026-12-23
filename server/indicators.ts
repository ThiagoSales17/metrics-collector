export type BarLike = {
  bucket_start: string;
  open: number;
  high: number;
  low: number;
  close: number;
  gross_gold?: number | null;
  gold_open?: number | null;
  gold_close?: number | null;
  volume_gold?: number;
  volume_units?: number;
  trade_count?: number;
  observation_count?: number;
  no_new_data?: number;
  n_components?: number;
  coverage_json?: string | null;
};

export type SeriesPoint = { ts: string; value: number };
export type BollingerPoint = { ts: string; middle: number; upper: number; lower: number };
export type MacdPoint = { ts: string; macd: number; signal: number | null; histogram: number | null };
export type SingleIndicator = {
  id: string;
  label: string;
  period: number;
  available: boolean;
  minRequired: number;
  observationsUsed: number;
  reason: string | null;
  points: SeriesPoint[];
};

const round = (v: number, digits = 4) => Math.round(v * 10 ** digits) / 10 ** digits;

export function smaSeries(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = Array(values.length).fill(null);
  if (period <= 0) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = round(sum / period);
  }
  return out;
}

export function emaSeries(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  let seed = 0;
  for (let i = 0; i < period; i++) seed += values[i];
  let prev = seed / period;
  out[period - 1] = round(prev);
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = round(prev);
  }
  return out;
}

export function bollingerSeries(values: number[], period = 20, multiplier = 2): Array<{ middle: number; upper: number; lower: number } | null> {
  const out: Array<{ middle: number; upper: number; lower: number } | null> = Array(values.length).fill(null);
  if (period <= 0) return out;
  for (let i = period - 1; i < values.length; i++) {
    const slice = values.slice(i - period + 1, i + 1);
    const mean = slice.reduce((a, b) => a + b, 0) / period;
    const variance = slice.reduce((a, b) => a + (b - mean) ** 2, 0) / period;
    const sd = Math.sqrt(variance);
    out[i] = { middle: round(mean), upper: round(mean + multiplier * sd), lower: round(mean - multiplier * sd) };
  }
  return out;
}

export function rsiSeries(values: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = Array(values.length).fill(null);
  if (period <= 0 || values.length < period + 1) return out;
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const delta = values[i] - values[i - 1];
    if (delta >= 0) gainSum += delta;
    else lossSum += -delta;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  const toRsi = () => {
    if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
    const rs = avgGain / avgLoss;
    return round(100 - 100 / (1 + rs), 2);
  };
  out[period] = toRsi();
  for (let i = period + 1; i < values.length; i++) {
    const delta = values[i] - values[i - 1];
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? -delta : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = toRsi();
  }
  return out;
}

export function macdSeries(values: number[], fast = 12, slow = 26, signal = 9): Array<{ macd: number; signal: number | null; histogram: number | null } | null> {
  const out: Array<{ macd: number; signal: number | null; histogram: number | null } | null> = Array(values.length).fill(null);
  const fastLine = emaSeries(values, fast);
  const slowLine = emaSeries(values, slow);
  const macdValues: Array<number | null> = values.map((_, i) => fastLine[i] != null && slowLine[i] != null ? round((fastLine[i] as number) - (slowLine[i] as number)) : null);
  const firstMacdIndex = macdValues.findIndex((v) => v != null);
  if (firstMacdIndex === -1) return out;
  const compact = macdValues.slice(firstMacdIndex) as number[];
  const signalCompact = emaSeries(compact, signal);
  for (let j = 0; j < compact.length; j++) {
    const i = firstMacdIndex + j;
    const macd = compact[j];
    const sig = signalCompact[j];
    out[i] = {
      macd,
      signal: sig != null ? sig : null,
      histogram: sig != null ? round(macd - sig) : null
    };
  }
  return out;
}

export function realizedVolatility(values: number[], minReturns = 10): {
  available: boolean;
  valuePct: number | null;
  returnsUsed: number;
  minRequiredReturns: number;
  minRequiredBars: number;
  reason: string | null;
} {
  const returns: number[] = [];
  for (let i = 1; i < values.length; i++) {
    if (values[i - 1] > 0 && values[i] > 0) returns.push(Math.log(values[i] / values[i - 1]));
  }
  if (returns.length < minReturns) {
    return {
      available: false,
      valuePct: null,
      returnsUsed: returns.length,
      minRequiredReturns: minReturns,
      minRequiredBars: minReturns + 1,
      reason: `Amostra insuficiente: ${returns.length} retornos; mínimo ${minReturns}.`
    };
  }
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((a, r) => a + (r - mean) ** 2, 0) / (returns.length - 1);
  return {
    available: true,
    valuePct: round(Math.sqrt(variance) * 100, 4),
    returnsUsed: returns.length,
    minRequiredReturns: minReturns,
    minRequiredBars: minReturns + 1,
    reason: null
  };
}

export function computeAssetIndicators(bars: BarLike[]) {
  const closes = bars.map((b) => Number(b.close));
  const ts = bars.map((b) => b.bucket_start);

  const buildSingle = (kind: "sma" | "ema", period: number): SingleIndicator => {
    const raw = kind === "sma" ? smaSeries(closes, period) : emaSeries(closes, period);
    const points: SeriesPoint[] = [];
    raw.forEach((value, i) => { if (value != null) points.push({ ts: ts[i], value }); });
    return {
      id: `${kind}${period}`,
      label: `${kind.toUpperCase()} ${period}`,
      period,
      available: points.length > 0,
      minRequired: period,
      observationsUsed: closes.length,
      reason: points.length ? null : `Dados insuficientes: ${closes.length} barras; mínimo ${period}.`,
      points
    };
  };

  const sma = [5, 10, 20, 50].map((p) => buildSingle("sma", p));
  const ema = [5, 9, 21, 50].map((p) => buildSingle("ema", p));

  const bbRaw = bollingerSeries(closes, 20, 2);
  const bbPoints: BollingerPoint[] = [];
  bbRaw.forEach((v, i) => { if (v) bbPoints.push({ ts: ts[i], ...v }); });
  const bollinger = {
    id: "bollinger20",
    label: "Bollinger 20, 2",
    period: 20,
    multiplier: 2,
    available: bbPoints.length > 0,
    minRequired: 20,
    observationsUsed: closes.length,
    reason: bbPoints.length ? null : `Dados insuficientes: ${closes.length} barras; mínimo 20.`,
    points: bbPoints
  };

  const rsiRaw = rsiSeries(closes, 14);
  const rsiPoints: SeriesPoint[] = [];
  rsiRaw.forEach((v, i) => { if (v != null) rsiPoints.push({ ts: ts[i], value: v }); });
  const rsi = {
    id: "rsi14",
    label: "RSI 14",
    period: 14,
    available: rsiPoints.length > 0,
    minRequired: 15,
    observationsUsed: closes.length,
    reason: rsiPoints.length ? null : `Dados insuficientes: ${closes.length} barras; mínimo 15.`,
    points: rsiPoints
  };

  const macdRaw = macdSeries(closes, 12, 26, 9);
  const macdPoints: MacdPoint[] = [];
  macdRaw.forEach((v, i) => { if (v) macdPoints.push({ ts: ts[i], ...v }); });
  const macdAvailable = closes.length >= 34 && macdPoints.some((p) => p.signal != null);
  const macd = {
    id: "macd",
    label: "MACD 12, 26, 9",
    fast: 12,
    slow: 26,
    signalPeriod: 9,
    available: macdAvailable,
    minRequired: 34,
    observationsUsed: closes.length,
    reason: macdAvailable ? null : `Dados insuficientes: ${closes.length} barras; mínimo 34 para MACD + sinal.`,
    points: macdPoints
  };

  const macroGoldBars = bars.filter((b) => b.gross_gold != null);
  const macroMode = macroGoldBars.length > 0;
  const volumeBars = macroMode
    ? macroGoldBars.filter((b) => Number(b.gross_gold) !== 0)
    : bars.filter((b) => Number(b.volume_gold || 0) > 0 || Number(b.trade_count || 0) > 0);
  const grossTotal = macroMode
    ? macroGoldBars.reduce((a, b) => a + Number(b.gross_gold || 0), 0)
    : bars.reduce((a, b) => a + Number(b.volume_gold || 0), 0);
  const volumeAvailable = macroMode ? macroGoldBars.length > 0 : volumeBars.length > 0;
  const volume = {
    id: "volume",
    label: "Ouro bruto",
    mode: macroMode ? "variation" : "sales",
    available: volumeAvailable,
    minRequired: 1,
    observationsUsed: bars.length,
    totalVolumeGold: round(grossTotal, 2),
    totalTrades: macroMode ? 0 : bars.reduce((a, b) => a + Number(b.trade_count || 0), 0),
    reason: volumeAvailable ? null : macroMode
      ? "Sem série de saldo em ouro para este ativo neste período."
      : "Nenhuma venda real rastreada em lojas opt-in neste período.",
    note: macroMode
      ? "Variação líquida do saldo observado em ouro por barra (snapshots oficiais); zero é real, sem interpolação."
      : "Soma de vendas reais (ShopSoldItem) por barra; somente lojas verificadas opt-in.",
    points: volumeBars.map((b) => ({
      ts: b.bucket_start,
      value: round(macroMode ? Number(b.gross_gold || 0) : Number(b.volume_gold || 0), 2)
    }))
  };

  const volatility = realizedVolatility(closes, 10);

  return { sma, ema, bollinger, rsi, macd, volume, volatility };
}
