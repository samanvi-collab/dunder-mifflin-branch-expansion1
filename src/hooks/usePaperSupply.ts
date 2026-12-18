import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
}: UsePaperSupplyOptions): UsePaperSupplyResult {
  const [snapshot, setSnapshot] = useState<PaperSupplySnapshot>(() =>
    createEmptyPaperSupplySnapshot(DEFAULT_PAPER_SUPPLY_THRESHOLDS, repository.mode)
  );
  const [isSimulationRunning, setIsSimulationRunning] = useState(false);

  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  const validBranchIds = useMemo(
    () => new Set(branches.map((b) => b.branchId)),
    [branches]
  );

  // Seed clearly labeled demo paper inventories whenever registered branches arrive.
  useEffect(() => {
    if (branches.length === 0) return;
    setSnapshot((prev) => repository.seedForBranches(prev, branches));
  }, [branches, repository]);

  // Optional auto-consumption demo loop (always explicitly tagged as simulation).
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
      setSnapshot((prev) => repository.ingestReading(prev, reading, branches));
      return { ok: true };
    },
    [branches, repository, validBranchIds]
  );

  const triggerLowStockSimulation = useCallback(
    (branchId: string) => {
      if (!validBranchIds.has(branchId)) return;
      const t = snapshotRef.current.thresholds;
      const lowTarget = Math.max(120, Math.round(t.lowStockSheets * 0.45));
      const reading = createSimulatedPaperReading(branchId, lowTarget, t);
      setSnapshot((prev) => repository.ingestReading(prev, reading, branches));
    },
    [branches, repository, validBranchIds]
  );

  const simulatePaperRestock = useCallback(
    (branchId: string) => {
      if (!validBranchIds.has(branchId)) return;
      const t = snapshotRef.current.thresholds;
      const restockTarget = Math.round(t.maxCapacitySheets * 0.86);
      const reading = createSimulatedPaperReading(branchId, restockTarget, t);
      setSnapshot((prev) => repository.ingestReading(prev, reading, branches));
    },
    [branches, repository, validBranchIds]
  );

  const ingestEsp32Reading = useCallback(
    (payload: Esp32MqttPayload): { ok: boolean; error?: string } => {
      const trimmed = payload.branchId.trim();
      if (!validBranchIds.has(trimmed)) {
        return { ok: false, error: `Branch ID "${payload.branchId}" is not registered.` };
      }
      try {
        const reading = normalizeEsp32MqttPayload(payload, snapshotRef.current.thresholds);
        setSnapshot((prev) => repository.ingestReading(prev, reading, branches));
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Invalid ESP32 MQTT payload.',
        };
      }
    },
    [branches, repository, validBranchIds]
  );

  const ingestNodeRedReading = useCallback(
    (payload: NodeRedProcessedPayload): { ok: boolean; error?: string } => {
      const trimmed = payload.branchId.trim();
      if (!validBranchIds.has(trimmed)) {
        return { ok: false, error: `Branch ID "${payload.branchId}" is not registered.` };
      }
      try {
        const reading = normalizeNodeRedPayload(payload, snapshotRef.current.thresholds);
        setSnapshot((prev) => repository.ingestReading(prev, reading, branches));
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Invalid Node-RED payload.',
        };
      }
    },
    [branches, repository, validBranchIds]
  );

  const ingestThingsBoardReading = useCallback(
    (payload: ThingsBoardTelemetryPayload): { ok: boolean; error?: string } => {
      const trimmed = payload.branchId.trim();
      if (!validBranchIds.has(trimmed)) {
        return { ok: false, error: `Branch ID "${payload.branchId}" is not registered.` };
      }
      try {
        const reading = normalizeThingsBoardPayload(payload, snapshotRef.current.thresholds);
        setSnapshot((prev) => repository.ingestReading(prev, reading, branches));
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Invalid ThingsBoard telemetry.',
        };
      }
    },
    [branches, repository, validBranchIds]
  );

  const updateThresholds = useCallback(
    (next: PaperSupplyThresholds): { ok: boolean; error?: string } => {
      const validation = validatePaperSupplyThresholds(next);
      if (!validation.valid || !validation.normalized) {
        return { ok: false, error: validation.error };
      }
      setSnapshot((prev) => repository.updateThresholds(prev, validation.normalized!));
      return { ok: true };
    },
    [repository]
  );

  const resetThresholds = useCallback(() => {
    setSnapshot((prev) => repository.updateThresholds(prev, DEFAULT_PAPER_SUPPLY_THRESHOLDS));
  }, [repository]);

  const acknowledgeAlert = useCallback(
    (alertId: string) => {
      setSnapshot((prev) => repository.acknowledgeAlert(prev, alertId));
    },
    [repository]
  );

  const acknowledgeAllAlerts = useCallback(
    (branchId?: string) => {
      setSnapshot((prev) => repository.acknowledgeAllAlerts(prev, branchId));
    },
    [repository]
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
