import { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  BellRing,
  Check,
  CheckCheck,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import {
  SENSOR_METADATA,
  SENSOR_TYPES,
  type MonitoringAlert,
  type MonitoringThresholds,
  type SensorType,
} from '../types/monitoring';

interface AlertHistoryPanelProps {
  alerts: MonitoringAlert[];
  thresholds: MonitoringThresholds;
  selectedBranchFilter: string;
  onUpdateThreshold: (sensorType: SensorType, value: number) => { ok: boolean; error?: string };
  onResetThresholds: () => void;
  onAcknowledgeAlert: (alertId: string) => void;
  onAcknowledgeAll: (branchId?: string) => void;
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

export function AlertHistoryPanel({
  alerts,
  thresholds,
  selectedBranchFilter,
  onUpdateThreshold,
  onResetThresholds,
  onAcknowledgeAlert,
  onAcknowledgeAll,
}: AlertHistoryPanelProps) {
  const [draftThresholds, setDraftThresholds] = useState<Record<SensorType, string>>({
    temperature: String(thresholds.temperature),
    humidity: String(thresholds.humidity),
    occupancy: String(thresholds.occupancy),
    electricity: String(thresholds.electricity),
  });
  const [thresholdFeedback, setThresholdFeedback] = useState<string | null>(null);
  const [alertFilter, setAlertFilter] = useState<'all' | 'unacknowledged' | 'active'>('all');

  useEffect(() => {
    setDraftThresholds({
      temperature: String(thresholds.temperature),
      humidity: String(thresholds.humidity),
      occupancy: String(thresholds.occupancy),
      electricity: String(thresholds.electricity),
    });
  }, [thresholds]);

  const filteredAlerts = useMemo(() => {
    return alerts.filter((alert) => {
      if (selectedBranchFilter !== 'ALL' && alert.branchId !== selectedBranchFilter) {
        return false;
      }
      if (alertFilter === 'unacknowledged' && alert.acknowledged) return false;
      if (alertFilter === 'active' && !alert.activeCondition) return false;
      return true;
    });
  }, [alerts, selectedBranchFilter, alertFilter]);

  const unacknowledgedInScope = useMemo(
    () =>
      alerts.filter(
        (a) =>
          (selectedBranchFilter === 'ALL' || a.branchId === selectedBranchFilter) &&
          !a.acknowledged
      ).length,
    [alerts, selectedBranchFilter]
  );

  const handleApplyThreshold = (type: SensorType) => {
    setThresholdFeedback(null);
    const numericVal = Number(draftThresholds[type]);
    const res = onUpdateThreshold(type, numericVal);
    if (!res.ok) {
      setThresholdFeedback(res.error ?? 'Invalid threshold value.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Configurable Thresholds Card */}
      <section className="lg:col-span-4 na-glass-panel rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#F4F0FA] border border-[#8A6A9E]/22 text-[#8A6A9E] flex items-center justify-center shrink-0">
              <Sliders className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#1E1B1A]">Alert Thresholds</h2>
              <p className="text-xs text-[#6E655F]">Configurable trigger limits</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setThresholdFeedback(null);
              onResetThresholds();
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#6E655F] hover:text-[#1E1B1A] cursor-pointer"
            title="Reset thresholds to defaults"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset
          </button>
        </div>

        <div className="space-y-3">
          {SENSOR_TYPES.map((type) => {
            const meta = SENSOR_METADATA[type];
            const isDirty = Number(draftThresholds[type]) !== thresholds[type];
            return (
              <div key={type} className="na-glass-subpanel p-3 rounded-2xl space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor={`threshold-${type}`} className="font-semibold text-[#1E1B1A]">
                    {meta.label}
                  </label>
                  <span className="font-mono text-[11px] text-[#6E655F]">
                    Active: {thresholds[type]} {meta.unit}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    id={`threshold-${type}`}
                    type="number"
                    step={meta.step}
                    value={draftThresholds[type]}
                    onChange={(e) =>
                      setDraftThresholds((prev) => ({ ...prev, [type]: e.target.value }))
                    }
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono na-input rounded-xl"
                  />
                  <span className="text-[11px] font-mono text-[#6E655F] shrink-0">{meta.unit}</span>
                  <button
                    type="button"
                    onClick={() => handleApplyThreshold(type)}
                    disabled={!isDirty}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-[#1E1B1A] rounded-full hover:bg-[#352F2D] disabled:opacity-35 cursor-pointer shrink-0"
                  >
                    Apply
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {thresholdFeedback && (
          <p
            role="alert"
            className="text-xs text-[#9C2A39] bg-[#FDEEEF] border border-[#B83B4B]/25 rounded-2xl p-2.5"
          >
            {thresholdFeedback}
          </p>
        )}

        <p className="text-[11px] text-[#6E655F] leading-relaxed">
          Deduplication active: repeated breached readings while an alert condition remains open
          update the active alert&apos;s duplicate counter without creating spam rows.
        </p>
      </section>

      {/* Alert History & Acknowledgement Card */}
      <section className="lg:col-span-8 na-glass-panel rounded-3xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#FDEEEF] border border-[#B83B4B]/22 text-[#B83B4B] flex items-center justify-center shrink-0">
              <BellRing className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-[#1E1B1A]">Automated Alert History</h2>
                {unacknowledgedInScope > 0 && (
                  <span className="text-xs font-mono font-semibold text-[#B83B4B] tabular-nums">
                    · {unacknowledgedInScope} unacknowledged
                  </span>
                )}
              </div>
              <p className="text-xs text-[#6E655F]">
                Threshold violations with severity, condition state, and deduplication tracking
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
                  onClick={() => setAlertFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                    alertFilter === tab.id
                      ? 'bg-white text-[#1E1B1A] border border-[#9F6B74]/22 shadow-xs'
                      : 'text-[#6E655F] hover:text-[#1E1B1A]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {unacknowledgedInScope > 0 && (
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

        <div className="divide-y divide-[#1E1B1A]/8 max-h-[380px] overflow-y-auto">
          {filteredAlerts.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <p className="text-sm font-medium text-[#1E1B1A]">No alerts match the current filter</p>
              <p className="text-xs text-[#6E655F]">
                Use &ldquo;Spike&rdquo; buttons above or enter a manual reading above a threshold to
                trigger an automated alert.
              </p>
            </div>
          ) : (
            filteredAlerts.map((alert) => {
              const isCritical = alert.severity === 'critical';
              return (
                <div
                  key={alert.alertId}
                  className={`py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                    !alert.acknowledged ? 'bg-[#FDEEEF]/65 px-3 rounded-2xl' : ''
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`mt-0.5 w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        isCritical
                          ? 'bg-[#FDEEEF] text-[#B83B4B]'
                          : 'bg-[#FAF2E6] text-[#B4691E]'
                      }`}
                    >
                      {isCritical ? (
                        <AlertOctagon className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                      )}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-[#1E1B1A]">{alert.alertType}</span>
                        <span className="text-[#B8ADA5]" aria-hidden="true">·</span>
                        <span className="font-mono font-semibold text-[#9F6B74]">{alert.branchId}</span>
                        <span className="text-[#B8ADA5]" aria-hidden="true">·</span>
                        <span
                          className={`font-semibold capitalize ${
                            isCritical ? 'text-[#B83B4B]' : 'text-[#B4691E]'
                          }`}
                        >
                          {alert.severity}
                        </span>
                        <span className="text-[#B8ADA5]" aria-hidden="true">·</span>
                        <span
                          className={`font-medium ${
                            alert.activeCondition ? 'text-[#B83B4B]' : 'text-[#2B7A5B]'
                          }`}
                        >
                          {alert.activeCondition ? 'Active Condition' : 'Resolved'}
                        </span>
                        {alert.suppressedDuplicates > 0 && (
                          <span className="font-mono text-[#8A6A9E]">
                            · Deduplicated (+{alert.suppressedDuplicates})
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-[#5C534E] font-mono tabular-nums">
                        Reading: <strong className="text-[#1E1B1A]">{alert.readingValue} {alert.unit}</strong>{' '}
                        (Threshold: {alert.thresholdValue} {alert.unit}) ·{' '}
                        <span className="text-[#7C736D]">
                          {alert.dataSource === 'actual_sensor' ? 'Actual Sensor' : 'Simulation'}
                        </span>
                      </p>

                      <p className="text-[11px] text-[#7C736D] font-mono tabular-nums">
                        ID: {alert.alertId} · Triggered: {formatAlertTime(alert.timestamp)}
                        {alert.acknowledgedAt
                          ? ` · Acknowledged: ${formatAlertTime(alert.acknowledgedAt)}`
                          : ''}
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
    </div>
  );
}
