import {
  DEFAULT_MONITORING_THRESHOLDS,
  SENSOR_METADATA,
  SENSOR_TYPES,
  type AlertSeverity,
  type HardwareSensorPayload,
  type ManualReadingInput,
  type MonitoringAlert,
  type MonitoringReading,
  type MonitoringThresholds,
  type ReadingDataSource,
  type SensorType,
} from '../types/monitoring';
import type { Branch } from '../types/branch';

let readingSequence = 1000;
let alertSequence = 500;

function nextUniqueSuffix(): string {
  return `${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
}

function nextReadingId(branchId: string): string {
  readingSequence += 1;
  return `RD-${branchId.replace(/[^A-Z0-9]/g, '')}-${readingSequence}-${nextUniqueSuffix()}`;
}

function nextAlertId(branchId: string): string {
  alertSequence += 1;
  return `AL-${branchId.replace(/[^A-Z0-9]/g, '')}-${alertSequence}-${nextUniqueSuffix()}`;
}

export function validateSensorReadingInput(
  input: ManualReadingInput,
  validBranchIds?: ReadonlySet<string>
): {
  valid: boolean;
  error?: string;
  normalizedValue?: number;
} {
  const branchId = input.branchId.trim();
  if (!branchId) {
    return { valid: false, error: 'Select a valid branch ID before recording a reading.' };
  }

  if (validBranchIds && !validBranchIds.has(branchId)) {
    return {
      valid: false,
      error: `Branch ID "${branchId}" is not a registered BranchConnect office.`,
    };
  }

  const meta = SENSOR_METADATA[input.sensorType];
  if (!meta) {
    return { valid: false, error: 'Unsupported sensor type selected.' };
  }

  if (!Number.isFinite(input.value)) {
    return { valid: false, error: 'Reading value must be a valid finite number.' };
  }

  if (input.value < meta.minValid || input.value > meta.maxValid) {
    return {
      valid: false,
      error: `${meta.label} must be between ${meta.minValid} and ${meta.maxValid} ${meta.unit}.`,
    };
  }

  const normalizedValue =
    input.sensorType === 'occupancy'
      ? Math.round(input.value)
      : Number(input.value.toFixed(2));

  return { valid: true, normalizedValue };
}

export function validateThresholdValue(
  sensorType: SensorType,
  value: number
): { valid: boolean; error?: string; normalizedValue?: number } {
  const meta = SENSOR_METADATA[sensorType];
  if (!Number.isFinite(value)) {
    return { valid: false, error: `${meta.label} threshold must be a finite number.` };
  }
  if (value <= meta.minValid || value > meta.maxValid) {
    return {
      valid: false,
      error: `${meta.label} threshold must be > ${meta.minValid} and <= ${meta.maxValid} ${meta.unit}.`,
    };
  }
  return {
    valid: true,
    normalizedValue:
      sensorType === 'occupancy' ? Math.round(value) : Number(value.toFixed(1)),
  };
}

export function createReadingRecord(
  branchId: string,
  sensorType: SensorType,
  value: number,
  dataSource: ReadingDataSource,
  timestamp = Date.now(),
  deviceId?: string
): MonitoringReading {
  const meta = SENSOR_METADATA[sensorType];
  const normalizedValue =
    sensorType === 'occupancy' ? Math.round(value) : Number(value.toFixed(2));

  return {
    readingId: nextReadingId(branchId),
    branchId,
    sensorType,
    value: normalizedValue,
    unit: meta.unit,
    timestamp,
    dataSource,
    ...(deviceId ? { deviceId } : {}),
  };
}

/**
 * Hardware-ready adapter for future ESP32 / Arduino HTTP or MQTT endpoints.
 * Always marks validated hardware records as 'actual_sensor'.
 */
export function normalizeHardwarePayload(payload: HardwareSensorPayload): MonitoringReading {
  const validation = validateSensorReadingInput({
    branchId: payload.branchId,
    sensorType: payload.sensorType,
    value: payload.value,
  });

  if (!validation.valid || validation.normalizedValue === undefined) {
    throw new Error(validation.error ?? 'Invalid hardware sensor payload.');
  }

  return createReadingRecord(
    payload.branchId.trim(),
    payload.sensorType,
    validation.normalizedValue,
    'actual_sensor',
    payload.recordedAtMs ?? Date.now(),
    payload.deviceId
  );
}

/**
 * Generates realistic demo baseline readings for initial in-memory charts.
 * Every record is strictly tagged with dataSource: 'simulation'.
 */
export function generateInitialDemoReadings(branches: Branch[]): MonitoringReading[] {
  const now = Date.now();
  const pointsPerSensor = 8;
  const intervalMs = 5 * 60 * 1000;
  const readings: MonitoringReading[] = [];

  branches.forEach((branch, branchIdx) => {
    const tempBase = 23.2 + (branchIdx % 3) * 0.8;
    const humBase = 48 + (branchIdx % 3) * 4;
    const occBase = 11 + (branchIdx % 3) * 3;
    const elecBase = 24 + (branchIdx % 3) * 5;

    for (let step = pointsPerSensor - 1; step >= 0; step -= 1) {
      const ts = now - step * intervalMs;
      const wave = Math.sin((pointsPerSensor - step + branchIdx) * 0.75);

      readings.push(
        createReadingRecord(
          branch.branchId,
          'temperature',
          tempBase + wave * 1.1,
          'simulation',
          ts
        ),
        createReadingRecord(
          branch.branchId,
          'humidity',
          humBase + wave * 3.5,
          'simulation',
          ts
        ),
        createReadingRecord(
          branch.branchId,
          'occupancy',
          Math.max(1, Math.round(occBase + wave * 3)),
          'simulation',
          ts
        ),
        createReadingRecord(
          branch.branchId,
          'electricity',
          Math.max(4, elecBase + wave * 3.2),
          'simulation',
          ts
        )
      );
    }
  });

  return readings.sort((a, b) => b.timestamp - a.timestamp);
}

/**
 * Generates a realistic simulated telemetry tick (strictly dataSource: 'simulation').
 */
export function generateSimulatedReadingBatch(
  branchId: string,
  latestBySensor: Partial<Record<SensorType, MonitoringReading>>,
  thresholds: MonitoringThresholds = DEFAULT_MONITORING_THRESHOLDS
): MonitoringReading[] {
  const now = Date.now();

  const nextValue = (sensorType: SensorType): number => {
    const prev = latestBySensor[sensorType]?.value;
    switch (sensorType) {
      case 'temperature': {
        const base = prev ?? 24.0;
        const delta = (Math.random() - 0.48) * 1.4;
        return Math.min(Math.max(base + delta, 19), thresholds.temperature + 4);
      }
      case 'humidity': {
        const base = prev ?? 50.0;
        const delta = (Math.random() - 0.48) * 4.0;
        return Math.min(Math.max(base + delta, 30), thresholds.humidity + 8);
      }
      case 'occupancy': {
        const base = prev ?? 12;
        const delta = Math.round((Math.random() - 0.46) * 4);
        return Math.min(Math.max(base + delta, 0), thresholds.occupancy + 6);
      }
      case 'electricity': {
        const base = prev ?? 28.0;
        const delta = (Math.random() - 0.48) * 4.5;
        return Math.min(Math.max(base + delta, 5), thresholds.electricity + 10);
      }
    }
  };

  return SENSOR_TYPES.map((sensorType) =>
    createReadingRecord(branchId, sensorType, nextValue(sensorType), 'simulation', now)
  );
}

function computeSeverity(sensorType: SensorType, value: number, threshold: number): AlertSeverity {
  const meta = SENSOR_METADATA[sensorType];
  return value >= threshold * meta.criticalRatio ? 'critical' : 'warning';
}

/**
 * Evaluates incoming readings against configurable thresholds with active-condition deduplication:
 * - While a condition (${branchId}:${sensorType}) remains breached (activeCondition === true),
 *   subsequent breached readings do NOT spawn duplicate alert records; instead they update
 *   suppressedDuplicates and latest reading metadata on the active alert.
 * - Once a reading returns <= threshold, the active alert is marked resolved (activeCondition = false)
 *   so any future breach creates a fresh alert event in alert history.
 */
export function evaluateReadingsWithDeduplication(
  incomingReadings: MonitoringReading[],
  existingAlerts: MonitoringAlert[],
  thresholds: MonitoringThresholds
): MonitoringAlert[] {
  const nextAlerts = existingAlerts.map((alert) => ({ ...alert }));

  // Process chronologically from oldest to newest within the batch.
  const ordered = [...incomingReadings].sort((a, b) => a.timestamp - b.timestamp);

  for (const reading of ordered) {
    const threshold = thresholds[reading.sensorType];
    const meta = SENSOR_METADATA[reading.sensorType];
    const activeIndex = nextAlerts.findIndex(
      (alert) =>
        alert.branchId === reading.branchId &&
        alert.sensorType === reading.sensorType &&
        alert.activeCondition
    );

    if (reading.value > threshold) {
      const severity = computeSeverity(reading.sensorType, reading.value, threshold);

      if (activeIndex !== -1) {
        // Deduplicate: keep existing active alert rather than creating a repeated row.
        const current = nextAlerts[activeIndex];
        nextAlerts[activeIndex] = {
          ...current,
          readingValue: reading.value,
          thresholdValue: threshold,
          severity: current.severity === 'critical' || severity === 'critical' ? 'critical' : 'warning',
          lastTriggeredAt: reading.timestamp,
          suppressedDuplicates: current.suppressedDuplicates + 1,
        };
      } else {
        nextAlerts.unshift({
          alertId: nextAlertId(reading.branchId),
          alertType: meta.alertTypeLabel,
          sensorType: reading.sensorType,
          branchId: reading.branchId,
          severity,
          readingValue: reading.value,
          unit: meta.unit,
          thresholdValue: threshold,
          timestamp: reading.timestamp,
          lastTriggeredAt: reading.timestamp,
          acknowledged: false,
          acknowledgedAt: null,
          activeCondition: true,
          resolvedAt: null,
          suppressedDuplicates: 0,
          dataSource: reading.dataSource,
        });
      }
    } else if (activeIndex !== -1) {
      // Condition returned to normal range: close active condition while keeping alert history.
      nextAlerts[activeIndex] = {
        ...nextAlerts[activeIndex],
        activeCondition: false,
        resolvedAt: reading.timestamp,
      };
    }
  }

  return nextAlerts.sort((a, b) => b.timestamp - a.timestamp);
}

/**
 * Re-evaluates the latest reading per (branchId, sensorType) when thresholds are modified.
 */
export function reevaluateAlertsForThresholds(
  readings: MonitoringReading[],
  existingAlerts: MonitoringAlert[],
  thresholds: MonitoringThresholds
): MonitoringAlert[] {
  const latestMap = new Map<string, MonitoringReading>();
  for (const reading of readings) {
    const key = `${reading.branchId}:${reading.sensorType}`;
    const existing = latestMap.get(key);
    if (!existing || reading.timestamp > existing.timestamp) {
      latestMap.set(key, reading);
    }
  }
  return evaluateReadingsWithDeduplication(Array.from(latestMap.values()), existingAlerts, thresholds);
}
