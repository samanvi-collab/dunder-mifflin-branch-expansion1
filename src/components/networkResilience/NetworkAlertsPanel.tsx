import { AlertOctagon, AlertTriangle, CheckCheck, Layers, Radio } from 'lucide-react';
import { useState } from 'react';
import type { NetworkCongestionAlert } from '../../types/networkResilience';

interface NetworkAlertsPanelProps {
  alerts: NetworkCongestionAlert[];
  onAcknowledgeAlert: (alertId: string) => void;
  onAcknowledgeAll: () => void;
}

function formatTime(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(ts));
}

export function NetworkAlertsPanel({
  alerts,
  onAcknowledgeAlert,
  onAcknowledgeAll,
}: NetworkAlertsPanelProps) {
  const [sourceFilter, setSourceFilter] = useState<'all' | 'real' | 'simulation'>('all');

  const filtered = alerts.filter((a) => {
    if (sourceFilter === 'real') return a.isRealMeasurement;
    if (sourceFilter === 'simulation') return !a.isRealMeasurement;
    return true;
  });

  const unacked = filtered.filter((a) => !a.acknowledged).length;

  return (
    <section className="na-glass-panel rounded-3xl overflow-hidden">
      <div className="px-5 py-4 border-b border-[#1E1B1A]/8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#1E1B1A]">
            Network Congestion &amp; Outage Alerts ({filtered.length})
          </h2>
          <p className="text-xs text-[#6E655F]">
            Real HTTP/browser link alerts are kept strictly isolated from simulated congestion
            drills.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-[#FAF6F0] border border-[#1E1B1A]/8 rounded-xl">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'real', label: 'Real Probes' },
                { id: 'simulation', label: 'Simulated' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSourceFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg cursor-pointer transition-colors ${
                  sourceFilter === tab.id
                    ? 'bg-white text-[#1E1B1A] border border-[#9F6B74]/22 shadow-xs'
                    : 'text-[#6E655F] hover:text-[#1E1B1A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {unacked > 0 && (
            <button
              type="button"
              onClick={onAcknowledgeAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#FBF0F2] border border-[#9F6B74]/25 text-xs font-medium text-[#1E1B1A] hover:bg-[#F6E2E6] cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
              Acknowledge ({unacked})
            </button>
          )}
        </div>
      </div>

      <div className="divide-y divide-[#1E1B1A]/8">
        {filtered.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-1">
            <p className="text-sm font-medium text-[#1E1B1A]">No network alerts in this view</p>
            <p className="text-xs text-[#6E655F]">
              Alerts trigger automatically when latency, packet loss, or connectivity breaches your
              configured thresholds.
            </p>
          </div>
        ) : (
          filtered.map((alert) => {
            const isCrit = alert.severity === 'critical';
            const metricLabel =
              alert.metricType === 'outage'
                ? 'Branch Link Outage'
                : alert.metricType === 'latency'
                  ? 'High Latency'
                  : 'Packet Loss';
            return (
              <div
                key={alert.alertId}
                className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                  !alert.acknowledged ? 'bg-[#FDEEEF]/55' : 'hover:bg-white/60'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`mt-0.5 w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                      isCrit
                        ? 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#B83B4B]'
                        : 'bg-[#FAF2E6] border-[#B4691E]/25 text-[#B4691E]'
                    }`}
                  >
                    {isCrit ? (
                      <AlertOctagon className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                    )}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[#1E1B1A]">
                        {metricLabel} · {alert.branchName} ({alert.branchId})
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          alert.isRealMeasurement
                            ? 'bg-[#E9F5EE] border-[#2B7A5B]/25 text-[#2B7A5B]'
                            : 'bg-[#FAF2E6] border-[#B4691E]/25 text-[#9B5816]'
                        }`}
                      >
                        {alert.isRealMeasurement ? (
                          <Radio className="w-2.5 h-2.5" aria-hidden="true" />
                        ) : (
                          <Layers className="w-2.5 h-2.5" aria-hidden="true" />
                        )}
                        {alert.isRealMeasurement ? `Real (${alert.origin})` : 'Simulated Demo'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${
                          alert.activeCondition
                            ? 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#B83B4B]'
                            : 'bg-white/80 border-[#1E1B1A]/10 text-[#5C534E]'
                        }`}
                      >
                        {alert.activeCondition ? 'Active' : 'Resolved'}
                      </span>
                    </div>

                    <p className="text-xs text-[#4A423E] font-mono tabular-nums">
                      Observed: {alert.observedValue}
                      {alert.unit} vs threshold {alert.thresholdValue}
                      {alert.unit}
                    </p>
                    <p className="text-[11px] font-mono text-[#7D6C69] tabular-nums">
                      Updated {formatTime(alert.lastTriggeredAt)}
                      {alert.suppressedDuplicates > 0 &&
                        ` · ${alert.suppressedDuplicates} duplicate updates merged`}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 self-end sm:self-center">
                  {alert.acknowledged ? (
                    <span className="inline-flex items-center px-3 py-1.5 rounded-full bg-white/80 border border-[#1E1B1A]/10 text-xs font-medium text-[#5C534E]">
                      Acknowledged
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onAcknowledgeAlert(alert.alertId)}
                      className="px-3.5 py-1.5 rounded-full bg-[#1E1B1A] text-white text-xs font-medium hover:bg-[#352F2D] cursor-pointer"
                    >
                      Acknowledge
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
