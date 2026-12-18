import { CheckCheck, AlertOctagon, AlertTriangle, Radio, Layers } from 'lucide-react';
import { useState } from 'react';
import type { PaperStockAlert } from '../../types/paperSupply';

interface PaperSupplyAlertsPanelProps {
  alerts: PaperStockAlert[];
  onAcknowledgeAlert: (alertId: string) => void;
  onAcknowledgeAll: () => void;
}

function formatAlertTime(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(ts));
}

export function PaperSupplyAlertsPanel({
  alerts,
  onAcknowledgeAlert,
  onAcknowledgeAll,
}: PaperSupplyAlertsPanelProps) {
  const [originFilter, setOriginFilter] = useState<'all' | 'hardware' | 'simulation'>('all');

  const filtered = alerts.filter((alert) => {
    if (originFilter === 'hardware') return alert.isHardwareAlert;
    if (originFilter === 'simulation') return !alert.isHardwareAlert;
    return true;
  });

  const unackedCount = filtered.filter((a) => !a.acknowledged).length;

  return (
    <section className="na-glass-panel rounded-3xl overflow-hidden">
      <div className="px-5 py-4 border-b border-[#1E1B1A]/8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#1E1B1A]">
            Paper Inventory Alerts ({filtered.length})
          </h2>
          <p className="text-xs text-[#6E655F]">
            Hardware / gateway alerts are isolated from browser demo simulations for audit clarity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-[#FAF6F0] border border-[#1E1B1A]/8 rounded-xl">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'hardware', label: 'Device / Gateway' },
                { id: 'simulation', label: 'Demo / Simulated' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setOriginFilter(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg cursor-pointer transition-colors ${
                  originFilter === tab.id
                    ? 'bg-white text-[#1E1B1A] border border-[#9F6B74]/22 shadow-xs'
                    : 'text-[#6E655F] hover:text-[#1E1B1A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {unackedCount > 0 && (
            <button
              type="button"
              onClick={onAcknowledgeAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#FBF0F2] border border-[#9F6B74]/25 text-xs font-medium text-[#1E1B1A] hover:bg-[#F6E2E6] cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
              Acknowledge ({unackedCount})
            </button>
          )}
        </div>
      </div>

      <div className="divide-y divide-[#1E1B1A]/8">
        {filtered.length === 0 ? (
          <div className="py-10 px-4 text-center space-y-1">
            <p className="text-sm font-medium text-[#1E1B1A]">No paper alerts in this filter</p>
            <p className="text-xs text-[#6E655F]">
              Alerts generate automatically whenever tray stock drops to or below the configured low
              threshold.
            </p>
          </div>
        ) : (
          filtered.map((alert) => {
            const isCritical = alert.severity === 'critical';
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
                      isCritical
                        ? 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#B83B4B]'
                        : 'bg-[#FAF2E6] border-[#B4691E]/25 text-[#B4691E]'
                    }`}
                  >
                    {isCritical ? (
                      <AlertOctagon className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                    )}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[#1E1B1A]">
                        {alert.branchName} ({alert.branchId})
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          alert.isHardwareAlert
                            ? 'bg-[#E9F5EE] border-[#2B7A5B]/25 text-[#2B7A5B]'
                            : 'bg-[#FAF2E6] border-[#B4691E]/25 text-[#9B5816]'
                        }`}
                      >
                        {alert.isHardwareAlert ? (
                          <Radio className="w-2.5 h-2.5" aria-hidden="true" />
                        ) : (
                          <Layers className="w-2.5 h-2.5" aria-hidden="true" />
                        )}
                        {alert.isHardwareAlert
                          ? `Hardware Alert (${alert.origin})`
                          : 'Demo / Simulation Alert'}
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
                      Stock: {alert.currentSheets.toLocaleString()} sheets vs threshold{' '}
                      {alert.thresholdSheets.toLocaleString()} · Device {alert.deviceId}
                    </p>
                    <p className="text-[11px] font-mono text-[#7D6C69] tabular-nums">
                      Last update: {formatAlertTime(alert.lastTriggeredAt)}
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
