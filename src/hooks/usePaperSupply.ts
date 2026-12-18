import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ensurePaperSupplySeeded,
  persistAcknowledgeAllPaperAlerts,
  persistPaperAlertAcknowledge,
  persistPaperSupplyReading,
  persistPaperThresholdsUpdate,
  subscribeToPaperSupplyData,
} from '../services/paperSupplyFirestoreService';
import {
  createEmptyPaperSupplySnapshot,
  defaultPaperSupplyRepository,
  type PaperSupplyRepository,
} from '../services/paperSupplyRepository';
import {
  buildPrometheusMetricsPayload,
  createSimulatedPaperReading,
  deriveDeviceConnectionStatus,
  normalizeEsp32MqttPayload,
  normalizeNodeRedPayload,
  normalizeThingsBoardPayload,
  validatePaperSupplyThresholds,
} from '../services/paperSupplyService';
import type { Branch } from '../types/branch';
import {
  DEFAULT_PAPER_SUPPLY_THRESHOLDS,
  type BranchPaperInventory,
  type Esp32MqttPayload,
  type NodeRedProcessedPayload,
  type PaperStockAlert,
  type PaperStockReading,
  type PaperSupplyDevice,
  type PaperSupplySnapshot,
  type PaperSupplyThresholds,
  type PrometheusMetricSample,
  type ThingsBoardTelemetryPayload,
} from '../types/paperSupply';

interface UsePaperSupplyOptions {
  branches: Branch[];
  selectedBranchId: string | null;
  repository?: PaperSupplyRepository;
  userId?: string | null;
  isAuthenticated?: boolean;
  onFirestoreError?: (error: Error) => void;
}

export interface UsePaperSupplyResult {
  inventories: BranchPaperInventory[];
  readings: PaperStockReading[];
  devices: PaperSupplyDevice[];
  alerts: PaperStockAlert[];
  thresholds: PaperSupplyThresholds;
  repositoryMode: 'local_adapter' | 'firestore_ready';
  isSimulationRunning: boolean;
  setIsSimulationRunning: (running: boolean) => void;
  recordSimulatedReading: (
    branchId: string,
    sheetsRemaining: number,
    deviceId?: string
  ) => { ok: boolean; error?: string };
  triggerLowStockSimulation: (branchId: string) => void;
  simulatePaperRestock: (branchId: string) => void;
  ingestEsp32Reading: (payload: Esp32MqttPayload) => { ok: boolean; error?: string };
  ingestNodeRedReading: (payload: NodeRedProcessedPayload) => { ok: boolean; error?: string };
  ingestThingsBoardReading: (payload: ThingsBoardTelemetryPayload) => {
    ok: boolean;
    error?: string;
  };
  updateThresholds: (next: PaperSupplyThresholds) => { ok: boolean; error?: string };
  resetThresholds: () => void;
  acknowledgeAlert: (alertId: string) => void;
  acknowledgeAllAlerts: (branchId?: string) => void;
  prometheusMetrics: { samples: PrometheusMetricSample[]; expositionText: string };
  unacknowledgedAlertCount: number;
  activeAlertCount: number;
  hardwareAlertCount: number;
  simulatedAlertCount: number;
}

export function usePaperSupply({
  branches,
  selectedBranchId,
  repository = defaultPaperSupplyRepository,
  userId = null,
  isAuthenticated = false,
  onFirestoreError,
}: UsePaperSupplyOptions): UsePaperSupplyResult {
  const firestoreEnabled = Boolean(isAuthenticated && userId);
  const [snapshot, setSnapshot] = useState<PaperSupplySnapshot>(() =>
    createEmptyPaperSupplySnapshot(
      DEFAULT_PAPER_SUPPLY_THRESHOLDS,
      firestoreEnabled ? 'firestore_ready' : repository.mode
    )
  );
  const [isSimulationRunning, setIsSimulationRunning] = useState(false);

  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  const validBranchIds = useMemo(
    () => new Set(branches.map((b) => b.branchId)),
    [branches]
  );

  // Sync mode label with auth state.
  useEffect(() => {
    setSnapshot((prev) => ({
      ...prev,
      repositoryMode: firestoreEnabled ? 'firestore_ready' : repository.mode,
    }));
  }, [firestoreEnabled, repository.mode]);

  // Subscribe to live Firestore collections when authenticated; otherwise fall back to LocalPaperSupplyRepository.
  useEffect(() => {
    if (!firestoreEnabled) {
      if (branches.length === 0) return;
      setSnapshot((prev) => repository.seedForBranches(prev, branches));
      return;
    }

    const { unsubscribe } = subscribeToPaperSupplyData({
      onThresholds: (thresholds) =>
        setSnapshot((prev) => ({ ...prev, thresholds, repositoryMode: 'firestore_ready' })),
      onInventories: (inventories) =>
        setSnapshot((prev) => ({ ...prev, inventories, repositoryMode: 'firestore_ready' })),
      onReadings: (readings) =>
        setSnapshot((prev) => ({ ...prev, readings, repositoryMode: 'firestore_ready' })),
      onDevices: (devices) =>
        setSnapshot((prev) => ({ ...prev, devices, repositoryMode: 'firestore_ready' })),
      onAlerts: (alerts) =>
        setSnapshot((prev) => ({ ...prev, alerts, repositoryMode: 'firestore_ready' })),
      onError: (err) => onFirestoreError?.(err),
    });

    return unsubscribe;
  }, [firestoreEnabled, branches, repository, onFirestoreError]);

  // Guarded one-time seeding in Firestore for baseline & newly registered branches.
  useEffect(() => {
    if (!firestoreEnabled || !userId || branches.length === 0) return;
    void ensurePaperSupplySeeded(branches, snapshotRef.current.thresholds, userId).catch((err) => {
      onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
    });
  }, [firestoreEnabled, userId, branches, onFirestoreError]);

  // Optional auto-consumption demo loop (kept strictly local UI preview to stay within Firestore write quotas).
  useEffect(() => {
    if (!isSimulationRunning || branches.length === 0) return;
    const targetBranchId = selectedBranchId ?? branches[0]?.branchId;
    if (!targetBranchId) return;

    const intervalId = window.setInterval(() => {
      const currentSnap = snapshotRef.current;
      const currentInv = currentSnap.inventories.find((i) => i.branchId === targetBranchId);
      const currentSheets = currentInv?.currentSheets ?? 2400;
      const delta = -Math.round(80 + Math.random() * 140);
      const nextSheets = Math.max(120, currentSheets + delta);
      const reading = createSimulatedPaperReading(
        targetBranchId,
        nextSheets,
        currentSnap.thresholds
      );
      setSnapshot((prev) => repository.ingestReading(prev, reading, branches));
    }, 4500);

    return () => window.clearInterval(intervalId);
  }, [isSimulationRunning, branches, selectedBranchId, repository]);

  const commitReading = useCallback(
    (reading: PaperStockReading) => {
      const currentSnap = snapshotRef.current;
      setSnapshot((prev) => repository.ingestReading(prev, reading, branches));
      if (firestoreEnabled && userId) {
        void persistPaperSupplyReading({
          reading,
          branches,
          existingInventories: currentSnap.inventories,
          existingDevices: currentSnap.devices,
          existingAlerts: currentSnap.alerts,
          thresholds: currentSnap.thresholds,
          uid: userId,
        }).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }
    },
    [branches, firestoreEnabled, onFirestoreError, repository, userId]
  );

  const recordSimulatedReading = useCallback(
    (
      branchId: string,
      sheetsRemaining: number,
      deviceId?: string
    ): { ok: boolean; error?: string } => {
      const trimmed = branchId.trim();
      if (!validBranchIds.has(trimmed)) {
        return { ok: false, error: `Branch ID "${branchId}" is not registered.` };
      }
      if (!Number.isFinite(sheetsRemaining) || sheetsRemaining < 0) {
        return { ok: false, error: 'Paper sheet count must be a non-negative number.' };
      }
      if (sheetsRemaining > snapshotRef.current.thresholds.maxCapacitySheets) {
        return {
          ok: false,
          error: `Sheet count cannot exceed tray capacity (${snapshotRef.current.thresholds.maxCapacitySheets} sheets).`,
        };
      }
      const reading = createSimulatedPaperReading(
        trimmed,
        sheetsRemaining,
        snapshotRef.current.thresholds,
        Date.now(),
        deviceId
      );
      commitReading(reading);
      return { ok: true };
    },
    [commitReading, validBranchIds]
  );

  const triggerLowStockSimulation = useCallback(
    (branchId: string) => {
      if (!validBranchIds.has(branchId)) return;
      const t = snapshotRef.current.thresholds;
      const lowTarget = Math.max(120, Math.round(t.lowStockSheets * 0.45));
      const reading = createSimulatedPaperReading(branchId, lowTarget, t);
      commitReading(reading);
    },
    [commitReading, validBranchIds]
  );

  const simulatePaperRestock = useCallback(
    (branchId: string) => {
      if (!validBranchIds.has(branchId)) return;
      const t = snapshotRef.current.thresholds;
      const restockTarget = Math.round(t.maxCapacitySheets * 0.86);
      const reading = createSimulatedPaperReading(branchId, restockTarget, t);
      commitReading(reading);
    },
    [commitReading, validBranchIds]
  );

  const ingestEsp32Reading = useCallback(
    (payload: Esp32MqttPayload): { ok: boolean; error?: string } => {
      const trimmed = payload.branchId.trim();
      if (!validBranchIds.has(trimmed)) {
        return { ok: false, error: `Branch ID "${payload.branchId}" is not registered.` };
      }
      try {
        const reading = normalizeEsp32MqttPayload(payload, snapshotRef.current.thresholds);
        commitReading(reading);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Invalid ESP32 MQTT payload.',
        };
      }
    },
    [commitReading, validBranchIds]
  );

  const ingestNodeRedReading = useCallback(
    (payload: NodeRedProcessedPayload): { ok: boolean; error?: string } => {
      const trimmed = payload.branchId.trim();
      if (!validBranchIds.has(trimmed)) {
        return { ok: false, error: `Branch ID "${payload.branchId}" is not registered.` };
      }
      try {
        const reading = normalizeNodeRedPayload(payload, snapshotRef.current.thresholds);
        commitReading(reading);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Invalid Node-RED payload.',
        };
      }
    },
    [commitReading, validBranchIds]
  );

  const ingestThingsBoardReading = useCallback(
    (payload: ThingsBoardTelemetryPayload): { ok: boolean; error?: string } => {
      const trimmed = payload.branchId.trim();
      if (!validBranchIds.has(trimmed)) {
        return { ok: false, error: `Branch ID "${payload.branchId}" is not registered.` };
      }
      try {
        const reading = normalizeThingsBoardPayload(payload, snapshotRef.current.thresholds);
        commitReading(reading);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Invalid ThingsBoard telemetry.',
        };
      }
    },
    [commitReading, validBranchIds]
  );

  const updateThresholds = useCallback(
    (next: PaperSupplyThresholds): { ok: boolean; error?: string } => {
      const validation = validatePaperSupplyThresholds(next);
      if (!validation.valid || !validation.normalized) {
        return { ok: false, error: validation.error };
      }
      const normalized = validation.normalized;
      const currentSnap = snapshotRef.current;
      setSnapshot((prev) => repository.updateThresholds(prev, normalized));
      if (firestoreEnabled && userId) {
        void persistPaperThresholdsUpdate({
          nextThresholds: normalized,
          inventories: currentSnap.inventories,
          alerts: currentSnap.alerts,
          uid: userId,
        }).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }
      return { ok: true };
    },
    [firestoreEnabled, onFirestoreError, repository, userId]
  );

  const resetThresholds = useCallback(() => {
    const currentSnap = snapshotRef.current;
    setSnapshot((prev) => repository.updateThresholds(prev, DEFAULT_PAPER_SUPPLY_THRESHOLDS));
    if (firestoreEnabled && userId) {
      void persistPaperThresholdsUpdate({
        nextThresholds: DEFAULT_PAPER_SUPPLY_THRESHOLDS,
        inventories: currentSnap.inventories,
        alerts: currentSnap.alerts,
        uid: userId,
      }).catch((err) => {
        onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
      });
    }
  }, [firestoreEnabled, onFirestoreError, repository, userId]);

  const acknowledgeAlert = useCallback(
    (alertId: string) => {
      const now = Date.now();
      setSnapshot((prev) => repository.acknowledgeAlert(prev, alertId, now));
      if (firestoreEnabled && userId) {
        void persistPaperAlertAcknowledge(alertId, userId, now).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }
    },
    [firestoreEnabled, onFirestoreError, repository, userId]
  );

  const acknowledgeAllAlerts = useCallback(
    (branchId?: string) => {
      const now = Date.now();
      const targets = snapshotRef.current.alerts.filter(
        (a) => !a.acknowledged && (!branchId || a.branchId === branchId)
      );
      setSnapshot((prev) => repository.acknowledgeAllAlerts(prev, branchId, now));
      if (firestoreEnabled && userId && targets.length > 0) {
        void persistAcknowledgeAllPaperAlerts(targets, userId, now).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }
    },
    [firestoreEnabled, onFirestoreError, repository, userId]
  );

  const devicesWithLiveStatus = useMemo(() => {
    const now = Date.now();
    return snapshot.devices.map((device) => ({
      ...device,
      connectionStatus: deriveDeviceConnectionStatus(device, now),
    }));
  }, [snapshot.devices]);

  const prometheusMetrics = useMemo(
    () =>
      buildPrometheusMetricsPayload(
        snapshot.inventories,
        snapshot.alerts,
        devicesWithLiveStatus
      ),
    [snapshot.inventories, snapshot.alerts, devicesWithLiveStatus]
  );

  const unacknowledgedAlertCount = useMemo(
    () => snapshot.alerts.filter((a) => !a.acknowledged).length,
    [snapshot.alerts]
  );

  const activeAlertCount = useMemo(
    () => snapshot.alerts.filter((a) => a.activeCondition).length,
    [snapshot.alerts]
  );

  const hardwareAlertCount = useMemo(
    () => snapshot.alerts.filter((a) => a.isHardwareAlert && a.activeCondition).length,
    [snapshot.alerts]
  );

  const simulatedAlertCount = useMemo(
    () => snapshot.alerts.filter((a) => !a.isHardwareAlert && a.activeCondition).length,
    [snapshot.alerts]
  );

  return {
    inventories: snapshot.inventories,
    readings: snapshot.readings,
    devices: devicesWithLiveStatus,
    alerts: snapshot.alerts,
    thresholds: snapshot.thresholds,
    repositoryMode: snapshot.repositoryMode,
    isSimulationRunning,
    setIsSimulationRunning,
    recordSimulatedReading,
    triggerLowStockSimulation,
    simulatePaperRestock,
    ingestEsp32Reading,
    ingestNodeRedReading,
    ingestThingsBoardReading,
    updateThresholds,
    resetThresholds,
    acknowledgeAlert,
    acknowledgeAllAlerts,
    prometheusMetrics,
    unacknowledgedAlertCount,
    activeAlertCount,
    hardwareAlertCount,
    simulatedAlertCount,
  };
}
