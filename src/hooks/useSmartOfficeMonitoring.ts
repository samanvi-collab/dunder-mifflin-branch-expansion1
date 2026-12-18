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
import {
  ensureMonitoringSeeded,
  persistAcknowledgeMonitoringAlerts,
  persistMonitoringReadingsAndAlerts,
  persistMonitoringThresholdUpdate,
  subscribeToMonitoringData,
} from '../services/smartOfficeFirestoreService';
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
  userId?: string | null;
  isAuthenticated?: boolean;
  onFirestoreError?: (error: Error) => void;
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
  userId = null,
  isAuthenticated = false,
  onFirestoreError,
}: UseSmartOfficeMonitoringOptions): UseSmartOfficeMonitoringResult {
  const firestoreEnabled = Boolean(isAuthenticated && userId);
  const [readings, setReadings] = useState<MonitoringReading[]>([]);
  const [alerts, setAlerts] = useState<MonitoringAlert[]>([]);
  const [thresholds, setThresholds] = useState<MonitoringThresholds>(
    DEFAULT_MONITORING_THRESHOLDS
  );
  const [isSimulationRunning, setIsSimulationRunning] = useState<boolean>(false);

  const seededBranchIdsRef = useRef<Set<string>>(new Set());
  const thresholdsRef = useRef<MonitoringThresholds>(thresholds);
  thresholdsRef.current = thresholds;
  const readingsRef = useRef<MonitoringReading[]>(readings);
  readingsRef.current = readings;
  const alertsRef = useRef<MonitoringAlert[]>(alerts);
  alertsRef.current = alerts;

  const validBranchIds = useMemo(
    () => new Set(branches.map((b) => b.branchId)),
    [branches]
  );

  // Subscribe to Firestore when authenticated; otherwise seed temporary local demo readings.
  useEffect(() => {
    if (!firestoreEnabled) {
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
      return;
    }

    const { unsubscribe } = subscribeToMonitoringData({
      onThresholds: (nextThresholds) => setThresholds(nextThresholds),
      onReadings: (nextReadings) => setReadings(nextReadings),
      onAlerts: (nextAlerts) => setAlerts(nextAlerts),
      onError: (err) => onFirestoreError?.(err),
    });

    return unsubscribe;
  }, [firestoreEnabled, branches, onFirestoreError]);

  // Guarded one-time baseline seeding in Firestore.
  useEffect(() => {
    if (!firestoreEnabled || !userId || branches.length === 0) return;
    void ensureMonitoringSeeded(branches, thresholdsRef.current, userId).catch((err) => {
      onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
    });
  }, [firestoreEnabled, userId, branches, onFirestoreError]);

  const appendReadingsLocalOnly = useCallback((incoming: MonitoringReading[]) => {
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

  const commitReadings = useCallback(
    (incoming: MonitoringReading[]) => {
      if (incoming.length === 0) return;
      const prevAlerts = alertsRef.current;
      const currentThresholds = thresholdsRef.current;
      appendReadingsLocalOnly(incoming);

      if (firestoreEnabled && userId) {
        void persistMonitoringReadingsAndAlerts({
          incomingReadings: incoming,
          existingAlerts: prevAlerts,
          thresholds: currentThresholds,
          uid: userId,
        }).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }
    },
    [appendReadingsLocalOnly, firestoreEnabled, onFirestoreError, userId]
  );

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

  // Optional auto-tick simulation loop for live demo presentation (local preview to respect Firestore quota).
  useEffect(() => {
    if (!isSimulationRunning || branches.length === 0) return;

    const targetBranchId = selectedBranchId ?? branches[0]?.branchId;
    if (!targetBranchId) return;

    const intervalId = window.setInterval(() => {
      const latest = getLatestBySensorForBranch(targetBranchId);
      const batch = generateSimulatedReadingBatch(targetBranchId, latest, thresholdsRef.current);
      appendReadingsLocalOnly(batch);
    }, 4000);

    return () => window.clearInterval(intervalId);
  }, [
    isSimulationRunning,
    branches,
    selectedBranchId,
    getLatestBySensorForBranch,
    appendReadingsLocalOnly,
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
      commitReadings([record]);
      return { ok: true };
    },
    [commitReadings, validBranchIds]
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
        commitReadings([record]);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Invalid payload' };
      }
    },
    [commitReadings, validBranchIds]
  );

  const generateSampleBatch = useCallback(
    (branchId: string) => {
      const latest = getLatestBySensorForBranch(branchId);
      const batch = generateSimulatedReadingBatch(branchId, latest, thresholdsRef.current);
      commitReadings(batch);
    },
    [getLatestBySensorForBranch, commitReadings]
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

      commitReadings(breachedBatch);
    },
    [commitReadings]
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

      commitReadings(normalBatch);
    },
    [commitReadings]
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
      const currentReadings = readingsRef.current;
      const currentAlerts = alertsRef.current;
      setThresholds(nextThresholds);
      setAlerts((prev) => reevaluateAlertsForThresholds(currentReadings, prev, nextThresholds));

      if (firestoreEnabled && userId) {
        void persistMonitoringThresholdUpdate({
          nextThresholds,
          readings: currentReadings,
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
    const currentReadings = readingsRef.current;
    const currentAlerts = alertsRef.current;
    setThresholds(DEFAULT_MONITORING_THRESHOLDS);
    setAlerts((prev) =>
      reevaluateAlertsForThresholds(currentReadings, prev, DEFAULT_MONITORING_THRESHOLDS)
    );

    if (firestoreEnabled && userId) {
      void persistMonitoringThresholdUpdate({
        nextThresholds: DEFAULT_MONITORING_THRESHOLDS,
        readings: currentReadings,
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
        prev.map((alert) =>
          alert.alertId === alertId && !alert.acknowledged
            ? { ...alert, acknowledged: true, acknowledgedAt: now }
            : alert
        )
      );
      if (firestoreEnabled && userId && target) {
        void persistAcknowledgeMonitoringAlerts([target], userId, now).catch((err) => {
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
        (alert) => !alert.acknowledged && (!branchId || alert.branchId === branchId)
      );
      setAlerts((prev) =>
        prev.map((alert) => {
          if (branchId && alert.branchId !== branchId) return alert;
          if (alert.acknowledged) return alert;
          return { ...alert, acknowledged: true, acknowledgedAt: now };
        })
      );
      if (firestoreEnabled && userId && targets.length > 0) {
        void persistAcknowledgeMonitoringAlerts(targets, userId, now).catch((err) => {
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
