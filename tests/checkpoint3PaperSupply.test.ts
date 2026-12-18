import test from 'node:test';
import assert from 'node:assert/strict';
import type { Timestamp } from 'firebase/firestore';
import {
  createEmptyPaperSupplySnapshot,
  LocalPaperSupplyRepository,
} from '../src/services/paperSupplyRepository';
import {
  buildPrometheusMetricsPayload,
  computePaperStockStatus,
  createSimulatedPaperReading,
  deriveDeviceConnectionStatus,
  estimateSheetsFromUltrasonicCm,
  generateInitialDemoPaperSupplyState,
  normalizeEsp32MqttPayload,
  normalizeNodeRedPayload,
  normalizeThingsBoardPayload,
  validatePaperSupplyThresholds,
} from '../src/services/paperSupplyService';
import { buildUnifiedAlerts } from '../src/services/unifiedAlertService';
import type { Branch } from '../src/types/branch';
import { DEFAULT_PAPER_SUPPLY_THRESHOLDS } from '../src/types/paperSupply';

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

test('Checkpoint 3 Scenario 1: Branch-wise stock states (HIGH/MEDIUM/LOW) and demo provenance isolation', () => {
  assert.equal(computePaperStockStatus(3600, DEFAULT_PAPER_SUPPLY_THRESHOLDS), 'HIGH');
  assert.equal(computePaperStockStatus(1800, DEFAULT_PAPER_SUPPLY_THRESHOLDS), 'MEDIUM');
  assert.equal(computePaperStockStatus(750, DEFAULT_PAPER_SUPPLY_THRESHOLDS), 'LOW');

  const seeded = generateInitialDemoPaperSupplyState(SAMPLE_BRANCHES);
  assert.equal(seeded.inventories.length, 3);
  const statuses = new Set(seeded.inventories.map((i) => i.stockStatus));
  assert.equal(statuses.has('HIGH'), true);
  assert.equal(statuses.has('MEDIUM'), true);
  assert.equal(statuses.has('LOW'), true);

  for (const inv of seeded.inventories) {
    assert.equal(inv.dataOrigin, 'simulation');
    assert.equal(inv.isHardwareVerified, false);
  }
  for (const alert of seeded.alerts) {
    assert.equal(alert.isHardwareAlert, false);
    assert.equal(alert.origin, 'simulation');
  }
});

test('Checkpoint 3 Scenario 2: ESP32/MQTT ultrasonic conversion and strict hardware vs simulation guard', () => {
  // 20cm air gap in 25cm tray => 5cm paper stack => 1000 sheets (20% of 5000)
  const sheets = estimateSheetsFromUltrasonicCm(20, 25, 5000);
  assert.equal(sheets, 1000);

  const genuineEsp = normalizeEsp32MqttPayload({
    branchId: 'BLR-01',
    deviceId: 'ESP32-HC-SR04-BLR01',
    distanceCm: 20,
    trayDepthCm: 25,
    mqttTopic: 'branchconnect/BLR-01/paper/telemetry',
  });
  assert.equal(genuineEsp.origin, 'esp32_mqtt');
  assert.equal(genuineEsp.isHardwareVerified, true);
  assert.equal(genuineEsp.sheetsRemaining, 1000);
  assert.equal(genuineEsp.stockStatus, 'LOW');

  // Even when passed through ESP32 normalizer, simulated: true MUST stay simulation
  const spoofAttempt = normalizeEsp32MqttPayload({
    branchId: 'BLR-01',
    deviceId: 'ESP32-HC-SR04-BLR01',
    distanceCm: 5,
    simulated: true,
  });
  assert.equal(spoofAttempt.origin, 'simulation');
  assert.equal(spoofAttempt.isHardwareVerified, false);

  const manualSim = createSimulatedPaperReading('BLR-01', 420);
  assert.equal(manualSim.origin, 'simulation');
  assert.equal(manualSim.isHardwareVerified, false);
});

test('Checkpoint 3 Scenario 3: Node-RED flow ingestion updates inventory and generates deduplicated hardware alerts', () => {
  const repo = new LocalPaperSupplyRepository();
  let snap = repo.seedForBranches(createEmptyPaperSupplySnapshot(), SAMPLE_BRANCHES);

  const now = Date.now();
  const nrdLow1 = normalizeNodeRedPayload({
    branchId: 'MUM-01',
    deviceId: 'ESP32-MUM-01',
    stockSheets: 620,
    flowId: 'flow-paper-alert-01',
    processedAtMs: now,
  });
  snap = repo.ingestReading(snap, nrdLow1, SAMPLE_BRANCHES);

  const mumInv = snap.inventories.find((i) => i.branchId === 'MUM-01')!;
  assert.equal(mumInv.currentSheets, 620);
  assert.equal(mumInv.stockStatus, 'LOW');
  assert.equal(mumInv.dataOrigin, 'node_red');
  assert.equal(mumInv.isHardwareVerified, true);

  const hwAlertsBefore = snap.alerts.filter(
    (a) => a.branchId === 'MUM-01' && a.isHardwareAlert && a.activeCondition
  );
  assert.equal(hwAlertsBefore.length, 1);

  // Repeated Node-RED low-stock reading deduplicates cleanly
  const nrdLow2 = normalizeNodeRedPayload({
    branchId: 'MUM-01',
    deviceId: 'ESP32-MUM-01',
    stockSheets: 480,
    processedAtMs: now + 5000,
  });
  snap = repo.ingestReading(snap, nrdLow2, SAMPLE_BRANCHES);
  const hwAlertsAfter = snap.alerts.filter(
    (a) => a.branchId === 'MUM-01' && a.isHardwareAlert && a.activeCondition
  );
  assert.equal(hwAlertsAfter.length, 1);
  assert.equal(hwAlertsAfter[0].suppressedDuplicates, 1);
  assert.equal(hwAlertsAfter[0].severity, 'critical');

  // Restock via Node-RED resolves the active hardware alert
  const nrdRestock = normalizeNodeRedPayload({
    branchId: 'MUM-01',
    deviceId: 'ESP32-MUM-01',
    stockSheets: 4200,
    processedAtMs: now + 10_000,
  });
  snap = repo.ingestReading(snap, nrdRestock, SAMPLE_BRANCHES);
  const resolved = snap.alerts.find((a) => a.alertId === hwAlertsAfter[0].alertId)!;
  assert.equal(resolved.activeCondition, false);
  assert.equal(resolved.resolvedAt, now + 10_000);
});

test('Checkpoint 3 Scenario 4: ThingsBoard telemetry, device connectivity derivation, and threshold validation', () => {
  const now = 1_700_000_000_000;
  assert.equal(
    deriveDeviceConnectionStatus({ origin: 'thingsboard', lastHeartbeatAt: now - 30_000 }, now),
    'Connected'
  );
  assert.equal(
    deriveDeviceConnectionStatus({ origin: 'thingsboard', lastHeartbeatAt: now - 240_000 }, now),
    'Stale'
  );
  assert.equal(
    deriveDeviceConnectionStatus({ origin: 'thingsboard', lastHeartbeatAt: now - 900_000 }, now),
    'Disconnected'
  );
  assert.equal(
    deriveDeviceConnectionStatus({ origin: 'simulation', lastHeartbeatAt: now }, now),
    'Simulated'
  );

  const tbReading = normalizeThingsBoardPayload({
    deviceId: 'TB-DEL-01',
    branchId: 'DEL-01',
    ts: now,
    values: {
      paper_percent: 40, // 40% of 5000 = 2000 sheets -> MEDIUM
      wifi_rssi: -62,
      device_online: true,
    },
  });
  assert.equal(tbReading.sheetsRemaining, 2000);
  assert.equal(tbReading.stockStatus, 'MEDIUM');
  assert.equal(tbReading.origin, 'thingsboard');
  assert.equal(tbReading.isHardwareVerified, true);

  const invalidThresh = validatePaperSupplyThresholds({
    lowStockSheets: 2500,
    mediumStockSheets: 1500,
    maxCapacitySheets: 5000,
  });
  assert.equal(invalidThresh.valid, false);
});

test('Checkpoint 3 Scenario 5: Prometheus metrics exposition and Unified Alert Center integration', () => {
  const repo = new LocalPaperSupplyRepository();
  let snap = repo.seedForBranches(createEmptyPaperSupplySnapshot(), SAMPLE_BRANCHES);

  const prom = buildPrometheusMetricsPayload(snap.inventories, snap.alerts, snap.devices);
  assert.ok(prom.expositionText.includes('branchconnect_paper_stock_sheets'));
  assert.ok(prom.expositionText.includes('hardware_verified="false"'));

  const unified = buildUnifiedAlerts({
    monitoringAlerts: [],
    lowStockAlerts: [],
    paperStockAlerts: snap.alerts,
    transferRequests: [],
    acknowledgedTransferKeys: new Set(),
  });
  assert.ok(unified.some((item) => item.category === 'Paper Stock' && item.navigateTo === 'paper-supply'));

  // Acknowledge via repository
  const firstAlert = snap.alerts[0];
  snap = repo.acknowledgeAlert(snap, firstAlert.alertId, 123456);
  assert.equal(snap.alerts.find((a) => a.alertId === firstAlert.alertId)?.acknowledged, true);
});
