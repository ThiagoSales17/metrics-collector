import { useEffect, useMemo, useRef, useState } from "react";
import Chart, { type ChartConfiguration } from "chart.js/auto";
import { api } from "../api";
import { fmtCompact, fmtDate, fmtInt, fmtNum, fmtPct } from "../format";
import { ErrorBox, Loading } from "../components/ui";
import { GoldIcon } from "../components/GoldIcon";
import { useAutoRefresh } from "../useAutoRefresh";

type NationSnap = {
  name: string;
  balance: number;
  residents: number;
  towns: number;
  townBlocks: number;
};

type Snapshot = {
  id: number;
  ts: string;
  tsMs: number;
  source: string;
  metrics: { totalGold: number; giniPlayers: number; playersObserved: number };
  nations: NationSnap[];
  m: Map<string, NationSnap>;
};

const nf0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nfc = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });

const sign = (v: number, s: string) => `${v > 0 ? "+" : ""}${s}`;
const pct = (v: number) => `${sign(v, nf2.format(v * 100))}%`;
const pctPoints = (v: number) => `${sign(v, nf2.format(v * 100))}%`;
const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);

function dlabel(ts: string) {
  return new Date(ts).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}
function dtitle(ts: string) {
  return new Date(ts).toLocaleString("pt-BR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function gini(v: number[]) {
  const x = v.slice().sort((a, b) => a - b);
  const n = x.length;
  const t = sum(x);
  if (!n || !t) return 0;
  let w = 0;
  x.forEach((a, i) => { w += (i + 1) * a; });
  return (2 * w) / (n * t) - (n + 1) / n;
}

function hhi(v: number[]) {
  const t = sum(v);
  if (!t) return 0;
  let out = 0;
  v.forEach((a) => { const s = (a / t) * 100; out += s * s; });
  return out;
}

function movingAverage(arr: Array<number | null>, k: number) {
  return arr.map((_, i) => {
    if (i < k - 1) return null;
    let s = 0;
    for (let j = i - k + 1; j <= i; j++) {
      if (arr[j] == null) return null;
      s += arr[j] as number;
    }
    return s / k;
  });
}

function MacroChart({ config, height = 280 }: { config: ChartConfiguration | any; height?: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    const chart = new Chart(ref.current, config);
    return () => chart.destroy();
  }, [config]);
  return <div className="macro-chart-box" style={{ height }}><canvas ref={ref} /></div>;
}

const CHART_COLORS = {
  fg: "#d4d4d4",
  strong: "#ffffff",
  muted: "#9a9a9a",
  grid: "#171717",
  line: "#242424",
  panel: "#080808",
  up: "#26a69a",
  down: "#ef5350",
  series: ["#ffffff", "#c5cad3", "#9aa2ae", "#26a69a", "#ef5350", "#737b87"]
};

function chartOptions(extra: any = {}) {
  const base = {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 250 },
    interaction: extra.inter || { mode: "index", intersect: false },
    plugins: {
      legend: {
        display: Boolean(extra.legend),
        align: "start",
        labels: { boxWidth: 10, boxHeight: 10, color: CHART_COLORS.muted, font: { family: "JetBrains Mono, monospace", size: 10 } }
      },
      tooltip: {
        backgroundColor: CHART_COLORS.panel,
        titleColor: CHART_COLORS.strong,
        bodyColor: CHART_COLORS.fg,
        borderColor: CHART_COLORS.line,
        borderWidth: 1,
        padding: 10,
        cornerRadius: 4,
        titleFont: { family: "JetBrains Mono, monospace", size: 11 },
        bodyFont: { family: "JetBrains Mono, monospace", size: 11 },
        ...(extra.tooltip || {}),
        callbacks: {
          title: extra.title || (() => ""),
          label: extra.label
        }
      }
    },
    scales: extra.scales,
    ...(extra.indexAxis ? { indexAxis: extra.indexAxis } : {})
  };
  return base;
}

function xScale(extra: any = {}) {
  return {
    grid: { color: CHART_COLORS.grid, drawTicks: false },
    border: { display: false },
    ticks: { color: CHART_COLORS.muted, maxRotation: 0, autoSkip: true, maxTicksLimit: 10, font: { family: "JetBrains Mono, monospace", size: 10 } },
    ...extra
  };
}
function yScale(extra: any = {}) {
  return {
    grid: { color: CHART_COLORS.grid },
    border: { display: false },
    ticks: { color: CHART_COLORS.muted, callback: (v: number) => nfc.format(v), font: { family: "JetBrains Mono, monospace", size: 10 } },
    ...extra
  };
}

export function MacroPanoramaPage({ embedded = false }: { embedded?: boolean }) {
  const [raw, setRaw] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [period, setPeriod] = useState("30D");
  const [sortK, setSortK] = useState("bal");
  const [sortD, setSortD] = useState(-1);

  const load = async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError(null);
    try { setRaw(await api<any>("/api/analytics/macro")); }
    catch (e) { setError(e instanceof Error ? e.message : "Erro ao carregar panorama macro"); }
    finally { if (!quiet) setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  useAutoRefresh(() => load(true));

  const snapshots: Snapshot[] = useMemo(() => {
    if (!raw?.snapshots) return [];
    return raw.snapshots.map((s: any) => ({
      ...s,
      tsMs: Date.parse(s.ts),
      m: new Map<string, NationSnap>((s.nations || []).map((n: NationSnap) => [n.name, n]))
    }));
  }, [raw]);

  const periodOptions = raw?.periods || [
    { key: "7D", days: 7, label: "7D" },
    { key: "30D", days: 30, label: "30D" },
    { key: "90D", days: 90, label: "90D" },
    { key: "all", days: null, label: "Tudo" }
  ];

  const S: Snapshot[] = useMemo(() => {
    if (!snapshots.length) return [];
    const last = snapshots[snapshots.length - 1].tsMs;
    const days = periodOptions.find((p: any) => p.key === period)?.days;
    if (!days) return snapshots;
    const filtered = snapshots.filter((s) => s.tsMs >= last - days * 86400_000);
    return filtered.length >= 2 ? filtered : snapshots.slice(-2);
  }, [snapshots, period, periodOptions]);

  const totals = (s: Snapshot) => sum(s.nations.map((n) => n.balance));
  const pops = (s: Snapshot) => sum(s.nations.map((n) => n.residents));

  const model = useMemo(() => {
    if (!S.length) return null;
    const F = S[0];
    const L = S[S.length - 1];
    const two = S.length > 1;
    const hist = S.length > 1;
    const labels = S.map((s) => dlabel(s.ts));
    const titles = S.map((s) => dtitle(s.ts));
    const tt = S.map(totals);
    const pp = S.map(pops);
    const pc = tt.map((v, i) => (pp[i] ? v / pp[i] : null));
    const gr = tt.map((v, i) => (i && tt[i - 1] ? (v / tt[i - 1] - 1) * 100 : null));
    const maWindow = Math.min(7, Math.max(2, S.length - 1));
    const gs = S.map((s) => gini(s.nations.map((n) => n.balance)));
    const hs = S.map((s) => hhi(s.nations.map((n) => n.balance)));
    const tf = totals(F), tl = totals(L), pf = pops(F), pl = pops(L);
    const sortedLatest = L.nations.map((n) => n.balance).sort((a, b) => b - a);
    const sortedFirst = F.nations.map((n) => n.balance).sort((a, b) => b - a);
    const t3 = tl ? sum(sortedLatest.slice(0, 3)) / tl : 0;
    const t3f = tf ? sum(sortedFirst.slice(0, 3)) / tf : 0;
    const gl = gini(L.nations.map((n) => n.balance));
    const gf = gini(F.nations.map((n) => n.balance));

    const top6 = L.nations
      .filter((n) => { const f = F.m.get(n.name); return f && f.balance > 0; })
      .sort((a, b) => b.balance - a.balance)
      .slice(0, 6);

    const names = new Set<string>();
    S.forEach((s) => s.nations.forEach((n) => names.add(n.name)));
    const deltas: Array<{ n: string; d: number }> = [];
    names.forEach((nm) => {
      const a = F.m.get(nm)?.balance ?? 0;
      const b = L.m.get(nm)?.balance ?? 0;
      deltas.push({ n: nm, d: b - a });
    });
    deltas.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
    const shown = deltas.slice(0, 7);
    const rest = sum(deltas.slice(7).map((x) => x.d));
    const t0 = tt[0], t1 = tt[tt.length - 1];
    let run = t0;
    const dv: number[] = [t0];
    const lbl: string[] = ["Início"];
    const bars: Array<[number, number]> = [[0, t0]];
    const lows = [t0, t1];
    const highs = [t0, t1];
    shown.forEach((x) => {
      bars.push([Math.min(run, run + x.d), Math.max(run, run + x.d)]);
      lbl.push(x.n);
      dv.push(x.d);
      run += x.d;
      lows.push(run); highs.push(run);
    });
    if (deltas.length > 7) {
      bars.push([Math.min(run, run + rest), Math.max(run, run + rest)]);
      lbl.push("Demais");
      dv.push(rest);
      run += rest;
    }
    bars.push([0, t1]);
    lbl.push("Fim");
    dv.push(t1);
    const lo = Math.min(...lows, ...bars.slice(1, -1).map((b) => b[0]));
    const hi = Math.max(...highs, ...bars.slice(1, -1).map((b) => b[1]));
    const span = Math.max(hi - lo, 1);

    const bal = L.nations.map((n) => n.balance);
    const tot = sum(bal);
    const asc = bal.slice().sort((a, b) => a - b);
    let cum = 0;
    const lorenz = [{ x: 0, y: 0 }];
    asc.forEach((x, i) => { cum += x; lorenz.push({ x: (i + 1) / asc.length, y: tot ? cum / tot : 0 }); });

    const desc = L.nations.slice().sort((a, b) => b.balance - a.balance).slice(0, 12);
    let run2 = 0;
    const cumulative = desc.map((n) => { run2 += n.balance; return tot ? (run2 / tot) * 100 : 0; });

    const points = L.nations.filter((n) => n.balance > 0 && n.residents > 0).map((n) => ({ x: n.residents, y: n.balance, name: n.name }));
    let trend: Array<{ x: number; y: number }> = [];
    let regression: { beta: number; r2: number } | null = null;
    if (points.length >= 3) {
      const lx = points.map((p) => Math.log(p.x));
      const ly = points.map((p) => Math.log(p.y));
      const mx = sum(lx) / lx.length;
      const my = sum(ly) / ly.length;
      let sxy = 0, sxx = 0, syy = 0;
      lx.forEach((a, i) => { sxy += (a - mx) * (ly[i] - my); sxx += (a - mx) ** 2; syy += (ly[i] - my) ** 2; });
      const beta = sxx ? sxy / sxx : 0;
      const a0 = my - beta * mx;
      const r2 = sxx && syy ? (sxy * sxy) / (sxx * syy) : 0;
      const x1 = Math.min(...points.map((p) => p.x));
      const x2 = Math.max(...points.map((p) => p.x));
      trend = [{ x: x1, y: Math.exp(a0 + beta * Math.log(x1)) }, { x: x2, y: Math.exp(a0 + beta * Math.log(x2)) }];
      regression = { beta, r2 };
    }

    const perCapitaRanking = L.nations
      .filter((n) => n.residents > 0)
      .map((n) => ({ name: n.name, v: n.balance / n.residents }))
      .sort((a, b) => b.v - a.v)
      .slice(0, 10);

    const rows = L.nations.map((n) => {
      const f = F.m.get(n.name);
      return {
        name: n.name,
        bal: n.balance,
        changePct: two && f && f.balance > 0 ? n.balance / f.balance - 1 : null,
        res: n.residents,
        towns: n.towns,
        blocks: n.townBlocks,
        pc: n.residents ? n.balance / n.residents : 0,
        share: tot ? n.balance / tot : 0
      };
    });

    return {
      F, L, two, hist, labels, titles, tt, pp, pc, gr, maWindow, gs, hs, gl, gf,
      t3, t3f, tf, tl, pf, pl, top6, deltas, waterfall: { lbl, bars, dv, lo, span },
      lorenz, pareto: { desc, cumulative, tot }, points, trend, regression, perCapitaRanking, rows
    };
  }, [S]);

  const sortedRows = useMemo(() => {
    if (!model) return [];
    const rows = model.rows.slice();
    rows.sort((a: any, b: any) => {
      if (sortK === "name") return sortD * a.name.localeCompare(b.name, "pt-BR");
      const x = a[sortK] == null ? -Infinity : a[sortK];
      const y = b[sortK] == null ? -Infinity : b[sortK];
      return sortD * (x - y);
    });
    return rows;
  }, [model, sortK, sortD]);

  const sortBy = (key: string) => {
    if (sortK === key) setSortD((d) => -d);
    else { setSortK(key); setSortD(key === "name" ? 1 : -1); }
  };

  if (loading && !raw) return <div className="container page"><Loading label="Carregando panorama macro…" /></div>;
  if (error) return <div className="container page"><ErrorBox message={error} onRetry={load} /></div>;
  if (!raw || !model) return <div className="container page"><div className="empty-state"><strong>Sem snapshots disponíveis.</strong><p>Importe os snapshots oficiais para gerar o panorama macro.</p></div></div>;

  const m = model;
  const rangeText = m.two ? `${dtitle(m.F.ts).split(",")[0]} a ${dtitle(m.L.ts).split(",")[0]} · ${S.length} coletas` : "1 coleta";
  const chartBase = chartOptions;

  const c1Config = {
    type: "line",
    data: {
      labels: m.labels,
      datasets: [
        { label: "Oferta monetária", data: m.tt, borderColor: CHART_COLORS.strong, backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 2, pointRadius: 2, tension: 0.25, fill: true },
        { label: `Média móvel (${m.maWindow})`, data: movingAverage(m.tt, m.maWindow), borderColor: CHART_COLORS.muted, borderWidth: 2, borderDash: [5, 4], pointRadius: 0, tension: 0.25 }
      ]
    },
    options: chartBase({
      legend: true,
      title: (it: any) => m.titles[it[0].dataIndex],
      label: (c: any) => ` ${c.dataset.label}: ${nf0.format(c.parsed.y)} G`,
      scales: { x: xScale(), y: yScale() }
    })
  };

  const c2Config = {
    type: "bar",
    data: {
      labels: m.labels,
      datasets: [
        { type: "bar", label: "Variação", data: m.gr, backgroundColor: m.gr.map((g) => g == null ? "transparent" : g >= 0 ? CHART_COLORS.up : CHART_COLORS.down), borderRadius: 2, order: 2 },
        { type: "line", label: `Média móvel (${m.maWindow})`, data: movingAverage(m.gr, m.maWindow), borderColor: CHART_COLORS.strong, borderWidth: 2, pointRadius: 0, tension: 0.3, order: 1 }
      ]
    },
    options: chartBase({
      legend: true,
      title: (it: any) => m.titles[it[0].dataIndex],
      label: (c: any) => c.parsed.y == null ? "" : ` ${c.dataset.label}: ${nf2.format(c.parsed.y)}%`,
      scales: { x: xScale(), y: yScale({ ticks: { color: CHART_COLORS.muted, callback: (v: number) => `${nf1.format(v)}%` } }) }
    })
  };

  const c3Config = {
    type: "line",
    data: {
      labels: m.labels,
      datasets: [
        { label: "G por habitante", data: m.pc, borderColor: CHART_COLORS.strong, borderWidth: 2, pointRadius: 2, tension: 0.25, yAxisID: "y" },
        { label: "Habitantes", data: m.pp, borderColor: CHART_COLORS.muted, borderWidth: 2, pointRadius: 2, tension: 0.25, yAxisID: "y2" }
      ]
    },
    options: chartBase({
      legend: true,
      title: (it: any) => m.titles[it[0].dataIndex],
      label: (c: any) => ` ${c.dataset.label}: ${c.datasetIndex ? nf0.format(c.parsed.y) : `${nf1.format(c.parsed.y)} G`}`,
      scales: { x: xScale(), y: yScale({ position: "left", title: { display: true, text: "G por habitante", color: CHART_COLORS.muted } }), y2: yScale({ position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "Habitantes", color: CHART_COLORS.muted } }) }
    })
  };

  const c4Config = {
    type: "line",
    data: {
      labels: m.labels,
      datasets: m.top6.map((n, i) => {
        const base = m.F.m.get(n.name)!.balance;
        return {
          label: n.name,
          data: S.map((s) => { const row = s.m.get(n.name); return row ? (row.balance / base) * 100 : null; }),
          borderColor: CHART_COLORS.series[i % CHART_COLORS.series.length],
          borderWidth: 1.8,
          pointRadius: 0,
          tension: 0.25,
          spanGaps: false
        };
      })
    },
    options: chartBase({
      legend: true,
      title: (it: any) => m.titles[it[0].dataIndex],
      label: (c: any) => c.parsed.y == null ? "" : ` ${c.dataset.label}: ${nf1.format(c.parsed.y)}`,
      scales: { x: xScale(), y: yScale({ title: { display: true, text: "Início = 100", color: CHART_COLORS.muted } }) }
    })
  };

  const c5Config = {
    type: "bar",
    data: {
      labels: m.waterfall.lbl,
      datasets: [{
        label: "Contribuição",
        data: m.waterfall.bars,
        backgroundColor: m.waterfall.bars.map((_, i) => (i === 0 || i === m.waterfall.bars.length - 1 ? CHART_COLORS.strong : m.waterfall.dv[i] >= 0 ? CHART_COLORS.up : CHART_COLORS.down)),
        borderRadius: 2
      }]
    },
    options: chartBase({
      inter: { mode: "nearest", intersect: true },
      title: (it: any) => it[0].label,
      label: (c: any) => {
        const i = c.dataIndex;
        const last = i === 0 || i === m.waterfall.bars.length - 1;
        return ` ${last ? `Total: ${nf0.format(m.waterfall.dv[i])}` : `Variação: ${sign(m.waterfall.dv[i], nf0.format(m.waterfall.dv[i]))}`} G`;
      },
      scales: {
        x: xScale({ ticks: { color: CHART_COLORS.muted, maxRotation: 40, autoSkip: false, font: { family: "JetBrains Mono, monospace", size: 10 } } }),
        y: yScale({ min: Math.max(0, m.waterfall.lo - m.waterfall.span * 0.6) })
      }
    })
  };

  const c6Config = {
    type: "line",
    data: {
      datasets: [
        { label: "Igualdade perfeita", data: [{ x: 0, y: 0 }, { x: 1, y: 1 }], borderColor: CHART_COLORS.muted, borderDash: [5, 4], borderWidth: 1.5, pointRadius: 0 },
        { label: "Curva de Lorenz", data: m.lorenz, borderColor: CHART_COLORS.strong, borderWidth: 2.5, pointRadius: 0, fill: "-1", backgroundColor: "rgba(255,255,255,0.10)" }
      ]
    },
    options: chartBase({
      legend: true,
      inter: { mode: "nearest", axis: "x", intersect: false },
      label: (c: any) => ` ${nf1.format(c.parsed.x * 100)}% das nações → ${nf1.format(c.parsed.y * 100)}% do tesouro`,
      scales: {
        x: { type: "linear", min: 0, max: 1, grid: { color: CHART_COLORS.grid }, border: { display: false }, title: { display: true, text: "Nações acumuladas (da mais pobre à mais rica)", color: CHART_COLORS.muted }, ticks: { color: CHART_COLORS.muted, callback: (v: number) => `${nf0.format(v * 100)}%` } },
        y: { min: 0, max: 1, grid: { color: CHART_COLORS.grid }, border: { display: false }, title: { display: true, text: "Tesouro acumulado", color: CHART_COLORS.muted }, ticks: { color: CHART_COLORS.muted, callback: (v: number) => `${nf0.format(v * 100)}%` } }
      }
    })
  };

  const c7Config = {
    type: "bar",
    data: {
      labels: m.pareto.desc.map((n) => n.name),
      datasets: [
        { type: "bar", label: "Tesouro", data: m.pareto.desc.map((n) => n.balance), backgroundColor: "rgba(255,255,255,0.72)", borderRadius: 2, yAxisID: "y", order: 2 },
        { type: "line", label: "% acumulado", data: m.pareto.cumulative, borderColor: CHART_COLORS.up, backgroundColor: CHART_COLORS.up, borderWidth: 2, pointRadius: 3, tension: 0.2, yAxisID: "y2", order: 1 }
      ]
    },
    options: chartBase({
      legend: true,
      title: (it: any) => it[0].label,
      label: (c: any) => ` ${c.dataset.label}: ${c.datasetIndex ? `${nf1.format(c.parsed.y)}%` : `${nf0.format(c.parsed.y)} G`}`,
      scales: {
        x: xScale({ ticks: { color: CHART_COLORS.muted, maxRotation: 45, autoSkip: false, font: { family: "JetBrains Mono, monospace", size: 10 } } }),
        y: yScale(),
        y2: yScale({ position: "right", min: 0, max: 100, grid: { drawOnChartArea: false }, ticks: { color: CHART_COLORS.muted, callback: (v: number) => `${v}%` } })
      }
    })
  };

  function logTick(v: number) {
    const exp = Math.floor(Math.log10(v));
    const mant = v / 10 ** exp;
    return mant === 1 || mant === 2 || mant === 5 ? nfc.format(v) : "";
  }

  const c8Config = {
    type: "scatter",
    data: {
      datasets: [
        { label: "Nações", data: m.points, backgroundColor: "rgba(255,255,255,0.78)", borderColor: CHART_COLORS.strong, pointRadius: 4, pointHoverRadius: 6 },
        { type: "line", label: "Tendência log-log", data: m.trend, borderColor: CHART_COLORS.up, borderWidth: 2, pointRadius: 0, borderDash: [6, 4] }
      ]
    },
    options: chartBase({
      legend: true,
      inter: { mode: "nearest", intersect: true },
      tooltip: { filter: (i: any) => i.datasetIndex === 0 },
      label: (c: any) => {
        const p = c.raw;
        return ` ${p.name}: ${nf0.format(p.x)} hab. · ${nf0.format(p.y)} G`;
      },
      scales: {
        x: { type: "logarithmic", grid: { color: CHART_COLORS.grid }, border: { display: false }, title: { display: true, text: "Habitantes (log)", color: CHART_COLORS.muted }, ticks: { color: CHART_COLORS.muted, callback: logTick } },
        y: { type: "logarithmic", grid: { color: CHART_COLORS.grid }, border: { display: false }, title: { display: true, text: "Tesouro em G (log)", color: CHART_COLORS.muted }, ticks: { color: CHART_COLORS.muted, callback: logTick } }
      }
    })
  };

  const c9Config = {
    type: "line",
    data: {
      labels: m.labels,
      datasets: [
        { label: "Gini", data: m.gs, borderColor: CHART_COLORS.strong, borderWidth: 2, pointRadius: 2, tension: 0.25, yAxisID: "y" },
        { label: "HHI", data: m.hs, borderColor: CHART_COLORS.muted, borderWidth: 2, pointRadius: 2, tension: 0.25, yAxisID: "y2" }
      ]
    },
    options: chartBase({
      legend: true,
      title: (it: any) => m.titles[it[0].dataIndex],
      label: (c: any) => ` ${c.dataset.label}: ${c.datasetIndex ? nf0.format(c.parsed.y) : nf2.format(c.parsed.y)}`,
      scales: {
        x: xScale(),
        y: yScale({ title: { display: true, text: "Gini", color: CHART_COLORS.muted } }),
        y2: yScale({ position: "right", grid: { drawOnChartArea: false }, title: { display: true, text: "HHI", color: CHART_COLORS.muted } })
      }
    })
  };

  const c10Config = {
    type: "bar",
    data: {
      labels: m.perCapitaRanking.map((x) => x.name),
      datasets: [{ label: "G por habitante", data: m.perCapitaRanking.map((x) => x.v), backgroundColor: "rgba(255,255,255,0.72)", borderRadius: 2 }]
    },
    options: chartBase({
      inter: { mode: "nearest", intersect: true },
      title: (it: any) => it[0].label,
      label: (c: any) => ` ${nf1.format(c.parsed.x)} G por habitante`,
      scales: { x: yScale({ ticks: { color: CHART_COLORS.muted, callback: (v: number) => nfc.format(v) } }), y: xScale({ grid: { display: false }, ticks: { color: CHART_COLORS.muted, autoSkip: false, font: { family: "JetBrains Mono, monospace", size: 10 } } }) },
      indexAxis: "y"
    })
  };

  const kpi = (label: string, value: React.ReactNode, detail: string, tone = "neu") => (
    <div className="macro-kpi">
      <span>{label}</span>
      <strong>{value}</strong>
      <small className={tone}>{detail}</small>
    </div>
  );

  const periodChange = (from: number, to: number) => (m.two && from ? pct(to / from - 1) : "—");
  const periodTone = (from: number, to: number) => !m.two || !from ? "neu" : to >= from ? "up" : "down";

  const tblCols: Array<[string, string]> = [
    ["name", "Nação"], ["bal", "Tesouro (G)"], ["changePct", "Variação no período"], ["res", "Habitantes"],
    ["towns", "Cidades"], ["blocks", "Blocos"], ["pc", "G por habitante"], ["share", "% do total"]
  ];

  return (
    <div className={`macro-page ${embedded ? "is-embedded" : "container page"}`}>
      <header className="macro-header">
        <div>
          <span className="eyebrow">Economia das nações · série histórica real</span>
          {!embedded && <h1>Panorama macro</h1>}
          {embedded && <h2>Economia das nações</h2>}
          <p className="macro-lede">Oferta monetária observada nos cofres das nações, crescimento, moeda por habitante, concentração, distribuição e ranking. Cada gráfico usa os snapshots oficiais sem interpolação.</p>
        </div>
        <div className="macro-period-wrap">
          <div className="segmented dark" role="group" aria-label="Período">
            {periodOptions.map((p: any) => (
              <button key={p.key} type="button" className={period === p.key ? "active" : ""} onClick={() => setPeriod(p.key)}>{p.label}</button>
            ))}
          </div>
          <span className="macro-range">{rangeText}</span>
        </div>
      </header>

      <div className="macro-kpis">
        {kpi("Oferta monetária", <><GoldIcon size={16} /> {nf0.format(m.tl)} G</>, `${periodChange(m.tf, m.tl)} no período`, periodTone(m.tf, m.tl))}
        {kpi("Moeda por habitante", <><GoldIcon size={16} /> {nf1.format(m.pl ? m.tl / m.pl : 0)} G</>, `${periodChange(m.pf ? m.tf / m.pf : 0, m.pl ? m.tl / m.pl : 0)} no período`, periodTone(m.pf ? m.tf / m.pf : 0, m.pl ? m.tl / m.pl : 0))}
        {kpi("Habitantes", nf0.format(m.pl), `${periodChange(m.pf, m.pl)} no período`, periodTone(m.pf, m.pl))}
        {kpi("Gini entre nações", nf2.format(m.gl), m.two ? `${sign(m.gl - m.gf, nf2.format(m.gl - m.gf))} pontos` : "—", "neu")}
        {kpi("Participação das 3 maiores", `${nf1.format(m.t3 * 100)}%`, m.two ? `${sign(m.t3 - m.t3f, nf1.format((m.t3 - m.t3f) * 100))} p.p.` : "—", "neu")}
        {kpi("Nações ativas", nf0.format(m.L.nations.length), m.two ? sign(m.L.nations.length - m.F.nations.length, nf0.format(m.L.nations.length - m.F.nations.length)) : "—", "neu")}
      </div>

      <h3 className="macro-section-title">Evolução no tempo</h3>
      <div className="macro-grid">
        <section className="macro-panel">
          <header><h4>Oferta monetária</h4><p>Soma dos tesouros de todas as nações a cada coleta, com média móvel de {m.maWindow} coletas. <b>Como ler:</b> a média suaviza ruído e mostra a tendência.</p></header>
          {m.hist ? <MacroChart config={c1Config} height={280} /> : <div className="macro-empty">Esta análise precisa de pelo menos 2 coletas.</div>}
        </section>
        <section className="macro-panel">
          <header><h4>Taxa de crescimento por coleta</h4><p>Variação percentual da oferta monetária entre uma coleta e a seguinte. <b>Como ler:</b> barras verdes são expansão, vermelhas são contração.</p></header>
          {m.hist ? <MacroChart config={c2Config} height={280} /> : <div className="macro-empty">Esta análise precisa de pelo menos 2 coletas.</div>}
        </section>
        <section className="macro-panel">
          <header><h4>Moeda por habitante e população</h4><p>Oferta monetária dividida pelo total de habitantes, ao lado da população. <b>Como ler:</b> se o ouro por habitante sobe, há mais moeda para cada pessoa.</p></header>
          {m.hist ? <MacroChart config={c3Config} height={280} /> : <div className="macro-empty">Esta análise precisa de pelo menos 2 coletas.</div>}
        </section>
        <section className="macro-panel">
          <header><h4>Índice base 100</h4><p>As 6 maiores nações com o tesouro do início do período igual a 100. <b>Como ler:</b> compara o crescimento relativo sem que as nações grandes dominem o gráfico.</p></header>
          {m.hist ? <MacroChart config={c4Config} height={280} /> : <div className="macro-empty">Esta análise precisa de pelo menos 2 coletas.</div>}
        </section>
        <section className="macro-panel span2">
          <header><h4>Cascata: quem fez a oferta monetária mudar</h4><p>Do total no início ao total no fim do período, com a contribuição de cada nação. <b>Como ler:</b> cada degrau mostra quanto uma nação somou ou tirou.</p></header>
          {m.hist ? <MacroChart config={c5Config} height={320} /> : <div className="macro-empty">Esta análise precisa de pelo menos 2 coletas.</div>}
        </section>
      </div>

      <h3 className="macro-section-title">Distribuição da riqueza <small>(coleta mais recente)</small></h3>
      <div className="macro-grid">
        <section className="macro-panel">
          <header><h4>Curva de Lorenz</h4><p>Fatia acumulada do tesouro contra a fatia acumulada de nações, da mais pobre à mais rica. <b>Gini = {nf2.format(m.gl)}</b>.</p></header>
          <MacroChart config={c6Config} height={290} />
        </section>
        <section className="macro-panel">
          <header><h4>Diagrama de Pareto</h4><p>As 12 maiores nações em barras e a participação acumulada no tesouro total em linha. <b>Como ler:</b> mostra quantas nações juntam a maior parte da riqueza.</p></header>
          <MacroChart config={c7Config} height={290} />
        </section>
        <section className="macro-panel">
          <header>
            <h4>Tesouro × população (escala log-log)</h4>
            <p>Cada ponto é uma nação, com reta de tendência por regressão.
              {m.regression && <> <b>Elasticidade β = {nf2.format(m.regression.beta)}</b> (R² = {nf2.format(m.regression.r2)}). Uma nação com 10% mais habitantes tem, em média, {nf1.format((1.1 ** m.regression.beta - 1) * 100)}% mais tesouro.</>}
            </p>
          </header>
          <MacroChart config={c8Config} height={290} />
        </section>
        <section className="macro-panel">
          <header><h4>Concentração ao longo do tempo</h4><p>Índice de Gini (0 a 1) e HHI (0 a 10.000) calculados em cada coleta. <b>Como ler:</b> linhas subindo indicam riqueza cada vez mais concentrada.</p></header>
          {m.hist ? <MacroChart config={c9Config} height={290} /> : <div className="macro-empty">Esta análise precisa de pelo menos 2 coletas.</div>}
        </section>
        <section className="macro-panel">
          <header><h4>Tesouro por habitante</h4><p>As 10 nações com mais ouro por residente. <b>Como ler:</b> separa nações ricas de nações apenas grandes.</p></header>
          <MacroChart config={c10Config} height={290} />
        </section>
        <section className="macro-panel macro-guide">
          <header><h4>Guia rápido dos indicadores</h4></header>
          <p><b>Oferta monetária.</b> Soma dos tesouros das nações. Saldos de cidades e jogadores ainda não entram.</p>
          <p><b>Gini.</b> 0 significa tesouros iguais em todas as nações. 1 significa que uma só nação tem tudo.</p>
          <p><b>HHI.</b> Soma dos quadrados das participações em %. Valores altos indicam poucas nações dominando.</p>
          <p><b>Moeda por habitante.</b> Aproximação de pressão monetária. Sem preços de loja não dá para medir inflação direta.</p>
          <p><b>Limite do seed.</b> Os 4 snapshots semanais cobrem 25/10 a 15/11/2026; com a coleta de 15 min ativa, as séries ficam mais densas.</p>
        </section>
      </div>

      <h3 className="macro-section-title">Nações</h3>
      <section className="macro-panel macro-table-panel">
        <div className="macro-table-wrap">
          <table className="tv-table macro-table">
            <thead>
              <tr>
                {tblCols.map(([key, label]) => (
                  <th key={key} className={key === "name" ? "" : "num"}>
                    <button type="button" onClick={() => sortBy(key)}>{label}{sortK === key ? (sortD > 0 ? " ↑" : " ↓") : ""}</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((r: any) => (
                <tr key={r.name}>
                  <td><strong>{r.name}</strong></td>
                  <td className="num mono">{nf0.format(r.bal)}</td>
                  <td className={`num mono ${r.changePct == null ? "flat" : r.changePct >= 0 ? "up" : "down"}`}>{r.changePct == null ? "—" : pct(r.changePct)}</td>
                  <td className="num mono">{nf0.format(r.res)}</td>
                  <td className="num mono">{nf0.format(r.towns)}</td>
                  <td className="num mono">{nf0.format(r.blocks)}</td>
                  <td className="num mono">{nf1.format(r.pc)}</td>
                  <td className="num mono">{nf1.format(r.share * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <p className="macro-source">Fonte: {raw.source} · {S.length} snapshots · preços em ouro (G), a moeda do EarthMC · projeto de fã sem vínculo com EarthMC/Mojang/Microsoft.</p>
    </div>
  );
}
