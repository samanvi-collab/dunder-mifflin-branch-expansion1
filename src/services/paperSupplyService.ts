import type { Branch } from '../types/branch';
import {
  DEFAULT_PAPER_SUPPLY_THRESHOLDS,
  type BranchPaperInventory,
  type DeviceConnectionStatus,
  type Esp32MqttPayload,
  type NodeRedProcessedPayload,
  type PaperStockAlert,
  type PaperStockLevelStatus,
  type PaperStockReading,
  type PaperSupplyDevice,
  type PaperSupplyThresholds,
  type PrometheusMetricSample,
  type TelemetryOrigin,
  type ThingsBoardTelemetryPayload,
} from '../types/paperSupply';

export const HARDWARE_ORIGINS: ReadonlySet<TelemetryOrigin> = new Set([
  'esp32_mqtt',
  'node_red',
  'thingsboard',
]);

export const DEVICE_STALE_MS = 180_000;
export const DEVICE_OFFLINE_MS = 600_000;
export const DEFAULT_TRAY_DEPTH_CM = 25;
export const SHEETS_PER_CM = 200;

export function isHardwareTelemetryOrigin(origin: TelemetryOrigin): boolean {
  return HARDWARE_ORIGINS.has(origin);
}

export function computePaperStockStatus(
  sheets: number,
  thresholds: PaperSupplyThresholds = DEFAULT_PAPER_SUPPLY_THRESHOLDS
): PaperStockLevelStatus {
  if (sheets <= thresholds.lowStockSheets) return 'LOW';
  if (sheets <= thresholds.mediumStockSheets) return 'MEDIUM';
  return 'HIGH';
}

export function computeStockPercentage(
  sheets: number,
  maxCapacitySheets: number = DEFAULT_PAPER_SUPPLY_THRESHOLDS.maxCapacitySheets
): number {
  if (maxCapacitySheets <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((sheets / maxCapacitySheets) * 100)));
}

/**
 * Converts an ultrasonic HC-SR04 air-gap measurement (cm from sensor above tray
 * to top of paper stack) into an estimated sheet count when direct sheet count is omitted.
 */
export function estimateSheetsFromUltrasonicCm(
  distanceCm: number,
  trayDepthCm: number = DEFAULT_TRAY_DEPTH_CM,
  maxCapacitySheets: number = DEFAULT_PAPER_SUPPLY_THRESHOLDS.maxCapacitySheets
): number {
  if (!Number.isFinite(distanceCm) || distanceCm < 0) {
    throw new Error('Ultrasonic distanceCm must be a non-negative finite number.');
  }
  const effectiveDepth = Math.max(1, trayDepthCm);
  const stackHeightCm = Math.max(0, Math.min(effectiveDepth, effectiveDepth - distanceCm));
  const rawSheets = Math.round((stackHeightCm / effectiveDepth) * maxCapacitySheets);
  return Math.max(0, Math.min(maxCapacitySheets, rawSheets));
}

export function deriveDeviceConnectionStatus(
  device: Pick<PaperSupplyDevice, 'origin' | 'lastHeartbeatAt'>,
  now: number = Date.now()
): DeviceConnectionStatus {
  if (device.origin === 'simulation') {
    return 'Simulated';
  }
  if (!device.lastHeartbeatAt) {
    return 'Disconnected';
  }
  const elapsed = now - device.lastHeartbeatAt;
  if (elapsed <= DEVICE_STALE_MS) return 'Connected';
  if (elapsed <= DEVICE_OFFLINE_MS) return 'Stale';
  return 'Disconnected';
}

export function validatePaperSupplyThresholds(
  thresholds: PaperSupplyThresholds
): { valid: boolean; error?: string; normalized?: PaperSupplyThresholds } {
  const { lowStockSheets, mediumStockSheets, maxCapacitySheets } = thresholds;
  if (
    !Number.isFinite(lowStockSheets) ||
    !Number.isFinite(mediumStockSheets) ||
    !Number.isFinite(maxCapacitySheets)
  ) {
    return { valid: false, error: 'All paper thresholds must be finite numbers.' };
  }
  const low = Math.round(lowStockSheets);
  const med = Math.round(mediumStockSheets);
  const max = Math.round(maxCapacitySheets);
  if (low < 50 || max < 500 || max > 50_000) {
    return {
      valid: false,
      error: 'Thresholds must keep low stock >= 50 sheets and max capacity between 500 and 50,000 sheets.',
    };
  }
  if (low >= med || med >= max) {
    return {
      valid: false,
      error: 'Thresholds must satisfy: Low Threshold < Medium Threshold < Tray Capacity.',
    };
  }
  return {
    valid: true,
    normalized: {
      lowStockSheets: low,
      mediumStockSheets: med,
      maxCapacitySheets: max,
    },
  };
}

function makeReadingId(prefix: string, timestamp: number): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `${prefix}-${timestamp}-${rand}`;
}

export function normalizeEsp32MqttPayload(
  payload: Esp32MqttPayload,
  thresholds: PaperSupplyThresholds = DEFAULT_PAPER_SUPPLY_THRESHOLDS,
  options?: { forceSimulation?: boolean }
): PaperStockReading {
  const branchId = payload.branchId.trim();
  const deviceId = payload.deviceId.trim();
  if (!branchId || !deviceId) {
    throw new Error('ESP32 MQTT payload requires both branchId and deviceId.');
  }

  let sheetsRemaining: number;
  if (typeof payload.sheetsRemaining === 'number' && Number.isFinite(payload.sheetsRemaining)) {
    sheetsRemaining = Math.max(
      0,
      Math.min(thresholds.maxCapacitySheets, Math.round(payload.sheetsRemaining))
    );
  } else if (typeof payload.distanceCm === 'number' && Number.isFinite(payload.distanceCm)) {
    sheetsRemaining = estimateSheetsFromUltrasonicCm(
      payload.distanceCm,
      payload.trayDepthCm ?? DEFAULT_TRAY_DEPTH_CM,
      thresholds.maxCapacitySheets
    );
  } else {
    throw new Error('ESP32 MQTT payload must include numeric sheetsRemaining or distanceCm.');
  }

  const timestamp =
    typeof payload.recordedAtMs === 'number' && Number.isFinite(payload.recordedAtMs)
      ? payload.recordedAtMs
      : Date.now();

  const isSimulated = Boolean(options?.forceSimulation || payload.simulated);
  const origin: TelemetryOrigin = isSimulated ? 'simulation' : 'esp32_mqtt';

  return {
    readingId: makeReadingId(isSimulated ? 'SIM' : 'ESP', timestamp),
    branchId,
    deviceId,
    sheetsRemaining,
    percentage: computeStockPercentage(sheetsRemaining, thresholds.maxCapacitySheets),
    distanceCm:
      typeof payload.distanceCm === 'number' && Number.isFinite(payload.distanceCm)
        ? Number(payload.distanceCm.toFixed(1))
        : null,
    stockStatus: computePaperStockStatus(sheetsRemaining, thresholds),
    origin,
    isHardwareVerified: isHardwareTelemetryOrigin(origin),
    protocol: isSimulated ? 'ui_simulator' : 'mqtt_bridge',
    timestamp,
    note: payload.mqttTopic ? `MQTT ${payload.mqttTopic}` : undefined,
  };
}

export function normalizeNodeRedPayload(
  payload: NodeRedProcessedPayload,
  thresholds: PaperSupplyThresholds = DEFAULT_PAPER_SUPPLY_THRESHOLDS,
  options?: { forceSimulation?: boolean }
): PaperStockReading {
  const branchId = payload.branchId.trim();
  const deviceId = payload.deviceId.trim();
  if (!branchId || !deviceId) {
    throw new Error('Node-RED payload requires branchId and deviceId.');
  }
  if (!Number.isFinite(payload.stockSheets) || payload.stockSheets < 0) {
    throw new Error('Node-RED stockSheets must be a non-negative finite number.');
  }

  const sheetsRemaining = Math.min(thresholds.maxCapacitySheets, Math.round(payload.stockSheets));
  const timestamp =
    typeof payload.processedAtMs === 'number' && Number.isFinite(payload.processedAtMs)
      ? payload.processedAtMs
      : Date.now();

  const isSimulated = Boolean(options?.forceSimulation || payload.simulated);
  const origin: TelemetryOrigin = isSimulated ? 'simulation' : 'node_red';

  return {
    readingId: makeReadingId(isSimulated ? 'SIM' : 'NRD', timestamp),
    branchId,
    deviceId,
    sheetsRemaining,
    percentage: computeStockPercentage(sheetsRemaining, thresholds.maxCapacitySheets),
    distanceCm: null,
    stockStatus: computePaperStockStatus(sheetsRemaining, thresholds),
    origin,
    isHardwareVerified: isHardwareTelemetryOrigin(origin),
    protocol: isSimulated ? 'ui_simulator' : 'node_red_http',
    timestamp,
    note: payload.flowId ? `Node-RED flow ${payload.flowId}` : 'Node-RED HTTP flow',
  };
}

export function normalizeThingsBoardPayload(
  payload: ThingsBoardTelemetryPayload,
  thresholds: PaperSupplyThresholds = DEFAULT_PAPER_SUPPLY_THRESHOLDS,
  options?: { forceSimulation?: boolean }
): PaperStockReading {
  const branchId = payload.branchId.trim();
  const deviceId = payload.deviceId.trim();
  if (!branchId || !deviceId) {
    throw new Error('ThingsBoard telemetry requires branchId and deviceId.');
  }

  const values = payload.values;
  let sheetsRemaining: number;

  if (typeof values.paper_sheets === 'number' && Number.isFinite(values.paper_sheets)) {
    sheetsRemaining = Math.max(
      0,
      Math.min(thresholds.maxCapacitySheets, Math.round(values.paper_sheets))
    );
  } else if (typeof values.paper_percent === 'number' && Number.isFinite(values.paper_percent)) {
    const pct = Math.max(0, Math.min(100, values.paper_percent));
    sheetsRemaining = Math.round((pct / 100) * thresholds.maxCapacitySheets);
  } else if (typeof values.ultrasonic_cm === 'number' && Number.isFinite(values.ultrasonic_cm)) {
    sheetsRemaining = estimateSheetsFromUltrasonicCm(
      values.ultrasonic_cm,
      DEFAULT_TRAY_DEPTH_CM,
      thresholds.maxCapacitySheets
    );
  } else {
    throw new Error(
      'ThingsBoard telemetry must include values.paper_sheets, values.paper_percent, or values.ultrasonic_cm.'
    );
  }

  const timestamp =
    typeof payload.ts === 'number' && Number.isFinite(payload.ts) ? payload.ts : Date.now();
  const isSimulated = Boolean(options?.forceSimulation || payload.simulated);
  const origin: TelemetryOrigin = isSimulated ? 'simulation' : 'thingsboard';

  return {
    readingId: makeReadingId(isSimulated ? 'SIM' : 'TBD', timestamp),
    branchId,
    deviceId,
    sheetsRemaining,
    percentage: computeStockPercentage(sheetsRemaining, thresholds.maxCapacitySheets),
    distanceCm:
      typeof values.ultrasonic_cm === 'number' && Number.isFinite(values.ultrasonic_cm)
        ? Number(values.ultrasonic_cm.toFixed(1))
        : null,
    stockStatus: computePaperStockStatus(sheetsRemaining, thresholds),
    origin,
    isHardwareVerified: isHardwareTelemetryOrigin(origin),
    protocol: isSimulated ? 'ui_simulator' : 'thingsboard_telemetry',
    timestamp,
    note:
      typeof values.wifi_rssi === 'number'
        ? `ThingsBoard · RSSI ${values.wifi_rssi} dBm`
        : 'ThingsBoard telemetry sync',
  };
}

export function createSimulatedPaperReading(
  branchId: string,
  sheetsRemaining: number,
  thresholds: PaperSupplyThresholds = DEFAULT_PAPER_SUPPLY_THRESHOLDS,
  timestamp: number = Date.now(),
  deviceId?: string
): PaperStockReading {
  const clamped = Math.max(0, Math.min(thresholds.maxCapacitySheets, Math.round(sheetsRemaining)));
  const resolvedDeviceId = deviceId?.trim() || `SIM-TRAY-${branchId}`;
  return {
    readingId: makeReadingId('SIM', timestamp),
    branchId,
    deviceId: resolvedDeviceId,
    sheetsRemaining: clamped,
    percentage: computeStockPercentage(clamped, thresholds.maxCapacitySheets),
    distanceCm: Number(
      (DEFAULT_TRAY_DEPTH_CM * (1 - clamped / thresholds.maxCapacitySheets)).toFixed(1)
    ),
    stockStatus: computePaperStockStatus(clamped, thresholds),
    origin: 'simulation',
    isHardwareVerified: false,
    protocol: 'ui_simulator',
    timestamp,
    note: 'Simulated tray reading',
  };
}

export function evaluatePaperStockAlertsWithDeduplication(
  readings: PaperStockReading[],
  existingAlerts: PaperStockAlert[],
  branchesById: ReadonlyMap<string, Branch>,
  thresholds: PaperSupplyThresholds = DEFAULT_PAPER_SUPPLY_THRESHOLDS
): PaperStockAlert[] {
  const sorted = [...readings].sort((a, b) => a.timestamp - b.timestamp);
  let nextAlerts = existingAlerts.map((a) => ({ ...a }));

  for (const reading of sorted) {
    const isLow = reading.sheetsRemaining <= thresholds.lowStockSheets;
    const isHardware = isHardwareTelemetryOrigin(reading.origin);
    const branchName = branchesById.get(reading.branchId)?.name ?? reading.branchId;

    // Keep hardware/device alerts strictly isolated from demo/simulation alerts!
    const activeIdx = nextAlerts.findIndex(
      (a) =>
        a.branchId === reading.branchId &&
        a.isHardwareAlert === isHardware &&
        a.activeCondition
    );

    if (isLow) {
      const severity: 'warning' | 'critical' =
        reading.sheetsRemaining <= Math.round(thresholds.lowStockSheets * 0.5)
          ? 'critical'
          : 'warning';

      if (activeIdx >= 0) {
        const current = nextAlerts[activeIdx];
        nextAlerts[activeIdx] = {
          ...current,
          currentSheets: reading.sheetsRemaining,
          thresholdSheets: thresholds.lowStockSheets,
          stockStatus: computePaperStockStatus(reading.sheetsRemaining, thresholds),
          severity,
          deviceId: reading.deviceId,
          origin: reading.origin,
          lastTriggeredAt: reading.timestamp,
          suppressedDuplicates: current.suppressedDuplicates + 1,
        };
      } else {
        const alertId = `PSA-${reading.branchId}-${isHardware ? 'HW' : 'SIM'}-${reading.timestamp}-${Math.random()
          .toString(36)
          .slice(2, 6)
          .toUpperCase()}`;
        nextAlerts = [
          {
            alertId,
            branchId: reading.branchId,
            branchName,
            deviceId: reading.deviceId,
            currentSheets: reading.sheetsRemaining,
            thresholdSheets: thresholds.lowStockSheets,
            stockStatus: computePaperStockStatus(reading.sheetsRemaining, thresholds),
            severity,
            origin: reading.origin,
            isHardwareAlert: isHardware,
            activeCondition: true,
            acknowledged: false,
            timestamp: reading.timestamp,
            lastTriggeredAt: reading.timestamp,
            suppressedDuplicates: 0,
          },
          ...nextAlerts,
        ];
      }
    } else if (activeIdx >= 0) {
      nextAlerts[activeIdx] = {
        ...nextAlerts[activeIdx],
        activeCondition: false,
        resolvedAt: reading.timestamp,
      };
    }
  }

  return nextAlerts.sort((a, b) => b.lastTriggeredAt - a.lastTriggeredAt);
}

export function applyReadingToInventoryAndDevices(params: {
  reading: PaperStockReading;
  inventories: BranchPaperInventory[];
  devices: PaperSupplyDevice[];
  branchesById: ReadonlyMap<string, Branch>;
  thresholds: PaperSupplyThresholds;
}): {
  inventories: BranchPaperInventory[];
  devices: PaperSupplyDevice[];
} {
  const { reading, inventories, devices, branchesById, thresholds } = params;
  const branch = branchesById.get(reading.branchId);
  const branchName = branch?.name ?? reading.branchId;
  const city = branch?.city ?? 'Registered Branch';

  const existingInvIdx = inventories.findIndex((i) => i.branchId === reading.branchId);
  const updatedInventory: BranchPaperInventory = {
    branchId: reading.branchId,
    branchName,
    city,
    currentSheets: reading.sheetsRemaining,
    maxCapacitySheets: thresholds.maxCapacitySheets,
    lowThresholdSheets: thresholds.lowStockSheets,
    mediumThresholdSheets: thresholds.mediumStockSheets,
    stockStatus: computePaperStockStatus(reading.sheetsRemaining, thresholds),
    deviceId: reading.deviceId,
    dataOrigin: reading.origin,
    isHardwareVerified: reading.isHardwareVerified,
    lastUpdated: reading.timestamp,
    sensorDistanceCm: reading.distanceCm ?? null,
    trayId: existingInvIdx >= 0 ? inventories[existingInvIdx].trayId : `TRAY-${reading.branchId}-A`,
  };

  const nextInventories =
    existingInvIdx >= 0
      ? inventories.map((item, idx) => (idx === existingInvIdx ? updatedInventory : item))
      : [updatedInventory, ...inventories];

  const existingDeviceIdx = devices.findIndex((d) => d.deviceId === reading.deviceId);
  const connectionStatus = deriveDeviceConnectionStatus(
    { origin: reading.origin, lastHeartbeatAt: reading.timestamp },
    reading.timestamp
  );
  const updatedDevice: PaperSupplyDevice = {
    deviceId: reading.deviceId,
    branchId: reading.branchId,
    label:
      existingDeviceIdx >= 0
        ? devices[existingDeviceIdx].label
        : reading.isHardwareVerified
          ? `ESP32 Paper Sensor (${reading.branchId})`
          : `Simulated Tray Node (${reading.branchId})`,
    protocol: reading.protocol,
    origin: reading.origin,
    isHardwareVerified: reading.isHardwareVerified,
    connectionStatus,
    lastHeartbeatAt: reading.timestamp,
    latestSheetsRemaining: reading.sheetsRemaining,
    latestDistanceCm: reading.distanceCm ?? null,
    mqttTopic:
      existingDeviceIdx >= 0
        ? devices[existingDeviceIdx].mqttTopic
        : `branchconnect/${reading.branchId}/paper/telemetry`,
    firmwareVersion:
      existingDeviceIdx >= 0 ? devices[existingDeviceIdx].firmwareVersion : 'esp32-hc-sr04-v1.0',
  };

  const nextDevices =
    existingDeviceIdx >= 0
      ? devices.map((d, idx) => (idx === existingDeviceIdx ? updatedDevice : d))
      : [updatedDevice, ...devices];

  return { inventories: nextInventories, devices: nextDevices };
}

export function reevaluateInventoriesForThresholds(
  inventories: BranchPaperInventory[],
  alerts: PaperStockAlert[],
  thresholds: PaperSupplyThresholds
): { inventories: BranchPaperInventory[]; alerts: PaperStockAlert[] } {
  const nextInventories = inventories.map((inv) => ({
    ...inv,
    maxCapacitySheets: thresholds.maxCapacitySheets,
    lowThresholdSheets: thresholds.lowStockSheets,
    mediumThresholdSheets: thresholds.mediumStockSheets,
    stockStatus: computePaperStockStatus(inv.currentSheets, thresholds),
  }));

  const nextAlerts = alerts.map((alert) => {
    const inv = nextInventories.find((i) => i.branchId === alert.branchId);
    if (!inv) return alert;
    const stillLow = inv.currentSheets <= thresholds.lowStockSheets;
    return {
      ...alert,
      thresholdSheets: thresholds.lowStockSheets,
      stockStatus: inv.stockStatus,
      activeCondition: stillLow ? alert.activeCondition : false,
      resolvedAt: !stillLow && !alert.resolvedAt ? Date.now() : alert.resolvedAt,
    };
  });

  return { inventories: nextInventories, alerts: nextAlerts };
}

/**
 * Generates clearly labeled simulated demo readings across registered branches
 * so every Checkpoint 3 screen starts with realistic, non-hardware demo context.
 */
export function generateInitialDemoPaperSupplyState(
  branches: Branch[],
  thresholds: PaperSupplyThresholds = DEFAULT_PAPER_SUPPLY_THRESHOLDS,
  now: number = Date.now()
): {
  inventories: BranchPaperInventory[];
  readings: PaperStockReading[];
  devices: PaperSupplyDevice[];
  alerts: PaperStockAlert[];
} {
  const inventories: BranchPaperInventory[] = [];
  const readings: PaperStockReading[] = [];
  const devices: PaperSupplyDevice[] = [];
  const branchMap = new Map(branches.map((b) => [b.branchId, b]));

  branches.forEach((branch, idx) => {
    // Deterministic variety across branches so LOW / MEDIUM / HIGH states are all demonstrated clearly.
    const slot = idx % 3;
    const baseSheets = slot === 0 ? 3850 : slot === 1 ? 1850 : 720;
    const historyOffsets = [180, -140, 220, -110, -80, 0];
    const simDeviceId = `SIM-ESP32-${branch.branchId}`;

    let latestReading: PaperStockReading | null = null;
    historyOffsets.forEach((offset, step) => {
      const ts = now - (historyOffsets.length - 1 - step) * 45 * 60_000;
      const sheets = Math.max(
        150,
        Math.min(thresholds.maxCapacitySheets, baseSheets + offset)
      );
      const reading = createSimulatedPaperReading(
        branch.branchId,
        sheets,
        thresholds,
        ts,
        simDeviceId
      );
      readings.push(reading);
      latestReading = reading;
    });

    if (latestReading) {
      const readingRef = latestReading as PaperStockReading;
      inventories.push({
        branchId: branch.branchId,
        branchName: branch.name,
        city: branch.city,
        currentSheets: readingRef.sheetsRemaining,
        maxCapacitySheets: thresholds.maxCapacitySheets,
        lowThresholdSheets: thresholds.lowStockSheets,
        mediumThresholdSheets: thresholds.mediumStockSheets,
        stockStatus: readingRef.stockStatus,
        deviceId: simDeviceId,
        dataOrigin: 'simulation',
        isHardwareVerified: false,
        lastUpdated: readingRef.timestamp,
        sensorDistanceCm: readingRef.distanceCm ?? null,
        trayId: `TRAY-${branch.branchId}-01`,
      });

      devices.push({
        deviceId: simDeviceId,
        branchId: branch.branchId,
        label: `Demo Tray Node · ${branch.city}`,
        protocol: 'ui_simulator',
        origin: 'simulation',
        isHardwareVerified: false,
        connectionStatus: 'Simulated',
        lastHeartbeatAt: readingRef.timestamp,
        latestSheetsRemaining: readingRef.sheetsRemaining,
        latestDistanceCm: readingRef.distanceCm ?? null,
        mqttTopic: `branchconnect/${branch.branchId}/paper/telemetry`,
        firmwareVersion: 'sim-preview-v1',
      });
    }
  });

  const sortedReadings = readings.sort((a, b) => b.timestamp - a.timestamp);
  const alerts = evaluatePaperStockAlertsWithDeduplication(
    inventories.map((inv) => ({
      readingId: `SEED-${inv.branchId}`,
      branchId: inv.branchId,
      deviceId: inv.deviceId ?? `SIM-ESP32-${inv.branchId}`,
      sheetsRemaining: inv.currentSheets,
      percentage: computeStockPercentage(inv.currentSheets, thresholds.maxCapacitySheets),
      distanceCm: inv.sensorDistanceCm ?? null,
      stockStatus: inv.stockStatus,
      origin: inv.dataOrigin,
      isHardwareVerified: inv.isHardwareVerified,
      protocol: 'ui_simulator',
      timestamp: inv.lastUpdated,
    })),
    [],
    branchMap,
    thresholds
  );

  return { inventories, readings: sortedReadings, devices, alerts };
}

/**
 * Formats live inventory & alert state into Prometheus text exposition format.
 * Only reports metrics derived from actual repository state (never fabricated metrics).
 */
export function buildPrometheusMetricsPayload(
  inventories: BranchPaperInventory[],
  alerts: PaperStockAlert[],
  devices: PaperSupplyDevice[]
): { samples: PrometheusMetricSample[]; expositionText: string } {
  const samples: PrometheusMetricSample[] = [];
  const lines: string[] = [
    '# HELP branchconnect_paper_stock_sheets Current paper stock count per branch tray.',
    '# TYPE branchconnect_paper_stock_sheets gauge',
  ];

  for (const inv of inventories) {
    const labels = {
      branch_id: inv.branchId,
      stock_status: inv.stockStatus,
      origin: inv.dataOrigin,
      hardware_verified: inv.isHardwareVerified ? 'true' : 'false',
    };
    samples.push({
      name: 'branchconnect_paper_stock_sheets',
      help: 'Current paper stock count per branch tray.',
      type: 'gauge',
      labels,
      value: inv.currentSheets,
    });
    lines.push(
      `branchconnect_paper_stock_sheets{branch_id="${inv.branchId}",stock_status="${inv.stockStatus}",origin="${inv.dataOrigin}",hardware_verified="${labels.hardware_verified}"} ${inv.currentSheets}`
    );
  }

  lines.push(
    '# HELP branchconnect_paper_low_stock_alert Active low paper stock alert state (1 active, 0 resolved).'
  );
  lines.push('# TYPE branchconnect_paper_low_stock_alert gauge');
  for (const alert of alerts) {
    const activeVal = alert.activeCondition ? 1 : 0;
    const isHw = alert.isHardwareAlert ? 'true' : 'false';
    samples.push({
      name: 'branchconnect_paper_low_stock_alert',
      help: 'Active low paper stock alert state.',
      type: 'gauge',
      labels: {
        branch_id: alert.branchId,
        severity: alert.severity,
        hardware_alert: isHw,
      },
      value: activeVal,
    });
    lines.push(
      `branchconnect_paper_low_stock_alert{branch_id="${alert.branchId}",severity="${alert.severity}",hardware_alert="${isHw}"} ${activeVal}`
    );
  }

  lines.push(
    '# HELP branchconnect_iot_device_connected Hardware device connectivity (1 connected, 0 otherwise).'
  );
  lines.push('# TYPE branchconnect_iot_device_connected gauge');
  for (const dev of devices) {
    const val = dev.isHardwareVerified && dev.connectionStatus === 'Connected' ? 1 : 0;
    const isHw = dev.isHardwareVerified ? 'true' : 'false';
    samples.push({
      name: 'branchconnect_iot_device_connected',
      help: 'Hardware device connectivity.',
      type: 'gauge',
      labels: {
        branch_id: dev.branchId,
        device_id: dev.deviceId,
        protocol: dev.protocol,
        hardware_verified: isHw,
      },
      value: val,
    });
    lines.push(
      `branchconnect_iot_device_connected{branch_id="${dev.branchId}",device_id="${dev.deviceId}",protocol="${dev.protocol}",hardware_verified="${isHw}"} ${val}`
    );
  }

  return { samples, expositionText: `${lines.join('\n')}\n` };
}
