import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyNetworkSampleToSnapshots,
  createNetworkSample,
  evaluateNetworkAlertsWithDeduplication,
  generateInitialDemoNetworkState,
  measureRealBrowserCloudProbe,
  reevaluateSnapshotsForThresholds,
  validateCongestionThresholds,
} from '../services/networkResilienceService';
import type { Branch } from '../types/branch';
import type { ListenerConnectionState } from '../types/message';
import {
  DEFAULT_NETWORK_THRESHOLDS,
  type BranchNetworkSample,
  type BranchNetworkSnapshot,
  type EdgeProbeResult,
  type NetworkCongestionAlert,
  type NetworkCongestionThresholds,
  type QueuedResilienceDispatch,
  type ResilienceEventLog,
} from '../types/networkResilience';

const MAX_SAMPLES_PER_BRANCH = 100;
const MAX_LOGS = 60;

interface UseNetworkResilienceOptions {
  branches: Branch[];
  selectedBranchId: string | null;
  firestoreConnectionState: ListenerConnectionState;
  isBrowserOnline: boolean;
}

export interface UseNetworkResilienceResult {
  snapshots: BranchNetworkSnapshot[];
  samples: BranchNetworkSample[];
  alerts: NetworkCongestionAlert[];
  thresholds: NetworkCongestionThresholds;
  resilienceLogs: ResilienceEventLog[];
  queuedDispatches: QueuedResilienceDispatch[];
  isProbingBranchId: string | null;
  lastProbeResult: EdgeProbeResult | null;
  isAutoSimulating: boolean;
  setIsAutoSimulating: (running: boolean) => void;
  runRealCloudProbe: (branchId: string) => Promise<EdgeProbeResult>;
  simulateBranchCondition: (
    branchId: string,
    mode: 'degraded' | 'congested' | 'offline'
  ) => void;
  recordManualSimulatedSample: (input: {
    branchId: string;
    latencyMs: number;
    jitterMs: number;
    packetLossPct: number;
  }) => { ok: boolean; error?: string };
  queueResilienceDispatch: (branchId: string, summary: string) => void;
  recoverBranchConnection: (branchId: string) => void;
  updateThresholds: (next: NetworkCongestionThresholds) => { ok: boolean; error?: string };
  resetThresholds: () => void;
  acknowledgeAlert: (alertId: string) => void;
  acknowledgeAllAlerts: (branchId?: string) => void;
  unacknowledgedAlertCount: number;
  activeAlertCount: number;
  realAlertCount: number;
  simulatedAlertCount: number;
}

export function useNetworkResilience({
  branches,
  selectedBranchId,
  firestoreConnectionState,
  isBrowserOnline,
}: UseNetworkResilienceOptions): UseNetworkResilienceResult {
  const [snapshots, setSnapshots] = useState<BranchNetworkSnapshot[]>([]);
  const [samples, setSamples] = useState<BranchNetworkSample[]>([]);
  const [alerts, setAlerts] = useState<NetworkCongestionAlert[]>([]);
  const [thresholds, setThresholds] = useState<NetworkCongestionThresholds>(
    DEFAULT_NETWORK_THRESHOLDS
  );
  const [resilienceLogs, setResilienceLogs] = useState<ResilienceEventLog[]>([]);
  const [queuedDispatches, setQueuedDispatches] = useState<QueuedResilienceDispatch[]>([]);
  const [isProbingBranchId, setIsProbingBranchId] = useState<string | null>(null);
  const [lastProbeResult, setLastProbeResult] = useState<EdgeProbeResult | null>(null);
  const [isAutoSimulating, setIsAutoSimulating] = useState(false);

  const seededRef = useRef<Set<string>>(new Set());
  const thresholdsRef = useRef(thresholds);
  thresholdsRef.current = thresholds;

  const branchesById = useMemo(
    () => new Map(branches.map((b) => [b.branchId, b])),
    [branches]
  );

  // Seed clearly tagged simulated WAN baselines as Firestore branches load.
  useEffect(() => {
    const newBranches = branches.filter((b) => !seededRef.current.has(b.branchId));
    if (newBranches.length === 0) return;

    for (const b of newBranches) seededRef.current.add(b.branchId);

    const seeded = generateInitialDemoNetworkState(newBranches, thresholdsRef.current);
    setSnapshots((prev) => [...prev, ...seeded.snapshots]);
    setSamples((prev) => [...seeded.samples, ...prev].sort((a, b) => b.timestamp - a.timestamp));
    setAlerts((prev) =>
      evaluateNetworkAlertsWithDeduplication(
        seeded.samples,
        prev,
        new Map(branches.map((b) => [b.branchId, b])),
        thresholdsRef.current
      )
    );
  }, [branches]);

  const appendSample = useCallback(
    (sample: BranchNetworkSample, probeRegion?: string) => {
      setSamples((prev) => {
        const combined = [sample, ...prev].sort((a, b) => b.timestamp - a.timestamp);
        const counts = new Map<string, number>();
        return combined.filter((item) => {
          const count = counts.get(item.branchId) ?? 0;
          if (count >= MAX_SAMPLES_PER_BRANCH) return false;
          counts.set(item.branchId, count + 1);
          return true;
        });
      });

      setSnapshots((prev) => {
        const { snapshots: nextSnaps, transitionLog } = applyNetworkSampleToSnapshots({
          sample,
          snapshots: prev,
          branchesById,
          probeRegion,
        });
        if (transitionLog) {
          setResilienceLogs((logs) => [transitionLog, ...logs].slice(0, MAX_LOGS));
        }
        return nextSnaps;
      });

      setAlerts((prev) =>
        evaluateNetworkAlertsWithDeduplication(
          [sample],
          prev,
          branchesById,
          thresholdsRef.current
        )
      );
    },
    [branchesById]
  );

  // Reflect real browser offline events for the active tab's branch.
  const prevOnlineRef = useRef(isBrowserOnline);
  useEffect(() => {
    if (prevOnlineRef.current === isBrowserOnline) return;
    prevOnlineRef.current = isBrowserOnline;
    if (!selectedBranchId) return;

    const sample = createNetworkSample({
      branchId: selectedBranchId,
      latencyMs: isBrowserOnline ? 55 : 0,
      jitterMs: isBrowserOnline ? 6 : 0,
      packetLossPct: isBrowserOnline ? 0 : 100,
      origin: 'firestore_listener',
      isOffline: !isBrowserOnline,
      thresholds: thresholdsRef.current,
      note: isBrowserOnline
        ? `Browser online (${firestoreConnectionState})`
        : 'Browser navigator offline detected',
    });
    appendSample(sample);
  }, [isBrowserOnline, selectedBranchId, firestoreConnectionState, appendSample]);

  // Optional auto-tick demo jitter loop (strictly stamped 'simulation').
  useEffect(() => {
    if (!isAutoSimulating || branches.length === 0) return;
    const targetBranchId = selectedBranchId ?? branches[0]?.branchId;
    if (!targetBranchId) return;

    const intervalId = window.setInterval(() => {
      const spike = Math.random() > 0.72;
      const sample = createNetworkSample({
        branchId: targetBranchId,
        latencyMs: spike ? 235 + Math.round(Math.random() * 210) : 38 + Math.round(Math.random() * 45),
        jitterMs: spike ? 42 + Math.round(Math.random() * 35) : 5 + Math.round(Math.random() * 14),
        packetLossPct: spike ? Number((2.2 + Math.random() * 7.5).toFixed(1)) : Number((Math.random() * 0.6).toFixed(1)),
        origin: 'simulation',
        thresholds: thresholdsRef.current,
        note: 'Simulated periodic WAN telemetry',
      });
      appendSample(sample);
    }, 4500);

    return () => window.clearInterval(intervalId);
  }, [isAutoSimulating, branches, selectedBranchId, appendSample]);

  const runRealCloudProbe = useCallback(
    async (branchId: string): Promise<EdgeProbeResult> => {
      setIsProbingBranchId(branchId);
      try {
        const result = await measureRealBrowserCloudProbe(branchId);
        setLastProbeResult(result);
        const sample = createNetworkSample({
          branchId,
          latencyMs: result.latencyMs,
          jitterMs: Math.max(1, Math.round(result.latencyMs * 0.08)),
          packetLossPct: result.packetLossPct,
          origin: result.origin,
          isOffline: result.isOffline,
          thresholds: thresholdsRef.current,
          note: result.note,
        });
        appendSample(sample, result.region);
        return result;
      } finally {
        setIsProbingBranchId(null);
      }
    },
    [appendSample]
  );

  const simulateBranchCondition = useCallback(
    (branchId: string, mode: 'degraded' | 'congested' | 'offline') => {
      const t = thresholdsRef.current;
      const sample =
        mode === 'offline'
          ? createNetworkSample({
              branchId,
              latencyMs: 0,
              jitterMs: 0,
              packetLossPct: 100,
              origin: 'simulation',
              isOffline: true,
              thresholds: t,
              note: 'Simulated link outage drill',
            })
          : mode === 'congested'
            ? createNetworkSample({
                branchId,
                latencyMs: Math.max(t.latencyCriticalMs + 85, 485),
                jitterMs: t.jitterWarningMs + 38,
                packetLossPct: Math.min(45, t.packetLossCriticalPct + 4.5),
                origin: 'simulation',
                thresholds: t,
                note: 'Simulated WAN congestion drill',
              })
            : createNetworkSample({
                branchId,
                latencyMs: Math.round((t.latencyWarningMs + t.latencyCriticalMs) / 2),
                jitterMs: t.jitterWarningMs + 12,
                packetLossPct: Number(((t.packetLossWarningPct + t.packetLossCriticalPct) / 2).toFixed(1)),
                origin: 'simulation',
                thresholds: t,
                note: 'Simulated degraded link drill',
              });

      appendSample(sample);
    },
    [appendSample]
  );

  const recordManualSimulatedSample = useCallback(
    (input: {
      branchId: string;
      latencyMs: number;
      jitterMs: number;
      packetLossPct: number;
    }): { ok: boolean; error?: string } => {
      if (!branchesById.has(input.branchId)) {
        return { ok: false, error: `Branch "${input.branchId}" is not registered.` };
      }
      if (
        !Number.isFinite(input.latencyMs) ||
        input.latencyMs < 0 ||
        input.latencyMs > 10_000
      ) {
        return { ok: false, error: 'Latency must be between 0 and 10,000 ms.' };
      }
      if (
        !Number.isFinite(input.packetLossPct) ||
        input.packetLossPct < 0 ||
        input.packetLossPct > 100
      ) {
        return { ok: false, error: 'Packet loss must be between 0% and 100%.' };
      }
      const sample = createNetworkSample({
        branchId: input.branchId,
        latencyMs: input.latencyMs,
        jitterMs: Number.isFinite(input.jitterMs) ? Math.max(0, input.jitterMs) : 8,
        packetLossPct: input.packetLossPct,
        origin: 'simulation',
        isOffline: input.packetLossPct >= 95,
        thresholds: thresholdsRef.current,
        note: 'Manual simulated network test',
      });
      appendSample(sample);
      return { ok: true };
    },
    [branchesById, appendSample]
  );

  const queueResilienceDispatch = useCallback((branchId: string, summary: string) => {
    const clean = summary.trim() || `Priority branch dispatch from ${branchId}`;
    const now = Date.now();
    setQueuedDispatches((prev) => [
      {
        queueId: `Q-${branchId}-${now}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
        branchId,
        summary: clean,
        queuedAt: now,
        status: 'queued',
      },
      ...prev,
    ]);
  }, []);

  const recoverBranchConnection = useCallback(
    (branchId: string) => {
      const now = Date.now();
      const recoverySample = createNetworkSample({
        branchId,
        latencyMs: 42,
        jitterMs: 5,
        packetLossPct: 0.1,
        origin: 'simulation',
        thresholds: thresholdsRef.current,
        timestamp: now,
        note: 'Simulated connection restored & queue flushed',
      });
      appendSample(recoverySample);

      setQueuedDispatches((prev) =>
        prev.map((item) =>
          item.branchId === branchId && item.status === 'queued'
            ? { ...item, status: 'flushed', flushedAt: now }
            : item
        )
      );
    },
    [appendSample]
  );

  const updateThresholds = useCallback(
    (next: NetworkCongestionThresholds): { ok: boolean; error?: string } => {
      const check = validateCongestionThresholds(next);
      if (!check.valid || !check.normalized) {
        return { ok: false, error: check.error };
      }
      setThresholds(check.normalized);
      setSnapshots((prevSnaps) => {
        const { snapshots: nextSnaps, alerts: nextAlerts } = reevaluateSnapshotsForThresholds(
          prevSnaps,
          alerts,
          check.normalized!
        );
        setAlerts(nextAlerts);
        return nextSnaps;
      });
      return { ok: true };
    },
    [alerts]
  );

  const resetThresholds = useCallback(() => {
    setThresholds(DEFAULT_NETWORK_THRESHOLDS);
    setSnapshots((prevSnaps) => {
      const { snapshots: nextSnaps, alerts: nextAlerts } = reevaluateSnapshotsForThresholds(
        prevSnaps,
        alerts,
        DEFAULT_NETWORK_THRESHOLDS
      );
      setAlerts(nextAlerts);
      return nextSnaps;
    });
  }, [alerts]);

  const acknowledgeAlert = useCallback((alertId: string) => {
    const now = Date.now();
    setAlerts((prev) =>
      prev.map((a) =>
        a.alertId === alertId && !a.acknowledged ? { ...a, acknowledged: true, acknowledgedAt: now } : a
      )
    );
  }, []);

  const acknowledgeAllAlerts = useCallback((branchId?: string) => {
    const now = Date.now();
    setAlerts((prev) =>
      prev.map((a) => {
        if (branchId && a.branchId !== branchId) return a;
        if (a.acknowledged) return a;
        return { ...a, acknowledged: true, acknowledgedAt: now };
      })
    );
  }, []);

  const unacknowledgedAlertCount = useMemo(
    () => alerts.filter((a) => !a.acknowledged).length,
    [alerts]
  );
  const activeAlertCount = useMemo(() => alerts.filter((a) => a.activeCondition).length, [alerts]);
  const realAlertCount = useMemo(
    () => alerts.filter((a) => a.isRealMeasurement && a.activeCondition).length,
    [alerts]
  );
  const simulatedAlertCount = useMemo(
    () => alerts.filter((a) => !a.isRealMeasurement && a.activeCondition).length,
    [alerts]
  );

  return {
    snapshots,
    samples,
    alerts,
    thresholds,
    resilienceLogs,
    queuedDispatches,
    isProbingBranchId,
    lastProbeResult,
    isAutoSimulating,
    setIsAutoSimulating,
    runRealCloudProbe,
    simulateBranchCondition,
    recordManualSimulatedSample,
    queueResilienceDispatch,
    recoverBranchConnection,
    updateThresholds,
    resetThresholds,
    acknowledgeAlert,
    acknowledgeAllAlerts,
    unacknowledgedAlertCount,
    activeAlertCount,
    realAlertCount,
    simulatedAlertCount,
  };
}
