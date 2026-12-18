import test from 'node:test';
import assert from 'node:assert/strict';
import type { Timestamp } from 'firebase/firestore';
import {
  applyNetworkSampleToSnapshots,
  computeBranchNetworkHealth,
  createNetworkSample,
  deriveResilienceMode,
  evaluateNetworkAlertsWithDeduplication,
  generateInitialDemoNetworkState,
  reevaluateSnapshotsForThresholds,
  validateCongestionThresholds,
} from '../src/services/networkResilienceService';
import { buildUnifiedAlerts } from '../src/services/unifiedAlertService';
import type { Branch } from '../src/types/branch';
import { DEFAULT_NETWORK_THRESHOLDS } from '../src/types/networkResilience';

function makeMockTimestamp(ms: number): Timestamp {
  return {
    toMillis: () => ms,
    toDate: () => new Date(ms),
    seconds: Math.floor(ms / 1000),
    nanoseconds: 0,
  } as unknown as Timestamp;
}

const SAMPLE_BRANCHES: Branch[] = [
  {
    branchId: 'BLR-01',
    name: 'Bengaluru HQ',
    city: 'Bengaluru',
    status: 'active',
    createdAt: makeMockTimestamp(Date.now() - 86_400_000),
    lastSeen: makeMockTimestamp(Date.now() - 10_000),
    createdBy: 'test-uid',
  },
  {
    branchId: 'MUM-01',
    name: 'Mumbai Branch',
    city: 'Mumbai',
    status: 'active',
    createdAt: makeMockTimestamp(Date.now() - 86_400_000),
    lastSeen: makeMockTimestamp(Date.now() - 20_000),
    createdBy: 'test-uid',
  },
  {
    branchId: 'DEL-01',
    name: 'Delhi Branch',
    city: 'Delhi',
    status: 'active',
    createdAt: makeMockTimestamp(Date.now() - 86_400_000),
    lastSeen: makeMockTimestamp(Date.now() - 30_000),
    createdBy: 'test-uid',
  },
];

const BRANCH_MAP = new Map(SAMPLE_BRANCHES.map((b) => [b.branchId, b]));

test('Checkpoint 4 Scenario 1: Health states, resilience policy mapping, and simulated demo provenance', () => {
  assert.equal(
    computeBranchNetworkHealth(45, 0.2, false, DEFAULT_NETWORK_THRESHOLDS),
    'HEALTHY'
  );
  assert.equal(
    computeBranchNetworkHealth(220, 0.5, false, DEFAULT_NETWORK_THRESHOLDS),
    'DEGRADED'
  );
  assert.equal(
    computeBranchNetworkHealth(460, 1.0, false, DEFAULT_NETWORK_THRESHOLDS),
    'CONGESTED'
  );
  assert.equal(
    computeBranchNetworkHealth(0, 100, true, DEFAULT_NETWORK_THRESHOLDS),
    'OFFLINE'
  );

  assert.equal(deriveResilienceMode('HEALTHY'), 'NORMAL');
  assert.equal(deriveResilienceMode('DEGRADED'), 'DEGRADED_THROTTLE');
  assert.equal(deriveResilienceMode('CONGESTED'), 'CACHE_FIRST_QUEUE');
  assert.equal(deriveResilienceMode('OFFLINE'), 'ISOLATED_OFFLINE');

  const demo = generateInitialDemoNetworkState(SAMPLE_BRANCHES);
  assert.equal(demo.snapshots.length, 3);
  for (const snap of demo.snapshots) {
    assert.equal(snap.origin, 'simulation');
    assert.equal(snap.isRealMeasurement, false);
  }
});

test('Checkpoint 4 Scenario 2: Real probe vs simulated metric separation and congestion alert deduplication', () => {
  const now = Date.now();
  const realHealthy = createNetworkSample({
    branchId: 'BLR-01',
    latencyMs: 36,
    jitterMs: 3,
    packetLossPct: 0,
    origin: 'vercel_edge_probe',
    timestamp: now,
  });
  assert.equal(realHealthy.isRealMeasurement, true);
  assert.equal(realHealthy.healthStatus, 'HEALTHY');

  // Simulated congestion spike on BLR-01
  const simSpike1 = createNetworkSample({
    branchId: 'BLR-01',
    latencyMs: 510,
    jitterMs: 65,
    packetLossPct: 9.5,
    origin: 'simulation',
    timestamp: now + 1000,
  });
  assert.equal(simSpike1.isRealMeasurement, false);
  assert.equal(simSpike1.healthStatus, 'CONGESTED');

  let alerts = evaluateNetworkAlertsWithDeduplication(
    [simSpike1],
    [],
    BRANCH_MAP,
    DEFAULT_NETWORK_THRESHOLDS
  );
  assert.equal(alerts.length, 2); // latency + packet_loss
  assert.equal(alerts.every((a) => !a.isRealMeasurement && a.activeCondition), true);

  // Real high-latency probe stays in its own alert bucket (never merged with simulation)
  const realSpike = createNetworkSample({
    branchId: 'BLR-01',
    latencyMs: 440,
    jitterMs: 28,
    packetLossPct: 0,
    origin: 'browser_probe',
    timestamp: now + 2000,
  });
  alerts = evaluateNetworkAlertsWithDeduplication(
    [realSpike],
    alerts,
    BRANCH_MAP,
    DEFAULT_NETWORK_THRESHOLDS
  );
  const realAlerts = alerts.filter((a) => a.isRealMeasurement && a.activeCondition);
  assert.equal(realAlerts.length, 1);
  assert.equal(realAlerts[0].metricType, 'latency');

  // Recovery resolves real latency alert while simulated alerts wait for simulated recovery
  const realRecovered = createNetworkSample({
    branchId: 'BLR-01',
    latencyMs: 44,
    jitterMs: 4,
    packetLossPct: 0,
    origin: 'browser_probe',
    timestamp: now + 5000,
  });
  alerts = evaluateNetworkAlertsWithDeduplication(
    [realRecovered],
    alerts,
    BRANCH_MAP,
    DEFAULT_NETWORK_THRESHOLDS
  );
  assert.equal(alerts.filter((a) => a.isRealMeasurement && a.activeCondition).length, 0);
});

test('Checkpoint 4 Scenario 3: Resilience state transition audit, threshold validation, and Unified Alert Center', () => {
  const invalid = validateCongestionThresholds({
    latencyWarningMs: 500,
    latencyCriticalMs: 200,
    packetLossWarningPct: 2,
    packetLossCriticalPct: 8,
    jitterWarningMs: 50,
  });
  assert.equal(invalid.valid, false);

  const demo = generateInitialDemoNetworkState(SAMPLE_BRANCHES);
  const outageSample = createNetworkSample({
    branchId: 'DEL-01',
    latencyMs: 0,
    jitterMs: 0,
    packetLossPct: 100,
    origin: 'simulation',
    isOffline: true,
    timestamp: Date.now() + 3000,
  });

  const transitioned = applyNetworkSampleToSnapshots({
    sample: outageSample,
    snapshots: demo.snapshots,
    branchesById: BRANCH_MAP,
  });
  assert.ok(transitioned.transitionLog);
  assert.equal(transitioned.transitionLog.nextStatus, 'OFFLINE');
  assert.equal(transitioned.transitionLog.resilienceMode, 'ISOLATED_OFFLINE');

  const alertsAfterOutage = evaluateNetworkAlertsWithDeduplication(
    [outageSample],
    demo.alerts,
    BRANCH_MAP,
    DEFAULT_NETWORK_THRESHOLDS
  );
  const unified = buildUnifiedAlerts({
    monitoringAlerts: [],
    lowStockAlerts: [],
    paperStockAlerts: [],
    networkAlerts: alertsAfterOutage,
    transferRequests: [],
    acknowledgedTransferKeys: new Set(),
  });
  assert.ok(
    unified.some(
      (item) =>
        item.category === 'Network Congestion' &&
        item.navigateTo === 'network-resilience' &&
        item.branchId === 'DEL-01'
    )
  );

  // Relaxing thresholds re-evaluates snapshot statuses cleanly
  const relaxed = reevaluateSnapshotsForThresholds(transitioned.snapshots, alertsAfterOutage, {
    latencyWarningMs: 300,
    latencyCriticalMs: 600,
    packetLossWarningPct: 5,
    packetLossCriticalPct: 12,
    jitterWarningMs: 80,
  });
  const mumAfter = relaxed.snapshots.find((s) => s.branchId === 'MUM-01')!;
  assert.equal(mumAfter.healthStatus, 'HEALTHY');
});
