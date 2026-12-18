import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { OperationType, type Branch } from '../types/branch';
import {
  DEFAULT_MONITORING_THRESHOLDS,
  SENSOR_METADATA,
  type MonitoringAlert,
  type MonitoringReading,
  type MonitoringThresholds,
} from '../types/monitoring';
import type {
  LowStockAlert,
  OfficeResource,
  ResourceTransaction,
  ResourceTransferRequest,
} from '../types/resource';
import { handleFirestoreError } from './firestoreError';
import {
  createReadingRecord,
  evaluateReadingsWithDeduplication,
  reevaluateAlertsForThresholds,
} from './monitoringService';
import {
  buildTransactionRecord,
  evaluateLowStockAlerts,
  generateInitialDemoResources,
} from './resourceService';

const MONITORING_SETTINGS_COLLECTION = 'monitoringSettings';
const MONITORING_THRESHOLDS_DOC = 'thresholds';
const MONITORING_READINGS_COLLECTION = 'monitoringReadings';
const MONITORING_ALERTS_COLLECTION = 'monitoringAlerts';
const SYSTEM_COLLECTION = 'system';
const MONITORING_SEED_DOC = 'monitoringSeed';

const RESOURCES_COLLECTION = 'officeResources';
const RESOURCE_REQUESTS_COLLECTION = 'resourceRequests';
const RESOURCE_TRANSACTIONS_COLLECTION = 'resourceTransactions';
const LOW_STOCK_ALERTS_COLLECTION = 'lowStockAlerts';
const RESOURCE_SEED_DOC = 'resourceSeed';

function sanitizeId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '-');
  return cleaned.slice(0, 128) || `ID-${Date.now()}`;
}

function makeSeedResourceId(branchId: string, name: string): string {
  const slug = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  return sanitizeId(`RES-SEED-${branchId}-${slug}`);
}

// ============================================================================
// SMART OFFICE MONITORING (CHECKPOINT 2)
// ============================================================================

export function subscribeToMonitoringData(params: {
  onThresholds: (thresholds: MonitoringThresholds) => void;
  onReadings: (readings: MonitoringReading[]) => void;
  onAlerts: (alerts: MonitoringAlert[]) => void;
  onError?: (error: Error) => void;
}): { unsubscribe: () => void } {
  const reportError = (error: unknown, op: OperationType, path: string) => {
    try {
      handleFirestoreError(error, op, path);
    } catch (wrapped) {
      params.onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  const unsubThresholds = onSnapshot(
    doc(db, MONITORING_SETTINGS_COLLECTION, MONITORING_THRESHOLDS_DOC),
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      params.onThresholds({
        temperature: Number(d.temperature ?? DEFAULT_MONITORING_THRESHOLDS.temperature),
        humidity: Number(d.humidity ?? DEFAULT_MONITORING_THRESHOLDS.humidity),
        occupancy: Math.round(Number(d.occupancy ?? DEFAULT_MONITORING_THRESHOLDS.occupancy)),
        electricity: Number(d.electricity ?? DEFAULT_MONITORING_THRESHOLDS.electricity),
      });
    },
    (error) =>
      reportError(
        error,
        OperationType.GET,
        `${MONITORING_SETTINGS_COLLECTION}/${MONITORING_THRESHOLDS_DOC}`
      )
  );

  const unsubReadings = onSnapshot(
    query(
      collection(db, MONITORING_READINGS_COLLECTION),
      orderBy('timestampMs', 'desc'),
      limit(160)
    ),
    (snap) => {
      const items: MonitoringReading[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          readingId: String(d.readingId),
          branchId: String(d.branchId),
          sensorType: d.sensorType,
          value: Number(d.value),
          unit: d.unit,
          timestamp: Number(d.timestampMs),
          dataSource: d.dataSource,
          deviceId: typeof d.deviceId === 'string' ? d.deviceId : undefined,
        } as MonitoringReading;
      });
      params.onReadings(items);
    },
    (error) => reportError(error, OperationType.LIST, MONITORING_READINGS_COLLECTION)
  );

  const unsubAlerts = onSnapshot(
    query(
      collection(db, MONITORING_ALERTS_COLLECTION),
      orderBy('lastTriggeredAtMs', 'desc'),
      limit(100)
    ),
    (snap) => {
      const items: MonitoringAlert[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          alertId: String(d.alertId),
          alertType: String(d.alertType),
          sensorType: d.sensorType,
          branchId: String(d.branchId),
          severity: d.severity,
          readingValue: Number(d.readingValue),
          unit: d.unit,
          thresholdValue: Number(d.thresholdValue),
          timestamp: Number(d.timestampMs),
          lastTriggeredAt: Number(d.lastTriggeredAtMs),
          acknowledged: Boolean(d.acknowledged),
          acknowledgedAt: typeof d.acknowledgedAtMs === 'number' ? d.acknowledgedAtMs : null,
          activeCondition: Boolean(d.activeCondition),
          resolvedAt: typeof d.resolvedAtMs === 'number' ? d.resolvedAtMs : null,
          suppressedDuplicates: Number(d.suppressedDuplicates ?? 0),
          dataSource: d.dataSource,
        } as MonitoringAlert;
      });
      params.onAlerts(items);
    },
    (error) => reportError(error, OperationType.LIST, MONITORING_ALERTS_COLLECTION)
  );

  const unsubs: Unsubscribe[] = [unsubThresholds, unsubReadings, unsubAlerts];
  return {
    unsubscribe: () => {
      for (const unsub of unsubs) unsub();
    },
  };
}

export async function ensureMonitoringSeeded(
  branches: Branch[],
  thresholds: MonitoringThresholds,
  uid: string
): Promise<void> {
  if (branches.length === 0) return;
  const seedRef = doc(db, SYSTEM_COLLECTION, MONITORING_SEED_DOC);
  const settingsRef = doc(db, MONITORING_SETTINGS_COLLECTION, MONITORING_THRESHOLDS_DOC);

  try {
    await runTransaction(db, async (tx) => {
      const [seedSnap, settingsSnap] = await Promise.all([
        tx.get(seedRef),
        tx.get(settingsRef),
      ]);
      if (seedSnap.exists()) return;

      if (!settingsSnap.exists()) {
        tx.set(settingsRef, {
          settingId: 'thresholds',
          temperature: thresholds.temperature,
          humidity: thresholds.humidity,
          occupancy: Math.round(thresholds.occupancy),
          electricity: thresholds.electricity,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      }

      const now = Date.now();
      branches.slice(0, 8).forEach((branch, branchIdx) => {
        const tempBase = 23.2 + (branchIdx % 3) * 0.8;
        const humBase = 48 + (branchIdx % 3) * 4;
        const occBase = 11 + (branchIdx % 3) * 3;
        const elecBase = 24 + (branchIdx % 3) * 5;

        [1, 0].forEach((step) => {
          const ts = now - step * 10 * 60_000;
          const wave = Math.sin((branchIdx + step + 1) * 0.75);
          const batch = [
            createReadingRecord(branch.branchId, 'temperature', tempBase + wave * 1.1, 'simulation', ts),
            createReadingRecord(branch.branchId, 'humidity', humBase + wave * 3.5, 'simulation', ts),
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
            ),
          ];

          for (const rec of batch) {
            const safeId = sanitizeId(`SEED-${rec.branchId}-${rec.sensorType}-${step}`);
            tx.set(doc(db, MONITORING_READINGS_COLLECTION, safeId), {
              readingId: safeId,
              branchId: rec.branchId,
              sensorType: rec.sensorType,
              value: rec.value,
              unit: SENSOR_METADATA[rec.sensorType].unit,
              timestampMs: Math.round(rec.timestamp),
              dataSource: rec.dataSource,
              deviceId: null,
              createdAt: serverTimestamp(),
              createdBy: uid,
            });
          }
        });
      });

      tx.set(seedRef, {
        seeded: true,
        seededAt: serverTimestamp(),
        seededBy: uid,
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SYSTEM_COLLECTION}/${MONITORING_SEED_DOC}`);
  }
}

export async function persistMonitoringReadingsAndAlerts(params: {
  incomingReadings: MonitoringReading[];
  existingAlerts: MonitoringAlert[];
  thresholds: MonitoringThresholds;
  uid: string;
}): Promise<void> {
  const { incomingReadings, existingAlerts, thresholds, uid } = params;
  if (incomingReadings.length === 0) return;

  const nextAlerts = evaluateReadingsWithDeduplication(
    incomingReadings,
    existingAlerts,
    thresholds
  );

  // Identify only alerts that changed or were newly created.
  const prevById = new Map(existingAlerts.map((a) => [a.alertId, a]));
  const changedAlerts = nextAlerts.filter((al) => {
    const prev = prevById.get(al.alertId);
    if (!prev) return true;
    return (
      prev.activeCondition !== al.activeCondition ||
      prev.readingValue !== al.readingValue ||
      prev.severity !== al.severity ||
      prev.suppressedDuplicates !== al.suppressedDuplicates ||
      prev.thresholdValue !== al.thresholdValue
    );
  });

  try {
    await runTransaction(db, async (tx) => {
      const alertSnaps = await Promise.all(
        changedAlerts.map((al) =>
          tx.get(doc(db, MONITORING_ALERTS_COLLECTION, sanitizeId(al.alertId)))
        )
      );

      for (const reading of incomingReadings) {
        const safeId = sanitizeId(reading.readingId);
        tx.set(doc(db, MONITORING_READINGS_COLLECTION, safeId), {
          readingId: safeId,
          branchId: reading.branchId,
          sensorType: reading.sensorType,
          value: reading.sensorType === 'occupancy' ? Math.round(reading.value) : reading.value,
          unit: reading.unit,
          timestampMs: Math.round(reading.timestamp),
          dataSource: reading.dataSource,
          deviceId: reading.deviceId ? sanitizeId(reading.deviceId) : null,
          createdAt: serverTimestamp(),
          createdBy: uid,
        });
      }

      changedAlerts.forEach((al, idx) => {
        const safeId = sanitizeId(al.alertId);
        const ref = doc(db, MONITORING_ALERTS_COLLECTION, safeId);
        if (!alertSnaps[idx]?.exists()) {
          tx.set(ref, {
            alertId: safeId,
            alertType: al.alertType.slice(0, 80),
            sensorType: al.sensorType,
            branchId: al.branchId,
            severity: al.severity,
            readingValue: al.readingValue,
            unit: al.unit,
            thresholdValue: al.thresholdValue,
            timestampMs: Math.round(al.timestamp),
            lastTriggeredAtMs: Math.round(al.lastTriggeredAt),
            acknowledged: al.acknowledged,
            acknowledgedAtMs: al.acknowledgedAt ? Math.round(al.acknowledgedAt) : null,
            activeCondition: al.activeCondition,
            resolvedAtMs: al.resolvedAt ? Math.round(al.resolvedAt) : null,
            suppressedDuplicates: Math.round(al.suppressedDuplicates),
            dataSource: al.dataSource,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: uid,
            updatedBy: uid,
          });
        } else {
          tx.update(ref, {
            severity: al.severity,
            readingValue: al.readingValue,
            thresholdValue: al.thresholdValue,
            lastTriggeredAtMs: Math.round(al.lastTriggeredAt),
            activeCondition: al.activeCondition,
            resolvedAtMs: al.resolvedAt ? Math.round(al.resolvedAt) : null,
            suppressedDuplicates: Math.round(al.suppressedDuplicates),
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        }
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, MONITORING_READINGS_COLLECTION);
  }
}

export async function persistMonitoringThresholdUpdate(params: {
  nextThresholds: MonitoringThresholds;
  readings: MonitoringReading[];
  existingAlerts: MonitoringAlert[];
  uid: string;
}): Promise<void> {
  const { nextThresholds, readings, existingAlerts, uid } = params;
  const nextAlerts = reevaluateAlertsForThresholds(readings, existingAlerts, nextThresholds);
  const prevById = new Map(existingAlerts.map((a) => [a.alertId, a]));
  const changedAlerts = nextAlerts.filter((al) => {
    const prev = prevById.get(al.alertId);
    if (!prev) return true;
    return (
      prev.activeCondition !== al.activeCondition ||
      prev.thresholdValue !== al.thresholdValue ||
      prev.severity !== al.severity ||
      prev.suppressedDuplicates !== al.suppressedDuplicates
    );
  });

  const settingsRef = doc(db, MONITORING_SETTINGS_COLLECTION, MONITORING_THRESHOLDS_DOC);
  try {
    await runTransaction(db, async (tx) => {
      const settingsSnap = await tx.get(settingsRef);
      const alertSnaps = await Promise.all(
        changedAlerts.map((al) =>
          tx.get(doc(db, MONITORING_ALERTS_COLLECTION, sanitizeId(al.alertId)))
        )
      );

      if (!settingsSnap.exists()) {
        tx.set(settingsRef, {
          settingId: 'thresholds',
          temperature: nextThresholds.temperature,
          humidity: nextThresholds.humidity,
          occupancy: Math.round(nextThresholds.occupancy),
          electricity: nextThresholds.electricity,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      } else {
        tx.update(settingsRef, {
          temperature: nextThresholds.temperature,
          humidity: nextThresholds.humidity,
          occupancy: Math.round(nextThresholds.occupancy),
          electricity: nextThresholds.electricity,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      }

      changedAlerts.forEach((al, idx) => {
        const safeId = sanitizeId(al.alertId);
        const ref = doc(db, MONITORING_ALERTS_COLLECTION, safeId);
        if (!alertSnaps[idx]?.exists()) {
          tx.set(ref, {
            alertId: safeId,
            alertType: al.alertType.slice(0, 80),
            sensorType: al.sensorType,
            branchId: al.branchId,
            severity: al.severity,
            readingValue: al.readingValue,
            unit: al.unit,
            thresholdValue: al.thresholdValue,
            timestampMs: Math.round(al.timestamp),
            lastTriggeredAtMs: Math.round(al.lastTriggeredAt),
            acknowledged: al.acknowledged,
            acknowledgedAtMs: al.acknowledgedAt ? Math.round(al.acknowledgedAt) : null,
            activeCondition: al.activeCondition,
            resolvedAtMs: al.resolvedAt ? Math.round(al.resolvedAt) : null,
            suppressedDuplicates: Math.round(al.suppressedDuplicates),
            dataSource: al.dataSource,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: uid,
            updatedBy: uid,
          });
        } else {
          tx.update(ref, {
            severity: al.severity,
            readingValue: al.readingValue,
            thresholdValue: al.thresholdValue,
            lastTriggeredAtMs: Math.round(al.lastTriggeredAt),
            activeCondition: al.activeCondition,
            resolvedAtMs: al.resolvedAt ? Math.round(al.resolvedAt) : null,
            suppressedDuplicates: Math.round(al.suppressedDuplicates),
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        }
      });
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `${MONITORING_SETTINGS_COLLECTION}/${MONITORING_THRESHOLDS_DOC}`
    );
  }
}

export async function persistAcknowledgeMonitoringAlerts(
  alertsToAck: MonitoringAlert[],
  uid: string,
  now: number = Date.now()
): Promise<void> {
  if (alertsToAck.length === 0) return;
  const batch = writeBatch(db);
  for (const al of alertsToAck) {
    const safeId = sanitizeId(al.alertId);
    batch.update(doc(db, MONITORING_ALERTS_COLLECTION, safeId), {
      acknowledged: true,
      acknowledgedAtMs: Math.round(now),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, MONITORING_ALERTS_COLLECTION);
  }
}

// ============================================================================
// RESOURCE MANAGEMENT & TRANSFERS (CHECKPOINT 2)
// ============================================================================

export function subscribeToResourceManagementData(params: {
  onResources: (resources: OfficeResource[]) => void;
  onRequests: (requests: ResourceTransferRequest[]) => void;
  onTransactions: (transactions: ResourceTransaction[]) => void;
  onLowStockAlerts: (alerts: LowStockAlert[]) => void;
  onError?: (error: Error) => void;
}): { unsubscribe: () => void } {
  const reportError = (error: unknown, op: OperationType, path: string) => {
    try {
      handleFirestoreError(error, op, path);
    } catch (wrapped) {
      params.onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  const unsubResources = onSnapshot(
    query(collection(db, RESOURCES_COLLECTION), limit(150)),
    (snap) => {
      const items: OfficeResource[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            resourceId: String(d.resourceId),
            name: String(d.name),
            category: d.category,
            branchId: String(d.branchId),
            totalQuantity: Number(d.totalQuantity),
            allocatedQuantity: Number(d.allocatedQuantity),
            availableQuantity: Number(d.availableQuantity),
            minimumThreshold: Number(d.minimumThreshold),
            lastUpdated: Number(d.lastUpdatedMs),
          } as OfficeResource;
        })
        .sort((a, b) => b.lastUpdated - a.lastUpdated);
      params.onResources(items);
    },
    (error) => reportError(error, OperationType.LIST, RESOURCES_COLLECTION)
  );

  const unsubRequests = onSnapshot(
    query(
      collection(db, RESOURCE_REQUESTS_COLLECTION),
      orderBy('updatedAtMs', 'desc'),
      limit(100)
    ),
    (snap) => {
      const items: ResourceTransferRequest[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          requestId: String(d.requestId),
          sourceBranchId: String(d.sourceBranchId),
          destinationBranchId: String(d.destinationBranchId),
          resourceId: String(d.resourceId),
          resourceName: String(d.resourceName),
          category: d.category,
          requestedQuantity: Number(d.requestedQuantity),
          reason: String(d.reason),
          createdAt: Number(d.createdAtMs),
          updatedAt: Number(d.updatedAtMs),
          status: d.status,
          ...(typeof d.reviewNote === 'string' && d.reviewNote.length > 0
            ? { reviewNote: d.reviewNote }
            : {}),
        } as ResourceTransferRequest;
      });
      params.onRequests(items);
    },
    (error) => reportError(error, OperationType.LIST, RESOURCE_REQUESTS_COLLECTION)
  );

  const unsubTransactions = onSnapshot(
    query(
      collection(db, RESOURCE_TRANSACTIONS_COLLECTION),
      orderBy('timestampMs', 'desc'),
      limit(120)
    ),
    (snap) => {
      const items: ResourceTransaction[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          transactionId: String(d.transactionId),
          resourceId: String(d.resourceId),
          resourceName: String(d.resourceName),
          sourceBranchId: String(d.sourceBranchId),
          destinationBranchId: String(d.destinationBranchId),
          quantityTransferred: Number(d.quantityTransferred),
          transactionType: d.transactionType,
          timestamp: Number(d.timestampMs),
          requestRef: typeof d.requestRef === 'string' ? d.requestRef : null,
        } as ResourceTransaction;
      });
      params.onTransactions(items);
    },
    (error) => reportError(error, OperationType.LIST, RESOURCE_TRANSACTIONS_COLLECTION)
  );

  const unsubAlerts = onSnapshot(
    query(
      collection(db, LOW_STOCK_ALERTS_COLLECTION),
      orderBy('timestampMs', 'desc'),
      limit(100)
    ),
    (snap) => {
      const items: LowStockAlert[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          alertId: String(d.alertId),
          resourceId: String(d.resourceId),
          resourceName: String(d.resourceName),
          branchId: String(d.branchId),
          availableQuantity: Number(d.availableQuantity),
          minimumThreshold: Number(d.minimumThreshold),
          severity: d.severity,
          timestamp: Number(d.timestampMs),
          acknowledged: Boolean(d.acknowledged),
          acknowledgedAt: typeof d.acknowledgedAtMs === 'number' ? d.acknowledgedAtMs : null,
          activeCondition: Boolean(d.activeCondition),
          resolvedAt: typeof d.resolvedAtMs === 'number' ? d.resolvedAtMs : null,
        } as LowStockAlert;
      });
      params.onLowStockAlerts(items);
    },
    (error) => reportError(error, OperationType.LIST, LOW_STOCK_ALERTS_COLLECTION)
  );

  const unsubs: Unsubscribe[] = [
    unsubResources,
    unsubRequests,
    unsubTransactions,
    unsubAlerts,
  ];
  return {
    unsubscribe: () => {
      for (const unsub of unsubs) unsub();
    },
  };
}

export async function ensureResourcesSeeded(branches: Branch[], uid: string): Promise<void> {
  if (branches.length === 0) return;
  const seedRef = doc(db, SYSTEM_COLLECTION, RESOURCE_SEED_DOC);

  try {
    await runTransaction(db, async (tx) => {
      const seedSnap = await tx.get(seedRef);
      if (seedSnap.exists()) return;

      const { resources } = generateInitialDemoResources(branches.slice(0, 8));
      const seededResources: OfficeResource[] = resources.map((res) => ({
        ...res,
        resourceId: makeSeedResourceId(res.branchId, res.name),
      }));
      const lowStockAlerts = evaluateLowStockAlerts(seededResources, []).map((al, idx) => ({
        ...al,
        alertId: sanitizeId(`LSA-SEED-${al.branchId}-${idx + 1}`),
      }));

      for (const res of seededResources) {
        tx.set(doc(db, RESOURCES_COLLECTION, res.resourceId), {
          resourceId: res.resourceId,
          name: res.name.slice(0, 80),
          category: res.category,
          branchId: res.branchId,
          totalQuantity: Math.round(res.totalQuantity),
          allocatedQuantity: Math.round(res.allocatedQuantity),
          availableQuantity: Math.round(res.availableQuantity),
          minimumThreshold: Math.round(res.minimumThreshold),
          lastUpdatedMs: Math.round(res.lastUpdated),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: uid,
          updatedBy: uid,
        });

        const txn = buildTransactionRecord({
          resourceId: res.resourceId,
          resourceName: res.name,
          sourceBranchId: res.branchId,
          destinationBranchId: res.branchId,
          quantityTransferred: res.totalQuantity,
          transactionType: 'Stock Added',
          requestRef: null,
          timestamp: res.lastUpdated,
        });
        const txnId = sanitizeId(`TXN-SEED-${res.resourceId}`);
        tx.set(doc(db, RESOURCE_TRANSACTIONS_COLLECTION, txnId), {
          transactionId: txnId,
          resourceId: res.resourceId,
          resourceName: res.name.slice(0, 80),
          sourceBranchId: res.branchId,
          destinationBranchId: res.branchId,
          quantityTransferred: Math.round(txn.quantityTransferred),
          transactionType: 'Stock Added',
          timestampMs: Math.round(txn.timestamp),
          requestRef: null,
          createdAt: serverTimestamp(),
          createdBy: uid,
        });
      }

      for (const al of lowStockAlerts) {
        tx.set(doc(db, LOW_STOCK_ALERTS_COLLECTION, al.alertId), {
          alertId: al.alertId,
          resourceId: al.resourceId,
          resourceName: al.resourceName.slice(0, 80),
          branchId: al.branchId,
          availableQuantity: Math.round(al.availableQuantity),
          minimumThreshold: Math.round(al.minimumThreshold),
          severity: al.severity,
          timestampMs: Math.round(al.timestamp),
          acknowledged: al.acknowledged,
          acknowledgedAtMs: null,
          activeCondition: al.activeCondition,
          resolvedAtMs: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: uid,
          updatedBy: uid,
        });
      }

      tx.set(seedRef, {
        seeded: true,
        seededAt: serverTimestamp(),
        seededBy: uid,
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SYSTEM_COLLECTION}/${RESOURCE_SEED_DOC}`);
  }
}

function findChangedLowStockAlerts(
  nextResources: OfficeResource[],
  existingAlerts: LowStockAlert[]
): { createdOrUpdated: LowStockAlert[] } {
  const evaluated = evaluateLowStockAlerts(nextResources, existingAlerts);
  const prevMap = new Map(existingAlerts.map((a) => [a.alertId, a]));
  const changed = evaluated.filter((al) => {
    const prev = prevMap.get(al.alertId);
    if (!prev) return true;
    return (
      prev.activeCondition !== al.activeCondition ||
      prev.availableQuantity !== al.availableQuantity ||
      prev.minimumThreshold !== al.minimumThreshold ||
      prev.severity !== al.severity ||
      prev.resourceName !== al.resourceName
    );
  });
  return { createdOrUpdated: changed };
}

export async function persistUpsertResource(params: {
  mode: 'create' | 'update';
  resource: OfficeResource;
  nextResources: OfficeResource[];
  existingAlerts: LowStockAlert[];
  transaction: ResourceTransaction;
  uid: string;
}): Promise<void> {
  const { mode, resource, nextResources, existingAlerts, transaction, uid } = params;
  const safeResId = sanitizeId(resource.resourceId);
  const safeTxnId = sanitizeId(transaction.transactionId);
  const { createdOrUpdated } = findChangedLowStockAlerts(nextResources, existingAlerts);

  const resRef = doc(db, RESOURCES_COLLECTION, safeResId);
  const txnRef = doc(db, RESOURCE_TRANSACTIONS_COLLECTION, safeTxnId);

  try {
    await runTransaction(db, async (tx) => {
      const [resSnap, ...alertSnaps] = await Promise.all([
        tx.get(resRef),
        ...createdOrUpdated.map((al) =>
          tx.get(doc(db, LOW_STOCK_ALERTS_COLLECTION, sanitizeId(al.alertId)))
        ),
      ]);

      if (mode === 'create' || !resSnap.exists()) {
        tx.set(resRef, {
          resourceId: safeResId,
          name: resource.name.slice(0, 80),
          category: resource.category,
          branchId: resource.branchId,
          totalQuantity: Math.round(resource.totalQuantity),
          allocatedQuantity: Math.round(resource.allocatedQuantity),
          availableQuantity: Math.round(resource.availableQuantity),
          minimumThreshold: Math.round(resource.minimumThreshold),
          lastUpdatedMs: Math.round(resource.lastUpdated),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: uid,
          updatedBy: uid,
        });
      } else {
        tx.update(resRef, {
          name: resource.name.slice(0, 80),
          category: resource.category,
          totalQuantity: Math.round(resource.totalQuantity),
          allocatedQuantity: Math.round(resource.allocatedQuantity),
          availableQuantity: Math.round(resource.availableQuantity),
          minimumThreshold: Math.round(resource.minimumThreshold),
          lastUpdatedMs: Math.round(resource.lastUpdated),
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      }

      tx.set(txnRef, {
        transactionId: safeTxnId,
        resourceId: safeResId,
        resourceName: transaction.resourceName.slice(0, 80),
        sourceBranchId: transaction.sourceBranchId,
        destinationBranchId: transaction.destinationBranchId,
        quantityTransferred: Math.round(transaction.quantityTransferred),
        transactionType: transaction.transactionType,
        timestampMs: Math.round(transaction.timestamp),
        requestRef: transaction.requestRef ? sanitizeId(transaction.requestRef) : null,
        createdAt: serverTimestamp(),
        createdBy: uid,
      });

      createdOrUpdated.forEach((al, idx) => {
        const safeAlertId = sanitizeId(al.alertId);
        const alertRef = doc(db, LOW_STOCK_ALERTS_COLLECTION, safeAlertId);
        if (!alertSnaps[idx]?.exists()) {
          tx.set(alertRef, {
            alertId: safeAlertId,
            resourceId: sanitizeId(al.resourceId),
            resourceName: al.resourceName.slice(0, 80),
            branchId: al.branchId,
            availableQuantity: Math.round(al.availableQuantity),
            minimumThreshold: Math.round(al.minimumThreshold),
            severity: al.severity,
            timestampMs: Math.round(al.timestamp),
            acknowledged: al.acknowledged,
            acknowledgedAtMs: al.acknowledgedAt ? Math.round(al.acknowledgedAt) : null,
            activeCondition: al.activeCondition,
            resolvedAtMs: al.resolvedAt ? Math.round(al.resolvedAt) : null,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: uid,
            updatedBy: uid,
          });
        } else {
          tx.update(alertRef, {
            resourceName: al.resourceName.slice(0, 80),
            availableQuantity: Math.round(al.availableQuantity),
            minimumThreshold: Math.round(al.minimumThreshold),
            severity: al.severity,
            activeCondition: al.activeCondition,
            resolvedAtMs: al.resolvedAt ? Math.round(al.resolvedAt) : null,
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        }
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${RESOURCES_COLLECTION}/${safeResId}`);
  }
}

export async function persistNewTransferRequest(
  request: ResourceTransferRequest,
  uid: string
): Promise<void> {
  const safeId = sanitizeId(request.requestId);
  try {
    await setDoc(doc(db, RESOURCE_REQUESTS_COLLECTION, safeId), {
      requestId: safeId,
      sourceBranchId: request.sourceBranchId,
      destinationBranchId: request.destinationBranchId,
      resourceId: sanitizeId(request.resourceId),
      resourceName: request.resourceName.slice(0, 80),
      category: request.category,
      requestedQuantity: Math.round(request.requestedQuantity),
      reason: request.reason.slice(0, 240),
      createdAtMs: Math.round(request.createdAt),
      updatedAtMs: Math.round(request.updatedAt),
      status: 'Pending',
      reviewNote: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: uid,
      updatedBy: uid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${RESOURCE_REQUESTS_COLLECTION}/${safeId}`);
  }
}

export async function persistTransferRequestDecision(params: {
  requestId: string;
  status: 'Approved' | 'Rejected';
  reviewNote?: string;
  updatedAtMs: number;
  uid: string;
}): Promise<void> {
  const safeId = sanitizeId(params.requestId);
  try {
    await updateDoc(doc(db, RESOURCE_REQUESTS_COLLECTION, safeId), {
      status: params.status,
      reviewNote: params.reviewNote?.trim() ? params.reviewNote.trim().slice(0, 240) : null,
      updatedAtMs: Math.round(params.updatedAtMs),
      updatedAt: serverTimestamp(),
      updatedBy: params.uid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${RESOURCE_REQUESTS_COLLECTION}/${safeId}`);
  }
}

export async function persistCompletedResourceTransfer(params: {
  sourceResource: OfficeResource;
  destinationResource: OfficeResource;
  destinationWasCreated: boolean;
  updatedRequest: ResourceTransferRequest;
  updatedResources: OfficeResource[];
  existingAlerts: LowStockAlert[];
  transaction: ResourceTransaction;
  uid: string;
}): Promise<void> {
  const {
    sourceResource,
    destinationResource,
    destinationWasCreated,
    updatedRequest,
    updatedResources,
    existingAlerts,
    transaction,
    uid,
  } = params;

  const safeReqId = sanitizeId(updatedRequest.requestId);
  const safeSrcId = sanitizeId(sourceResource.resourceId);
  const safeDstId = sanitizeId(destinationResource.resourceId);
  const safeTxnId = sanitizeId(transaction.transactionId);
  const { createdOrUpdated } = findChangedLowStockAlerts(updatedResources, existingAlerts);

  const reqRef = doc(db, RESOURCE_REQUESTS_COLLECTION, safeReqId);
  const srcRef = doc(db, RESOURCES_COLLECTION, safeSrcId);
  const dstRef = doc(db, RESOURCES_COLLECTION, safeDstId);
  const txnRef = doc(db, RESOURCE_TRANSACTIONS_COLLECTION, safeTxnId);

  try {
    await runTransaction(db, async (tx) => {
      const [dstSnap, ...alertSnaps] = await Promise.all([
        tx.get(dstRef),
        ...createdOrUpdated.map((al) =>
          tx.get(doc(db, LOW_STOCK_ALERTS_COLLECTION, sanitizeId(al.alertId)))
        ),
      ]);

      tx.update(reqRef, {
        status: 'Completed',
        updatedAtMs: Math.round(updatedRequest.updatedAt),
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });

      tx.update(srcRef, {
        totalQuantity: Math.round(sourceResource.totalQuantity),
        availableQuantity: Math.round(sourceResource.availableQuantity),
        lastUpdatedMs: Math.round(sourceResource.lastUpdated),
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });

      if (destinationWasCreated || !dstSnap.exists()) {
        tx.set(dstRef, {
          resourceId: safeDstId,
          name: destinationResource.name.slice(0, 80),
          category: destinationResource.category,
          branchId: destinationResource.branchId,
          totalQuantity: Math.round(destinationResource.totalQuantity),
          allocatedQuantity: Math.round(destinationResource.allocatedQuantity),
          availableQuantity: Math.round(destinationResource.availableQuantity),
          minimumThreshold: Math.round(destinationResource.minimumThreshold),
          lastUpdatedMs: Math.round(destinationResource.lastUpdated),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: uid,
          updatedBy: uid,
        });
      } else {
        tx.update(dstRef, {
          totalQuantity: Math.round(destinationResource.totalQuantity),
          availableQuantity: Math.round(destinationResource.availableQuantity),
          lastUpdatedMs: Math.round(destinationResource.lastUpdated),
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      }

      tx.set(txnRef, {
        transactionId: safeTxnId,
        resourceId: safeSrcId,
        resourceName: transaction.resourceName.slice(0, 80),
        sourceBranchId: transaction.sourceBranchId,
        destinationBranchId: transaction.destinationBranchId,
        quantityTransferred: Math.round(transaction.quantityTransferred),
        transactionType: 'Inter-Branch Transfer',
        timestampMs: Math.round(transaction.timestamp),
        requestRef: safeReqId,
        createdAt: serverTimestamp(),
        createdBy: uid,
      });

      createdOrUpdated.forEach((al, idx) => {
        const safeAlertId = sanitizeId(al.alertId);
        const alertRef = doc(db, LOW_STOCK_ALERTS_COLLECTION, safeAlertId);
        if (!alertSnaps[idx]?.exists()) {
          tx.set(alertRef, {
            alertId: safeAlertId,
            resourceId: sanitizeId(al.resourceId),
            resourceName: al.resourceName.slice(0, 80),
            branchId: al.branchId,
            availableQuantity: Math.round(al.availableQuantity),
            minimumThreshold: Math.round(al.minimumThreshold),
            severity: al.severity,
            timestampMs: Math.round(al.timestamp),
            acknowledged: al.acknowledged,
            acknowledgedAtMs: al.acknowledgedAt ? Math.round(al.acknowledgedAt) : null,
            activeCondition: al.activeCondition,
            resolvedAtMs: al.resolvedAt ? Math.round(al.resolvedAt) : null,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: uid,
            updatedBy: uid,
          });
        } else {
          tx.update(alertRef, {
            resourceName: al.resourceName.slice(0, 80),
            availableQuantity: Math.round(al.availableQuantity),
            minimumThreshold: Math.round(al.minimumThreshold),
            severity: al.severity,
            activeCondition: al.activeCondition,
            resolvedAtMs: al.resolvedAt ? Math.round(al.resolvedAt) : null,
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        }
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${RESOURCE_REQUESTS_COLLECTION}/${safeReqId}`);
  }
}

export async function persistAcknowledgeLowStockAlerts(
  alertsToAck: LowStockAlert[],
  uid: string,
  now: number = Date.now()
): Promise<void> {
  if (alertsToAck.length === 0) return;
  const batch = writeBatch(db);
  for (const al of alertsToAck) {
    const safeId = sanitizeId(al.alertId);
    batch.update(doc(db, LOW_STOCK_ALERTS_COLLECTION, safeId), {
      acknowledged: true,
      acknowledgedAtMs: Math.round(now),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, LOW_STOCK_ALERTS_COLLECTION);
  }
}
