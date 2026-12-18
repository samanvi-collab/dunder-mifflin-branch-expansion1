import { useState } from 'react';
import { CheckCircle2, Clock, RefreshCw, Send, Shield, WifiOff } from 'lucide-react';
import { describeResiliencePolicy } from '../../services/networkResilienceService';
import type { ListenerConnectionState } from '../../types/message';
import type {
  BranchNetworkSnapshot,
  QueuedResilienceDispatch,
  ResilienceEventLog,
} from '../../types/networkResilience';

interface ResilienceDrillPanelProps {
  activeSnapshot: BranchNetworkSnapshot | null;
  firestoreConnectionState: ListenerConnectionState;
  fromCache: boolean;
  isBrowserOnline: boolean;
  queuedDispatches: QueuedResilienceDispatch[];
  resilienceLogs: ResilienceEventLog[];
  onSimulateCondition: (branchId: string, mode: 'degraded' | 'congested' | 'offline') => void;
  onQueueDispatch: (branchId: string, summary: string) => void;
  onRecover: (branchId: string) => void;
}

function formatTime(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(ts));
}

export function ResilienceDrillPanel({
  activeSnapshot,
  firestoreConnectionState,
  fromCache,
  isBrowserOnline,
  queuedDispatches,
  resilienceLogs,
  onSimulateCondition,
  onQueueDispatch,
  onRecover,
}: ResilienceDrillPanelProps) {
  const [dispatchText, setDispatchText] = useState('Urgent inventory sync & dispatch check-in');

  const branchId = activeSnapshot?.branchId ?? '';
  const branchQueue = queuedDispatches.filter((q) => q.branchId === branchId);
  const pendingCount = branchQueue.filter((q) => q.status === 'queued').length;
  const flushedCount = branchQueue.filter((q) => q.status === 'flushed').length;

  return (
    <section className="na-glass-panel rounded-3xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#1E1B1A]">
            Network Resilience &amp; Degradation Response
          </h2>
          <p className="text-xs text-[#6E655F]">
            Demonstrates client-side resilience behavior: adaptive throttling, offline cache reads,
            local retry buffering during degradation, and queue flush on link recovery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <span className="px-3 py-1 rounded-full bg-white/85 border border-[#1E1B1A]/10 text-[#1E1B1A]">
            Browser: {isBrowserOnline ? 'Online' : 'Offline'}
          </span>
          <span className="px-3 py-1 rounded-full bg-white/85 border border-[#1E1B1A]/10 text-[#1E1B1A]">
            Firestore Listener: {firestoreConnectionState}
            {fromCache ? ' (cache)' : ''}
          </span>
        </div>
      </div>

      {!activeSnapshot ? (
        <div className="na-glass-subpanel rounded-2xl p-6 text-center text-xs text-[#6E655F]">
          Select or register a branch to demonstrate resilience response transitions.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Interactive Drill & Queue Buffer */}
          <div className="lg:col-span-6 na-glass-subpanel rounded-2xl p-4 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#1E1B1A]">
                  Active Policy · {activeSnapshot.branchId} ({activeSnapshot.branchName})
                </p>
                <p className="mt-1 text-xs text-[#5C534E]">
                  {describeResiliencePolicy(activeSnapshot.resilienceMode)}
                </p>
              </div>
              <Shield className="w-4 h-4 text-[#9F6B74] shrink-0" aria-hidden="true" />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onSimulateCondition(branchId, 'degraded')}
                className="px-3 py-1.5 rounded-full bg-[#FAF2E6] border border-[#B4691E]/25 text-[#9B5816] text-xs font-medium hover:bg-[#F5E7D0] cursor-pointer"
              >
                1. Degrade Link
              </button>
              <button
                type="button"
                onClick={() => onSimulateCondition(branchId, 'congested')}
                className="px-3 py-1.5 rounded-full bg-[#FDEEEF] border border-[#B83B4B]/25 text-[#B83B4B] text-xs font-medium hover:bg-[#FADCE0] cursor-pointer"
              >
                2. Inject Congestion
              </button>
              <button
                type="button"
                onClick={() => onSimulateCondition(branchId, 'offline')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#1E1B1A] text-white text-xs font-medium hover:bg-[#352F2D] cursor-pointer"
              >
                <WifiOff className="w-3 h-3" aria-hidden="true" />
                3. Simulate Outage
              </button>
              <button
                type="button"
                onClick={() => onRecover(branchId)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#E9F5EE] border border-[#2B7A5B]/30 text-[#2B7A5B] text-xs font-semibold hover:bg-[#DCF0E5] cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                4. Restore &amp; Flush
              </button>
            </div>

            <div className="pt-2 border-t border-[#1E1B1A]/8 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#1E1B1A]">Resilience Outbox Buffer</span>
                <span className="font-mono text-[11px] text-[#6E655F] tabular-nums">
                  {pendingCount} queued · {flushedCount} flushed
                </span>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={dispatchText}
                  onChange={(e) => setDispatchText(e.target.value)}
                  placeholder="Sample payload to buffer..."
                  className="na-input flex-1 px-3 py-1.5 rounded-xl text-xs"
                />
                <button
                  type="button"
                  onClick={() => onQueueDispatch(branchId, dispatchText)}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-[#FBF0F2] border border-[#9F6B74]/30 text-xs font-medium text-[#1E1B1A] hover:bg-[#F6E2E6] shrink-0 cursor-pointer"
                >
                  <Send className="w-3 h-3 text-[#9F6B74]" aria-hidden="true" />
                  Buffer Dispatch
                </button>
              </div>

              {branchQueue.length > 0 && (
                <ul className="space-y-1.5 max-h-32 overflow-y-auto pt-1">
                  {branchQueue.slice(0, 6).map((item) => (
                    <li
                      key={item.queueId}
                      className="flex items-center justify-between gap-2 text-[11px] bg-white/80 border border-[#1E1B1A]/8 rounded-xl px-2.5 py-1.5"
                    >
                      <span className="truncate text-[#3D3532]">{item.summary}</span>
                      <span
                        className={`inline-flex items-center gap-1 font-mono font-semibold shrink-0 ${
                          item.status === 'flushed' ? 'text-[#2B7A5B]' : 'text-[#B4691E]'
                        }`}
                      >
                        {item.status === 'flushed' ? (
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        ) : (
                          <Clock className="w-3 h-3" aria-hidden="true" />
                        )}
                        {item.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Right: Resilience Transition Log */}
          <div className="lg:col-span-6 na-glass-subpanel rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#1E1B1A]">
                State Transition Audit Log ({resilienceLogs.length})
              </h3>
              <span className="text-[11px] text-[#7D6C69]">Live transitions across branches</span>
            </div>

            {resilienceLogs.length === 0 ? (
              <div className="h-44 flex items-center justify-center text-center px-3">
                <p className="text-xs text-[#6E655F]">
                  No transitions recorded yet. Trigger a link degradation, congestion, or outage
                  drill on any branch to observe automated policy shifts.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {resilienceLogs.slice(0, 12).map((log) => (
                  <div
                    key={log.eventId}
                    className="bg-white/80 border border-[#1E1B1A]/8 rounded-xl p-2.5 space-y-1 text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#9F6B74]">
                        {log.branchId}: {log.previousStatus} → {log.nextStatus}
                      </span>
                      <span className="font-mono text-[#7D6C69] tabular-nums">
                        {formatTime(log.timestamp)}
                      </span>
                    </div>
                    <p className="text-[#4A423E]">{log.message}</p>
                    <p className="font-mono text-[10px] text-[#7D6C69]">
                      Policy: {log.resilienceMode} ·{' '}
                      {log.isRealMeasurement ? 'Real Probe Event' : 'Simulated Drill'}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
