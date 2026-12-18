import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Clock,
  Droplets,
  Inbox,
  MapPin,
  MessageSquare,
  Package,
  Plus,
  RefreshCw,
  Search,
  Thermometer,
  Users,
  Wifi,
  Zap,
} from 'lucide-react';
import { BranchActivityHistory } from '../components/BranchActivityHistory';
import { DashboardChatPanel } from '../components/DashboardChatPanel';
import { MessageAnalyticsCard } from '../components/MessageAnalyticsCard';
import { OrbitalBranchNetwork } from '../components/OrbitalBranchNetwork';
import type { UseBranchMessagesResult } from '../hooks/useBranchMessages';
import type { UseNetworkResilienceResult } from '../hooks/useNetworkResilience';
import type { UsePaperSupplyResult } from '../hooks/usePaperSupply';
import type { UseResourceManagementResult } from '../hooks/useResourceManagement';
import type { UseSmartOfficeMonitoringResult } from '../hooks/useSmartOfficeMonitoring';
import type { Branch, DashboardSection } from '../types/branch';
import { SENSOR_METADATA, type MonitoringReading, type SensorType } from '../types/monitoring';
import {
  formatRelativeTimestamp,
  getBranchConnectivity,
  type DerivedConnectivity,
} from '../utils/timeFormat';

interface OverviewPageProps {
  branches: Branch[];
  isLoading: boolean;
  selectedBranch: Branch | null;
  selectedBranchId: string | null;
  userId: string;
  messageState: UseBranchMessagesResult;
  monitoring?: UseSmartOfficeMonitoringResult;
  resourceState?: UseResourceManagementResult;
  paperSupply?: UsePaperSupplyResult;
  networkResilience?: UseNetworkResilienceResult;
  preferredChatPartnerId?: string | null;
  onSelectBranch: (branchId: string) => Promise<void>;
  onRefreshCheckIn: () => Promise<void>;
  onNavigate: (section: DashboardSection) => void;
  isCheckingIn: boolean;
  selectingBranchId: string | null;
}

type BranchFilterMode = 'all' | 'online' | 'offline';

function renderConnectivityLabel(status: DerivedConnectivity) {
  if (status === 'Online') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#2B7A5B] whitespace-nowrap">
        <span className="na-live-dot w-1.5 h-1.5 rounded-full bg-[#2B7A5B]" aria-hidden="true" />
        Online
      </span>
    );
  }
  if (status === 'Offline') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#7C736D] whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-[#9E948C]" aria-hidden="true" />
        Offline
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#B4691E] whitespace-nowrap">
      <span className="w-1.5 h-1.5 rounded-full bg-[#B4691E]" aria-hidden="true" />
      Never Connected
    </span>
  );
}

export function OverviewPage({
  branches,
  isLoading,
  selectedBranch,
  selectedBranchId,
  userId,
  messageState,
  monitoring,
  resourceState,
  paperSupply,
  networkResilience,
  preferredChatPartnerId,
  onSelectBranch,
  onRefreshCheckIn,
  onNavigate,
  isCheckingIn,
  selectingBranchId,
}: OverviewPageProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [branchSearch, setBranchSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState<BranchFilterMode>('all');

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15000);
    return () => window.clearInterval(intervalId);
  }, []);

  const onlineBranchCount = useMemo(() => {
    return branches.filter(
      (b) => getBranchConnectivity(b.lastSeen, b.branchId === selectedBranchId, nowMs) === 'Online'
    ).length;
  }, [branches, selectedBranchId, nowMs]);

  const unreadBySenderBranch = useMemo(() => {
    const counts = new Map<string, number>();
    if (!selectedBranchId) return counts;
    for (const msg of messageState.receivedMessages) {
      if (
        msg.recipientBranchId === selectedBranchId &&
        msg.senderBranchId !== selectedBranchId &&
        msg.deliveryStatus !== 'read'
      ) {
        counts.set(msg.senderBranchId, (counts.get(msg.senderBranchId) ?? 0) + 1);
      }
    }
    return counts;
  }, [messageState.receivedMessages, selectedBranchId]);

  const filteredBranches = useMemo(() => {
    const query = branchSearch.trim().toLowerCase();
    return branches.filter((branch) => {
      const conn = getBranchConnectivity(branch.lastSeen, branch.branchId === selectedBranchId, nowMs);
      if (branchFilter === 'online' && conn !== 'Online') return false;
      if (branchFilter === 'offline' && conn === 'Online') return false;
      if (!query) return true;
      return (
        branch.branchId.toLowerCase().includes(query) ||
        branch.name.toLowerCase().includes(query) ||
        branch.city.toLowerCase().includes(query)
      );
    });
  }, [branches, branchSearch, branchFilter, selectedBranchId, nowMs]);

  const currentConnectivity: DerivedConnectivity = selectedBranch
    ? getBranchConnectivity(selectedBranch.lastSeen, true, nowMs)
    : 'Never Connected';

  // Scoped Smart Monitoring summary (uses live monitoring state from App)
  const monitoringSummary = useMemo(() => {
    if (!monitoring) return null;
    const scopeBranchId = selectedBranchId ?? branches[0]?.branchId ?? null;
    const scopedReadings = scopeBranchId
      ? monitoring.readings.filter((r) => r.branchId === scopeBranchId)
      : monitoring.readings;

    const latest: Partial<Record<SensorType, MonitoringReading>> = {};
    for (const r of scopedReadings) {
      if (!latest[r.sensorType]) latest[r.sensorType] = r;
      if (Object.keys(latest).length === 4) break;
    }
    const activeAlerts = monitoring.alerts.filter(
      (a) => (!scopeBranchId || a.branchId === scopeBranchId) && a.activeCondition
    ).length;

    return { scopeBranchId, latest, activeAlerts };
  }, [monitoring, selectedBranchId, branches]);

  // Scoped Resource Management summary (uses live resourceState from App)
  const resourceSummary = useMemo(() => {
    if (!resourceState) return null;
    const scopeBranchId = selectedBranchId ?? null;
    const scoped = scopeBranchId
      ? resourceState.resources.filter((r) => r.branchId === scopeBranchId)
      : resourceState.resources;

    const available = scoped.reduce((sum, r) => sum + r.availableQuantity, 0);
    const total = scoped.reduce((sum, r) => sum + r.totalQuantity, 0);
    const lowCount = scoped.filter((r) => r.availableQuantity <= r.minimumThreshold).length;
    const pendingTransfers = resourceState.requests.filter(
      (req) =>
        (!scopeBranchId ||
          req.sourceBranchId === scopeBranchId ||
          req.destinationBranchId === scopeBranchId) &&
        (req.status === 'Pending' || req.status === 'Approved')
    ).length;

    return { scopeBranchId, available, total, lowCount, pendingTransfers, itemCount: scoped.length };
  }, [resourceState, selectedBranchId]);

  // Real Branch Activity Bar Graph data (messages exchanged per branch)
  const branchActivityBars = useMemo(() => {
    const counts = branches.slice(0, 6).map((b) => {
      const sent = messageState.mergedMessages.filter((m) => m.senderBranchId === b.branchId).length;
      const recv = messageState.mergedMessages.filter(
        (m) => m.recipientBranchId === b.branchId
      ).length;
      return {
        branchId: b.branchId,
        sent,
        recv,
        total: sent + recv,
      };
    });
    const maxTotal = Math.max(1, ...counts.map((c) => c.total));
    return { counts, maxTotal };
  }, [branches, messageState.mergedMessages]);

  return (
    <div className="space-y-6">
      {/* NavAura Editorial Hero Section */}
      <section className="na-hero-surface rounded-3xl p-6 sm:p-9">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-center">
          <div className="lg:col-span-7 space-y-4">
            <p className="text-xs font-medium tracking-wide uppercase text-[#9F6B74]">
              {selectedBranch
                ? `${selectedBranch.name} · ${selectedBranch.city} (${selectedBranch.branchId})`
                : 'Multi-Branch Smart Office Network'}
            </p>
            <h1 className="font-editorial text-4xl sm:text-5xl font-semibold text-[#1E1B1A] tracking-tight leading-[1.06]">
              Connected branches. Smarter operations.
            </h1>
            <p className="text-sm sm:text-base text-[#5C534E] max-w-xl leading-relaxed">
              Coordinate real-time inter-branch messaging, monitor smart workspace environments, and
              balance office inventory from one calm editorial hub.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('messages')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E1B1A] rounded-full hover:bg-[#352F2D] transition-colors shadow-[0_12px_24px_-12px_rgba(30,27,26,0.45)] cursor-pointer"
              >
                <MessageSquare className="w-4 h-4" aria-hidden="true" />
                Open Messages
              </button>
              <button
                type="button"
                onClick={() => onNavigate('monitoring')}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[#1E1B1A] bg-white/80 border border-[#9F6B74]/25 rounded-full hover:bg-white transition-colors cursor-pointer"
              >
                <Activity className="w-4 h-4 text-[#9F6B74]" aria-hidden="true" />
                View Smart Office
              </button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <OrbitalBranchNetwork
              branches={branches}
              selectedBranchId={selectedBranchId}
              nowMs={nowMs}
              selectingBranchId={selectingBranchId}
              onSelectBranch={onSelectBranch}
            />
          </div>
        </div>
      </section>

      {/* Row 1: Four Editorial Pastel Statistics Cards */}
      <section aria-label="Summary metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="na-glass-panel na-card-hover rounded-3xl p-4 flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#FBF0F2] border border-[#9F6B74]/20 text-[#9F6B74] flex items-center justify-center shrink-0">
            <MessageSquare className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-bold text-[#1E1B1A] font-mono tabular-nums leading-tight">
              {selectedBranch ? messageState.sentMessages.length : '—'}
            </p>
            <p className="text-xs font-medium text-[#6E655F] truncate">Messages Sent</p>
          </div>
        </div>

        <div className="na-glass-panel na-card-hover rounded-3xl p-4 flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#F4F0FA] border border-[#8A6A9E]/20 text-[#8A6A9E] flex items-center justify-center shrink-0">
            <Inbox className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-bold text-[#1E1B1A] font-mono tabular-nums leading-tight">
              {selectedBranch ? messageState.receivedMessages.length : '—'}
            </p>
            <p className="text-xs font-medium text-[#6E655F] truncate">Messages Received</p>
          </div>
        </div>

        <div className="na-glass-panel na-card-hover rounded-3xl p-4 flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#EFF7F2] border border-[#2B7A5B]/20 text-[#2B7A5B] flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-bold text-[#1E1B1A] font-mono tabular-nums leading-tight">
              {isLoading ? '—' : onlineBranchCount}
            </p>
            <p className="text-xs font-medium text-[#6E655F] truncate">Online Branches</p>
          </div>
        </div>

        <div className="na-glass-panel na-card-hover rounded-3xl p-4 flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#FAF2E6] border border-[#9C6D3B]/20 text-[#9C6D3B] flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-2xl font-bold text-[#1E1B1A] font-mono tabular-nums leading-tight">
              {isLoading ? '—' : branches.length}
            </p>
            <p className="text-xs font-medium text-[#6E655F] truncate">Total Branches</p>
          </div>
        </div>
      </section>

      {/* Row 2: Three-Column Spacious Editorial Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Current Branch + Branch Network */}
        <div className="lg:col-span-3 space-y-5">
          {/* Current Branch Card */}
          <section className="na-glass-panel na-card-hover rounded-3xl p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#1E1B1A]">Current Branch</h2>
              <button
                type="button"
                onClick={() => onNavigate('select')}
                className="text-xs font-medium text-[#9F6B74] hover:text-[#7D4E57] cursor-pointer"
              >
                Switch
              </button>
            </div>

            {selectedBranch ? (
              <>
                <div className="mt-4 flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#F2D0D6] to-[#E2D8F4] border border-[#9F6B74]/22 text-[#1E1B1A] flex items-center justify-center shrink-0">
                    <Building2 className="w-5 h-5 text-[#9F6B74]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#1E1B1A] truncate">{selectedBranch.name}</p>
                    <p className="mt-0.5 text-xs font-mono font-semibold text-[#9F6B74] tabular-nums">
                      {selectedBranch.branchId}
                    </p>
                  </div>
                </div>

                <dl className="mt-4 pt-4 border-t border-[#1E1B1A]/8 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="inline-flex items-center gap-1.5 text-[#6E655F]">
                      <MapPin className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
                      City:
                    </dt>
                    <dd className="font-medium text-[#1E1B1A]">{selectedBranch.city}</dd>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <dt className="inline-flex items-center gap-1.5 text-[#6E655F]">
                      <span className="w-2 h-2 rounded-full bg-[#2B7A5B] ml-0.5" aria-hidden="true" />
                      Status:
                    </dt>
                    <dd className="font-semibold text-[#2B7A5B] capitalize">
                      {selectedBranch.status}
                    </dd>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <dt className="inline-flex items-center gap-1.5 text-[#6E655F]">
                      <Wifi className="w-3.5 h-3.5 text-[#8A6A9E]" aria-hidden="true" />
                      Connectivity:
                    </dt>
                    <dd>{renderConnectivityLabel(currentConnectivity)}</dd>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <dt className="inline-flex items-center gap-1.5 text-[#6E655F]">
                      <Clock className="w-3.5 h-3.5 text-[#9C6D3B]" aria-hidden="true" />
                      Last Seen:
                    </dt>
                    <dd className="font-mono text-[#1E1B1A] tabular-nums">
                      {formatRelativeTimestamp(selectedBranch.lastSeen, nowMs)}
                    </dd>
                  </div>
                </dl>

                <button
                  type="button"
                  onClick={onRefreshCheckIn}
                  disabled={isCheckingIn}
                  className="mt-4 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1E1B1A] bg-white/85 border border-[#1E1B1A]/12 rounded-full hover:bg-white disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-[#9F6B74] ${isCheckingIn ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  {isCheckingIn ? 'Checking in...' : 'Update Check-In'}
                </button>
              </>
            ) : (
              <div className="mt-4 space-y-3">
                <p className="text-xs text-[#5C534E] leading-relaxed">
                  No branch assigned to this browser tab yet. Pick a branch below or in the header
                  to start communicating.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('select')}
                  className="w-full px-3 py-2 text-xs font-medium text-white bg-[#1E1B1A] rounded-full hover:bg-[#352F2D] transition-colors cursor-pointer"
                >
                  Select Branch
                </button>
              </div>
            )}
          </section>

          {/* Branch Network Card */}
          <section className="na-glass-panel na-card-hover rounded-3xl p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#1E1B1A] font-mono tabular-nums">
                Branches ({isLoading ? '—' : branches.length})
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('register')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#9F6B74] hover:text-[#7D4E57] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Register
              </button>
            </div>

            <div className="mt-3 space-y-2">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-[#8C827B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={branchSearch}
                  onChange={(e) => setBranchSearch(e.target.value)}
                  placeholder="Search ID, name, city..."
                  aria-label="Search branches"
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs na-input rounded-xl"
                />
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 bg-[#FAF6F0] border border-[#1E1B1A]/8 rounded-xl">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'online', label: 'Online' },
                    { id: 'offline', label: 'Offline' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setBranchFilter(mode.id)}
                    className={`py-1 text-[11px] font-medium rounded-lg transition-colors cursor-pointer ${
                      branchFilter === mode.id
                        ? 'bg-white text-[#1E1B1A] border border-[#9F6B74]/22 shadow-xs'
                        : 'text-[#6E655F] hover:text-[#1E1B1A]'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 divide-y divide-[#1E1B1A]/8 max-h-[270px] overflow-y-auto">
              {isLoading ? (
                <div className="space-y-2.5 py-2">
                  {[1, 2, 3].map((slot) => (
                    <div key={slot} className="h-10 bg-[#1E1B1A]/6 rounded-xl animate-pulse" />
                  ))}
                </div>
              ) : filteredBranches.length === 0 ? (
                <p className="py-4 text-xs text-[#6E655F] text-center">
                  No branches match your search/filter.
                </p>
              ) : (
                filteredBranches.map((branch) => {
                  const isCurrent = branch.branchId === selectedBranchId;
                  const conn = getBranchConnectivity(branch.lastSeen, isCurrent, nowMs);
                  const unreadFromBranch = unreadBySenderBranch.get(branch.branchId) ?? 0;
                  return (
                    <button
                      key={branch.branchId}
                      type="button"
                      disabled={selectingBranchId === branch.branchId}
                      onClick={() => void onSelectBranch(branch.branchId)}
                      className={`w-full py-2.5 px-2.5 rounded-2xl flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-gradient-to-r from-[#FBF0F2] to-[#F4F0FA] border border-[#9F6B74]/24'
                          : 'hover:bg-white/70'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative w-8 h-8 rounded-xl bg-[#FAF2E6] border border-[#9C6D3B]/20 text-[#9C6D3B] flex items-center justify-center shrink-0">
                          <Building2 className="w-4 h-4" aria-hidden="true" />
                          {unreadFromBranch > 0 && (
                            <span
                              title={`${unreadFromBranch} unread message(s) from ${branch.branchId}`}
                              className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-[#B83B4B] text-white font-mono text-[10px] font-bold flex items-center justify-center"
                            >
                              {unreadFromBranch}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#1E1B1A] font-mono tabular-nums">
                            {branch.branchId}
                          </p>
                          <p className="text-[11px] text-[#6E655F] truncate">{branch.name}</p>
                        </div>
                      </div>
                      {renderConnectivityLabel(conn)}
                    </button>
                  );
                })
              )}
            </div>
          </section>
        </div>

        {/* CENTER COLUMN: Chat + Communication Volume Bar Chart */}
        <div className="lg:col-span-6 space-y-5">
          <DashboardChatPanel
            branches={branches}
            selectedBranch={selectedBranch}
            userId={userId}
            mergedMessages={messageState.mergedMessages}
            receivedMessages={messageState.receivedMessages}
            isLoadingMessages={messageState.isLoading}
            isOnline={messageState.isOnline}
            connectionState={messageState.connectionState}
            preferredRecipientId={preferredChatPartnerId}
            onSelectBranch={onSelectBranch}
            onMessageVisible={messageState.markMessageAsRead}
          />

          {/* Branch Message Activity Chart */}
          <section className="na-glass-panel rounded-3xl p-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#1E1B1A]">
                  Branch Communication Volume (Live Firestore)
                </h2>
                <p className="text-xs text-[#6E655F]">
                  Sent vs received dispatch count per branch
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('analytics')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#9F6B74] hover:text-[#7D4E57] cursor-pointer"
              >
                Full Analytics
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {branchActivityBars.counts.length === 0 ? (
                <p className="text-xs text-[#6E655F]">No branches loaded yet.</p>
              ) : (
                branchActivityBars.counts.map((bar) => {
                  const pct = Math.round((bar.total / branchActivityBars.maxTotal) * 100);
                  return (
                    <div key={bar.branchId} className="flex items-center gap-3 text-xs">
                      <span className="w-16 font-mono font-semibold text-[#1E1B1A] tabular-nums shrink-0">
                        {bar.branchId}
                      </span>
                      <div className="flex-1 h-2.5 rounded-full na-bar-track overflow-hidden">
                        <div
                          className="h-full rounded-full na-bar-fill-rose transition-all duration-500"
                          style={{ width: `${bar.total > 0 ? Math.max(6, pct) : 0}%` }}
                        />
                      </div>
                      <span className="w-24 text-right font-mono text-[11px] text-[#5C534E] tabular-nums shrink-0">
                        {bar.sent}↑ / {bar.recv}↓
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN: Connectivity + Smart Monitoring Summary + Resource Summary + Analytics */}
        <div className="lg:col-span-3 space-y-5">
          {/* Branch Connectivity */}
          <section className="na-glass-panel na-card-hover rounded-3xl p-5">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#EFF7F2] border border-[#2B7A5B]/20 text-[#2B7A5B] flex items-center justify-center shrink-0">
                <Wifi className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[#1E1B1A]">Branch Connectivity</h2>
                <p className="text-xs text-[#6E655F]">Real-time Firestore check-ins</p>
              </div>
            </div>

            <div className="mt-4 divide-y divide-[#1E1B1A]/8 max-h-[210px] overflow-y-auto">
              {isLoading ? (
                <div className="space-y-2.5 py-2">
                  {[1, 2, 3].map((slot) => (
                    <div key={slot} className="h-10 bg-[#1E1B1A]/6 rounded-xl animate-pulse" />
                  ))}
                </div>
              ) : branches.length === 0 ? (
                <p className="py-4 text-xs text-[#6E655F]">No branches found in Firestore.</p>
              ) : (
                branches.map((branch) => {
                  const isCurrent = branch.branchId === selectedBranchId;
                  const conn = getBranchConnectivity(branch.lastSeen, isCurrent, nowMs);
                  return (
                    <div
                      key={branch.branchId}
                      className="py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#1E1B1A] font-mono tabular-nums">
                          {branch.branchId}
                        </p>
                        <p className="text-[11px] text-[#6E655F] truncate">{branch.name}</p>
                      </div>

                      <div className="text-right shrink-0">
                        {renderConnectivityLabel(conn)}
                        <p className="mt-0.5 text-[10px] text-[#7C736D] font-mono tabular-nums">
                          {formatRelativeTimestamp(branch.lastSeen, nowMs)}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Smart Monitoring Summary (Checkpoint 2) */}
          {monitoring && monitoringSummary && (
            <section className="na-glass-panel na-card-hover rounded-3xl p-5 space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#FBF0F2] border border-[#9F6B74]/22 text-[#9F6B74] flex items-center justify-center shrink-0">
                    <Activity className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#1E1B1A]">Smart Office Summary</h2>
                    <p className="text-[11px] text-[#B4691E] font-mono">
                      Simulated · {monitoringSummary.scopeBranchId ?? 'All'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('monitoring')}
                  className="text-xs font-medium text-[#9F6B74] hover:text-[#7D4E57] shrink-0 cursor-pointer"
                >
                  Open
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                {(
                  [
                    { type: 'temperature', Icon: Thermometer, color: 'text-[#B85C4D]' },
                    { type: 'humidity', Icon: Droplets, color: 'text-[#4F7E99]' },
                    { type: 'occupancy', Icon: Users, color: 'text-[#8A6A9E]' },
                    { type: 'electricity', Icon: Zap, color: 'text-[#2B7A5B]' },
                  ] as const
                ).map(({ type, Icon, color }) => {
                  const reading = monitoringSummary.latest[type];
                  const meta = SENSOR_METADATA[type];
                  const breached =
                    reading !== undefined && reading.value > monitoring.thresholds[type];
                  return (
                    <div
                      key={type}
                      className={`na-glass-subpanel rounded-2xl p-2.5 ${
                        breached ? 'border-[#B83B4B]/40 bg-[#FDEEEF]' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[11px] text-[#6E655F]">
                        <span className="truncate">{meta.label.split(' ')[0]}</span>
                        <Icon className={`w-3.5 h-3.5 ${color} shrink-0`} aria-hidden="true" />
                      </div>
                      <p
                        className={`mt-1 text-sm font-bold font-mono tabular-nums ${
                          breached ? 'text-[#B83B4B]' : 'text-[#1E1B1A]'
                        }`}
                      >
                        {reading ? `${reading.value} ${meta.unit}` : '—'}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-[#1E1B1A]/8 flex items-center justify-between text-[11px]">
                <span className="text-[#6E655F]">Monitoring Status</span>
                <span
                  className={`font-semibold ${
                    monitoringSummary.activeAlerts > 0 ? 'text-[#B83B4B]' : 'text-[#2B7A5B]'
                  }`}
                >
                  {monitoringSummary.activeAlerts > 0
                    ? `${monitoringSummary.activeAlerts} Active Alert(s)`
                    : 'Nominal'}
                </span>
              </div>
            </section>
          )}

          {/* Resource Management Summary (Checkpoint 2) */}
          {resourceState && resourceSummary && (
            <section className="na-glass-panel na-card-hover rounded-3xl p-5 space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#FAF2E6] border border-[#9C6D3B]/20 text-[#9C6D3B] flex items-center justify-center shrink-0">
                    <Package className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#1E1B1A]">Resource Summary</h2>
                    <p className="text-[11px] text-[#6E655F] font-mono">
                      Demo Session · {resourceSummary.scopeBranchId ?? 'All'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('resources')}
                  className="text-xs font-medium text-[#9F6B74] hover:text-[#7D4E57] shrink-0 cursor-pointer"
                >
                  Manage
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="na-glass-subpanel rounded-2xl p-2">
                  <p className="text-base font-bold text-[#1E1B1A] font-mono tabular-nums">
                    {resourceSummary.available}
                  </p>
                  <p className="text-[10px] text-[#6E655F]">Available</p>
                </div>
                <div className="na-glass-subpanel rounded-2xl p-2">
                  <p
                    className={`text-base font-bold font-mono tabular-nums ${
                      resourceSummary.lowCount > 0 ? 'text-[#B83B4B]' : 'text-[#2B7A5B]'
                    }`}
                  >
                    {resourceSummary.lowCount}
                  </p>
                  <p className="text-[10px] text-[#6E655F]">Low Stock</p>
                </div>
                <div className="na-glass-subpanel rounded-2xl p-2">
                  <p className="text-base font-bold text-[#8A6A9E] font-mono tabular-nums">
                    {resourceSummary.pendingTransfers}
                  </p>
                  <p className="text-[10px] text-[#6E655F]">Transfers</p>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#6E655F] font-mono tabular-nums">
                  <span>Available / Total Pool</span>
                  <span>
                    {resourceSummary.available} / {resourceSummary.total}
                  </span>
                </div>
                <div className="h-2 rounded-full na-bar-track overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#589C81] to-[#2B7A5B]"
                    style={{
                      width: `${
                        resourceSummary.total > 0
                          ? Math.round((resourceSummary.available / resourceSummary.total) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            </section>
          )}

          {/* Paper Supply & Cloud Network Summary (Checkpoints 3 & 4) */}
          {(paperSupply || networkResilience) && (
            <section className="na-glass-panel na-card-hover rounded-3xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#1E1B1A]">
                    Supply &amp; Cloud Network
                  </h2>
                  <p className="text-[11px] text-[#6E655F]">Checkpoints 3 &amp; 4 status</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('network-resilience')}
                  className="text-xs font-medium text-[#9F6B74] hover:text-[#7D4E57] shrink-0 cursor-pointer"
                >
                  Open Cloud
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                {paperSupply && (
                  <button
                    type="button"
                    onClick={() => onNavigate('paper-supply')}
                    className="na-glass-subpanel rounded-2xl p-2.5 text-left hover:border-[#9F6B74]/30 cursor-pointer"
                  >
                    <p className="text-[10px] text-[#6E655F]">Low Paper Trays</p>
                    <p className="mt-0.5 text-base font-bold font-mono tabular-nums text-[#1E1B1A]">
                      {paperSupply.inventories.filter((i) => i.stockStatus === 'LOW').length} /{' '}
                      {paperSupply.inventories.length}
                    </p>
                  </button>
                )}
                {networkResilience && (
                  <button
                    type="button"
                    onClick={() => onNavigate('network-resilience')}
                    className="na-glass-subpanel rounded-2xl p-2.5 text-left hover:border-[#9F6B74]/30 cursor-pointer"
                  >
                    <p className="text-[10px] text-[#6E655F]">Healthy Links</p>
                    <p className="mt-0.5 text-base font-bold font-mono tabular-nums text-[#2B7A5B]">
                      {networkResilience.snapshots.filter((s) => s.healthStatus === 'HEALTHY').length}{' '}
                      / {networkResilience.snapshots.length}
                    </p>
                  </button>
                )}
              </div>
            </section>
          )}

          {/* Message Analytics Card */}
          <MessageAnalyticsCard
            sentCount={selectedBranch ? messageState.sentMessages.length : 0}
            receivedCount={selectedBranch ? messageState.receivedMessages.length : 0}
            mergedMessages={selectedBranch ? messageState.mergedMessages : []}
          />
        </div>
      </div>

      {/* Row 3: Branch Activity History */}
      <BranchActivityHistory
        branches={branches}
        mergedMessages={selectedBranch ? messageState.mergedMessages : []}
        selectedBranchId={selectedBranchId}
        maxItems={10}
      />
    </div>
  );
}
