import type { Branch } from '../types/branch';
import {
  DEFAULT_NETWORK_THRESHOLDS,
  type BranchNetworkSample,
  type BranchNetworkSnapshot,
  type EdgeProbeResult,
  type NetworkCongestionAlert,
  type NetworkCongestionThresholds,
  type NetworkHealthStatus,
  type NetworkMetricOrigin,
  type ResilienceActionMode,
  type ResilienceEventLog,
} from '../types/networkResilience';

export const REAL_NETWORK_ORIGINS: ReadonlySet<NetworkMetricOrigin> = new Set([
  'vercel_edge_probe',
  'browser_probe',
  'firestore_listener',
]);

export function isRealNetworkOrigin(origin: NetworkMetricOrigin): boolean {
  return REAL_NETWORK_ORIGINS.has(origin);
}

export function computeBranchNetworkHealth(
  latencyMs: number,
  packetLossPct: number,
  isOffline: boolean,
  thresholds: NetworkCongestionThresholds = DEFAULT_NETWORK_THRESHOLDS
): NetworkHealthStatus {
  if (isOffline || packetLossPct >= 95) {
    return 'OFFLINE';
  }
  if (
    latencyMs >= thresholds.latencyCriticalMs ||
    packetLossPct >= thresholds.packetLossCriticalPct
  ) {
    return 'CONGESTED';
  }
  if (
    latencyMs >= thresholds.latencyWarningMs ||
    packetLossPct >= thresholds.packetLossWarningPct
  ) {
    return 'DEGRADED';
  }
  return 'HEALTHY';
}

export function deriveResilienceMode(status: NetworkHealthStatus): ResilienceActionMode {
  switch (status) {
    case 'OFFLINE':
      return 'ISOLATED_OFFLINE';
    case 'CONGESTED':
      return 'CACHE_FIRST_QUEUE';
    case 'DEGRADED':
      return 'DEGRADED_THROTTLE';
    case 'HEALTHY':
      return 'NORMAL';
  }
}

export function describeResiliencePolicy(mode: ResilienceActionMode): string {
  switch (mode) {
    case 'NORMAL':
      return 'Standard live Firestore listeners & full telemetry cadence active.';
    case 'DEGRADED_THROTTLE':
      return 'Adaptive polling backoff enabled; critical branch messages remain prioritized.';
    case 'CACHE_FIRST_QUEUE':
      return 'Congestion protection active: reads served cache-first, dispatches buffered in retry queue.';
    case 'ISOLATED_OFFLINE':
      return 'Branch isolated offline: Firestore offline cache active and outbound dispatches queued until recovery.';
  }
}

export function validateCongestionThresholds(
  input: NetworkCongestionThresholds
): { valid: boolean; error?: string; normalized?: NetworkCongestionThresholds } {
  const {
    latencyWarningMs,
    latencyCriticalMs,
    packetLossWarningPct,
    packetLossCriticalPct,
    jitterWarningMs,
  } = input;

  if (
    !Number.isFinite(latencyWarningMs) ||
    !Number.isFinite(latencyCriticalMs) ||
    !Number.isFinite(packetLossWarningPct) ||
    !Number.isFinite(packetLossCriticalPct) ||
    !Number.isFinite(jitterWarningMs)
  ) {
    return { valid: false, error: 'All network thresholds must be finite numbers.' };
  }

  const latWarn = Math.round(latencyWarningMs);
  const latCrit = Math.round(latencyCriticalMs);
  const lossWarn = Number(packetLossWarningPct.toFixed(1));
  const lossCrit = Number(packetLossCriticalPct.toFixed(1));
  const jitWarn = Math.round(jitterWarningMs);

  if (latWarn < 20 || latCrit > 10_000 || latWarn >= latCrit) {
    return {
      valid: false,
      error: 'Latency thresholds must satisfy: 20 ms <= Warning < Critical <= 10,000 ms.',
    };
  }
  if (lossWarn < 0 || lossCrit > 100 || lossWarn >= lossCrit) {
    return {
      valid: false,
      error: 'Packet-loss thresholds must satisfy: 0% <= Warning < Critical <= 100%.',
    };
  }
  if (jitWarn < 5 || jitWarn > 2000) {
    return { valid: false, error: 'Jitter warning threshold must be between 5 ms and 2,000 ms.' };
  }

  return {
    valid: true,
    normalized: {
      latencyWarningMs: latWarn,
      latencyCriticalMs: latCrit,
      packetLossWarningPct: lossWarn,
      packetLossCriticalPct: lossCrit,
      jitterWarningMs: jitWarn,
    },
  };
}

function makeSampleId(prefix: string, ts: number): string {
  return `${prefix}-${ts}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export function createNetworkSample(params: {
  branchId: string;
  latencyMs: number;
  jitterMs: number;
  packetLossPct: number;
  throughputKbps?: number;
  origin: NetworkMetricOrigin;
  isOffline?: boolean;
  thresholds?: NetworkCongestionThresholds;
  timestamp?: number;
  note?: string;
}): BranchNetworkSample {
  const thresholds = params.thresholds ?? DEFAULT_NETWORK_THRESHOLDS;
  const timestamp = params.timestamp ?? Date.now();
  const isOffline = Boolean(params.isOffline);
  const latencyMs = Math.max(0, Math.round(params.latencyMs));
  const jitterMs = Math.max(0, Math.round(params.jitterMs));
  const packetLossPct = Math.max(0, Math.min(100, Number(params.packetLossPct.toFixed(1))));
  const throughputKbps = Math.max(
    0,
    Math.round(
      params.throughputKbps ??
        (isOffline ? 0 : Math.max(250, 24000 - latencyMs * 25 - packetLossPct * 900))
    )
  );
  const isRealMeasurement = isRealNetworkOrigin(params.origin);
  const healthStatus = computeBranchNetworkHealth(latencyMs, packetLossPct, isOffline, thresholds);

  return {
    sampleId: makeSampleId(isRealMeasurement ? 'PRB' : 'NET', timestamp),
    branchId: params.branchId,
    latencyMs,
    jitterMs,
    packetLossPct,
    throughputKbps,
    origin: params.origin,
    isRealMeasurement,
    healthStatus,
    timestamp,
    note: params.note,
  };
}

export function evaluateNetworkAlertsWithDeduplication(
  samples: BranchNetworkSample[],
  existingAlerts: NetworkCongestionAlert[],
  branchesById: ReadonlyMap<string, Branch>,
  thresholds: NetworkCongestionThresholds = DEFAULT_NETWORK_THRESHOLDS
): NetworkCongestionAlert[] {
  const ordered = [...samples].sort((a, b) => a.timestamp - b.timestamp);
  let nextAlerts = existingAlerts.map((a) => ({ ...a }));

  for (const sample of ordered) {
    const branchName = branchesById.get(sample.branchId)?.name ?? sample.branchId;
    const isOffline = sample.healthStatus === 'OFFLINE';

    const checks: Array<{
      metricType: 'latency' | 'packet_loss' | 'outage';
      breached: boolean;
      observedValue: number;
      thresholdValue: number;
      unit: string;
      severity: 'warning' | 'critical';
    }> = [
      {
        metricType: 'outage',
        breached: isOffline,
        observedValue: 100,
        thresholdValue: 95,
        unit: '%',
        severity: 'critical',
      },
      {
        metricType: 'latency',
        breached: !isOffline && sample.latencyMs >= thresholds.latencyWarningMs,
        observedValue: sample.latencyMs,
        thresholdValue:
          sample.latencyMs >= thresholds.latencyCriticalMs
            ? thresholds.latencyCriticalMs
            : thresholds.latencyWarningMs,
        unit: 'ms',
        severity: sample.latencyMs >= thresholds.latencyCriticalMs ? 'critical' : 'warning',
      },
      {
        metricType: 'packet_loss',
        breached: !isOffline && sample.packetLossPct >= thresholds.packetLossWarningPct,
        observedValue: sample.packetLossPct,
        thresholdValue:
          sample.packetLossPct >= thresholds.packetLossCriticalPct
            ? thresholds.packetLossCriticalPct
            : thresholds.packetLossWarningPct,
        unit: '%',
        severity:
          sample.packetLossPct >= thresholds.packetLossCriticalPct ? 'critical' : 'warning',
      },
    ];

    for (const check of checks) {
      // Strictly separate real probe alerts from simulated demo alerts.
      const activeIdx = nextAlerts.findIndex(
        (a) =>
          a.branchId === sample.branchId &&
          a.metricType === check.metricType &&
          a.isRealMeasurement === sample.isRealMeasurement &&
          a.activeCondition
      );

      if (check.breached) {
        if (activeIdx >= 0) {
          const cur = nextAlerts[activeIdx];
          nextAlerts[activeIdx] = {
            ...cur,
            observedValue: check.observedValue,
            thresholdValue: check.thresholdValue,
            severity: cur.severity === 'critical' || check.severity === 'critical' ? 'critical' : 'warning',
            origin: sample.origin,
            lastTriggeredAt: sample.timestamp,
            suppressedDuplicates: cur.suppressedDuplicates + 1,
          };
        } else {
          const alertId = `NETAL-${sample.branchId}-${check.metricType.toUpperCase()}-${
            sample.isRealMeasurement ? 'REAL' : 'SIM'
          }-${sample.timestamp}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
          nextAlerts = [
            {
              alertId,
              branchId: sample.branchId,
              branchName,
              metricType: check.metricType,
              observedValue: check.observedValue,
              thresholdValue: check.thresholdValue,
              unit: check.unit,
              severity: check.severity,
              origin: sample.origin,
              isRealMeasurement: sample.isRealMeasurement,
              activeCondition: true,
              acknowledged: false,
              timestamp: sample.timestamp,
              lastTriggeredAt: sample.timestamp,
              suppressedDuplicates: 0,
            },
            ...nextAlerts,
          ];
        }
      } else if (activeIdx >= 0) {
        nextAlerts[activeIdx] = {
          ...nextAlerts[activeIdx],
          activeCondition: false,
          resolvedAt: sample.timestamp,
        };
      }
    }
  }

  return nextAlerts.sort((a, b) => b.lastTriggeredAt - a.lastTriggeredAt);
}

export function applyNetworkSampleToSnapshots(params: {
  sample: BranchNetworkSample;
  snapshots: BranchNetworkSnapshot[];
  branchesById: ReadonlyMap<string, Branch>;
  probeRegion?: string;
}): {
  snapshots: BranchNetworkSnapshot[];
  transitionLog: ResilienceEventLog | null;
} {
  const { sample, snapshots, branchesById, probeRegion } = params;
  const branch = branchesById.get(sample.branchId);
  const existingIdx = snapshots.findIndex((s) => s.branchId === sample.branchId);
  const prevStatus: NetworkHealthStatus =
    existingIdx >= 0 ? snapshots[existingIdx].healthStatus : 'HEALTHY';
  const resilienceMode = deriveResilienceMode(sample.healthStatus);

  const nextSnapshot: BranchNetworkSnapshot = {
    branchId: sample.branchId,
    branchName: branch?.name ?? (existingIdx >= 0 ? snapshots[existingIdx].branchName : sample.branchId),
    city: branch?.city ?? (existingIdx >= 0 ? snapshots[existingIdx].city : 'Registered Branch'),
    healthStatus: sample.healthStatus,
    latencyMs: sample.latencyMs,
    jitterMs: sample.jitterMs,
    packetLossPct: sample.packetLossPct,
    throughputKbps: sample.throughputKbps,
    origin: sample.origin,
    isRealMeasurement: sample.isRealMeasurement,
    resilienceMode,
    lastCheckedAt: sample.timestamp,
    probeRegion: probeRegion ?? (existingIdx >= 0 ? snapshots[existingIdx].probeRegion : undefined),
  };

  const nextSnapshots =
    existingIdx >= 0
      ? snapshots.map((s, idx) => (idx === existingIdx ? nextSnapshot : s))
      : [nextSnapshot, ...snapshots];

  const transitionLog: ResilienceEventLog | null =
    prevStatus !== sample.healthStatus
      ? {
          eventId: `REV-${sample.branchId}-${sample.timestamp}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
          branchId: sample.branchId,
          previousStatus: prevStatus,
          nextStatus: sample.healthStatus,
          resilienceMode,
          message: describeResiliencePolicy(resilienceMode),
          isRealMeasurement: sample.isRealMeasurement,
          timestamp: sample.timestamp,
        }
      : null;

  return { snapshots: nextSnapshots, transitionLog };
}

export function reevaluateSnapshotsForThresholds(
  snapshots: BranchNetworkSnapshot[],
  alerts: NetworkCongestionAlert[],
  thresholds: NetworkCongestionThresholds
): { snapshots: BranchNetworkSnapshot[]; alerts: NetworkCongestionAlert[] } {
  const nextSnapshots = snapshots.map((snap) => {
    const isOffline = snap.healthStatus === 'OFFLINE' || snap.packetLossPct >= 95;
    const nextHealth = computeBranchNetworkHealth(
      snap.latencyMs,
      snap.packetLossPct,
      isOffline,
      thresholds
    );
    return {
      ...snap,
      healthStatus: nextHealth,
      resilienceMode: deriveResilienceMode(nextHealth),
    };
  });

  const nextAlerts = alerts.map((alert) => {
    const snap = nextSnapshots.find((s) => s.branchId === alert.branchId);
    if (!snap) return alert;
    let stillBreached = false;
    if (alert.metricType === 'outage') {
      stillBreached = snap.healthStatus === 'OFFLINE';
    } else if (alert.metricType === 'latency') {
      stillBreached = snap.healthStatus !== 'OFFLINE' && snap.latencyMs >= thresholds.latencyWarningMs;
    } else {
      stillBreached =
        snap.healthStatus !== 'OFFLINE' && snap.packetLossPct >= thresholds.packetLossWarningPct;
    }
    return {
      ...alert,
      activeCondition: stillBreached ? alert.activeCondition : false,
      resolvedAt: !stillBreached && !alert.resolvedAt ? Date.now() : alert.resolvedAt,
    };
  });

  return { snapshots: nextSnapshots, alerts: nextAlerts };
}

/**
 * Generates clearly labeled simulated baseline metrics across registered branches
 * so multi-branch visualizations work out-of-the-box without claiming real WAN probes.
 */
export function generateInitialDemoNetworkState(
  branches: Branch[],
  thresholds: NetworkCongestionThresholds = DEFAULT_NETWORK_THRESHOLDS,
  now: number = Date.now()
): {
  snapshots: BranchNetworkSnapshot[];
  samples: BranchNetworkSample[];
  alerts: NetworkCongestionAlert[];
} {
  const snapshots: BranchNetworkSnapshot[] = [];
  const samples: BranchNetworkSample[] = [];
  const branchMap = new Map(branches.map((b) => [b.branchId, b]));

  branches.forEach((branch, idx) => {
    const slot = idx % 3;
    const baseLatency = slot === 0 ? 48 : slot === 1 ? 215 : 68;
    const baseLoss = slot === 0 ? 0.2 : slot === 1 ? 3.4 : 0.6;
    const offsets = [-12, 8, -5, 14, -4, 0];

    let latest: BranchNetworkSample | null = null;
    offsets.forEach((delta, step) => {
      const ts = now - (offsets.length - 1 - step) * 180_000;
      const sample = createNetworkSample({
        branchId: branch.branchId,
        latencyMs: Math.max(18, baseLatency + delta),
        jitterMs: Math.max(3, Math.round((baseLatency + delta) * 0.14)),
        packetLossPct: Math.max(0, Number((baseLoss + (step % 2) * 0.3).toFixed(1))),
        origin: 'simulation',
        thresholds,
        timestamp: ts,
        note: 'Simulated WAN baseline',
      });
      samples.push(sample);
      latest = sample;
    });

    if (latest) {
      const latestRef = latest as BranchNetworkSample;
      snapshots.push({
        branchId: branch.branchId,
        branchName: branch.name,
        city: branch.city,
        healthStatus: latestRef.healthStatus,
        latencyMs: latestRef.latencyMs,
        jitterMs: latestRef.jitterMs,
        packetLossPct: latestRef.packetLossPct,
        throughputKbps: latestRef.throughputKbps,
        origin: 'simulation',
        isRealMeasurement: false,
        resilienceMode: deriveResilienceMode(latestRef.healthStatus),
        lastCheckedAt: latestRef.timestamp,
      });
    }
  });

  const sortedSamples = samples.sort((a, b) => b.timestamp - a.timestamp);
  const alerts = evaluateNetworkAlertsWithDeduplication(
    snapshots.map((snap) => ({
      sampleId: `SEED-${snap.branchId}`,
      branchId: snap.branchId,
      latencyMs: snap.latencyMs,
      jitterMs: snap.jitterMs,
      packetLossPct: snap.packetLossPct,
      throughputKbps: snap.throughputKbps,
      origin: 'simulation',
      isRealMeasurement: false,
      healthStatus: snap.healthStatus,
      timestamp: snap.lastCheckedAt,
    })),
    [],
    branchMap,
    thresholds
  );

  return { snapshots, samples: sortedSamples, alerts };
}

/**
 * Performs a real client-to-cloud HTTP RTT probe against `/api/network/health`
 * (or falls back transparently to a real same-origin static RTT probe in local Vite dev).
 */
export async function measureRealBrowserCloudProbe(
  branchId: string
): Promise<EdgeProbeResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      branchId,
      latencyMs: 0,
      packetLossPct: 100,
      origin: 'browser_probe',
      endpointAvailable: false,
      region: 'offline-navigator',
      isOffline: true,
      note: 'Browser navigator.onLine reported offline',
    };
  }

  const start = performance.now();
  try {
    const response = await fetch('/api/network/health', {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    const rttMs = Math.max(1, Math.round(performance.now() - start));
    const contentType = response.headers.get('content-type') ?? '';

    if (response.ok && contentType.includes('application/json')) {
      const payload = (await response.json()) as {
        ok?: boolean;
        service?: string;
        region?: string;
      };
      if (payload.ok && payload.service === 'branchconnect-cloud-api') {
        return {
          branchId,
          latencyMs: rttMs,
          packetLossPct: 0,
          origin: 'vercel_edge_probe',
          endpointAvailable: true,
          region: payload.region ?? 'vercel-node',
          isOffline: false,
          note: `Real HTTP RTT to /api/network/health (${payload.region ?? 'cloud'})`,
        };
      }
    }

    // Pure local Vite dev server returns index.html instead of serverless JSON.
    return {
      branchId,
      latencyMs: rttMs,
      packetLossPct: 0,
      origin: 'browser_probe',
      endpointAvailable: false,
      region: 'local-vite-origin',
      isOffline: false,
      note: 'Real same-origin browser RTT (local Vite dev; deploy to Vercel for /api/network/health serverless probe)',
    };
  } catch {
    const elapsed = Math.max(1, Math.round(performance.now() - start));
    return {
      branchId,
      latencyMs: elapsed,
      packetLossPct: 100,
      origin: 'browser_probe',
      endpointAvailable: false,
      region: 'unreachable',
      isOffline: true,
      note: 'HTTP probe failed — network unreachable',
    };
  }
}
