import { useMemo, useState } from 'react';
import { SENSOR_METADATA, type MonitoringReading, type SensorType } from '../types/monitoring';

interface SensorTrendChartProps {
  sensorType: SensorType;
  readings: MonitoringReading[];
  threshold: number;
}

const CHART_PALETTE: Record<SensorType, string> = {
  temperature: '#B85C4D',
  humidity: '#4F7E99',
  occupancy: '#8A6A9E',
  electricity: '#2B7A5B',
};

function formatShortTime(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ts));
}

export function SensorTrendChart({ sensorType, readings, threshold }: SensorTrendChartProps) {
  const meta = SENSOR_METADATA[sensorType];
  const strokeColor = CHART_PALETTE[sensorType];
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const series = useMemo(() => {
    return readings
      .filter((r) => r.sensorType === sensorType)
      .slice(0, 14)
      .sort((a, b) => a.timestamp - b.timestamp);
  }, [readings, sensorType]);

  const width = 440;
  const height = 165;
  const padLeft = 40;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { minY, maxY, points, thresholdY } = useMemo(() => {
    const values = series.map((s) => s.value);
    const rawMin = values.length > 0 ? Math.min(...values, threshold) : 0;
    const rawMax = values.length > 0 ? Math.max(...values, threshold) : threshold;
    const span = Math.max(rawMax - rawMin, sensorType === 'occupancy' ? 6 : 4);
    const computedMin = Math.max(meta.minValid, rawMin - span * 0.18);
    const computedMax = Math.min(meta.maxValid, rawMax + span * 0.22);
    const safeRange = Math.max(computedMax - computedMin, 1);

    const toY = (v: number) => padTop + plotH - ((v - computedMin) / safeRange) * plotH;
    const toX = (idx: number) =>
      series.length <= 1 ? padLeft + plotW / 2 : padLeft + (idx / (series.length - 1)) * plotW;

    const pts = series.map((item, idx) => ({
      x: toX(idx),
      y: toY(item.value),
      reading: item,
    }));

    return {
      minY: computedMin,
      maxY: computedMax,
      points: pts,
      thresholdY: toY(threshold),
    };
  }, [series, threshold, sensorType, meta.minValid, meta.maxValid, plotH, plotW]);

  const linePath = useMemo(() => {
    if (points.length === 0) return '';
    return points
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(' ');
  }, [points]);

  const areaPath = useMemo(() => {
    if (points.length === 0) return '';
    const bottomY = (padTop + plotH).toFixed(1);
    return `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${bottomY} L ${points[0].x.toFixed(1)} ${bottomY} Z`;
  }, [linePath, points, plotH]);

  const latest = series[series.length - 1] ?? null;
  const activePoint = hoveredIdx !== null && points[hoveredIdx] ? points[hoveredIdx] : null;
  const isBreached = latest !== null && latest.value > threshold;
  const gradId = `na-sensor-area-${sensorType}`;

  return (
    <section className="na-glass-panel na-card-hover rounded-3xl p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: strokeColor }}
              aria-hidden="true"
            />
            <h3 className="text-sm font-semibold text-[#1E1B1A]">{meta.label} Trend</h3>
          </div>
          <p className="mt-0.5 text-[11px] text-[#6E655F] font-mono tabular-nums">
            Threshold: {threshold} {meta.unit}
          </p>
        </div>

        <div className="text-right">
          <p
            className={`text-base font-bold font-mono tabular-nums ${
              isBreached ? 'text-[#B83B4B]' : 'text-[#1E1B1A]'
            }`}
          >
            {latest ? `${latest.value} ${meta.unit}` : '—'}
          </p>
          <span className="text-[10px] font-mono text-[#B4691E]">
            {latest?.dataSource === 'actual_sensor' ? 'Actual Sensor' : 'Simulated (Demo)'}
          </span>
        </div>
      </div>

      {series.length === 0 ? (
        <div className="mt-4 h-[155px] flex items-center justify-center rounded-2xl bg-[#FAF6F0]/75 border border-dashed border-[#1E1B1A]/15 text-xs text-[#6E655F]">
          No readings recorded for this filter yet.
        </div>
      ) : (
        <div className="mt-3">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-44 overflow-visible"
            role="img"
            aria-label={`${meta.label} over time chart`}
          >
            <defs>
              <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
                <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Horizontal grid lines */}
            {[0, 0.5, 1].map((ratio) => {
              const y = padTop + ratio * plotH;
              const val = maxY - ratio * (maxY - minY);
              return (
                <g key={ratio}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={width - padRight}
                    y2={y}
                    stroke="rgba(30, 27, 26, 0.08)"
                    strokeDasharray="3 3"
                    strokeWidth="1"
                  />
                  <text
                    x={padLeft - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-[#7C736D] text-[10px] font-mono"
                  >
                    {sensorType === 'occupancy' ? Math.round(val) : val.toFixed(0)}
                  </text>
                </g>
              );
            })}

            {/* Threshold indicator line */}
            <line
              x1={padLeft}
              y1={thresholdY}
              x2={width - padRight}
              y2={thresholdY}
              stroke="#B83B4B"
              strokeDasharray="5 4"
              strokeWidth="1.25"
            />
            <text
              x={width - padRight}
              y={Math.max(12, thresholdY - 4)}
              textAnchor="end"
              className="fill-[#B83B4B] text-[9px] font-mono font-semibold"
            >
              Limit {threshold}
              {meta.unit}
            </text>

            {/* Soft Area fill */}
            <path d={areaPath} fill={`url(#${gradId})`} />

            {/* Curve */}
            <path
              d={linePath}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Data points */}
            {points.map((pt, idx) => {
              const breached = pt.reading.value > threshold;
              const isHovered = hoveredIdx === idx;
              return (
                <g key={pt.reading.readingId}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isHovered ? 5.5 : 3.4}
                    fill={breached ? '#B83B4B' : strokeColor}
                    stroke="#FFFDF9"
                    strokeWidth="1.5"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  />
                </g>
              );
            })}

            {/* X-axis timestamps */}
            <text
              x={padLeft}
              y={height - 6}
              textAnchor="start"
              className="fill-[#7C736D] text-[10px] font-mono"
            >
              {formatShortTime(series[0].timestamp)}
            </text>
            {series.length > 1 && (
              <text
                x={width - padRight}
                y={height - 6}
                textAnchor="end"
                className="fill-[#7C736D] text-[10px] font-mono"
              >
                {formatShortTime(series[series.length - 1].timestamp)}
              </text>
            )}
          </svg>

          <div className="mt-1 flex items-center justify-between text-[11px] text-[#6E655F] min-h-[18px]">
            {activePoint ? (
              <span className="font-mono text-[#9F6B74] font-medium tabular-nums">
                {activePoint.reading.branchId} · {activePoint.reading.value} {meta.unit} at{' '}
                {formatShortTime(activePoint.reading.timestamp)} ({activePoint.reading.readingId})
              </span>
            ) : (
              <span>Showing last {series.length} readings · Hover a point to inspect</span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
