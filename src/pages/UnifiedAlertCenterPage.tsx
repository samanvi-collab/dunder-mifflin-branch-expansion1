import { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpRight,
  BellRing,
  Building2,
  Check,
  CheckCheck,
  Info,
} from 'lucide-react';
import {
  filterUnifiedAlertsByBranch,
  type UnifiedAlertCategory,
  type UnifiedAlertItem,
  type UnifiedAlertSeverity,
} from '../services/unifiedAlertService';
import type { Branch, DashboardSection } from '../types/branch';

interface UnifiedAlertCenterPageProps {
  branches: Branch[];
  selectedBranch: Branch | null;
  selectedBranchId: string | null;
  unifiedAlerts: UnifiedAlertItem[];
  onSelectBranch: (branchId: string) => Promise<void>;
  onAcknowledgeAlert: (item: UnifiedAlertItem) => void;
  onAcknowledgeAll: (items: UnifiedAlertItem[]) => void;
  onNavigate: (section: DashboardSection) => void;
}

const CATEGORIES: readonly UnifiedAlertCategory[] = [
  'Monitoring Threshold',
  'High Electricity',
  'Room Occupancy',
  'Low Stock',
  'Paper Stock',
  'Network Congestion',
  'Resource Transfer',
];

function formatAlertTimestamp(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(ts));
}

export function UnifiedAlertCenterPage({
  branches,
  selectedBranch,
  selectedBranchId,
  unifiedAlerts,
  onSelectBranch,
  onAcknowledgeAlert,
  onAcknowledgeAll,
  onNavigate,
}: UnifiedAlertCenterPageProps) {
  const [branchFilter, setBranchFilter] = useState<string>(selectedBranchId ?? 'ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | UnifiedAlertCategory>('ALL');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | UnifiedAlertSeverity>('ALL');
  const [ackFilter, setAckFilter] = useState<'all' | 'unacknowledged'>('all');

  useEffect(() => {
    if (selectedBranchId) {
      setBranchFilter(selectedBranchId);
    }
  }, [selectedBranchId]);

  const branchScopedAlerts = useMemo(
    () => filterUnifiedAlertsByBranch(unifiedAlerts, branchFilter),
    [unifiedAlerts, branchFilter]
  );

  const visibleAlerts = useMemo(() => {
    return branchScopedAlerts.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (severityFilter !== 'ALL' && item.severity !== severityFilter) return false;
      if (ackFilter === 'unacknowledged' && item.acknowledged) return false;
      return true;
    });
  }, [branchScopedAlerts, categoryFilter, severityFilter, ackFilter]);

  const categoryCounts = useMemo(() => {
    const counts: Record<UnifiedAlertCategory, number> = {
      'Monitoring Threshold': 0,
      'High Electricity': 0,
      'Room Occupancy': 0,
      'Low Stock': 0,
      'Paper Stock': 0,
      'Network Congestion': 0,
      'Resource Transfer': 0,
    };
    for (const item of branchScopedAlerts) {
      counts[item.category] += 1;
    }
    return counts;
  }, [branchScopedAlerts]);

  const unacknowledgedVisible = useMemo(
    () => visibleAlerts.filter((a) => !a.acknowledged),
    [visibleAlerts]
  );

  const handleBranchChange = (nextVal: string) => {
    setBranchFilter(nextVal);
    if (nextVal !== 'ALL' && nextVal !== selectedBranchId) {
      void onSelectBranch(nextVal);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[#1E1B1A]">
            Unified Smart Office Alert Center
          </h1>
          <p className="mt-1 text-sm text-[#5C534E]">
            Centralized alerts across environmental monitoring, electricity, occupancy, low-stock
            inventory, and inter-branch resource transfers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="na-glass-subpanel rounded-full px-4 py-2 flex items-center gap-2.5">
            <Building2 className="w-4 h-4 text-[#9F6B74] shrink-0" aria-hidden="true" />
            <label htmlFor="unified-alert-branch" className="text-xs font-medium text-[#5C534E]">
              Branch Scope:
            </label>
            <select
              id="unified-alert-branch"
              value={branchFilter}
              onChange={(e) => handleBranchChange(e.target.value)}
              className="text-xs font-semibold text-[#1E1B1A] bg-transparent focus:outline-none cursor-pointer"
            >
              <option value="ALL">All Branches ({branches.length})</option>
              {branches.map((branch) => (
                <option key={branch.branchId} value={branch.branchId}>
                  {branch.branchId} – {branch.name}
                </option>
              ))}
            </select>
          </div>

          {unacknowledgedVisible.length > 0 && (
            <button
              type="button"
              onClick={() => onAcknowledgeAll(unacknowledgedVisible)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#1E1B1A] bg-[#FBF0F2] border border-[#9F6B74]/25 rounded-full hover:bg-[#F6E2E6] cursor-pointer"
            >
              <CheckCheck className="w-4 h-4 text-[#9F6B74]" aria-hidden="true" />
              Acknowledge Visible ({unacknowledgedVisible.length})
            </button>
          )}
        </div>
      </div>

      {/* Category Breakdown Cards */}
      <section aria-label="Alert categories" className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {CATEGORIES.map((category) => {
          const isSelected = categoryFilter === category;
          const count = categoryCounts[category];
          return (
            <button
              key={category}
              type="button"
              onClick={() => setCategoryFilter(isSelected ? 'ALL' : category)}
              className={`na-card-hover text-left rounded-3xl border p-4 cursor-pointer ${
                isSelected
                  ? 'bg-gradient-to-br from-[#FBF0F2] to-[#F4F0FA] border-[#9F6B74]/35'
                  : 'na-glass-panel'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-2xl font-bold text-[#1E1B1A] font-mono tabular-nums">{count}</p>
                {count > 0 && (
                  <span className="w-2 h-2 rounded-full bg-[#9F6B74] na-live-dot" aria-hidden="true" />
                )}
              </div>
              <p className="mt-1 text-xs font-medium text-[#5C534E]">{category}</p>
            </button>
          );
        })}
      </section>

      {/* Filters & Alert List */}
      <section className="na-glass-panel rounded-3xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1E1B1A]/8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2">
            <BellRing className="w-4 h-4 text-[#9F6B74]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#1E1B1A]">
              All Alerts ({visibleAlerts.length})
            </h2>
            {selectedBranch && (
              <span className="text-xs text-[#6E655F]">
                · Tab Branch:{' '}
                <span className="font-mono font-semibold text-[#9F6B74]">
                  {selectedBranch.branchId}
                </span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | UnifiedAlertCategory)}
              className="na-input px-2.5 py-1.5 text-xs font-medium rounded-xl cursor-pointer"
            >
              <option value="ALL">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as 'ALL' | UnifiedAlertSeverity)}
              className="na-input px-2.5 py-1.5 text-xs font-medium rounded-xl cursor-pointer"
            >
              <option value="ALL">All Severities</option>
              <option value="critical">Critical</option>
              <option value="warning">Warning</option>
              <option value="info">Info</option>
            </select>

            <div className="inline-flex items-center p-1 bg-[#FAF6F0] border border-[#1E1B1A]/8 rounded-xl">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'unacknowledged', label: 'Unacknowledged' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAckFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-lg cursor-pointer transition-colors ${
                    ackFilter === tab.id
                      ? 'bg-white text-[#1E1B1A] border border-[#9F6B74]/22 shadow-xs'
                      : 'text-[#6E655F] hover:text-[#1E1B1A]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="divide-y divide-[#1E1B1A]/8">
          {visibleAlerts.length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <p className="text-sm font-medium text-[#1E1B1A]">No alerts in this scope</p>
              <p className="text-xs text-[#6E655F]">
                Alerts from Smart Office Monitoring, Low-Stock Inventory, and Resource Transfers
                appear here automatically.
              </p>
            </div>
          ) : (
            visibleAlerts.map((item) => {
              const isCritical = item.severity === 'critical';
              const isWarning = item.severity === 'warning';
              return (
                <div
                  key={item.id}
                  className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 transition-colors ${
                    !item.acknowledged ? 'bg-[#FDEEEF]/60' : 'hover:bg-white/60'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`mt-0.5 w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                        isCritical
                          ? 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#B83B4B]'
                          : isWarning
                            ? 'bg-[#FAF2E6] border-[#B4691E]/25 text-[#B4691E]'
                            : 'bg-[#F4F0FA] border-[#8A6A9E]/25 text-[#8A6A9E]'
                      }`}
                    >
                      {isCritical ? (
                        <AlertOctagon className="w-4 h-4" aria-hidden="true" />
                      ) : isWarning ? (
                        <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Info className="w-4 h-4" aria-hidden="true" />
                      )}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-[#1E1B1A]">{item.title}</span>
                        <span className="text-[11px] font-medium text-[#8A6A9E]">
                          · {item.category}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-[#9F6B74]">
                          ·{' '}
                          {item.secondaryBranchId
                            ? `${item.branchId} → ${item.secondaryBranchId}`
                            : item.branchId}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${
                            isCritical
                              ? 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#B83B4B]'
                              : isWarning
                                ? 'bg-[#FAF2E6] border-[#B4691E]/25 text-[#9B5816]'
                                : 'bg-[#F4F0FA] border-[#8A6A9E]/25 text-[#6E5184]'
                          }`}
                        >
                          {item.activeCondition && (
                            <span className="w-1.5 h-1.5 rounded-full bg-current na-live-dot" />
                          )}
                          {item.severity}
                        </span>
                      </div>
                      <p className="text-xs text-[#5C534E]">{item.detail}</p>
                      <p className="text-[11px] font-mono text-[#7C736D] tabular-nums">
                        {formatAlertTimestamp(item.timestamp)} ·{' '}
                        {item.activeCondition ? 'Active' : 'Resolved'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => onNavigate(item.navigateTo)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/85 border border-[#1E1B1A]/12 text-[#1E1B1A] text-xs font-medium hover:border-[#9F6B74]/40 cursor-pointer"
                    >
                      Inspect
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
                    </button>

                    {item.acknowledged ? (
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/75 border border-[#1E1B1A]/10 text-[#5C534E] text-xs font-medium">
                        <Check className="w-3.5 h-3.5 text-[#2B7A5B]" aria-hidden="true" />
                        Acknowledged
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onAcknowledgeAlert(item)}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-[#1E1B1A] text-white text-xs font-medium hover:bg-[#352F2D] cursor-pointer"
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
