import { useMemo } from 'react';
import type { PaperStockReading, PaperSupplyThresholds } from '../../types/paperSupply';

interface PaperStockTrendChartProps {
  readings: PaperStockReading[];
  thresholds: PaperSupplyThresholds;
  branchLabel: string;
}

function formatShortTime(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ts));
}

export function PaperStockTrendChart({
  readings,
  thresholds,
  branchLabel,
}: PaperStockTrendChartProps) {
  const ordered = useMemo(() => {
    return [...readings].sort((a, b) => a.timestamp - b.timestamp).slice(-18);
  }, [readings]);

  const width = 680;
  const height = 220;
  const padLeft = 52;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxY = Math.max(thresholds.maxCapacitySheets, ...ordered.map((r) => r.sheetsRemaining), 1000);

  const getY = (val: number) => {
    const ratio = Math.max(0, Math.min(1, val / maxY));
    return padTop + plotH - ratio * plotH;
  };

  const points = useMemo(() => {
    if (ordered.length === 0) return [];
    const span = Math.max(1, ordered.length - 1);
    return ordered.map((reading, index) => ({
      reading,
      x: ordered.length === 1 ? padLeft + plotW / 2 : padLeft + (index / span) * plotW,
      y: getY(reading.sheetsRemaining),
    }));
  }, [ordered, plotW, maxY]);

  const polylinePoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPoints =
    points.length > 0
      ? `${points[0].x.toFixed(1)},${(padTop + plotH).toFixed(1)} ${polylinePoints} ${points[
          points.length - 1
        ].x.toFixed(1)},${(padTop + plotH).toFixed(1)}`
      : '';

  const lowLineY = getY(thresholds.lowStockSheets);
  const medLineY = getY(thresholds.mediumStockSheets);

  return (
    <section className="na-glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-[#1E1B1A]">
            Historical Paper Stock Trajectory · {branchLabel}
          </h2>
          <p className="text-xs text-[#6E655F]">
            Chronological tray sheet counts plotted against Low ({thresholds.lowStockSheets}) and
            Medium ({thresholds.mediumStockSheets}) thresholds
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#5C534E]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#2B7A5B]" />
            Hardware / Gateway
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#9F6B74]" />
            Simulated Demo
          </span>
        </div>
      </div>

      {ordered.length === 0 ? (
        <div className="h-52 rounded-2xl na-glass-subpanel flex items-center justify-center text-center px-4">
          <p className="text-xs text-[#6E655F]">
            No paper telemetry recorded yet for this branch. Trigger a simulated reading or send an
            ESP32 / Node-RED payload to populate the trend line.
          </p>
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full min-w-[460px] h-auto"
            role="img"
            aria-label={`Paper stock chart for ${branchLabel}`}
          >
            <defs>
              <linearGradient id="paperAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#9F6B74" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#9F6B74" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Horizontal reference grid */}
            {[0, 0.5, 1].map((fraction) => {
              const val = Math.round(maxY * fraction);
              const y = getY(val);
              return (
                <g key={fraction}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={padLeft + plotW}
                    y2={y}
                    stroke="#1E1B1A"
                    strokeOpacity="0.08"
                    strokeWidth="1"
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-[#7D6C69] text-[10px] font-mono"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Medium Threshold Line */}
            <line
              x1={padLeft}
              y1={medLineY}
              x2={padLeft + plotW}
              y2={medLineY}
              stroke="#B4691E"
              strokeOpacity="0.55"
              strokeWidth="1.25"
              strokeDasharray="4 4"
            />
            {/* Low Threshold Line */}
            <line
              x1={padLeft}
              y1={lowLineY}
              x2={padLeft + plotW}
              y2={lowLineY}
              stroke="#B83B4B"
              strokeOpacity="0.7"
              strokeWidth="1.25"
              strokeDasharray="4 4"
            />

            {areaPoints && <polygon points={areaPoints} fill="url(#paperAreaGrad)" />}
            {points.length > 1 && (
              <polyline
                fill="none"
                stroke="#9F6B74"
                strokeWidth="2.4"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={polylinePoints}
              />
            )}

            {points.map((pt, idx) => {
              const showLabel =
                idx === 0 || idx === points.length - 1 || idx === Math.floor(points.length / 2);
              const fillColor = pt.reading.isHardwareVerified ? '#2B7A5B' : '#9F6B74';
              return (
                <g key={pt.reading.readingId}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="4"
                    fill={fillColor}
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  >
                    <title>
                      {`${pt.reading.branchId} · ${pt.reading.sheetsRemaining} sheets (${pt.reading.stockStatus}) · ${
                        pt.reading.isHardwareVerified ? pt.reading.origin : 'Simulated'
                      } · ${formatShortTime(pt.reading.timestamp)}`}
                    </title>
                  </circle>
                  {showLabel && (
                    <text
                      x={pt.x}
                      y={height - 10}
                      textAnchor="middle"
                      className="fill-[#7D6C69] text-[10px] font-mono"
                    >
                      {formatShortTime(pt.reading.timestamp)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </section>
  );
}
