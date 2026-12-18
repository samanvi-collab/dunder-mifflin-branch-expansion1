import { useMemo } from 'react';
import type {
  BranchNetworkSample,
  NetworkCongestionThresholds,
} from '../../types/networkResilience';

interface NetworkLatencyLossChartProps {
  samples: BranchNetworkSample[];
  thresholds: NetworkCongestionThresholds;
  branchLabel: string;
}

function formatShortTime(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ts));
}

export function NetworkLatencyLossChart({
  samples,
  thresholds,
  branchLabel,
}: NetworkLatencyLossChartProps) {
  const ordered = useMemo(() => {
    return [...samples].sort((a, b) => a.timestamp - b.timestamp).slice(-18);
  }, [samples]);

  const width = 680;
  const height = 220;
  const padLeft = 52;
  const padRight = 46;
  const padTop = 18;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxLatencyY = Math.max(
    thresholds.latencyCriticalMs + 100,
    ...ordered.map((s) => s.latencyMs),
    500
  );

  const getLatY = (ms: number) => {
    const ratio = Math.max(0, Math.min(1, ms / maxLatencyY));
    return padTop + plotH - ratio * plotH;
  };

  const getLossY = (pct: number) => {
    const ratio = Math.max(0, Math.min(1, pct / 100));
    return padTop + plotH - ratio * plotH;
  };

  const points = useMemo(() => {
    if (ordered.length === 0) return [];
    const span = Math.max(1, ordered.length - 1);
    return ordered.map((sample, index) => ({
      sample,
      x: ordered.length === 1 ? padLeft + plotW / 2 : padLeft + (index / span) * plotW,
      yLat: getLatY(sample.latencyMs),
      yLoss: getLossY(sample.packetLossPct),
    }));
  }, [ordered, plotW, maxLatencyY]);

  const latPolyline = points.map((p) => `${p.x.toFixed(1)},${p.yLat.toFixed(1)}`).join(' ');
  const lossPolyline = points.map((p) => `${p.x.toFixed(1)},${p.yLoss.toFixed(1)}`).join(' ');

  const warnLatY = getLatY(thresholds.latencyWarningMs);
  const critLatY = getLatY(thresholds.latencyCriticalMs);

  return (
    <section className="na-glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-[#1E1B1A]">
            Latency &amp; Packet-Loss Telemetry · {branchLabel}
          </h2>
          <p className="text-xs text-[#6E655F]">
            Round-trip latency (ms) and packet loss (%) against warning ({thresholds.latencyWarningMs}{' '}
            ms) and critical ({thresholds.latencyCriticalMs} ms) thresholds
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#5C534E]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#2B7A5B]" />
            Real HTTP Probe
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#9F6B74]" />
            Simulated Demo
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-[#8A6A9E]" />
            Loss %
          </span>
        </div>
      </div>

      {ordered.length === 0 ? (
        <div className="h-52 rounded-2xl na-glass-subpanel flex items-center justify-center text-center px-4">
          <p className="text-xs text-[#6E655F]">
            No network telemetry recorded yet for this branch. Run a real RTT probe or trigger a
            simulated congestion drill.
          </p>
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full min-w-[460px] h-auto"
            role="img"
            aria-label={`Network latency and packet loss chart for ${branchLabel}`}
          >
            {[0, 0.5, 1].map((fraction) => {
              const msVal = Math.round(maxLatencyY * fraction);
              const y = getLatY(msVal);
              const lossLabel = `${Math.round(fraction * 100)}%`;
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
                    {msVal}ms
                  </text>
                  <text
                    x={padLeft + plotW + 8}
                    y={y + 4}
                    textAnchor="start"
                    className="fill-[#8A6A9E] text-[10px] font-mono"
                  >
                    {lossLabel}
                  </text>
                </g>
              );
            })}

            <line
              x1={padLeft}
              y1={warnLatY}
              x2={padLeft + plotW}
              y2={warnLatY}
              stroke="#B4691E"
              strokeOpacity="0.55"
              strokeWidth="1.2"
              strokeDasharray="4 4"
            />
            <line
              x1={padLeft}
              y1={critLatY}
              x2={padLeft + plotW}
              y2={critLatY}
              stroke="#B83B4B"
              strokeOpacity="0.7"
              strokeWidth="1.2"
              strokeDasharray="4 4"
            />

            {points.length > 1 && (
              <>
                <polyline
                  fill="none"
                  stroke="#9F6B74"
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={latPolyline}
                />
                <polyline
                  fill="none"
                  stroke="#8A6A9E"
                  strokeWidth="1.8"
                  strokeDasharray="3 3"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={lossPolyline}
                />
              </>
            )}

            {points.map((pt, idx) => {
              const showLabel =
                idx === 0 || idx === points.length - 1 || idx === Math.floor(points.length / 2);
              const color = pt.sample.isRealMeasurement ? '#2B7A5B' : '#9F6B74';
              return (
                <g key={pt.sample.sampleId}>
                  <circle
                    cx={pt.x}
                    cy={pt.yLat}
                    r="4"
                    fill={color}
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  >
                    <title>
                      {`${pt.sample.branchId} · ${pt.sample.latencyMs}ms · ${pt.sample.packetLossPct}% loss · ${
                        pt.sample.isRealMeasurement ? pt.sample.origin : 'Simulated'
                      } · ${formatShortTime(pt.sample.timestamp)}`}
                    </title>
                  </circle>
                  {showLabel && (
                    <text
                      x={pt.x}
                      y={height - 10}
                      textAnchor="middle"
                      className="fill-[#7D6C69] text-[10px] font-mono"
                    >
                      {formatShortTime(pt.sample.timestamp)}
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
