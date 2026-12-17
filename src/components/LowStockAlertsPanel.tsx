import { useMemo, useState } from 'react';
import { AlertOctagon, AlertTriangle, Check, CheckCheck, ShieldAlert } from 'lucide-react';
import type { LowStockAlert } from '../types/resource';

interface LowStockAlertsPanelProps {
  alerts: LowStockAlert[];
  selectedBranchFilter: string;
  onAcknowledgeAlert: (alertId: string) => void;
  onAcknowledgeAll: (branchId?: string) => void;
}

function formatTime(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ts));
}

export function LowStockAlertsPanel({
  alerts,
  selectedBranchFilter,
  onAcknowledgeAlert,
  onAcknowledgeAll,
}: LowStockAlertsPanelProps) {
  const [filterMode, setFilterMode] = useState<'all' | 'unacknowledged' | 'active'>('all');

  const filteredAlerts = useMemo(() => {
    return alerts.filter((alert) => {
      if (selectedBranchFilter !== 'ALL' && alert.branchId !== selectedBranchFilter) {
        return false;
      }
      if (filterMode === 'unacknowledged' && alert.acknowledged) return false;
      if (filterMode === 'active' && !alert.activeCondition) return false;
      return true;
    });
  }, [alerts, selectedBranchFilter, filterMode]);

  const unacknowledgedCount = useMemo(
    () =>
      alerts.filter(
        (a) =>
          (selectedBranchFilter === 'ALL' || a.branchId === selectedBranchFilter) &&
          !a.acknowledged
      ).length,
    [alerts, selectedBranchFilter]
  );

  return (
    <section className="na-glass-panel rounded-3xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#FDEEEF] border border-[#B83B4B]/22 text-[#B83B4B] flex items-center justify-center shrink-0">
            <ShieldAlert className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-[#1E1B1A]">Low-Stock Alerts</h2>
              {unacknowledgedCount > 0 && (
                <span className="px-2.5 py-0.5 rounded-full bg-[#FDEEEF] border border-[#B83B4B]/25 text-[#B83B4B] font-mono text-[11px] font-semibold tabular-nums">
                  {unacknowledgedCount} unacknowledged
                </span>
              )}
            </div>
            <p className="text-xs text-[#6E655F]">
              Automatically triggers when Available &le; Minimum Threshold (deduplicated per
              unresolved item)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-[#FAF6F0] border border-[#1E1B1A]/8 rounded-xl">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'unacknowledged', label: 'Unacknowledged' },
                { id: 'active', label: 'Active' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg cursor-pointer transition-colors ${
                  filterMode === tab.id
                    ? 'bg-white text-[#1E1B1A] border border-[#9F6B74]/22 shadow-xs'
                    : 'text-[#6E655F] hover:text-[#1E1B1A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {unacknowledgedCount > 0 && (
            <button
              type="button"
              onClick={() =>
                onAcknowledgeAll(selectedBranchFilter === 'ALL' ? undefined : selectedBranchFilter)
              }
              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-[#1E1B1A] bg-[#FBF0F2] border border-[#9F6B74]/25 rounded-full hover:bg-[#F6E2E6] cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
              Acknowledge All
            </button>
          )}
        </div>
      </div>

      <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-1">
        {filteredAlerts.length === 0 ? (
          <p className="py-8 text-center text-xs text-[#6E655F]">
            No low-stock alerts in this scope.
          </p>
        ) : (
          filteredAlerts.map((alert) => {
            const isCritical = alert.severity === 'critical';
            const ratioPct =
              alert.minimumThreshold > 0
                ? Math.min(100, Math.round((alert.availableQuantity / alert.minimumThreshold) * 100))
                : 0;
            return (
              <div
                key={alert.alertId}
                className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 transition-colors ${
                  !alert.acknowledged
                    ? 'bg-[#FDEEEF]/70 border-[#B83B4B]/25'
                    : 'na-glass-subpanel'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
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

                  <div className="min-w-0 space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[#1E1B1A]">{alert.resourceName}</span>
                      <span className="font-mono text-[11px] font-semibold text-[#9F6B74]">
                        {alert.branchId}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${
                          isCritical
                            ? 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#B83B4B]'
                            : 'bg-[#FAF2E6] border-[#B4691E]/25 text-[#9B5816]'
                        }`}
                      >
                        {alert.severity}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                          alert.activeCondition
                            ? 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#B83B4B]'
                            : 'bg-[#EFF7F2] border-[#2B7A5B]/25 text-[#2B7A5B]'
                        }`}
                      >
                        {alert.activeCondition && (
                          <span className="w-1.5 h-1.5 rounded-full bg-[#B83B4B] na-live-dot" />
                        )}
                        {alert.activeCondition ? 'Low Stock Active' : 'Stock Restored'}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                      <p className="text-xs text-[#5C534E] font-mono tabular-nums">
                        Available: <strong className="text-[#1E1B1A]">{alert.availableQuantity}</strong>{' '}
                        (Min Threshold: {alert.minimumThreshold}) · Alert ID: {alert.alertId}
                      </p>
                      <div className="w-28 h-1.5 na-bar-track rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            alert.activeCondition
                              ? 'bg-gradient-to-r from-[#B83B4B] to-[#D6A66E]'
                              : 'bg-gradient-to-r from-[#589C81] to-[#2B7A5B]'
                          }`}
                          style={{ width: `${Math.max(ratioPct, alert.availableQuantity > 0 ? 10 : 0)}%` }}
                        />
                      </div>
                    </div>

                    <p className="text-[11px] text-[#7C736D] font-mono tabular-nums">
                      Triggered: {formatTime(alert.timestamp)}
                      {alert.acknowledgedAt ? ` · Acknowledged: ${formatTime(alert.acknowledgedAt)}` : ''}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 self-end sm:self-center">
                  {alert.acknowledged ? (
                    <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/80 border border-[#1E1B1A]/10 text-[#5C534E] text-xs font-medium">
                      <Check className="w-3.5 h-3.5 text-[#2B7A5B]" aria-hidden="true" />
                      Acknowledged
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onAcknowledgeAlert(alert.alertId)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#1E1B1A] text-white text-xs font-medium hover:bg-[#352F2D] cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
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
