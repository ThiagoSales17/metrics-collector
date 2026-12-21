import { describe, expect, test } from "bun:test";
import { computeLevel } from "./bolsa";
import { giniSorted, lorenzCurve, topShareSortedDesc, wealthDistribution, summarize } from "./economy";

describe("economia — fórmulas", () => {
  test("Gini de distribuição perfeitamente igual é 0", () => {
    expect(giniSorted([10, 10, 10, 10])).toBeCloseTo(0, 8);
  });

  test("Gini de concentração máxima aproxima (n-1)/n", () => {
    expect(giniSorted([0, 0, 0, 100])).toBeCloseTo(0.75, 8);
  });

  test("Top 10% captura a maior fatia", () => {
    const desc = [100, 10, 1, 1, 1, 1, 1, 1, 1, 1];
    expect(topShareSortedDesc(desc, 0.1)).toBeCloseTo(100 / 118, 6);
  });

  test("Lorenz começa em 0 e termina em 1", () => {
    const curve = lorenzCurve([0, 0, 1, 2, 100], 21);
    expect(curve[0].x).toBeGreaterThan(0);
    expect(curve[curve.length - 1].y).toBeCloseTo(1, 6);
    expect(curve[curve.length - 1].x).toBeCloseTo(1, 6);
  });

  test("distribuição preserva o total de jogadores", () => {
    const values = [0, 0, 1, 99, 100, 999, 1000, 5000, 50000, 500000, 1000000];
    const dist = wealthDistribution(values);
    expect(dist.reduce((a, b) => a + b.count, 0)).toBe(values.length);
    expect(dist[0].count).toBe(2);
    expect(dist[dist.length - 1].count).toBe(1);
  });

  test("resumo lida com todos os zeros", () => {
    const r = summarize([0, 0, 0, 0]);
    expect(r.gini).toBe(0);
    expect(r.median).toBe(0);
    expect(r.zeroShare).toBe(1);
  });
});

describe("Bolsa — índice composto", () => {
  test("base 100 quando os valores não mudam", () => {
    expect(computeLevel({ capital: 100, population: 10, territory: 50 }, { capital: 100, population: 10, territory: 50 })).toBeCloseTo(100, 6);
  });

  test("média geométrica de dimensões disponíveis", () => {
    // capital 4x, população 1x, território 1x => 4^(1/3) * 100
    const level = computeLevel({ capital: 100, population: 10, territory: 50 }, { capital: 400, population: 10, territory: 50 });
    expect(level).toBeCloseTo(100 * Math.cbrt(4), 3);
  });

  test("dimensão sem base ou ausente é excluída e o peso é redistribuído", () => {
    // apenas capital e população disponíveis: 4x e 1x => 4^(1/2)*100 = 200
    const level = computeLevel({ capital: 100, population: 10, activity: 0 }, { capital: 400, population: 10, activity: 999 });
    expect(level).toBeCloseTo(200, 5);
  });

  test("base zero não gera NaN/Infinity e é excluída", () => {
    const level = computeLevel({ capital: 0, population: 10 }, { capital: 100, population: 10 });
    // capital tem base 0 e não entra; só população (10/10) permanece => 100
    expect(level).toBeCloseTo(100, 5);
    expect(Number.isFinite(level!)).toBe(true);
  });
});
