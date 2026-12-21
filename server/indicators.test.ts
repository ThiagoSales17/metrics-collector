import { describe, expect, test } from "bun:test";
import { bollingerSeries, computeAssetIndicators, emaSeries, macdSeries, realizedVolatility, rsiSeries, smaSeries, type BarLike } from "./indicators";

const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

function barsFromCloses(closes: number[]): BarLike[] {
  return closes.map((c, i) => ({
    bucket_start: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
    open: c, high: c, low: c, close: c
  }));
}

describe("indicadores técnicos", () => {
  test("SMA respeita período e primeira posição válida", () => {
    expect(smaSeries(values, 3)).toEqual([null, null, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  test("EMA usa SMA como seed e inicia após n barras", () => {
    const ema = emaSeries([10, 12, 14, 16, 18], 3);
    expect(ema[0]).toBeNull();
    expect(ema[1]).toBeNull();
    expect(ema[2]).toBe(12);
    expect(ema[3]).toBe(14);
    expect(ema[4]).toBe(16);
  });

  test("Bollinger exige 20 fechamentos e usa desvio populacional", () => {
    const out = bollingerSeries(Array.from({ length: 20 }, (_, i) => i + 1), 20, 2);
    expect(out.slice(0, 19).every((v) => v === null)).toBe(true);
    expect(out[19]).not.toBeNull();
    expect(out[19]!.middle).toBe(10.5);
    expect(out[19]!.upper).toBeGreaterThan(10.5);
    expect(out[19]!.lower).toBeLessThan(10.5);
  });

  test("RSI retorna 100 quando só há ganhos e exige 15 fechamentos", () => {
    const rising = Array.from({ length: 20 }, (_, i) => 100 + i);
    expect(rsiSeries(rising.slice(0, 14), 14).every((v) => v === null)).toBe(true);
    const rsi = rsiSeries(rising, 14);
    expect(rsi[13]).toBeNull();
    expect(rsi[14]).toBe(100);
  });

  test("RSI equilibrado fica em 50 quando não há ganhos nem perdas", () => {
    const flat = Array.from({ length: 20 }, () => 100);
    const rsi = rsiSeries(flat, 14);
    expect(rsi[19]).toBe(50);
  });

  test("MACD retorna valores e só sinaliza após 34 barras", () => {
    const data = Array.from({ length: 40 }, (_, i) => 50 + i * 0.5);
    const macd = macdSeries(data, 12, 26, 9);
    expect(macd[25]?.macd).not.toBeNull();
    expect(macd[32]?.signal == null).toBe(true);
    expect(macd[33]?.signal).not.toBeNull();
  });

  test("Volatilidade exige retornos mínimos e calcula apenas com amostra válida", () => {
    const short = realizedVolatility([1, 2, 3, 4, 5], 10);
    expect(short.available).toBe(false);
    expect(short.returnsUsed).toBe(4);
    const long = realizedVolatility([100, 101, 100.5, 102, 101, 103, 102, 104, 103, 105, 104], 10);
    expect(long.available).toBe(true);
    expect(long.valuePct).toBeGreaterThan(0);
  });

  test("computeAssetIndicators bloqueia RSI/MACD/Bollinger com histórico insuficiente", () => {
    const bars = barsFromCloses([100, 101, 102, 101, 103, 104, 103]);
    const result = computeAssetIndicators(bars);
    expect(result.sma.find((s) => s.period === 5)?.available).toBe(true);
    expect(result.ema.find((s) => s.period === 5)?.available).toBe(true);
    expect(result.sma.find((s) => s.period === 20)?.available).toBe(false);
    expect(result.bollinger.available).toBe(false);
    expect(result.rsi.available).toBe(false);
    expect(result.macd.available).toBe(false);
    expect(result.volume.available).toBe(false);
    expect(result.volatility.available).toBe(false);
  });
});
