import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createReadingRecord,
  evaluateReadingsWithDeduplication,
  generateInitialDemoReadings,
  generateSimulatedReadingBatch,
  normalizeHardwarePayload,
  reevaluateAlertsForThresholds,
  validateSensorReadingInput,
  validateThresholdValue,
} from '../services/monitoringService';
import type { Branch } from '../types/branch';
import {
  DEFAULT_MONITORING_THRESHOLDS,
  SENSOR_TYPES,
  type HardwareSensorPayload,
  type ManualReadingInput,
  type MonitoringAlert,
  type MonitoringReading,
  type MonitoringThresholds,
  type SensorType,
} from '../types/monitoring';

const MAX_READINGS_PER_BRANCH = 160;

interface UseSmartOfficeMonitoringOptions {
  branches: Branch[];
  selectedBranchId: string | null;
}

export interface UseSmartOfficeMonitoringResult {
  readings: MonitoringReading[];
  alerts: MonitoringAlert[];
  thresholds: MonitoringThresholds;
  isSimulationRunning: boolean;
  setIsSimulationRunning: (running: boolean) => void;
  recordSimulatedReading: (input: ManualReadingInput) => { ok: boolean; error?: string };
  ingestActualSensorPayload: (payload: HardwareSensorPayload) => { ok: boolean; error?: string };
  generateSampleBatch: (branchId: string) => void;
  simulateThresholdViolation: (branchId: string, sensorType?: SensorType) => void;
  simulateNormalRecovery: (branchId: string) => void;
  updateThreshold: (sensorType: SensorType, value: number) => { ok: boolean; error?: string };
  resetThresholds: () => void;
  acknowledgeAlert: (alertId: string) => void;
  acknowledgeAllAlerts: (branchId?: string) => void;
  unacknowledgedAlertCount: number;
  activeAlertCount: number;
  getLatestBySensorForBranch: (
    branchId: string
  ) => Partial<Record<SensorType, MonitoringReading>>;
}

export function useSmartOfficeMonitoring({
  branches,
  selectedBranchId,
}: UseSmartOfficeMonitoringOptions): UseSmartOfficeMonitoringResult {
  const [readings, setReadings] = useState<MonitoringReading[]>([]);
  const [alerts, setAlerts] = useState<MonitoringAlert[]>([]);
  const [thresholds, setThresholds] = useState<MonitoringThresholds>(
    DEFAULT_MONITORING_THRESHOLDS
  );
  const [isSimulationRunning, setIsSimulationRunning] = useState<boolean>(false);

  const seededBranchIdsRef = useRef<Set<string>>(new Set());
  const thresholdsRef = useRef<MonitoringThresholds>(thresholds);
  thresholdsRef.current = thresholds;

  const validBranchIds = useMemo(
    () => new Set(branches.map((b) => b.branchId)),
    [branches]
  );

  // Seed temporary in-memory demo telemetry whenever branches first appear from Firestore.
  useEffect(() => {
    const newBranches = branches.filter((b) => !seededBranchIdsRef.current.has(b.branchId));
    if (newBranches.length === 0) return;

    for (const b of newBranches) {
      seededBranchIdsRef.current.add(b.branchId);
    }

    const initialBatch = generateInitialDemoReadings(newBranches);
    setReadings((prev) => [...initialBatch, ...prev].sort((a, b) => b.timestamp - a.timestamp));
    setAlerts((prev) =>
      evaluateReadingsWithDeduplication(initialBatch, prev, thresholdsRef.current)
    );
  }, [branches]);

  const appendReadings = useCallback((incoming: MonitoringReading[]) => {
    if (incoming.length === 0) return;
    setReadings((prev) => {
      const combined = [...incoming, ...prev].sort((a, b) => b.timestamp - a.timestamp);
      const countsByBranch = new Map<string, number>();
      return combined.filter((item) => {
        const current = countsByBranch.get(item.branchId) ?? 0;
        if (current >= MAX_READINGS_PER_BRANCH) return false;
        countsByBranch.set(item.branchId, current + 1);
        return true;
      });
    });

    setAlerts((prev) =>
      evaluateReadingsWithDeduplication(incoming, prev, thresholdsRef.current)
    );
  }, []);

  const getLatestBySensorForBranch = useCallback(
    (branchId: string): Partial<Record<SensorType, MonitoringReading>> => {
      const latest: Partial<Record<SensorType, MonitoringReading>> = {};
      for (const reading of readings) {
        if (reading.branchId !== branchId) continue;
        if (!latest[reading.sensorType]) {
          latest[reading.sensorType] = reading;
        }
        if (Object.keys(latest).length === SENSOR_TYPES.length) break;
      }
      return latest;
    },
    [readings]
  );

  // Optional auto-tick simulation loop for live demo presentation.
  useEffect(() => {
    if (!isSimulationRunning || branches.length === 0) return;

    const targetBranchId = selectedBranchId ?? branches[0]?.branchId;
    if (!targetBranchId) return;

    const intervalId = window.setInterval(() => {
      const latest = getLatestBySensorForBranch(targetBranchId);
      const batch = generateSimulatedReadingBatch(targetBranchId, latest, thresholdsRef.current);
      appendReadings(batch);
    }, 4000);

    return () => window.clearInterval(intervalId);
  }, [
    isSimulationRunning,
    branches,
    selectedBranchId,
    getLatestBySensorForBranch,
    appendReadings,
  ]);

  const recordSimulatedReading = useCallback(
    (input: ManualReadingInput): { ok: boolean; error?: string } => {
      const validation = validateSensorReadingInput(input, validBranchIds);
      if (!validation.valid || validation.normalizedValue === undefined) {
        return { ok: false, error: validation.error };
      }

      const record = createReadingRecord(
        input.branchId.trim(),
        input.sensorType,
        validation.normalizedValue,
        'simulation'
      );
      appendReadings([record]);
      return { ok: true };
    },
    [appendReadings, validBranchIds]
  );

  const ingestActualSensorPayload = useCallback(
    (payload: HardwareSensorPayload): { ok: boolean; error?: string } => {
      try {
        if (!validBranchIds.has(payload.branchId.trim())) {
          return {
            ok: false,
            error: `Branch ID "${payload.branchId}" is not registered in BranchConnect.`,
          };
        }
        const record = normalizeHardwarePayload(payload);
        appendReadings([record]);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Invalid payload' };
      }
    },
    [appendReadings, validBranchIds]
  );

  const generateSampleBatch = useCallback(
    (branchId: string) => {
      const latest = getLatestBySensorForBranch(branchId);
      const batch = generateSimulatedReadingBatch(branchId, latest, thresholdsRef.current);
      appendReadings(batch);
    },
    [getLatestBySensorForBranch, appendReadings]
  );

  const simulateThresholdViolation = useCallback(
    (branchId: string, sensorType?: SensorType) => {
      const now = Date.now();
      const targetTypes = sensorType ? [sensorType] : SENSOR_TYPES;
      const t = thresholdsRef.current;

      const breachedBatch = targetTypes.map((type) => {
        let value: number;
        switch (type) {
          case 'temperature':
            value = Number((t.temperature + 4.2).toFixed(1));
            break;
          case 'humidity':
            value = Number(Math.min(98, t.humidity + 12).toFixed(1));
            break;
          case 'occupancy':
            value = Math.round(t.occupancy + 7);
            break;
          case 'electricity':
            value = Number((t.electricity + 11.5).toFixed(1));
            break;
        }
        return createReadingRecord(branchId, type, value, 'simulation', now);
      });

      appendReadings(breachedBatch);
    },
    [appendReadings]
  );

  const simulateNormalRecovery = useCallback(
    (branchId: string) => {
      const now = Date.now();
      const t = thresholdsRef.current;

      const normalBatch: MonitoringReading[] = [
        createReadingRecord(
          branchId,
          'temperature',
          Math.max(20, Number((t.temperature - 4.5).toFixed(1))),
          'simulation',
          now
        ),
        createReadingRecord(
          branchId,
          'humidity',
          Math.max(35, Number((t.humidity - 15).toFixed(1))),
          'simulation',
          now
        ),
        createReadingRecord(
          branchId,
          'occupancy',
          Math.max(4, Math.round(t.occupancy * 0.55)),
          'simulation',
          now
        ),
        createReadingRecord(
          branchId,
          'electricity',
          Math.max(8, Number((t.electricity * 0.6).toFixed(1))),
          'simulation',
          now
        ),
      ];

      appendReadings(normalBatch);
    },
    [appendReadings]
  );

  const updateThreshold = useCallback(
    (sensorType: SensorType, value: number): { ok: boolean; error?: string } => {
      const validation = validateThresholdValue(sensorType, value);
      if (!validation.valid || validation.normalizedValue === undefined) {
        return { ok: false, error: validation.error };
      }

      const nextThresholds: MonitoringThresholds = {
        ...thresholdsRef.current,
        [sensorType]: validation.normalizedValue,
      };
      setThresholds(nextThresholds);
      setAlerts((prev) => reevaluateAlertsForThresholds(readings, prev, nextThresholds));
      return { ok: true };
    },
    [readings]
  );

  const resetThresholds = useCallback(() => {
    setThresholds(DEFAULT_MONITORING_THRESHOLDS);
    setAlerts((prev) =>
      reevaluateAlertsForThresholds(readings, prev, DEFAULT_MONITORING_THRESHOLDS)
    );
  }, [readings]);

  const acknowledgeAlert = useCallback((alertId: string) => {
    const now = Date.now();
    setAlerts((prev) =>
      prev.map((alert) =>
        alert.alertId === alertId && !alert.acknowledged
          ? { ...alert, acknowledged: true, acknowledgedAt: now }
          : alert
      )
    );
  }, []);

  const acknowledgeAllAlerts = useCallback((branchId?: string) => {
    const now = Date.now();
    setAlerts((prev) =>
      prev.map((alert) => {
        if (branchId && alert.branchId !== branchId) return alert;
        if (alert.acknowledged) return alert;
        return { ...alert, acknowledged: true, acknowledgedAt: now };
      })
    );
  }, []);

  const unacknowledgedAlertCount = useMemo(
    () => alerts.filter((a) => !a.acknowledged).length,
    [alerts]
  );

  const activeAlertCount = useMemo(
    () => alerts.filter((a) => a.activeCondition).length,
    [alerts]
  );

  return {
    readings,
    alerts,
    thresholds,
    isSimulationRunning,
    setIsSimulationRunning,
    recordSimulatedReading,
    ingestActualSensorPayload,
    generateSampleBatch,
    simulateThresholdViolation,
    simulateNormalRecovery,
    updateThreshold,
    resetThresholds,
    acknowledgeAlert,
    acknowledgeAllAlerts,
    unacknowledgedAlertCount,
    activeAlertCount,
    getLatestBySensorForBranch,
  };
}
