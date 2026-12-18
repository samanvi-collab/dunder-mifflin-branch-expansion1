export type NetworkHealthStatus = 'HEALTHY' | 'DEGRADED' | 'CONGESTED' | 'OFFLINE';

export type NetworkMetricOrigin =
  | 'vercel_edge_probe'
  | 'browser_probe'
  | 'firestore_listener'
  | 'simulation';

export type ResilienceActionMode =
  | 'NORMAL'
  | 'DEGRADED_THROTTLE'
  | 'CACHE_FIRST_QUEUE'
  | 'ISOLATED_OFFLINE';

export interface NetworkCongestionThresholds {
  latencyWarningMs: number;
  latencyCriticalMs: number;
  packetLossWarningPct: number;
  packetLossCriticalPct: number;
  jitterWarningMs: number;
}

export const DEFAULT_NETWORK_THRESHOLDS: NetworkCongestionThresholds = {
  latencyWarningMs: 180,
  latencyCriticalMs: 400,
  packetLossWarningPct: 2,
  packetLossCriticalPct: 8,
  jitterWarningMs: 50,
};

export interface BranchNetworkSample {
  sampleId: string;
  branchId: string;
  latencyMs: number;
  jitterMs: number;
  packetLossPct: number;
  throughputKbps: number;
  origin: NetworkMetricOrigin;
  isRealMeasurement: boolean;
  healthStatus: NetworkHealthStatus;
  timestamp: number;
  note?: string;
}

export interface QueuedResilienceDispatch {
  queueId: string;
  branchId: string;
  summary: string;
  queuedAt: number;
  status: 'queued' | 'flushed';
  flushedAt?: number;
}

export interface BranchNetworkSnapshot {
  branchId: string;
  branchName: string;
  city: string;
  healthStatus: NetworkHealthStatus;
  latencyMs: number;
  jitterMs: number;
  packetLossPct: number;
  throughputKbps: number;
  origin: NetworkMetricOrigin;
  isRealMeasurement: boolean;
  resilienceMode: ResilienceActionMode;
  lastCheckedAt: number;
  probeRegion?: string;
}

export interface NetworkCongestionAlert {
  alertId: string;
  branchId: string;
  branchName: string;
  metricType: 'latency' | 'packet_loss' | 'outage';
  observedValue: number;
  thresholdValue: number;
  unit: string;
  severity: 'warning' | 'critical';
  origin: NetworkMetricOrigin;
  isRealMeasurement: boolean;
  activeCondition: boolean;
  acknowledged: boolean;
  acknowledgedAt?: number;
  timestamp: number;
  lastTriggeredAt: number;
  resolvedAt?: number;
  suppressedDuplicates: number;
}

export interface ResilienceEventLog {
  eventId: string;
  branchId: string;
  previousStatus: NetworkHealthStatus;
  nextStatus: NetworkHealthStatus;
  resilienceMode: ResilienceActionMode;
  message: string;
  isRealMeasurement: boolean;
  timestamp: number;
}

export interface EdgeProbeResult {
  branchId: string;
  latencyMs: number;
  packetLossPct: number;
  origin: 'vercel_edge_probe' | 'browser_probe';
  endpointAvailable: boolean;
  region: string;
  isOffline: boolean;
  note: string;
}
