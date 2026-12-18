import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  Cloud,
  Layers,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import { BranchNetworkHealthCard } from '../components/networkResilience/BranchNetworkHealthCard';
import { CloudArchitectureOverview } from '../components/networkResilience/CloudArchitectureOverview';
import { NetworkAlertsPanel } from '../components/networkResilience/NetworkAlertsPanel';
import { NetworkLatencyLossChart } from '../components/networkResilience/NetworkLatencyLossChart';
import { ResilienceDrillPanel } from '../components/networkResilience/ResilienceDrillPanel';
import type { UseBranchMessagesResult } from '../hooks/useBranchMessages';
import type { UseNetworkResilienceResult } from '../hooks/useNetworkResilience';
import type { UsePaperSupplyResult } from '../hooks/usePaperSupply';
import type { UseResourceManagementResult } from '../hooks/useResourceManagement';
import type { UseSmartOfficeMonitoringResult } from '../hooks/useSmartOfficeMonitoring';
import type { Branch, DashboardSection } from '../types/branch';
import { getBranchConnectivity } from '../utils/timeFormat';

interface NetworkResiliencePageProps {
  branches: Branch[];
  selectedBranch: Branch | null;
  selectedBranchId: string | null;
  onSelectBranch: (branchId: string) => Promise<void>;
  onNavigate: (section: DashboardSection) => void;
  messageState: UseBranchMessagesResult;
  monitoring: UseSmartOfficeMonitoringResult;
  resourceState: UseResourceManagementResult;
  paperSupply: UsePaperSupplyResult;
  networkResilience: UseNetworkResilienceResult;
}

export function NetworkResiliencePage({
  branches,
  selectedBranch,
  selectedBranchId,
  onSelectBranch,
  onNavigate,
  messageState,
  monitoring,
  resourceState,
  paperSupply,
  networkResilience,
}: NetworkResiliencePageProps) {
  const [branchFilter, setBranchFilter] = useState<string>(selectedBranchId ?? 'ALL');
  const [manualBranchId, setManualBranchId] = useState<string>(
    selectedBranchId ?? branches[0]?.branchId ?? ''
  );
  const [manualLatency, setManualLatency] = useState<string>('245');
  const [manualLoss, setManualLoss] = useState<string>('3.5');
  const [manualFeedback, setManualFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [latWarnInput, setLatWarnInput] = useState<string>(
    String(networkResilience.thresholds.latencyWarningMs)
  );
  const [latCritInput, setLatCritInput] = useState<string>(
    String(networkResilience.thresholds.latencyCriticalMs)
  );
  const [lossWarnInput, setLossWarnInput] = useState<string>(
    String(networkResilience.thresholds.packetLossWarningPct)
  );
  const [lossCritInput, setLossCritInput] = useState<string>(
    String(networkResilience.thresholds.packetLossCriticalPct)
  );
  const [thresholdFeedback, setThresholdFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  useEffect(() => {
    if (selectedBranchId) {
      setManualBranchId(selectedBranchId);
    } else if (!manualBranchId && branches[0]?.branchId) {
      setManualBranchId(branches[0].branchId);
    }
  }, [selectedBranchId, branches, manualBranchId]);

  useEffect(() => {
    setLatWarnInput(String(networkResilience.thresholds.latencyWarningMs));
    setLatCritInput(String(networkResilience.thresholds.latencyCriticalMs));
    setLossWarnInput(String(networkResilience.thresholds.packetLossWarningPct));
    setLossCritInput(String(networkResilience.thresholds.packetLossCriticalPct));
  }, [networkResilience.thresholds]);

  const activeScopeBranchId =
    branchFilter !== 'ALL' ? branchFilter : (selectedBranchId ?? branches[0]?.branchId ?? '');

  const scopedSnapshots = useMemo(() => {
    if (branchFilter === 'ALL') return networkResilience.snapshots;
    return networkResilience.snapshots.filter((s) => s.branchId === branchFilter);
  }, [networkResilience.snapshots, branchFilter]);

  const activeSnapshot = useMemo(
    () =>
      networkResilience.snapshots.find((s) => s.branchId === activeScopeBranchId) ??
      networkResilience.snapshots[0] ??
      null,
    [networkResilience.snapshots, activeScopeBranchId]
  );

  const chartSamples = useMemo(() => {
    if (!activeScopeBranchId) return [];
    return networkResilience.samples.filter((s) => s.branchId === activeScopeBranchId);
  }, [networkResilience.samples, activeScopeBranchId]);

  const scopedAlerts = useMemo(() => {
    if (branchFilter === 'ALL') return networkResilience.alerts;
    return networkResilience.alerts.filter((a) => a.branchId === branchFilter);
  }, [networkResilience.alerts, branchFilter]);

  const healthyCount = networkResilience.snapshots.filter(
    (s) => s.healthStatus === 'HEALTHY'
  ).length;
  const impactedCount = networkResilience.snapshots.filter(
    (s) => s.healthStatus === 'CONGESTED' || s.healthStatus === 'OFFLINE'
  ).length;
  const realSnapshots = networkResilience.snapshots.filter(
    (s) => s.isRealMeasurement && s.healthStatus !== 'OFFLINE'
  );
  const avgRealRtt =
    realSnapshots.length > 0
      ? Math.round(realSnapshots.reduce((sum, s) => sum + s.latencyMs, 0) / realSnapshots.length)
      : null;

  const onlineBranchesCount = useMemo(() => {
    const now = Date.now();
    return branches.filter(
      (b) => getBranchConnectivity(b.lastSeen, b.branchId === selectedBranchId, now) === 'Online'
    ).length;
  }, [branches, selectedBranchId]);

  const handleManualSimSubmit = (e: FormEvent) => {
    e.preventDefault();
    const target = manualBranchId || activeScopeBranchId;
    const res = networkResilience.recordManualSimulatedSample({
      branchId: target,
      latencyMs: Number(manualLatency),
      jitterMs: Math.max(4, Math.round(Number(manualLatency) * 0.14)),
      packetLossPct: Number(manualLoss),
    });
    setManualFeedback(
      res.ok
        ? {
            ok: true,
            text: `Recorded simulated sample (${manualLatency} ms, ${manualLoss}% loss) for ${target}.`,
          }
        : { ok: false, text: res.error ?? 'Invalid sample parameters.' }
    );
  };

  const handleThresholdSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = networkResilience.updateThresholds({
      latencyWarningMs: Number(latWarnInput),
      latencyCriticalMs: Number(latCritInput),
      packetLossWarningPct: Number(lossWarnInput),
      packetLossCriticalPct: Number(lossCritInput),
      jitterWarningMs: networkResilience.thresholds.jitterWarningMs,
    });
    setThresholdFeedback(
      res.ok
        ? { ok: true, text: 'Congestion thresholds updated and alerts re-evaluated.' }
        : { ok: false, text: res.error ?? 'Invalid thresholds.' }
    );
  };

  const activeBranchObj = branches.find((b) => b.branchId === activeScopeBranchId);
  const chartBranchLabel = activeBranchObj
    ? `${activeBranchObj.branchId} (${activeBranchObj.city})`
    : activeScopeBranchId || 'Network';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[#1E1B1A]">
            Cloud Migration &amp; Network Resilience
          </h1>
          <p className="mt-1 text-sm text-[#5C534E]">
            Branch-wise latency and packet-loss monitoring, congestion detection, degradation
            response drills, and unified four-checkpoint cloud architecture.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="na-glass-subpanel rounded-full px-4 py-2 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#9F6B74] shrink-0" aria-hidden="true" />
            <label htmlFor="network-scope-branch" className="text-xs font-medium text-[#5C534E]">
              Scope:
            </label>
            <select
              id="network-scope-branch"
              value={branchFilter}
              onChange={(e) => {
                const val = e.target.value;
                setBranchFilter(val);
                if (val !== 'ALL' && val !== selectedBranchId) {
                  void onSelectBranch(val);
                }
              }}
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

          {activeScopeBranchId && (
            <button
              type="button"
              disabled={networkResilience.isProbingBranchId === activeScopeBranchId}
              onClick={() => void networkResilience.runRealCloudProbe(activeScopeBranchId)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1E1B1A] text-white text-xs font-medium hover:bg-[#352F2D] disabled:opacity-60 cursor-pointer"
            >
              <Radio className="w-3.5 h-3.5" aria-hidden="true" />
              {networkResilience.isProbingBranchId === activeScopeBranchId
                ? 'Probing Cloud...'
                : `Probe ${activeScopeBranchId} RTT`}
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              networkResilience.setIsAutoSimulating(!networkResilience.isAutoSimulating)
            }
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
              networkResilience.isAutoSimulating
                ? 'bg-[#F4E3E6] border-[#9F6B74]/35 text-[#1E1B1A]'
                : 'bg-white/85 border-[#1E1B1A]/12 text-[#1E1B1A] hover:border-[#9F6B74]/35'
            }`}
          >
            {networkResilience.isAutoSimulating ? (
              <>
                <Pause className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
                Pause Demo Stream
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
                Simulate WAN Jitter
              </>
            )}
          </button>
        </div>
      </div>

      {/* Real vs Simulated Measurement Honesty Banner */}
      <div className="na-glass-subpanel rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-[#4A423E]">
          <Layers className="w-4 h-4 text-[#8A6A9E] shrink-0" aria-hidden="true" />
          <span>
            <strong className="text-[#1E1B1A]">Measurement Provenance:</strong>{' '}
            <em>Real RTT Probe</em> measures genuine client-to-cloud HTTP latency via{' '}
            <span className="font-mono">/api/network/health</span>; multi-branch WAN packet-loss and
            congestion drills are explicitly labeled <strong className="text-[#9B5816]">Simulated Demo</strong>.
          </span>
        </div>
        <span className="font-mono text-[11px] text-[#7D6C69] shrink-0">
          Firestore: {messageState.connectionState}
        </span>
      </div>

      {/* 4-Card KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="na-glass-panel rounded-3xl p-5">
          <div className="flex items-center justify-between text-xs text-[#6E655F]">
            <span>Healthy Branch Links</span>
            <Cloud className="w-4 h-4 text-[#2B7A5B]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[#1E1B1A] font-mono tabular-nums">
            {healthyCount} / {networkResilience.snapshots.length}
          </p>
          <p className="mt-1 text-xs text-[#7D6C69]">Nominal latency &amp; loss bounds</p>
        </div>

        <div className="na-glass-panel rounded-3xl p-5">
          <div className="flex items-center justify-between text-xs text-[#6E655F]">
            <span>Congested / Offline</span>
            <AlertTriangle className="w-4 h-4 text-[#B83B4B]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[#B83B4B] font-mono tabular-nums">
            {impactedCount}
          </p>
          <p className="mt-1 text-xs text-[#7D6C69]">
            {networkResilience.activeAlertCount} active congestion alert(s)
          </p>
        </div>

        <div className="na-glass-panel rounded-3xl p-5">
          <div className="flex items-center justify-between text-xs text-[#6E655F]">
            <span>Real HTTP Probe RTT</span>
            <Radio className="w-4 h-4 text-[#8A6A9E]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[#1E1B1A] font-mono tabular-nums">
            {avgRealRtt !== null ? `${avgRealRtt} ms` : 'Run Probe'}
          </p>
          <p className="mt-1 text-xs text-[#7D6C69] font-mono tabular-nums">
            {realSnapshots.length} real probe node(s) measured
          </p>
        </div>

        <div className="na-glass-panel rounded-3xl p-5">
          <div className="flex items-center justify-between text-xs text-[#6E655F]">
            <span>Outbox Buffered Items</span>
            <Activity className="w-4 h-4 text-[#9F6B74]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[#1E1B1A] font-mono tabular-nums">
            {networkResilience.queuedDispatches.filter((q) => q.status === 'queued').length}
          </p>
          <p className="mt-1 text-xs text-[#7D6C69]">
            Queued during degraded/offline drills
          </p>
        </div>
      </section>

      {/* Branch-Wise Network Health Grid */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <h2 className="text-base font-semibold text-[#1E1B1A]">
            Branch-Wise Network Health ({scopedSnapshots.length})
          </h2>
          {selectedBranch && (
            <span className="text-xs text-[#6E655F]">
              Tab Identity:{' '}
              <span className="font-mono font-semibold text-[#9F6B74]">
                {selectedBranch.branchId}
              </span>
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {scopedSnapshots.map((snap) => (
            <BranchNetworkHealthCard
              key={snap.branchId}
              snapshot={snap}
              isSelectedBranch={selectedBranchId === snap.branchId}
              isProbing={networkResilience.isProbingBranchId === snap.branchId}
              queuedCount={
                networkResilience.queuedDispatches.filter(
                  (q) => q.branchId === snap.branchId && q.status === 'queued'
                ).length
              }
              onSelectBranch={(id) => {
                setBranchFilter(id);
                void onSelectBranch(id);
              }}
              onRunRealProbe={(id) => void networkResilience.runRealCloudProbe(id)}
              onSimulateCongestion={(id) =>
                networkResilience.simulateBranchCondition(id, 'congested')
              }
              onSimulateOutage={(id) => networkResilience.simulateBranchCondition(id, 'offline')}
              onRecover={networkResilience.recoverBranchConnection}
            />
          ))}
        </div>
      </section>

      {/* Chart + Simulated Sample & Thresholds */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8">
          <NetworkLatencyLossChart
            samples={chartSamples}
            thresholds={networkResilience.thresholds}
            branchLabel={chartBranchLabel}
          />
        </div>

        <div className="lg:col-span-4 space-y-5">
          {/* Manual Simulated Congestion Form */}
          <form
            onSubmit={handleManualSimSubmit}
            className="na-glass-panel rounded-3xl p-5 space-y-3"
          >
            <h2 className="text-sm font-semibold text-[#1E1B1A]">
              Inject Simulated Network Sample
            </h2>
            <p className="text-[11px] text-[#6E655F]">
              Explicitly tagged as <span className="font-mono">simulation</span> to test congestion
              thresholds cleanly.
            </p>

            <div className="space-y-2">
              <div>
                <label className="block text-[11px] font-medium text-[#5C534E] mb-1">
                  Branch
                </label>
                <select
                  value={manualBranchId}
                  onChange={(e) => setManualBranchId(e.target.value)}
                  className="na-input w-full px-3 py-1.5 rounded-xl text-xs"
                >
                  {branches.map((b) => (
                    <option key={b.branchId} value={b.branchId}>
                      {b.branchId} – {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[#5C534E] mb-1">
                    Latency (ms)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={manualLatency}
                    onChange={(e) => setManualLatency(e.target.value)}
                    className="na-input w-full px-2.5 py-1.5 rounded-xl text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#5C534E] mb-1">
                    Packet Loss (%)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={100}
                    value={manualLoss}
                    onChange={(e) => setManualLoss(e.target.value)}
                    className="na-input w-full px-2.5 py-1.5 rounded-xl text-xs font-mono tabular-nums"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2 px-4 rounded-full bg-[#1E1B1A] text-white text-xs font-medium hover:bg-[#352F2D] cursor-pointer"
            >
              Record Simulated Network Metric
            </button>

            {manualFeedback && (
              <p
                className={`text-[11px] px-3 py-2 rounded-xl border ${
                  manualFeedback.ok
                    ? 'bg-[#E9F5EE] border-[#2B7A5B]/25 text-[#2B7A5B]'
                    : 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#B83B4B]'
                }`}
              >
                {manualFeedback.text}
              </p>
            )}
          </form>

          {/* Threshold Configuration */}
          <form
            onSubmit={handleThresholdSubmit}
            className="na-glass-panel rounded-3xl p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Sliders className="w-4 h-4 text-[#9F6B74]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[#1E1B1A]">Congestion Thresholds</h2>
              </div>
              <button
                type="button"
                onClick={networkResilience.resetThresholds}
                className="inline-flex items-center gap-1 text-[11px] text-[#6E655F] hover:text-[#1E1B1A] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Reset
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-medium text-[#5C534E] mb-1">
                  Warn Latency (ms)
                </label>
                <input
                  type="number"
                  min={20}
                  value={latWarnInput}
                  onChange={(e) => setLatWarnInput(e.target.value)}
                  className="na-input w-full px-2.5 py-1.5 rounded-xl text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-[#5C534E] mb-1">
                  Crit Latency (ms)
                </label>
                <input
                  type="number"
                  min={30}
                  value={latCritInput}
                  onChange={(e) => setLatCritInput(e.target.value)}
                  className="na-input w-full px-2.5 py-1.5 rounded-xl text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-[#5C534E] mb-1">
                  Warn Loss (%)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  value={lossWarnInput}
                  onChange={(e) => setLossWarnInput(e.target.value)}
                  className="na-input w-full px-2.5 py-1.5 rounded-xl text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-[#5C534E] mb-1">
                  Crit Loss (%)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={1}
                  value={lossCritInput}
                  onChange={(e) => setLossCritInput(e.target.value)}
                  className="na-input w-full px-2.5 py-1.5 rounded-xl text-xs font-mono tabular-nums"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2 px-4 rounded-full bg-[#FBF0F2] border border-[#9F6B74]/30 text-[#1E1B1A] text-xs font-semibold hover:bg-[#F6E2E6] cursor-pointer"
            >
              Apply Congestion Thresholds
            </button>

            {thresholdFeedback && (
              <p
                className={`text-[11px] px-3 py-2 rounded-xl border ${
                  thresholdFeedback.ok
                    ? 'bg-[#E9F5EE] border-[#2B7A5B]/25 text-[#2B7A5B]'
                    : 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#B83B4B]'
                }`}
              >
                {thresholdFeedback.text}
              </p>
            )}
          </form>
        </div>
      </div>

      {/* Resilience Response Demonstration */}
      <ResilienceDrillPanel
        activeSnapshot={activeSnapshot}
        firestoreConnectionState={messageState.connectionState}
        fromCache={messageState.fromCache}
        isBrowserOnline={messageState.isOnline}
        queuedDispatches={networkResilience.queuedDispatches}
        resilienceLogs={networkResilience.resilienceLogs}
        onSimulateCondition={networkResilience.simulateBranchCondition}
        onQueueDispatch={networkResilience.queueResilienceDispatch}
        onRecover={networkResilience.recoverBranchConnection}
      />

      {/* Congestion & Outage Alerts */}
      <NetworkAlertsPanel
        alerts={scopedAlerts}
        onAcknowledgeAlert={networkResilience.acknowledgeAlert}
        onAcknowledgeAll={() =>
          networkResilience.acknowledgeAllAlerts(
            branchFilter === 'ALL' ? undefined : branchFilter
          )
        }
      />

      {/* Cloud Architecture Overview + Unified 4-Checkpoint View */}
      <CloudArchitectureOverview
        totalBranches={branches.length}
        onlineBranches={onlineBranchesCount}
        totalMessages={selectedBranch ? messageState.mergedMessages.length : 0}
        monitoringAlertCount={monitoring.activeAlertCount}
        lowResourceCount={
          resourceState.resources.filter((r) => r.availableQuantity <= r.minimumThreshold).length
        }
        lowPaperBranchCount={
          paperSupply.inventories.filter((i) => i.stockStatus === 'LOW').length
        }
        congestedOrOfflineBranches={impactedCount}
        lastProbeResult={networkResilience.lastProbeResult}
        onNavigate={onNavigate}
      />
    </div>
  );
}
