import test from 'node:test';
import assert from 'node:assert/strict';
import type { Timestamp } from 'firebase/firestore';
import {
  createReadingRecord,
  evaluateReadingsWithDeduplication,
  generateInitialDemoReadings,
  normalizeHardwarePayload,
  validateSensorReadingInput,
  validateThresholdValue,
} from '../src/services/monitoringService';
import {
  buildTransferRequestRecord,
  evaluateLowStockAlerts,
  executeApprovedTransferCompletion,
  generateInitialDemoResources,
  validateResourceInput,
  validateTransferRequestInput,
} from '../src/services/resourceService';
import {
  buildUnifiedAlerts,
  filterUnifiedAlertsByBranch,
} from '../src/services/unifiedAlertService';
import { getBranchConnectivity } from '../src/utils/timeFormat';
import { BRANCH_SCHEMA_LIMITS, type Branch } from '../src/types/branch';
import { DELIVERY_STATUS_ORDER, MESSAGE_SCHEMA_LIMITS } from '../src/types/message';
import { DEFAULT_MONITORING_THRESHOLDS } from '../src/types/monitoring';

function makeMockTimestamp(ms: number): Timestamp {
  return {
    toMillis: () => ms,
    toDate: () => new Date(ms),
    seconds: Math.floor(ms / 1000),
    nanoseconds: (ms % 1000) * 1_000_000,
    isEqual: (other: Timestamp) => other.toMillis() === ms,
    toJSON: () => ({ seconds: Math.floor(ms / 1000), nanoseconds: 0, type: 'timestamp' }),
    valueOf: () => String(ms),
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
    lastSeen: makeMockTimestamp(Date.now() - 30_000),
    createdBy: 'test-uid',
  },
  {
    branchId: 'DEL-01',
    name: 'Delhi Branch',
    city: 'Delhi',
    status: 'active',
    createdAt: makeMockTimestamp(Date.now() - 86_400_000),
    lastSeen: makeMockTimestamp(Date.now() - 600_000),
    createdBy: 'test-uid',
  },
];

const VALID_BRANCH_IDS = new Set(SAMPLE_BRANCHES.map((b) => b.branchId));

test('Scenario 1: Smart Office Monitoring seeds branch-scoped readings strictly tagged as simulation', () => {
  const readings = generateInitialDemoReadings(SAMPLE_BRANCHES);
  const blrReadings = readings.filter((r) => r.branchId === 'BLR-01');

  assert.equal(blrReadings.length, 32); // 8 points * 4 sensors
  const sensorSet = new Set(blrReadings.map((r) => r.sensorType));
  assert.deepEqual(
    [...sensorSet].sort(),
    ['electricity', 'humidity', 'occupancy', 'temperature']
  );

  for (const reading of readings) {
    assert.ok(reading.readingId.startsWith('RD-'));
    assert.equal(reading.dataSource, 'simulation');
    assert.ok(VALID_BRANCH_IDS.has(reading.branchId));
    assert.ok(Number.isFinite(reading.value));
    assert.ok(reading.timestamp > 0);
  }
});

test('Scenarios 2 & 3: Monitoring threshold alerts trigger, deduplicate while breached, recover cleanly, and enforce input validation', () => {
  // Invalid value range rejected
  const outOfRange = validateSensorReadingInput(
    { branchId: 'BLR-01', sensorType: 'temperature', value: 120 },
    VALID_BRANCH_IDS
  );
  assert.equal(outOfRange.valid, false);

  // Unknown branch ID rejected
  const unknownBranch = validateSensorReadingInput(
    { branchId: 'XXX-99', sensorType: 'temperature', value: 26 },
    VALID_BRANCH_IDS
  );
  assert.equal(unknownBranch.valid, false);

  // Invalid threshold rejected
  const invalidThreshold = validateThresholdValue('humidity', 105);
  assert.equal(invalidThreshold.valid, false);

  // Breach threshold (> 28°C)
  const t1 = Date.now();
  const highTemp1 = createReadingRecord('BLR-01', 'temperature', 32.5, 'simulation', t1);
  let alerts = evaluateReadingsWithDeduplication([highTemp1], [], DEFAULT_MONITORING_THRESHOLDS);

  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].alertType, 'High Temperature Alert');
  assert.equal(alerts[0].branchId, 'BLR-01');
  assert.equal(alerts[0].severity, 'critical'); // 32.5 >= 28 * 1.15 (32.2)
  assert.equal(alerts[0].activeCondition, true);
  assert.equal(alerts[0].suppressedDuplicates, 0);

  // Repeated breach while condition remains active must deduplicate
  const highTemp2 = createReadingRecord('BLR-01', 'temperature', 30.2, 'simulation', t1 + 5000);
  alerts = evaluateReadingsWithDeduplication([highTemp2], alerts, DEFAULT_MONITORING_THRESHOLDS);

  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].suppressedDuplicates, 1);
  assert.equal(alerts[0].readingValue, 30.2);
  assert.equal(alerts[0].activeCondition, true);

  // Normal recovery resolves activeCondition while retaining history
  const normalTemp = createReadingRecord('BLR-01', 'temperature', 24.0, 'simulation', t1 + 10000);
  alerts = evaluateReadingsWithDeduplication([normalTemp], alerts, DEFAULT_MONITORING_THRESHOLDS);

  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].activeCondition, false);
  assert.equal(alerts[0].resolvedAt, t1 + 10000);

  // Future hardware payload adapter marks source as actual_sensor
  const hwReading = normalizeHardwarePayload({
    deviceId: 'ESP32-BLR-01',
    branchId: 'BLR-01',
    sensorType: 'electricity',
    value: 52.5,
    unit: 'kWh',
    recordedAtMs: t1 + 15000,
  });
  assert.equal(hwReading.dataSource, 'actual_sensor');
  assert.equal(hwReading.deviceId, 'ESP32-BLR-01');
});

test('Scenarios 4 & 5: Resource inventory seeds accurately, triggers deduplicated low-stock alerts, and prevents negative stock', () => {
  const negCheck = validateResourceInput({
    name: 'Test Desk',
    category: 'Furniture',
    branchId: 'BLR-01',
    totalQuantity: 5,
    allocatedQuantity: 8,
    minimumThreshold: 2,
  });
  assert.equal(negCheck.valid, false);

  const { resources } = generateInitialDemoResources(SAMPLE_BRANCHES);
  const blrLaptops = resources.find(
    (r) => r.branchId === 'BLR-01' && r.name === 'Business Laptops'
  );
  const mumLaptops = resources.find(
    (r) => r.branchId === 'MUM-01' && r.name === 'Business Laptops'
  );

  assert.ok(blrLaptops);
  assert.ok(mumLaptops);
  assert.equal(blrLaptops.availableQuantity, 3);
  assert.equal(blrLaptops.minimumThreshold, 5);
  assert.equal(mumLaptops.availableQuantity, 14);

  let lowStockAlerts = evaluateLowStockAlerts(resources, []);
  const blrLaptopAlert = lowStockAlerts.filter(
    (a) => a.branchId === 'BLR-01' && a.resourceId === blrLaptops.resourceId && a.activeCondition
  );
  assert.equal(blrLaptopAlert.length, 1);

  // Re-evaluating low stock while condition persists must NOT create duplicate active alerts
  lowStockAlerts = evaluateLowStockAlerts(resources, lowStockAlerts);
  const blrLaptopAlertAfter = lowStockAlerts.filter(
    (a) => a.branchId === 'BLR-01' && a.resourceId === blrLaptops.resourceId && a.activeCondition
  );
  assert.equal(blrLaptopAlertAfter.length, 1);
});

test('Scenarios 6, 7 & 8: Inter-branch transfer lifecycle updates inventory, records transaction, resolves low stock, and blocks over-transfer or duplicate completion', () => {
  const { resources } = generateInitialDemoResources(SAMPLE_BRANCHES);
  const mumLaptops = resources.find(
    (r) => r.branchId === 'MUM-01' && r.name === 'Business Laptops'
  )!;

  // Same-branch transfer rejected
  const sameBranchCheck = validateTransferRequestInput(
    {
      sourceBranchId: 'MUM-01',
      destinationBranchId: 'MUM-01',
      resourceId: mumLaptops.resourceId,
      requestedQuantity: 2,
      reason: 'Internal desk move',
    },
    resources
  );
  assert.equal(sameBranchCheck.valid, false);

  // Over-available transfer rejected (MUM-01 has 14 available)
  const overStockCheck = validateTransferRequestInput(
    {
      sourceBranchId: 'MUM-01',
      destinationBranchId: 'BLR-01',
      resourceId: mumLaptops.resourceId,
      requestedQuantity: 20,
      reason: 'Urgent hiring batch',
    },
    resources
  );
  assert.equal(overStockCheck.valid, false);

  // Valid request: BLR-01 requests 5 laptops from MUM-01
  const validCheck = validateTransferRequestInput(
    {
      sourceBranchId: 'MUM-01',
      destinationBranchId: 'BLR-01',
      resourceId: mumLaptops.resourceId,
      requestedQuantity: 5,
      reason: 'New onboarding cohort in Bengaluru',
    },
    resources
  );
  assert.equal(validCheck.valid, true);

  const pendingReq = buildTransferRequestRecord(
    {
      sourceBranchId: 'MUM-01',
      destinationBranchId: 'BLR-01',
      resourceId: mumLaptops.resourceId,
      requestedQuantity: 5,
      reason: 'New onboarding cohort in Bengaluru',
    },
    validCheck.sourceResource!
  );
  assert.equal(pendingReq.status, 'Pending');

  // Cannot complete while Pending
  const completePending = executeApprovedTransferCompletion(pendingReq, resources);
  assert.equal(completePending.ok, false);

  // Approve -> Complete
  const approvedReq = { ...pendingReq, status: 'Approved' as const };
  const outcome = executeApprovedTransferCompletion(approvedReq, resources);
  assert.equal(outcome.ok, true);
  if (!outcome.ok) return;

  assert.equal(outcome.updatedRequest.status, 'Completed');
  assert.equal(outcome.transaction.transactionType, 'Inter-Branch Transfer');
  assert.equal(outcome.transaction.requestRef, pendingReq.requestId);
  assert.equal(outcome.transaction.quantityTransferred, 5);

  const mumAfter = outcome.updatedResources.find(
    (r) => r.branchId === 'MUM-01' && r.name === 'Business Laptops'
  )!;
  const blrAfter = outcome.updatedResources.find(
    (r) => r.branchId === 'BLR-01' && r.name === 'Business Laptops'
  )!;
  assert.equal(mumAfter.totalQuantity, 17);
  assert.equal(mumAfter.availableQuantity, 9);
  assert.equal(blrAfter.totalQuantity, 29);
  assert.equal(blrAfter.availableQuantity, 8);

  // Bengaluru's low-stock alert for Business Laptops auto-resolves (8 > 5)
  const alertsBefore = evaluateLowStockAlerts(resources, []);
  const alertsAfter = evaluateLowStockAlerts(outcome.updatedResources, alertsBefore);
  const blrAlertAfter = alertsAfter.find(
    (a) => a.branchId === 'BLR-01' && a.resourceName === 'Business Laptops'
  );
  assert.ok(blrAlertAfter);
  assert.equal(blrAlertAfter.activeCondition, false);

  // Duplicate completion of Completed request is blocked
  const duplicateCompletion = executeApprovedTransferCompletion(
    outcome.updatedRequest,
    outcome.updatedResources
  );
  assert.equal(duplicateCompletion.ok, false);
});

test('Scenario 9: Unified Alert Center aggregates all 5 alert categories and obeys shared branch context filtering', () => {
  const now = Date.now();
  const monitoringAlerts = evaluateReadingsWithDeduplication(
    [
      createReadingRecord('BLR-01', 'temperature', 31, 'simulation', now),
      createReadingRecord('DEL-01', 'electricity', 55, 'simulation', now - 1000),
      createReadingRecord('MUM-01', 'occupancy', 34, 'simulation', now - 2000),
    ],
    [],
    DEFAULT_MONITORING_THRESHOLDS
  );

  const { resources } = generateInitialDemoResources(SAMPLE_BRANCHES);
  const lowStockAlerts = evaluateLowStockAlerts(resources, []);
  const mumLaptops = resources.find(
    (r) => r.branchId === 'MUM-01' && r.name === 'Business Laptops'
  )!;
  const req = buildTransferRequestRecord(
    {
      sourceBranchId: 'MUM-01',
      destinationBranchId: 'BLR-01',
      resourceId: mumLaptops.resourceId,
      requestedQuantity: 4,
      reason: 'Q4 staffing expansion',
    },
    mumLaptops,
    now + 500
  );

  const unified = buildUnifiedAlerts({
    monitoringAlerts,
    lowStockAlerts,
    transferRequests: [req],
    acknowledgedTransferKeys: new Set(),
  });

  const categories = new Set(unified.map((u) => u.category));
  assert.equal(categories.has('Monitoring Threshold'), true);
  assert.equal(categories.has('High Electricity'), true);
  assert.equal(categories.has('Room Occupancy'), true);
  assert.equal(categories.has('Low Stock'), true);
  assert.equal(categories.has('Resource Transfer'), true);

  // Shared branch scoping for BLR-01 includes BLR-01 alerts AND incoming MUM-01 -> BLR-01 transfer,
  // while excluding DEL-01-only and MUM-01-only monitoring alerts.
  const blrScoped = filterUnifiedAlertsByBranch(unified, 'BLR-01');
  assert.equal(
    blrScoped.some((u) => u.category === 'Resource Transfer' && u.secondaryBranchId === 'BLR-01'),
    true
  );
  assert.equal(
    blrScoped.some((u) => u.branchId === 'DEL-01'),
    false
  );
  assert.equal(filterUnifiedAlertsByBranch(unified, 'ALL').length, unified.length);
});

test('Scenario 10: Checkpoint 1 schema invariants and real connectivity derivation (no fabricated online states)', () => {
  assert.equal(BRANCH_SCHEMA_LIMITS.BRANCH_ID_PATTERN.test('BLR-01'), true);
  assert.equal(BRANCH_SCHEMA_LIMITS.BRANCH_ID_PATTERN.test('INVALID'), false);
  assert.equal(MESSAGE_SCHEMA_LIMITS.CONTENT_MAX_LENGTH, 2000);

  // Delivery status order is strictly monotonic: sent < delivered < read
  assert.ok(DELIVERY_STATUS_ORDER.sent < DELIVERY_STATUS_ORDER.delivered);
  assert.ok(DELIVERY_STATUS_ORDER.delivered < DELIVERY_STATUS_ORDER.read);

  // Connectivity derived strictly from timestamp / active session
  const now = 1_700_000_000_000;
  assert.equal(getBranchConnectivity(null, false, now), 'Never Connected');
  assert.equal(getBranchConnectivity(makeMockTimestamp(now - 60_000), false, now), 'Online');
  assert.equal(getBranchConnectivity(makeMockTimestamp(now - 360_000), false, now), 'Offline');
  assert.equal(getBranchConnectivity(null, true, now), 'Online');
});
