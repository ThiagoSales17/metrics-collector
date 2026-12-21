export type SnapshotMetrics = {
  players: ReturnType<typeof summarize>;
  towns: ReturnType<typeof summarize>;
  nations: ReturnType<typeof summarize>;
  totalGold: number;
  totalPlayersObserved: number;
  playersWithBalance: number;
  zeroShare: number;
  lorenz: Array<{ x: number; y: number }>;
  distribution: Array<{ label: string; min: number; max: number | null; count: number }>;
};

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function sum(values: number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}

export function giniSorted(sortedAsc: number[]): number {
  const n = sortedAsc.length;
  if (!n) return 0;
  const total = sum(sortedAsc);
  if (total <= 0) return 0;
  let weighted = 0;
  for (let i = 0; i < n; i++) weighted += (i + 1) * sortedAsc[i];
  return clamp((2 * weighted) / (n * total) - (n + 1) / n, 0, 1);
}

export function percentileSorted(sortedAsc: number[], p: number): number {
  if (!sortedAsc.length) return 0;
  const idx = clamp(Math.floor(p * sortedAsc.length), 0, sortedAsc.length - 1);
  return sortedAsc[idx];
}

export function medianSorted(sortedAsc: number[]): number {
  const n = sortedAsc.length;
  if (!n) return 0;
  const mid = n >> 1;
  return n % 2 === 1 ? sortedAsc[mid] : (sortedAsc[mid - 1] + sortedAsc[mid]) / 2;
}

export function topShareSortedDesc(sortedDesc: number[], fraction: number): number {
  const n = sortedDesc.length;
  if (!n) return 0;
  const total = sum(sortedDesc);
  if (total <= 0) return 0;
  const k = Math.max(1, Math.ceil(n * fraction));
  return clamp(sum(sortedDesc.slice(0, k)) / total, 0, 1);
}

export function lorenzCurve(sortedAsc: number[], points = 101): Array<{ x: number; y: number }> {
  const n = sortedAsc.length;
  if (!n) return [{ x: 0, y: 0 }, { x: 1, y: 1 }];
  const total = sum(sortedAsc);
  if (total <= 0) {
    return Array.from({ length: points }, (_, i) => ({ x: i / (points - 1), y: i / (points - 1) }));
  }
  const out: Array<{ x: number; y: number }> = [];
  let acc = 0;
  let cursor = 0;
  for (let i = 0; i < points; i++) {
    const target = Math.round((i / (points - 1)) * (n - 1));
    while (cursor <= target) {
      acc += sortedAsc[cursor];
      cursor++;
    }
    out.push({ x: (target + 1) / n, y: acc / total });
  }
  return out;
}

export const WEALTH_BUCKETS = [
  { label: "0", min: 0, max: 0 },
  { label: "1–99", min: 1, max: 99 },
  { label: "100–999", min: 100, max: 999 },
  { label: "1k–10k", min: 1000, max: 9999 },
  { label: "10k–100k", min: 10000, max: 99999 },
  { label: "100k–1M", min: 100000, max: 999999 },
  { label: "1M+", min: 1000000, max: null }
];

export function wealthDistribution(values: number[]) {
  const counts = WEALTH_BUCKETS.map(() => 0);
  for (const v of values) {
    for (let i = WEALTH_BUCKETS.length - 1; i >= 0; i--) {
      if (v >= WEALTH_BUCKETS[i].min) {
        counts[i]++;
        break;
      }
    }
  }
  return WEALTH_BUCKETS.map((bucket, i) => ({ ...bucket, count: counts[i] }));
}

export function summarize(values: number[]) {
  const asc = [...values].sort((a, b) => a - b);
  const desc = [...asc].reverse();
  const total = sum(asc);
  const n = asc.length;
  return {
    count: n,
    total,
    mean: n ? total / n : 0,
    median: medianSorted(asc),
    min: n ? asc[0] : 0,
    max: n ? asc[n - 1] : 0,
    zeros: asc.filter((v) => v === 0).length,
    zeroShare: n ? asc.filter((v) => v === 0).length / n : 0,
    p90: percentileSorted(asc, 0.9),
    p99: percentileSorted(asc, 0.99),
    gini: giniSorted(asc),
    top1: topShareSortedDesc(desc, 0.01),
    top10: topShareSortedDesc(desc, 0.1)
  };
}

export function computeSnapshotMetrics(
  playerBalances: number[],
  townBalances: number[],
  nationBalances: number[],
  totalPlayersObserved: number
): SnapshotMetrics {
  const players = summarize(playerBalances);
  const towns = summarize(townBalances);
  const nations = summarize(nationBalances);
  const sorted = [...playerBalances].sort((a, b) => a - b);
  return {
    players,
    towns,
    nations,
    totalGold: players.total + towns.total + nations.total,
    totalPlayersObserved,
    playersWithBalance: playerBalances.filter((v) => v > 0).length,
    zeroShare: players.zeroShare,
    lorenz: lorenzCurve(sorted),
    distribution: wealthDistribution(playerBalances)
  };
}

export function perCapita(balance: number, residents: number): number {
  return residents > 0 ? balance / residents : 0;
}

export function perBlock(balance: number, blocks: number): number {
  return blocks > 0 ? balance / blocks : 0;
}

export function topShare(values: number[], fraction: number): number {
  return topShareSortedDesc([...values].sort((a, b) => b - a), fraction);
}
