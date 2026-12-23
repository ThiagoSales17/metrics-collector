import { useEffect, useMemo, useRef, useState } from "react";
import {
  ColorType,
  CrosshairMode,
  LineStyle,
  PriceScaleMode,
  createChart,
  type IChartApi,
  type UTCTimestamp
} from "lightweight-charts";

export type ChartBar = {
  bucket_start: string;
  open: number;
  high: number;
  low: number;
  close: number;
  gross_gold?: number | null;
  volume_gold?: number;
  volume_units?: number;
  trade_count?: number;
  observation_count?: number;
  no_new_data?: number;
};

export type ChartOverlays = {
  volume: boolean;
  sma: number[];
  ema: number[];
  bollinger: boolean;
  rsi: boolean;
  macd: boolean;
  logScale: boolean;
};

export const DEFAULT_OVERLAYS: ChartOverlays = {
  volume: true,
  sma: [],
  ema: [],
  bollinger: false,
  rsi: false,
  macd: false,
  logScale: false
};

const COLORS = {
  bg: "#000000",
  grid: "#151515",
  border: "#242424",
  text: "#9a9a9a",
  strong: "#ffffff",
  up: "#26a69a",
  down: "#ef5350",
  ma: ["#ffffff", "#c5cad3", "#9aa2ae", "#737b87"],
  bollMid: "#c5cad3",
  bollBand: "#69717e"
};

function barGrossGold(b: ChartBar): number {
  return b.gross_gold != null ? Number(b.gross_gold) : Number(b.volume_gold || 0);
}

function barHasGrossGold(b: ChartBar): boolean {
  return b.gross_gold != null ? Number(b.gross_gold) !== 0 : (Number(b.volume_gold || 0) > 0 || Number(b.trade_count || 0) > 0);
}

function toTime(ts: string): UTCTimestamp {
  return Math.floor(Date.parse(ts) / 1000) as UTCTimestamp;
}

function chartOptions(height: number, showTimeScale: boolean, logScale = false) {
  return {
    width: 600,
    height,
    layout: {
      background: { type: ColorType.Solid, color: COLORS.bg },
      textColor: COLORS.text,
      fontFamily: "'JetBrains Mono', monospace",
      fontSize: 11,
      attributionLogo: false
    },
    grid: {
      vertLines: { color: COLORS.grid },
      horzLines: { color: COLORS.grid }
    },
    rightPriceScale: {
      borderColor: COLORS.border,
      scaleMargins: { top: 0.08, bottom: 0.08 }
    },
    timeScale: {
      borderColor: COLORS.border,
      timeVisible: true,
      secondsVisible: false,
      visible: showTimeScale
    },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: { color: "#4a5361", width: 1 as const, style: LineStyle.Dashed, labelBackgroundColor: "#2a313c" },
      horzLine: { color: "#4a5361", width: 1 as const, style: LineStyle.Dashed, labelBackgroundColor: "#2a313c" }
    },
    handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
    handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
    localization: {
      priceFormatter: (price: number) => price.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    }
  };
}

export function MarketChart({
  bars,
  indicators,
  overlays,
  height = 460,
  compact = false,
  emptyLabel = "Sem barras para este ativo neste período."
}: {
  bars: ChartBar[];
  indicators?: any;
  overlays: ChartOverlays;
  height?: number;
  compact?: boolean;
  emptyLabel?: string;
}) {
  const mainRef = useRef<HTMLDivElement | null>(null);
  const rsiRef = useRef<HTMLDivElement | null>(null);
  const macdRef = useRef<HTMLDivElement | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const hasVolume = useMemo(() => overlays.volume && Boolean(indicators?.volume?.available) && bars.some(barHasGrossGold), [bars, indicators, overlays.volume]);
  const rsiPoints = useMemo(() => overlays.rsi && indicators?.rsi?.available ? indicators.rsi.points : [], [indicators, overlays.rsi]);
  const macdPoints = useMemo(() => overlays.macd && indicators?.macd?.available ? indicators.macd.points : [], [indicators, overlays.macd]);
  const showRsi = rsiPoints.length > 0;
  const showMacd = macdPoints.length > 0;

  const overlaySummary = useMemo(() => {
    const labels: string[] = [];
    for (const p of overlays.sma) {
      const found = indicators?.sma?.find((s: any) => s.period === p);
      if (found?.available) labels.push(`SMA ${p}`);
    }
    for (const p of overlays.ema) {
      const found = indicators?.ema?.find((s: any) => s.period === p);
      if (found?.available) labels.push(`EMA ${p}`);
    }
    if (overlays.bollinger && indicators?.bollinger?.available) labels.push("Bollinger 20,2");
    if (hasVolume) labels.push("Ouro bruto");
    if (showRsi) labels.push("RSI 14");
    if (showMacd) labels.push("MACD 12,26,9");
    return labels;
  }, [indicators, overlays, hasVolume, showRsi, showMacd]);

  useEffect(() => {
    if (!mainRef.current || !bars.length) return;
    const charts: IChartApi[] = [];
    let disposed = false;
    let syncing = false;

    const main = createChart(mainRef.current, chartOptions(compact ? height : height, !compact, overlays.logScale));
    charts.push(main);
    if (overlays.logScale) {
      main.priceScale("right").applyOptions({ mode: PriceScaleMode.Logarithmic });
    }
    main.priceScale("right").applyOptions({ scaleMargins: hasVolume ? { top: 0.06, bottom: 0.24 } : { top: 0.06, bottom: 0.06 } });

    const candleSeries = main.addCandlestickSeries({
      upColor: COLORS.up,
      downColor: COLORS.down,
      borderVisible: false,
      wickUpColor: COLORS.up,
      wickDownColor: COLORS.down,
      priceFormat: { type: "price", precision: 2, minMove: 0.01 }
    });
    candleSeries.setData(bars.map((b) => ({
      time: toTime(b.bucket_start),
      open: Number(b.open),
      high: Number(b.high),
      low: Number(b.low),
      close: Number(b.close)
    })));

    if (hasVolume) {
      const volumeSeries = main.addHistogramSeries({
        priceFormat: { type: "volume" },
        priceScaleId: "volume",
        lastValueVisible: false,
        priceLineVisible: false
      });
      volumeSeries.setData(bars.map((b) => {
        const gross = barGrossGold(b);
        const color = b.gross_gold != null
          ? (gross >= 0 ? "rgba(38,166,154,0.55)" : "rgba(239,83,80,0.55)")
          : (b.close >= b.open ? "rgba(38,166,154,0.55)" : "rgba(239,83,80,0.55)");
        return { time: toTime(b.bucket_start), value: Math.abs(gross), color };
      }));
      volumeSeries.priceScale().applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    }

    const addLineOverlay = (points: Array<{ ts: string; value: number }>, color: string, width: 1 | 2 | 3 | 4 = 2, style: LineStyle = LineStyle.Solid) => {
      if (!points?.length) return;
      const line = main.addLineSeries({
        color,
        lineWidth: width,
        lineStyle: style,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false
      });
      line.setData(points.map((p) => ({ time: toTime(p.ts), value: Number(p.value) })));
    };

    overlays.sma.forEach((period, idx) => {
      const found = indicators?.sma?.find((s: any) => s.period === period);
      if (found?.available) addLineOverlay(found.points, COLORS.ma[idx % COLORS.ma.length], 2, LineStyle.Solid);
    });
    overlays.ema.forEach((period, idx) => {
      const found = indicators?.ema?.find((s: any) => s.period === period);
      if (found?.available) addLineOverlay(found.points, COLORS.ma[(idx + 1) % COLORS.ma.length], 2, LineStyle.Dashed);
    });

    if (overlays.bollinger && indicators?.bollinger?.available) {
      const pts = indicators.bollinger.points || [];
      const upper = main.addLineSeries({ color: COLORS.bollBand, lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
      const middle = main.addLineSeries({ color: COLORS.bollMid, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
      const lower = main.addLineSeries({ color: COLORS.bollBand, lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
      upper.setData(pts.map((p: any) => ({ time: toTime(p.ts), value: p.upper })));
      middle.setData(pts.map((p: any) => ({ time: toTime(p.ts), value: p.middle })));
      lower.setData(pts.map((p: any) => ({ time: toTime(p.ts), value: p.lower })));
    }

    const timeToIndex = new Map<number, number>();
    bars.forEach((b, i) => timeToIndex.set(Math.floor(Date.parse(b.bucket_start) / 1000), i));
    if (!compact) {
      main.subscribeCrosshairMove((param) => {
        if (!param.time) { setHoverIndex(null); return; }
        const idx = timeToIndex.get(Number(param.time));
        setHoverIndex(idx ?? null);
      });
    }

    if (showRsi && rsiRef.current) {
      const rsiChart = createChart(rsiRef.current, chartOptions(130, false));
      charts.push(rsiChart);
      rsiChart.priceScale("right").applyOptions({ scaleMargins: { top: 0.12, bottom: 0.12 } });
      const series = rsiChart.addLineSeries({ color: COLORS.strong, lineWidth: 2, priceLineVisible: false, lastValueVisible: true, crosshairMarkerRadius: 3 });
      series.setData(rsiPoints.map((p: any) => ({ time: toTime(p.ts), value: Number(p.value) })));
      series.createPriceLine({ price: 70, color: "#3d4653", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "70" });
      series.createPriceLine({ price: 30, color: "#3d4653", lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "30" });
    }

    if (showMacd && macdRef.current) {
      const macdChart = createChart(macdRef.current, chartOptions(148, !showRsi));
      charts.push(macdChart);
      const hist = macdChart.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false });
      const validHist = macdPoints.filter((p: any) => p.histogram != null);
      hist.setData(validHist.map((p: any) => ({
        time: toTime(p.ts),
        value: Number(p.histogram),
        color: Number(p.histogram) >= 0 ? "rgba(38,166,154,0.55)" : "rgba(239,83,80,0.55)"
      })));
      const macdLine = macdChart.addLineSeries({ color: COLORS.strong, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
      macdLine.setData(macdPoints.map((p: any) => ({ time: toTime(p.ts), value: Number(p.macd) })));
      const signalLine = macdChart.addLineSeries({ color: COLORS.ma[1], lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
      signalLine.setData(macdPoints.filter((p: any) => p.signal != null).map((p: any) => ({ time: toTime(p.ts), value: Number(p.signal) })));
    }

    charts.forEach((c) => c.timeScale().fitContent());
    charts.forEach((source) => {
      source.timeScale().subscribeVisibleLogicalRangeChange((range) => {
        if (!range || syncing) return;
        syncing = true;
        charts.forEach((target) => {
          if (target !== source) target.timeScale().setVisibleLogicalRange(range);
        });
        syncing = false;
      });
    });

    const container = mainRef.current;
    const resize = new ResizeObserver(() => {
      if (disposed || !container) return;
      const width = Math.max(220, container.clientWidth);
      charts.forEach((c) => c.applyOptions({ width }));
      charts.forEach((c) => c.timeScale().fitContent());
    });
    resize.observe(container);

    return () => {
      disposed = true;
      resize.disconnect();
      charts.forEach((c) => c.remove());
    };
  }, [bars, indicators, overlays, height, compact, hasVolume, showRsi, showMacd, rsiPoints, macdPoints]);

  const activeBar = bars[hoverIndex ?? bars.length - 1] || null;
  const prevClose = hoverIndex != null && hoverIndex > 0 ? bars[hoverIndex - 1].close : null;
  const variation = activeBar && prevClose ? ((activeBar.close / prevClose) - 1) * 100 : null;

  if (!bars.length) {
    return (
      <div className="tv-chart-empty" style={{ minHeight: compact ? 260 : 360 }}>
        <strong>{emptyLabel}</strong>
        <span>Nenhuma barra real foi observada neste período/timeframe. O gráfico não interpola datas sem coleta.</span>
      </div>
    );
  }

  return (
    <div className={`tv-chart ${compact ? "is-compact" : ""}`}>
      {!compact && (
        <div className="tv-chart-legend" aria-live="polite">
          <span className="tv-legend-date">{activeBar ? new Date(activeBar.bucket_start).toLocaleString("pt-BR", { timeZone: "UTC", dateStyle: "short", timeStyle: "short" }) + " UTC" : ""}</span>
          {activeBar && (
            <>
              <span>A <b>{activeBar.open.toFixed(2)}</b></span>
              <span>M <b>{activeBar.high.toFixed(2)}</b></span>
              <span>m <b>{activeBar.low.toFixed(2)}</b></span>
              <span>F <b>{activeBar.close.toFixed(2)}</b></span>
              {variation != null && <span className={variation >= 0 ? "up" : "down"}>{(variation >= 0 ? "+" : "") + variation.toFixed(2)}%</span>}
              {hasVolume && (
                <span>Ouro bruto <b>{(activeBar.gross_gold != null && Number(activeBar.gross_gold) > 0 ? "+" : "") + barGrossGold(activeBar).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} gold</b></span>
              )}
              <span className="tv-legend-obs">{activeBar.observation_count || 1} obs.</span>
            </>
          )}
          {overlaySummary.length > 0 && <span className="tv-legend-indicators">{overlaySummary.join(" · ")}</span>}
        </div>
      )}
      <div ref={mainRef} className="tv-chart-canvas" style={{ height }} />
      {showRsi && (
        <div className="tv-chart-pane">
          <span className="tv-pane-label">RSI 14</span>
          <div ref={rsiRef} style={{ height: 130 }} />
        </div>
      )}
      {showMacd && (
        <div className="tv-chart-pane">
          <span className="tv-pane-label">MACD 12, 26, 9</span>
          <div ref={macdRef} style={{ height: 148 }} />
        </div>
      )}
    </div>
  );
}
