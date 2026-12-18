export type PaperStockLevelStatus = 'HIGH' | 'MEDIUM' | 'LOW';

export type TelemetryOrigin = 'esp32_mqtt' | 'node_red' | 'thingsboard' | 'simulation';

export type DeviceProtocol =
  | 'mqtt_bridge'
  | 'node_red_http'
  | 'thingsboard_telemetry'
  | 'ui_simulator';

export type DeviceConnectionStatus = 'Connected' | 'Stale' | 'Disconnected' | 'Simulated';

export interface PaperSupplyThresholds {
  lowStockSheets: number;
  mediumStockSheets: number;
  maxCapacitySheets: number;
}

export const DEFAULT_PAPER_SUPPLY_THRESHOLDS: PaperSupplyThresholds = {
  lowStockSheets: 1000,
  mediumStockSheets: 2500,
  maxCapacitySheets: 5000,
};

export interface BranchPaperInventory {
  branchId: string;
  branchName: string;
  city: string;
  currentSheets: number;
  maxCapacitySheets: number;
  lowThresholdSheets: number;
  mediumThresholdSheets: number;
  stockStatus: PaperStockLevelStatus;
  deviceId: string | null;
  dataOrigin: TelemetryOrigin;
  isHardwareVerified: boolean;
  lastUpdated: number;
  sensorDistanceCm?: number | null;
  trayId: string;
}

export interface PaperStockReading {
  readingId: string;
  branchId: string;
  deviceId: string;
  sheetsRemaining: number;
  percentage: number;
  distanceCm?: number | null;
  stockStatus: PaperStockLevelStatus;
  origin: TelemetryOrigin;
  isHardwareVerified: boolean;
  protocol: DeviceProtocol;
  timestamp: number;
  note?: string;
}

export interface PaperSupplyDevice {
  deviceId: string;
  branchId: string;
  label: string;
  protocol: DeviceProtocol;
  origin: TelemetryOrigin;
  isHardwareVerified: boolean;
  connectionStatus: DeviceConnectionStatus;
  lastHeartbeatAt: number | null;
  latestSheetsRemaining: number | null;
  latestDistanceCm?: number | null;
  mqttTopic?: string;
  firmwareVersion?: string;
}

export interface PaperStockAlert {
  alertId: string;
  branchId: string;
  branchName: string;
  deviceId: string;
  currentSheets: number;
  thresholdSheets: number;
  stockStatus: PaperStockLevelStatus;
  severity: 'warning' | 'critical';
  origin: TelemetryOrigin;
  isHardwareAlert: boolean;
  activeCondition: boolean;
  acknowledged: boolean;
  acknowledgedAt?: number;
  timestamp: number;
  lastTriggeredAt: number;
  resolvedAt?: number;
  suppressedDuplicates: number;
}

export interface Esp32MqttPayload {
  branchId: string;
  deviceId: string;
  sheetsRemaining?: number;
  distanceCm?: number;
  trayDepthCm?: number;
  mqttTopic?: string;
  firmwareVersion?: string;
  recordedAtMs?: number;
  /** Must remain false/omitted for genuine ESP32 hardware; true forces simulation provenance. */
  simulated?: boolean;
}

export interface NodeRedProcessedPayload {
  branchId: string;
  deviceId: string;
  stockSheets: number;
  flowId?: string;
  processedAtMs?: number;
  /** Must remain false/omitted for genuine Node-RED flow runs; true forces simulation provenance. */
  simulated?: boolean;
}

export interface ThingsBoardTelemetryPayload {
  deviceId: string;
  branchId: string;
  ts?: number;
  values: {
    paper_sheets?: number;
    paper_percent?: number;
    ultrasonic_cm?: number;
    wifi_rssi?: number;
    device_online?: boolean;
  };
  /** Must remain false/omitted for genuine ThingsBoard telemetry; true forces simulation provenance. */
  simulated?: boolean;
}

export interface PrometheusMetricSample {
  name: string;
  help: string;
  type: 'gauge' | 'counter';
  labels: Record<string, string>;
  value: number;
}

export interface PaperSupplySnapshot {
  inventories: BranchPaperInventory[];
  readings: PaperStockReading[];
  devices: PaperSupplyDevice[];
  alerts: PaperStockAlert[];
  thresholds: PaperSupplyThresholds;
  repositoryMode: 'local_adapter' | 'firestore_ready';
}
