import { useMemo } from 'react';
import { ArrowLeftRight, BarChart3, CheckCircle2 } from 'lucide-react';
import { BranchActivityHistory } from '../components/BranchActivityHistory';
import { MessageAnalyticsCard } from '../components/MessageAnalyticsCard';
import { SdgImpactMetricsPanel } from '../components/SdgImpactSection';
import type { UseBranchMessagesResult } from '../hooks/useBranchMessages';
import type { Branch, DashboardSection } from '../types/branch';
import { getBranchConnectivity } from '../utils/timeFormat';

interface AnalyticsPageProps {
  selectedBranch: Branch | null;
  branches: Branch[];
  messageState: UseBranchMessagesResult;
  onNavigate: (section: DashboardSection) => void;
}

export function AnalyticsPage({
  selectedBranch,
  branches,
  messageState,
  onNavigate,
}: AnalyticsPageProps) {
  const { sentMessages, receivedMessages, mergedMessages } = messageState;

  const onlineBranches = useMemo(() => {
    const now = Date.now();
    return branches.filter(
      (b) =>
        getBranchConnectivity(b.lastSeen, b.branchId === selectedBranch?.branchId, now) === 'Online'
    ).length;
  }, [branches, selectedBranch?.branchId]);

  const statusBreakdown = useMemo(() => {
    const counts = { sent: 0, delivered: 0, read: 0 };
    for (const msg of mergedMessages) {
      counts[msg.deliveryStatus] += 1;
    }
    return counts;
  }, [mergedMessages]);

  const partnerBreakdown = useMemo(() => {
    if (!selectedBranch) return [];
    const stats = new Map<string, { sent: number; received: number }>();

    for (const b of branches) {
      if (b.branchId !== selectedBranch.branchId) {
        stats.set(b.branchId, { sent: 0, received: 0 });
      }
    }

    for (const msg of sentMessages) {
      const entry = stats.get(msg.recipientBranchId) ?? { sent: 0, received: 0 };
      entry.sent += 1;
      stats.set(msg.recipientBranchId, entry);
    }

    for (const msg of receivedMessages) {
      const entry = stats.get(msg.senderBranchId) ?? { sent: 0, received: 0 };
      entry.received += 1;
      stats.set(msg.senderBranchId, entry);
    }

    return Array.from(stats.entries()).map(([branchId, counts]) => {
      const branch = branches.find((b) => b.branchId === branchId);
      return {
        branchId,
        name: branch?.name ?? branchId,
        city: branch?.city ?? '—',
        sent: counts.sent,
        received: counts.received,
        total: counts.sent + counts.received,
      };
    });
  }, [branches, selectedBranch, sentMessages, receivedMessages]);

  const maxPartnerTotal = useMemo(
    () => Math.max(1, ...partnerBreakdown.map((item) => item.total)),
    [partnerBreakdown]
  );

  if (!selectedBranch) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[#1E1B1A]">
            Message &amp; SDG Analytics
          </h1>
          <p className="mt-1 text-sm text-[#5C534E]">
            Real-time Firestore delivery status, branch activity, and SDG impact metrics.
          </p>
        </div>

        <SdgImpactMetricsPanel
          branches={branches}
          onlineBranches={onlineBranches}
          selectedBranch={null}
          mergedMessages={[]}
        />

        <section className="na-glass-panel rounded-3xl p-8 max-w-xl">
          <h2 className="text-lg font-semibold text-[#1E1B1A]">Select a branch to view analytics</h2>
          <p className="mt-2 text-sm text-[#5C534E]">
            Choose which branch this tab represents to inspect live Sent, Received, Delivered, and
            Read metrics from Firestore.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('select')}
            className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E1B1A] rounded-full hover:bg-[#352F2D] transition-colors cursor-pointer"
          >
            <ArrowLeftRight className="w-4 h-4" aria-hidden="true" />
            Select Branch
          </button>
        </section>
      </div>
    );
  }

  const totalMessages = mergedMessages.length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[#1E1B1A]">
          Message Status &amp; SDG Impact Analytics
        </h1>
        <p className="mt-1 text-sm text-[#5C534E]">
          Computed live from Firestore records for{' '}
          <span className="font-mono font-semibold text-[#9F6B74] tabular-nums">
            {selectedBranch.branchId}
          </span>{' '}
          ({selectedBranch.name}).
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5">
          <MessageAnalyticsCard
            sentCount={sentMessages.length}
            receivedCount={receivedMessages.length}
            mergedMessages={mergedMessages}
          />
        </div>

        <section className="lg:col-span-7 na-glass-panel rounded-3xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#1E1B1A]">Delivery Lifecycle Breakdown</h2>
            <p className="text-xs text-[#6E655F]">
              Live status counts across {totalMessages} synchronized messages
            </p>
          </div>

          <div className="space-y-4">
            {[
              {
                label: 'Sent (pending delivery)',
                count: statusBreakdown.sent,
                gradient: 'from-[#B8ADA5] to-[#8C827B]',
              },
              {
                label: 'Delivered (received by recipient listener)',
                count: statusBreakdown.delivered,
                gradient: 'from-[#B8A5CA] to-[#8A6A9E]',
              },
              {
                label: 'Read (viewed on recipient screen)',
                count: statusBreakdown.read,
                gradient: 'from-[#6FA991] to-[#2B7A5B]',
              },
            ].map((row) => {
              const pct = totalMessages > 0 ? Math.round((row.count / totalMessages) * 100) : 0;
              return (
                <div key={row.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#1E1B1A]">{row.label}</span>
                    <span className="font-mono text-[#6E655F] tabular-nums">
                      {row.count} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 na-bar-track rounded-full overflow-hidden p-[1px]">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${row.gradient} transition-all duration-300`}
                      style={{ width: `${Math.max(pct, row.count > 0 ? 4 : 0)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Transparent SDG Impact Section */}
      <SdgImpactMetricsPanel
        branches={branches}
        onlineBranches={onlineBranches}
        selectedBranch={selectedBranch}
        mergedMessages={mergedMessages}
      />

      {/* Per-Branch Communication Volume Visualization + Table */}
      <section className="na-glass-panel rounded-3xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#1E1B1A]/8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#FBF0F2] border border-[#9F6B74]/22 text-[#9F6B74] flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#1E1B1A]">
                Per-Branch Communication Volume
              </h2>
              <p className="text-xs text-[#6E655F]">
                Messages exchanged with each peer branch (Sent vs Received)
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-[#2B7A5B] font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            Live Firestore
          </span>
        </div>

        {partnerBreakdown.length > 0 && (
          <div className="px-6 py-4 border-b border-[#1E1B1A]/8 space-y-3">
            <div className="flex items-center justify-between text-[11px] text-[#6E655F]">
              <span>Live Volume Distribution</span>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 text-[#9F6B74]">
                  <span className="w-2.5 h-2.5 rounded-sm bg-gradient-to-r from-[#C89197] to-[#9F6B74]" />
                  Sent
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#8A6A9E]">
                  <span className="w-2.5 h-2.5 rounded-sm bg-gradient-to-r from-[#B8A5CA] to-[#8A6A9E]" />
                  Received
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              {partnerBreakdown.map((item) => {
                const sentPct = Math.round((item.sent / maxPartnerTotal) * 100);
                const recvPct = Math.round((item.received / maxPartnerTotal) * 100);
                return (
                  <div key={`chart-${item.branchId}`} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-[#1E1B1A] tabular-nums">
                        {item.branchId}{' '}
                        <span className="font-sans font-normal text-[#6E655F]">({item.name})</span>
                      </span>
                      <span className="font-mono text-[#5C534E] tabular-nums">
                        {item.sent} sent · {item.received} recv ·{' '}
                        <strong className="text-[#9F6B74]">{item.total} total</strong>
                      </span>
                    </div>
                    <div className="w-full h-2.5 na-bar-track rounded-full overflow-hidden flex p-[1px] gap-[2px]">
                      {item.sent > 0 && (
                        <div
                          className="h-full rounded-l-full bg-gradient-to-r from-[#C89197] to-[#9F6B74]"
                          style={{ width: `${Math.max(sentPct, 4)}%` }}
                        />
                      )}
                      {item.received > 0 && (
                        <div
                          className="h-full rounded-r-full bg-gradient-to-r from-[#B8A5CA] to-[#8A6A9E]"
                          style={{ width: `${Math.max(recvPct, 4)}%` }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF6F0]/85 border-b border-[#1E1B1A]/8 text-xs font-medium text-[#6E655F]">
                <th className="py-3 px-5">Peer Branch</th>
                <th className="py-3 px-5">City</th>
                <th className="py-3 px-5 text-right">Sent To</th>
                <th className="py-3 px-5 text-right">Received From</th>
                <th className="py-3 px-5 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E1B1A]/8 text-sm">
              {partnerBreakdown.map((item) => (
                <tr key={item.branchId} className="hover:bg-white/60 transition-colors">
                  <td className="py-3 px-5">
                    <span className="font-mono font-semibold text-[#9F6B74] tabular-nums">
                      {item.branchId}
                    </span>
                    <span className="ml-2 text-[#1E1B1A]">{item.name}</span>
                  </td>
                  <td className="py-3 px-5 text-[#6E655F]">{item.city}</td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums text-[#9F6B74]">
                    {item.sent}
                  </td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums text-[#8A6A9E]">
                    {item.received}
                  </td>
                  <td className="py-3 px-5 text-right font-mono font-semibold tabular-nums text-[#1E1B1A]">
                    {item.total}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <BranchActivityHistory
        branches={branches}
        mergedMessages={mergedMessages}
        selectedBranchId={selectedBranch.branchId}
        maxItems={20}
      />
    </div>
  );
}
