import { Activity, Layers, Radio, RefreshCw, ShieldAlert, WifiOff } from 'lucide-react';
import type { BranchNetworkSnapshot, NetworkMetricOrigin } from '../../types/networkResilience';

interface BranchNetworkHealthCardProps {
  snapshot: BranchNetworkSnapshot;
  isSelectedBranch: boolean;
  isProbing: boolean;
  queuedCount: number;
  onSelectBranch: (branchId: string) => void;
  onRunRealProbe: (branchId: string) => void;
  onSimulateCongestion: (branchId: string) => void;
  onSimulateOutage: (branchId: string) => void;
  onRecover: (branchId: string) => void;
}

const ORIGIN_LABELS: Record<NetworkMetricOrigin, string> = {
  vercel_edge_probe: 'Real Vercel Probe',
  browser_probe: 'Real Browser RTT',
  firestore_listener: 'Real Link Event',
  simulation: 'Simulated Demo',
};

function formatTime(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(ts));
}

export function BranchNetworkHealthCard({
  snapshot,
  isSelectedBranch,
  isProbing,
  queuedCount,
  onSelectBranch,
  onRunRealProbe,
  onSimulateCongestion,
  onSimulateOutage,
  onRecover,
}: BranchNetworkHealthCardProps) {
  const statusBadge =
    snapshot.healthStatus === 'HEALTHY'
      ? 'bg-[#E9F5EE] border-[#2B7A5B]/25 text-[#2B7A5B]'
      : snapshot.healthStatus === 'DEGRADED'
        ? 'bg-[#FAF2E6] border-[#B4691E]/25 text-[#9B5816]'
        : snapshot.healthStatus === 'CONGESTED'
          ? 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#B83B4B]'
          : 'bg-[#1E1B1A] border-[#1E1B1A] text-white';

  const modeBadge =
    snapshot.resilienceMode === 'NORMAL'
      ? 'text-[#2B7A5B]'
      : snapshot.resilienceMode === 'DEGRADED_THROTTLE'
        ? 'text-[#9B5816]'
        : 'text-[#B83B4B]';

  return (
    <article
      className={`na-card-hover rounded-3xl p-5 border flex flex-col justify-between gap-4 ${
        isSelectedBranch
          ? 'bg-gradient-to-br from-[#FFFDFC] via-[#FBF1F3] to-[#F4F0FA] border-[#9F6B74]/35'
          : 'na-glass-panel'
      }`}
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={() => onSelectBranch(snapshot.branchId)}
            className="text-left min-w-0 cursor-pointer group"
          >
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold text-[#9F6B74] tabular-nums">
                {snapshot.branchId}
              </span>
              {isSelectedBranch && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/85 border border-[#9F6B74]/25 text-[#7B4F57]">
                  Tab Branch
                </span>
              )}
            </div>
            <h3 className="mt-1 text-base font-semibold text-[#1E1B1A] truncate group-hover:text-[#9F6B74] transition-colors">
              {snapshot.branchName}
            </h3>
            <p className="text-xs text-[#6E655F] truncate">{snapshot.city}</p>
          </button>

          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide border shrink-0 ${statusBadge}`}
          >
            {snapshot.healthStatus}
          </span>
        </div>

        {/* Metrics Grid */}
        <div className="grid grid-cols-3 gap-2">
          <div className="na-glass-subpanel rounded-2xl p-2.5">
            <p className="text-[10px] text-[#6E655F]">Latency</p>
            <p className="mt-0.5 text-sm font-bold font-mono tabular-nums text-[#1E1B1A]">
              {snapshot.healthStatus === 'OFFLINE' ? '—' : `${snapshot.latencyMs} ms`}
            </p>
          </div>
          <div className="na-glass-subpanel rounded-2xl p-2.5">
            <p className="text-[10px] text-[#6E655F]">Loss</p>
            <p className="mt-0.5 text-sm font-bold font-mono tabular-nums text-[#1E1B1A]">
              {snapshot.packetLossPct}%
            </p>
          </div>
          <div className="na-glass-subpanel rounded-2xl p-2.5">
            <p className="text-[10px] text-[#6E655F]">Jitter</p>
            <p className="mt-0.5 text-sm font-bold font-mono tabular-nums text-[#1E1B1A]">
              {snapshot.healthStatus === 'OFFLINE' ? '—' : `${snapshot.jitterMs} ms`}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] pt-1">
          <span className="text-[#6E655F]">Resilience Mode</span>
          <span className={`font-mono font-semibold ${modeBadge}`}>
            {snapshot.resilienceMode}
            {queuedCount > 0 && ` (${queuedCount} queued)`}
          </span>
        </div>
      </div>

      {/* Provenance & Actions */}
      <div className="pt-3 border-t border-[#1E1B1A]/8 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-medium ${
              snapshot.isRealMeasurement
                ? 'bg-[#E9F5EE] border-[#2B7A5B]/25 text-[#2B7A5B]'
                : 'bg-[#FAF2E6] border-[#B4691E]/25 text-[#9B5816]'
            }`}
          >
            {snapshot.isRealMeasurement ? (
              <Radio className="w-3 h-3" aria-hidden="true" />
            ) : (
              <Layers className="w-3 h-3" aria-hidden="true" />
            )}
            {ORIGIN_LABELS[snapshot.origin]}
          </span>
          <span className="font-mono text-[#7D6C69] tabular-nums">
            {formatTime(snapshot.lastCheckedAt)}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={isProbing}
            onClick={() => onRunRealProbe(snapshot.branchId)}
            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#1E1B1A] text-white text-[11px] font-medium hover:bg-[#352F2D] disabled:opacity-60 cursor-pointer"
          >
            <Activity className="w-3 h-3" aria-hidden="true" />
            {isProbing ? 'Probing...' : 'Real RTT Probe'}
          </button>

          {snapshot.healthStatus === 'HEALTHY' ? (
            <button
              type="button"
              onClick={() => onSimulateCongestion(snapshot.branchId)}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/85 border border-[#1E1B1A]/12 text-[#5C534E] text-[11px] font-medium hover:border-[#B83B4B]/35 hover:text-[#B83B4B] cursor-pointer"
            >
              <ShieldAlert className="w-3 h-3" aria-hidden="true" />
              Sim Congest
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onRecover(snapshot.branchId)}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#E9F5EE] border border-[#2B7A5B]/30 text-[#2B7A5B] text-[11px] font-semibold hover:bg-[#DCF0E5] cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" aria-hidden="true" />
              Restore &amp; Flush
            </button>
          )}
        </div>

        {snapshot.healthStatus !== 'OFFLINE' && (
          <button
            type="button"
            onClick={() => onSimulateOutage(snapshot.branchId)}
            className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/75 border border-[#1E1B1A]/10 text-[11px] font-medium text-[#6E655F] hover:text-[#1E1B1A] hover:border-[#1E1B1A]/25 cursor-pointer"
          >
            <WifiOff className="w-3 h-3" aria-hidden="true" />
            Simulate Link Outage Drill
          </button>
        )}
      </div>
    </article>
  );
}
