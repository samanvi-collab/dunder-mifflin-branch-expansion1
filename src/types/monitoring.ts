export type SensorType = 'temperature' | 'humidity' | 'occupancy' | 'electricity';

export type SensorUnit = '°C' | '%' | 'people' | 'kWh';

export type ReadingDataSource = 'simulation' | 'actual_sensor';

export type AlertSeverity = 'warning' | 'critical';

export interface MonitoringReading {
  readingId: string;
  branchId: string;
  sensorType: SensorType;
  value: number;
  unit: SensorUnit;
  timestamp: number;
  dataSource: ReadingDataSource;
  deviceId?: string;
}

export interface MonitoringThresholds {
  temperature: number; // °C
  humidity: number; // %
  occupancy: number; // people
  electricity: number; // kWh
}

export interface MonitoringAlert {
  alertId: string;
  alertType: string;
  sensorType: SensorType;
  branchId: string;
  severity: AlertSeverity;
  readingValue: number;
  unit: SensorUnit;
  thresholdValue: number;
  timestamp: number;
  lastTriggeredAt: number;
  acknowledged: boolean;
  acknowledgedAt: number | null;
  activeCondition: boolean;
  resolvedAt: number | null;
  suppressedDuplicates: number;
  dataSource: ReadingDataSource;
}

export interface ManualReadingInput {
  branchId: string;
  sensorType: SensorType;
  value: number;
}

/**
 * Contract reserved for future ESP32 / Arduino HTTP/MQTT telemetry ingestion.
 */
export interface HardwareSensorPayload {
  deviceId: string;
  branchId: string;
  sensorType: SensorType;
  value: number;
  unit: SensorUnit;
  recordedAtMs?: number;
}

export interface SensorMetadata {
  type: SensorType;
  label: string;
  unit: SensorUnit;
  alertTypeLabel: string;
  minValid: number;
  maxValid: number;
  step: number;
  defaultThreshold: number;
  criticalRatio: number; // Multiplier above threshold to escalate warning -> critical
  chartColor: string;
  softBgClass: string;
  iconBgClass: string;
}

export const SENSOR_METADATA: Record<SensorType, SensorMetadata> = {
  temperature: {
    type: 'temperature',
    label: 'Temperature',
    unit: '°C',
    alertTypeLabel: 'High Temperature Alert',
    minValid: -20,
    maxValid: 85,
    step: 0.1,
    defaultThreshold: 28,
    criticalRatio: 1.15,
    chartColor: '#EA580C',
    softBgClass: 'bg-[#FFF7F2] border-[#FFE5D6]',
    iconBgClass: 'bg-[#FFE5D6] text-[#EA580C]',
  },
  humidity: {
    type: 'humidity',
    label: 'Humidity',
    unit: '%',
    alertTypeLabel: 'High Humidity Alert',
    minValid: 0,
    maxValid: 100,
    step: 0.5,
    defaultThreshold: 65,
    criticalRatio: 1.15,
    chartColor: '#2563EB',
    softBgClass: 'bg-[#F0F7FF] border-[#DCEBFF]',
    iconBgClass: 'bg-[#DCEBFF] text-[#2563EB]',
  },
  occupancy: {
    type: 'occupancy',
    label: 'Room Occupancy',
    unit: 'people',
    alertTypeLabel: 'Room Occupancy Limit Alert',
    minValid: 0,
    maxValid: 500,
    step: 1,
    defaultThreshold: 25,
    criticalRatio: 1.2,
    chartColor: '#6D4AFF',
    softBgClass: 'bg-[#F6F3FF] border-[#E9E2FF]',
    iconBgClass: 'bg-[#EAE2FF] text-[#6D4AFF]',
  },
  electricity: {
    type: 'electricity',
    label: 'Electricity Consumption',
    unit: 'kWh',
    alertTypeLabel: 'High Electricity Consumption Alert',
    minValid: 0,
    maxValid: 5000,
    step: 0.5,
    defaultThreshold: 45,
    criticalRatio: 1.2,
    chartColor: '#16A34A',
    softBgClass: 'bg-[#F2FBF7] border-[#D8F5E5]',
    iconBgClass: 'bg-[#D8F5E5] text-[#16A34A]',
  },
};

export const DEFAULT_MONITORING_THRESHOLDS: MonitoringThresholds = {
  temperature: SENSOR_METADATA.temperature.defaultThreshold,
  humidity: SENSOR_METADATA.humidity.defaultThreshold,
  occupancy: SENSOR_METADATA.occupancy.defaultThreshold,
  electricity: SENSOR_METADATA.electricity.defaultThreshold,
};

export const SENSOR_TYPES: readonly SensorType[] = [
  'temperature',
  'humidity',
  'occupancy',
  'electricity',
];
