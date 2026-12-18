import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ensureNetworkResilienceSeeded,
  persistAcknowledgeNetworkAlerts,
  persistFlushResilienceOutbox,
  persistNetworkSample,
  persistNetworkThresholdsUpdate,
  persistQueueResilienceDispatch,
  subscribeToNetworkResilienceData,
} from '../services/networkResilienceFirestoreService';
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
  userId?: string | null;
  isAuthenticated?: boolean;
  onFirestoreError?: (error: Error) => void;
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
  userId = null,
  isAuthenticated = false,
  onFirestoreError,
}: UseNetworkResilienceOptions): UseNetworkResilienceResult {
  const firestoreEnabled = Boolean(isAuthenticated && userId);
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
  const snapshotsRef = useRef(snapshots);
  snapshotsRef.current = snapshots;
  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;
  const queuedDispatchesRef = useRef(queuedDispatches);
  queuedDispatchesRef.current = queuedDispatches;

  const branchesById = useMemo(
    () => new Map(branches.map((b) => [b.branchId, b])),
    [branches]
  );

  // Subscribe to Firestore when authenticated; otherwise seed temporary local demo baselines.
  useEffect(() => {
    if (!firestoreEnabled) {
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
      return;
    }

    const { unsubscribe } = subscribeToNetworkResilienceData({
      onThresholds: (nextThresholds) => setThresholds(nextThresholds),
      onSnapshots: (nextSnapshots) => setSnapshots(nextSnapshots),
      onSamples: (nextSamples) => setSamples(nextSamples),
      onAlerts: (nextAlerts) => setAlerts(nextAlerts),
      onLogs: (nextLogs) => setResilienceLogs(nextLogs),
      onOutbox: (nextOutbox) => setQueuedDispatches(nextOutbox),
      onError: (err) => onFirestoreError?.(err),
    });

    return unsubscribe;
  }, [firestoreEnabled, branches, onFirestoreError]);

  // Guarded baseline seeding for any unregistered snapshot branches in Firestore.
  useEffect(() => {
    if (!firestoreEnabled || !userId || branches.length === 0) return;
    void ensureNetworkResilienceSeeded(branches, thresholdsRef.current, userId).catch((err) => {
      onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
    });
  }, [firestoreEnabled, userId, branches, onFirestoreError]);

  const appendSampleLocalOnly = useCallback(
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

  const commitSample = useCallback(
    (sample: BranchNetworkSample, probeRegion?: string) => {
      const currentSnapshots = snapshotsRef.current;
      const currentAlerts = alertsRef.current;
      const currentThresholds = thresholdsRef.current;
      appendSampleLocalOnly(sample, probeRegion);

      if (firestoreEnabled && userId && branchesById.has(sample.branchId)) {
        void persistNetworkSample({
          sample,
          branchesById,
          existingSnapshots: currentSnapshots,
          existingAlerts: currentAlerts,
          thresholds: currentThresholds,
          probeRegion,
          uid: userId,
        }).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }
    },
    [appendSampleLocalOnly, branchesById, firestoreEnabled, onFirestoreError, userId]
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
    commitSample(sample);
  }, [isBrowserOnline, selectedBranchId, firestoreConnectionState, commitSample]);

  // Optional auto-tick demo jitter loop (kept local UI preview to respect Firestore quota).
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
      appendSampleLocalOnly(sample);
    }, 4500);

    return () => window.clearInterval(intervalId);
  }, [isAutoSimulating, branches, selectedBranchId, appendSampleLocalOnly]);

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
        commitSample(sample, result.region);
        return result;
      } finally {
        setIsProbingBranchId(null);
      }
    },
    [commitSample]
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

      commitSample(sample);
    },
    [commitSample]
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
      commitSample(sample);
      return { ok: true };
    },
    [branchesById, commitSample]
  );

  const queueResilienceDispatch = useCallback(
    (branchId: string, summary: string) => {
      const clean = (summary.trim() || `Priority branch dispatch from ${branchId}`).slice(0, 240);
      const now = Date.now();
      const item: QueuedResilienceDispatch = {
        queueId: `Q-${branchId}-${now}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
        branchId,
        summary: clean,
        queuedAt: now,
        status: 'queued',
      };
      setQueuedDispatches((prev) => [item, ...prev]);

      if (firestoreEnabled && userId && branchesById.has(branchId)) {
        void persistQueueResilienceDispatch(item, userId).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }
    },
    [branchesById, firestoreEnabled, onFirestoreError, userId]
  );

  const recoverBranchConnection = useCallback(
    (branchId: string) => {
      const now = Date.now();
      const queuedForBranch = queuedDispatchesRef.current.filter(
        (item) => item.branchId === branchId && item.status === 'queued'
      );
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
      commitSample(recoverySample);

      setQueuedDispatches((prev) =>
        prev.map((item) =>
          item.branchId === branchId && item.status === 'queued'
            ? { ...item, status: 'flushed', flushedAt: now }
            : item
        )
      );

      if (firestoreEnabled && userId && queuedForBranch.length > 0) {
        void persistFlushResilienceOutbox(queuedForBranch, userId, now).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }
    },
    [commitSample, firestoreEnabled, onFirestoreError, userId]
  );

  const updateThresholds = useCallback(
    (next: NetworkCongestionThresholds): { ok: boolean; error?: string } => {
      const check = validateCongestionThresholds(next);
      if (!check.valid || !check.normalized) {
        return { ok: false, error: check.error };
      }
      const normalized = check.normalized;
      const currentSnaps = snapshotsRef.current;
      const currentAlerts = alertsRef.current;

      setThresholds(normalized);
      setSnapshots((prevSnaps) => {
        const { snapshots: nextSnaps, alerts: nextAlerts } = reevaluateSnapshotsForThresholds(
          prevSnaps,
          currentAlerts,
          normalized
        );
        setAlerts(nextAlerts);
        return nextSnaps;
      });

      if (firestoreEnabled && userId) {
        void persistNetworkThresholdsUpdate({
          nextThresholds: normalized,
          snapshots: currentSnaps,
          existingAlerts: currentAlerts,
          uid: userId,
        }).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }
      return { ok: true };
    },
    [firestoreEnabled, onFirestoreError, userId]
  );

  const resetThresholds = useCallback(() => {
    const currentSnaps = snapshotsRef.current;
    const currentAlerts = alertsRef.current;

    setThresholds(DEFAULT_NETWORK_THRESHOLDS);
    setSnapshots((prevSnaps) => {
      const { snapshots: nextSnaps, alerts: nextAlerts } = reevaluateSnapshotsForThresholds(
        prevSnaps,
        currentAlerts,
        DEFAULT_NETWORK_THRESHOLDS
      );
      setAlerts(nextAlerts);
      return nextSnaps;
    });

    if (firestoreEnabled && userId) {
      void persistNetworkThresholdsUpdate({
        nextThresholds: DEFAULT_NETWORK_THRESHOLDS,
        snapshots: currentSnaps,
        existingAlerts: currentAlerts,
        uid: userId,
      }).catch((err) => {
        onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
      });
    }
  }, [firestoreEnabled, onFirestoreError, userId]);

  const acknowledgeAlert = useCallback(
    (alertId: string) => {
      const now = Date.now();
      const target = alertsRef.current.find((a) => a.alertId === alertId && !a.acknowledged);
      setAlerts((prev) =>
        prev.map((a) =>
          a.alertId === alertId && !a.acknowledged ? { ...a, acknowledged: true, acknowledgedAt: now } : a
        )
      );
      if (firestoreEnabled && userId && target) {
        void persistAcknowledgeNetworkAlerts([target], userId, now).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }
    },
    [firestoreEnabled, onFirestoreError, userId]
  );

  const acknowledgeAllAlerts = useCallback(
    (branchId?: string) => {
      const now = Date.now();
      const targets = alertsRef.current.filter(
        (a) => !a.acknowledged && (!branchId || a.branchId === branchId)
      );
      setAlerts((prev) =>
        prev.map((a) => {
          if (branchId && a.branchId !== branchId) return a;
          if (a.acknowledged) return a;
          return { ...a, acknowledged: true, acknowledgedAt: now };
        })
      );
      if (firestoreEnabled && userId && targets.length > 0) {
        void persistAcknowledgeNetworkAlerts(targets, userId, now).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }
    },
    [firestoreEnabled, onFirestoreError, userId]
  );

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
