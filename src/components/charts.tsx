import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fmtDate, fmtDateShort, fmtInt, fmtNum, fmtPct } from "../format";

export type Bar = {
  bucket_start: string;
  open: number;
  high: number;
  low: number;
  close: number;
  gross_gold?: number | null;
  volume_gold?: number;
  volume_units?: number;
  trade_count?: number;
  no_new_data?: number;
  coverage_json?: string | null;
};

function useWidth<T extends HTMLElement>() {
  const [node, setNode] = useState<T | null>(null);
  const [width, setWidth] = useState(720);
  // Callback ref: o gráfico só monta o container depois que os dados chegam.
  const ref = useCallback((el: T | null) => setNode(el), []);
  useEffect(() => {
    if (!node) return;
    const update = () => {
      const w = node.clientWidth;
      if (w > 100) setWidth(w);
    };
    update();
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 100) setWidth(w);
    });
    ro.observe(node);
    return () => ro.disconnect();
  }, [node]);
  return { ref, width };
}

function barGrossGold(b: Bar): number {
  return b.gross_gold != null ? Number(b.gross_gold) : Number(b.volume_gold || 0);
}

function barHasGrossGold(b: Bar): boolean {
  return b.gross_gold != null ? Number(b.gross_gold) !== 0 : (Number(b.volume_gold || 0) > 0 || Number(b.trade_count || 0) > 0);
}

function fmtBarTick(iso: string, useTime: boolean): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  if (useTime) return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return fmtDateShort(iso);
}

export function Sparkline({ values, width = 110, height = 34, color = "currentColor" }: { values: number[]; width?: number; height?: number; color?: string }) {
  if (!values.length) return <svg width={width} height={height} aria-hidden="true" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => {
    const x = values.length === 1 ? width / 2 : (i / (values.length - 1)) * (width - 4) + 2;
    const y = height - 4 - ((v - min) / span) * (height - 8);
    return [x, y];
  });
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="sparkline" aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      {pts.length === 1 && <circle cx={pts[0][0]} cy={pts[0][1]} r="2.4" fill={color} />}
    </svg>
  );
}

export function CandlestickChart({
  bars,
  height = 380,
  mini = false,
  emptyLabel = "Sem dados de mercado ainda."
}: {
  bars: Bar[];
  height?: number;
  mini?: boolean;
  emptyLabel?: string;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const chart = useMemo(() => {
    if (!bars.length) return null;
    const hasVolume = bars.some(barHasGrossGold);
    const padL = mini ? 4 : 58;
    const padR = mini ? 4 : 14;
    const padT = mini ? 4 : 14;
    const padB = mini ? 4 : 28;
    const volumeH = mini || !hasVolume ? 0 : 54;
    const gap = mini || !hasVolume ? 0 : 12;
    const plotH = Math.max(40, height - padT - padB - volumeH - gap);
    const plotW = Math.max(40, width - padL - padR);
    let min = Math.min(...bars.map((b) => b.low));
    let max = Math.max(...bars.map((b) => b.high));
    if (min === max) {
      const delta = Math.max(Math.abs(min) * 0.01, 1);
      min -= delta;
      max += delta;
    }
    const padding = (max - min) * 0.08;
    min -= padding;
    max += padding;
    const span = max - min;
    const tickPrec = span < 0.05 ? 4 : span < 0.5 ? 3 : span < 5 ? 2 : span < 50 ? 1 : 0;
    const y = (v: number) => padT + ((max - v) / span) * plotH;
    const slot = plotW / bars.length;
    const bodyW = Math.max(2, Math.min(mini ? 5 : 34, slot * 0.62));
    const maxVol = Math.max(1, ...bars.map((b) => Math.abs(barGrossGold(b))));
    const volumeTop = padT + plotH + gap;
    const maxTicks = Math.min(5, Math.max(2, Math.floor(plotH / 60)));
    const ticks = Array.from({ length: maxTicks + 1 }, (_, i) => min + (span * i) / maxTicks);
    const dateTicks = bars.length <= 6 ? bars.map((_, i) => i) : [0, Math.floor((bars.length - 1) / 3), Math.floor(((bars.length - 1) * 2) / 3), bars.length - 1];
    const firstMs = Date.parse(bars[0].bucket_start);
    const lastMs = Date.parse(bars[bars.length - 1].bucket_start);
    const sameDay = Number.isFinite(firstMs) && Number.isFinite(lastMs) && new Date(firstMs).toDateString() === new Date(lastMs).toDateString();
    const useTime = sameDay || (Number.isFinite(firstMs) && Number.isFinite(lastMs) && lastMs - firstMs <= 18 * 3_600_000);
    return { padL, padR, padT, padB, plotH, plotW, min, max, y, slot, bodyW, maxVol, volumeTop, volumeH, ticks, dateTicks, gap, tickPrec, useTime };
  }, [bars, width, height, mini]);

  if (!bars.length || !chart) {
    return (
      <div className="chart-empty" style={{ minHeight: mini ? 80 : 220 }}>
        <strong>{emptyLabel}</strong>
        <span className="muted small">Nenhuma barra real foi registrada neste ativo ainda.</span>
      </div>
    );
  }

  const hoverBar = hover != null ? bars[hover] : null;
  const xFor = (i: number) => chart.padL + chart.slot * i + chart.slot / 2;
  const prevClose = hover != null && hover > 0 ? bars[hover - 1].close : null;
  const variation = hoverBar && prevClose ? ((hoverBar.close / prevClose) - 1) * 100 : null;

  return (
    <div className={`candle-wrap ${mini ? "mini" : ""}`} ref={ref}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Gráfico de candles com ${bars.length} barras, de ${fmtDate(bars[0].bucket_start)} a ${fmtDate(bars[bars.length - 1].bucket_start)}`}
        tabIndex={mini ? -1 : 0}
        onMouseMove={(e) => {
          if (mini) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const idx = Math.floor((x - chart.padL) / chart.slot);
          setHover(Math.max(0, Math.min(bars.length - 1, idx)));
        }}
        onMouseLeave={() => setHover(null)}
        onKeyDown={(e) => {
          if (mini) return;
          if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? bars.length - 1) - 1));
          if (e.key === "ArrowRight") setHover((h) => Math.min(bars.length - 1, (h ?? 0) + 1));
          if (e.key === "Escape") setHover(null);
        }}
      >
        {!mini && (
          <g>
            {chart.ticks.map((t, i) => (
              <g key={i}>
                <line x1={chart.padL} x2={width - chart.padR} y1={chart.y(t)} y2={chart.y(t)} className="chart-grid" />
                <text x={chart.padL - 8} y={chart.y(t) + 4} textAnchor="end" className="chart-axis">{fmtNum(t, chart.tickPrec)}</text>
              </g>
            ))}
            {chart.dateTicks.map((i) => (
              <text key={i} x={xFor(i)} y={height - 8} textAnchor={i === 0 ? "start" : i === bars.length - 1 ? "end" : "middle"} className="chart-axis">
                {fmtBarTick(bars[i].bucket_start, chart.useTime)}
              </text>
            ))}
            <line x1={chart.padL} x2={chart.padL} y1={chart.padT} y2={chart.padT + chart.plotH} className="chart-axis-line" />
            <line x1={chart.padL} x2={width - chart.padR} y1={chart.padT + chart.plotH} y2={chart.padT + chart.plotH} className="chart-axis-line" />
          </g>
        )}
        {bars.map((b, i) => {
          const cx = xFor(i);
          const up = b.close >= b.open;
          const flat = Math.abs(b.close - b.open) < 1e-9;
          const cls = flat ? "flat" : up ? "up" : "down";
          const top = chart.y(Math.max(b.open, b.close));
          const bottom = chart.y(Math.min(b.open, b.close));
          const bodyH = Math.max(mini ? 2 : 10, bottom - top);
          const volH = chart.volumeH ? (Math.abs(barGrossGold(b)) / chart.maxVol) * chart.volumeH : 0;
          return (
            <g key={b.bucket_start} className={`candle ${cls} ${hover === i ? "hovered" : ""}`}>
              {hover === i && !mini && <rect x={chart.padL + chart.slot * i} y={chart.padT} width={chart.slot} height={chart.plotH + chart.gap + chart.volumeH} className="candle-cross" />}
              <line x1={cx} x2={cx} y1={chart.y(b.high)} y2={chart.y(b.low)} className="candle-wick" strokeWidth={mini ? 1 : 1.4} />
              <rect x={cx - chart.bodyW / 2} y={top} width={chart.bodyW} height={bodyH} rx={mini ? 0.5 : 1.2} className="candle-body" />
              {chart.volumeH > 0 && (
                <rect x={cx - chart.bodyW / 2} y={chart.volumeTop + chart.volumeH - volH} width={chart.bodyW} height={Math.max(0, volH)} className="volume-bar" style={b.gross_gold != null ? { fill: Number(b.gross_gold) >= 0 ? "#26a69a" : "#ef5350" } : undefined} />
              )}
            </g>
          );
        })}
        {bars.length > 1 && (
          <path
            d={bars.map((b, i) => `${i ? "L" : "M"}${xFor(i).toFixed(1)},${chart.y(b.close).toFixed(1)}`).join(" ")}
            className="close-line"
            fill="none"
            strokeWidth={mini ? 1.2 : 1.5}
          />
        )}
        {!mini && chart.volumeH > 0 && (
          <text x={chart.padL - 8} y={chart.volumeTop + 10} textAnchor="end" className="chart-axis">ouro bruto</text>
        )}
      </svg>
      {!mini && hoverBar && (
        <div className="candle-tooltip" style={{ left: Math.min(Math.max(xFor(hover!) - 110, 8), Math.max(8, width - 236)), top: 10 }}>
          <strong>{fmtDate(hoverBar.bucket_start, true)}</strong>
          <div className="tooltip-grid">
            <span>Abertura</span><b>{fmtNum(hoverBar.open, 2)}</b>
            <span>Máxima</span><b>{fmtNum(hoverBar.high, 2)}</b>
            <span>Mínima</span><b>{fmtNum(hoverBar.low, 2)}</b>
            <span>Fechamento</span><b>{fmtNum(hoverBar.close, 2)}</b>
            <span>Ouro bruto</span><b>{(hoverBar.gross_gold != null && Number(hoverBar.gross_gold) > 0 ? "+" : "") + fmtNum(barGrossGold(hoverBar), 0)} gold</b>
            <span>Transações</span><b>{fmtInt(hoverBar.trade_count || 0)}</b>
            {variation != null && <><span>Variação</span><b className={variation >= 0 ? "up" : "down"}>{variation >= 0 ? "+" : ""}{fmtNum(variation, 2)}%</b></>}
          </div>
          {hoverBar.no_new_data ? <small>Barra sem nova observação</small> : null}
        </div>
      )}
      {!mini && bars.length <= 120 && (
        <details className="chart-data-table">
          <summary>Ver dados do gráfico em tabela</summary>
          <div className="table-scroll">
            <table className="data-table compact">
              <thead><tr><th>Data</th><th>Abertura</th><th>Máxima</th><th>Mínima</th><th>Fechamento</th><th>Ouro bruto (gold)</th></tr></thead>
              <tbody>
                {bars.map((b) => (
                  <tr key={b.bucket_start}>
                    <td>{fmtDate(b.bucket_start, true)}</td><td>{fmtNum(b.open, 2)}</td><td>{fmtNum(b.high, 2)}</td><td>{fmtNum(b.low, 2)}</td><td>{fmtNum(b.close, 2)}</td><td>{(b.gross_gold != null && Number(b.gross_gold) > 0 ? "+" : "") + fmtNum(barGrossGold(b), 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

export function MiniCandles({ bars, width = 132, height = 38 }: { bars: Bar[]; width?: number; height?: number }) {
  if (!bars.length) return <span className="muted small">sem série</span>;
  const min = Math.min(...bars.map((b) => b.low));
  const max = Math.max(...bars.map((b) => b.high));
  const span = max - min || 1;
  const slot = (width - 6) / bars.length;
  const y = (v: number) => 3 + ((max - v) / span) * (height - 6);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="mini-candles" aria-hidden="true">
      {bars.map((b, i) => {
        const cx = 3 + slot * i + slot / 2;
        const up = b.close >= b.open;
        const cls = Math.abs(b.close - b.open) < 1e-9 ? "flat" : up ? "up" : "down";
        const w = Math.max(1.5, Math.min(5, slot * 0.55));
        const top = y(Math.max(b.open, b.close));
        const bottom = y(Math.min(b.open, b.close));
        return (
          <g key={i} className={`candle ${cls}`}>
            <line x1={cx} x2={cx} y1={y(b.high)} y2={y(b.low)} className="candle-wick" strokeWidth="1" />
            <rect x={cx - w / 2} y={top} width={w} height={Math.max(1, bottom - top)} className="candle-body" />
          </g>
        );
      })}
    </svg>
  );
}

export function LorenzChart({ lorenz, gini }: { lorenz: Array<{ x: number; y: number }>; gini: number }) {
  const W = 560, H = 320, padL = 52, padR = 22, padT = 20, padB = 48;
  const iw = W - padL - padR, ih = H - padT - padB;
  const X = (v: number) => padL + v * iw;
  const Y = (v: number) => padT + ih - v * ih;
  const line = lorenz.map((p, i) => `${i ? "L" : "M"}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(" ");
  const area = `${line} L ${X(1)},${Y(0)} L ${X(0)},${Y(0)} Z`;
  const half = [...lorenz].reverse().find((p) => p.x <= 0.5) ?? { x: 0.5, y: 0 };
  return (
    <div className="chart-svg-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" role="img" aria-label={`Curva de Lorenz. Coeficiente de Gini ${gini.toFixed(3)}. Os 50% mais pobres detêm ${fmtPct(half.y * 100)} da riqueza observada.`}>
        <defs>
          <linearGradient id="lorenzFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={X(t)} x2={X(t)} y1={Y(0)} y2={Y(1)} className="chart-grid" />
            <line x1={X(0)} x2={X(1)} y1={Y(t)} y2={Y(t)} className="chart-grid" />
            <text x={X(t)} y={Y(0) + 18} textAnchor="middle" className="chart-axis">{Math.round(t * 100)}%</text>
            <text x={X(0) - 9} y={Y(t) + 4} textAnchor="end" className="chart-axis">{Math.round(t * 100)}%</text>
          </g>
        ))}
        <line x1={X(0)} y1={Y(0)} x2={X(1)} y2={Y(1)} className="equality-line" />
        <path d={area} fill="url(#lorenzFill)" />
        <path d={line} className="lorenz-line" />
        <line x1={X(0.5)} x2={X(0.5)} y1={Y(0)} y2={Y(half.y)} className="annotation-line" />
        <circle cx={X(0.5)} cy={Y(half.y)} r="4" className="annotation-dot" />
        <text x={X(0.5) + 10} y={Y(half.y) - 10} className="annotation-text">50% mais pobres = {fmtPct(half.y * 100)}</text>
        <text x={X(0.5)} y={H - 8} textAnchor="middle" className="chart-axis">população acumulada (mais pobre → mais rica)</text>
        <text x={14} y={Y(0.5)} textAnchor="middle" transform={`rotate(-90 14 ${Y(0.5)})`} className="chart-axis">riqueza acumulada</text>
      </svg>
    </div>
  );
}

export function DistributionChart({ buckets }: { buckets: Array<{ label: string; count: number }> }) {
  const W = 560, H = 320, padL = 48, padR = 16, padT = 20, padB = 52;
  const iw = W - padL - padR, ih = H - padT - padB;
  const max = Math.max(1, ...buckets.map((b) => b.count));
  const logMax = Math.log10(max + 1);
  const Y = (count: number) => padT + ih - (Math.log10(count + 1) / logMax) * ih;
  const slot = iw / buckets.length;
  const barW = slot * 0.56;
  return (
    <div className="chart-svg-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" role="img" aria-label="Distribuição de jogadores por faixa de riqueza em escala logarítmica">
        {Array.from({ length: Math.ceil(logMax) + 1 }, (_, e) => {
          const c = Math.pow(10, e) - 1;
          if (c > max) return null;
          return (
            <g key={e}>
              <line x1={padL} x2={W - padR} y1={Y(c)} y2={Y(c)} className="chart-grid" />
              <text x={padL - 8} y={Y(c) + 4} textAnchor="end" className="chart-axis">{fmtInt(c)}</text>
            </g>
          );
        })}
        {buckets.map((b, i) => {
          const cx = padL + slot * i + slot / 2;
          const top = Y(b.count);
          const h = Math.max(0, Y(0) - top);
          return (
            <g key={b.label}>
              <rect x={cx - barW / 2} y={top} width={barW} height={h} rx="2" className="dist-bar">
                <title>{b.label}: {fmtInt(b.count)} jogadores</title>
              </rect>
              {b.count > 0 && <text x={cx} y={top - 6} textAnchor="middle" className="bar-label">{fmtInt(b.count)}</text>}
              <text x={cx} y={H - 28} textAnchor="middle" className="chart-axis">{b.label}</text>
            </g>
          );
        })}
        <text x={padL + iw / 2} y={H - 8} textAnchor="middle" className="chart-axis">faixa de saldo virtual (gold)</text>
        <text x={14} y={padT + ih / 2} textAnchor="middle" transform={`rotate(-90 14 ${padT + ih / 2})`} className="chart-axis">jogadores (escala log)</text>
      </svg>
    </div>
  );
}

export function LineChart({
  data,
  height = 250,
  color = "var(--accent)",
  format = (v: number) => fmtNum(v, 1),
  label = "Série"
}: {
  data: Array<{ ts: string; value: number }>;
  height?: number;
  color?: string;
  format?: (v: number) => string;
  label?: string;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  if (!data.length) return <div className="chart-empty">Sem série histórica.</div>;
  const padL = 62, padR = 18, padT = 18, padB = 34;
  const iw = Math.max(40, width - padL - padR), ih = height - padT - padB;
  const vals = data.map((d) => d.value);
  let min = Math.min(...vals), max = Math.max(...vals);
  if (min === max) { min -= Math.max(1, Math.abs(min) * 0.01); max += Math.max(1, Math.abs(max) * 0.01); }
  const pad = (max - min) * 0.1; min -= pad; max += pad;
  const X = (i: number) => data.length === 1 ? padL + iw / 2 : padL + (i / (data.length - 1)) * iw;
  const Y = (v: number) => padT + ((max - v) / (max - min)) * ih;
  const line = data.map((d, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(d.value).toFixed(1)}`).join(" ");
  const area = `${line} L ${X(data.length - 1)},${padT + ih} L ${X(0)},${padT + ih} Z`;
  return (
    <div ref={ref} className="line-chart-wrap">
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="chart-svg" role="img" aria-label={label}>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const v = min + (max - min) * t;
          return (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={Y(v)} y2={Y(v)} className="chart-grid" />
              <text x={padL - 8} y={Y(v) + 4} textAnchor="end" className="chart-axis">{format(v)}</text>
            </g>
          );
        })}
        <path d={area} fill={color} opacity="0.08" />
        <path d={line} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        {data.map((d, i) => (
          <g key={d.ts}>
            <circle cx={X(i)} cy={Y(d.value)} r="3.2" fill="var(--paper)" stroke={color} strokeWidth="2">
              <title>{fmtDate(d.ts)}: {format(d.value)}</title>
            </circle>
            {(data.length <= 5 || i === 0 || i === data.length - 1) && (
              <text x={X(i)} y={height - 10} textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"} className="chart-axis">{fmtDateShort(d.ts)}</text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}
