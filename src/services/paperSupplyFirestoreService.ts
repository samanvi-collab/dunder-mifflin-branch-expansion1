import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { OperationType, type Branch } from '../types/branch';
import {
  DEFAULT_PAPER_SUPPLY_THRESHOLDS,
  type BranchPaperInventory,
  type PaperStockAlert,
  type PaperStockReading,
  type PaperSupplyDevice,
  type PaperSupplyThresholds,
} from '../types/paperSupply';
import { handleFirestoreError } from './firestoreError';
import {
  applyReadingToInventoryAndDevices,
  computePaperStockStatus,
  computeStockPercentage,
  createSimulatedPaperReading,
  evaluatePaperStockAlertsWithDeduplication,
  reevaluateInventoriesForThresholds,
} from './paperSupplyService';

const PAPER_SETTINGS_COLLECTION = 'paperSettings';
const PAPER_THRESHOLDS_DOC = 'thresholds';
const PAPER_INVENTORIES_COLLECTION = 'paperInventories';
const PAPER_READINGS_COLLECTION = 'paperReadings';
const PAPER_DEVICES_COLLECTION = 'paperDevices';
const PAPER_ALERTS_COLLECTION = 'paperAlerts';
const SYSTEM_COLLECTION = 'system';
const PAPER_SEED_DOC = 'paperSupplySeed';

function sanitizeId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '-');
  return cleaned.slice(0, 128) || `ID-${Date.now()}`;
}

function clampDistanceCm(val: number | null | undefined): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  return Math.max(0, Math.min(400, Number(val.toFixed(1))));
}

export interface PaperSupplySubscriptions {
  unsubscribe: () => void;
}

export function subscribeToPaperSupplyData(params: {
  onThresholds: (thresholds: PaperSupplyThresholds) => void;
  onInventories: (inventories: BranchPaperInventory[]) => void;
  onReadings: (readings: PaperStockReading[]) => void;
  onDevices: (devices: PaperSupplyDevice[]) => void;
  onAlerts: (alerts: PaperStockAlert[]) => void;
  onError?: (error: Error) => void;
}): PaperSupplySubscriptions {
  const reportError = (error: unknown, op: OperationType, path: string) => {
    try {
      handleFirestoreError(error, op, path);
    } catch (wrapped) {
      params.onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  const unsubThresholds = onSnapshot(
    doc(db, PAPER_SETTINGS_COLLECTION, PAPER_THRESHOLDS_DOC),
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      params.onThresholds({
        lowStockSheets: Number(d.lowStockSheets ?? DEFAULT_PAPER_SUPPLY_THRESHOLDS.lowStockSheets),
        mediumStockSheets: Number(
          d.mediumStockSheets ?? DEFAULT_PAPER_SUPPLY_THRESHOLDS.mediumStockSheets
        ),
        maxCapacitySheets: Number(
          d.maxCapacitySheets ?? DEFAULT_PAPER_SUPPLY_THRESHOLDS.maxCapacitySheets
        ),
      });
    },
    (error) => reportError(error, OperationType.GET, `${PAPER_SETTINGS_COLLECTION}/${PAPER_THRESHOLDS_DOC}`)
  );

  const unsubInventories = onSnapshot(
    query(collection(db, PAPER_INVENTORIES_COLLECTION), limit(100)),
    (snap) => {
      const items: BranchPaperInventory[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            branchId: String(d.branchId),
            branchName: String(d.branchName),
            city: String(d.city),
            currentSheets: Number(d.currentSheets),
            maxCapacitySheets: Number(d.maxCapacitySheets),
            lowThresholdSheets: Number(d.lowThresholdSheets),
            mediumThresholdSheets: Number(d.mediumThresholdSheets),
            stockStatus: d.stockStatus,
            deviceId: typeof d.deviceId === 'string' ? d.deviceId : null,
            dataOrigin: d.dataOrigin,
            isHardwareVerified: Boolean(d.isHardwareVerified),
            lastUpdated: Number(d.lastUpdatedMs),
            sensorDistanceCm: typeof d.sensorDistanceCm === 'number' ? d.sensorDistanceCm : null,
            trayId: String(d.trayId),
          } as BranchPaperInventory;
        })
        .sort((a, b) => a.branchId.localeCompare(b.branchId));
      params.onInventories(items);
    },
    (error) => reportError(error, OperationType.LIST, PAPER_INVENTORIES_COLLECTION)
  );

  const unsubReadings = onSnapshot(
    query(
      collection(db, PAPER_READINGS_COLLECTION),
      orderBy('timestampMs', 'desc'),
      limit(120)
    ),
    (snap) => {
      const items: PaperStockReading[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          readingId: String(d.readingId),
          branchId: String(d.branchId),
          deviceId: String(d.deviceId),
          sheetsRemaining: Number(d.sheetsRemaining),
          percentage: Number(d.percentage),
          distanceCm: typeof d.distanceCm === 'number' ? d.distanceCm : null,
          stockStatus: d.stockStatus,
          origin: d.origin,
          isHardwareVerified: Boolean(d.isHardwareVerified),
          protocol: d.protocol,
          timestamp: Number(d.timestampMs),
          note: typeof d.note === 'string' ? d.note : undefined,
        } as PaperStockReading;
      });
      params.onReadings(items);
    },
    (error) => reportError(error, OperationType.LIST, PAPER_READINGS_COLLECTION)
  );

  const unsubDevices = onSnapshot(
    query(collection(db, PAPER_DEVICES_COLLECTION), limit(100)),
    (snap) => {
      const items: PaperSupplyDevice[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          deviceId: String(d.deviceId),
          branchId: String(d.branchId),
          label: String(d.label),
          protocol: d.protocol,
          origin: d.origin,
          isHardwareVerified: Boolean(d.isHardwareVerified),
          connectionStatus: d.connectionStatus,
          lastHeartbeatAt: typeof d.lastHeartbeatAtMs === 'number' ? d.lastHeartbeatAtMs : null,
          latestSheetsRemaining:
            typeof d.latestSheetsRemaining === 'number' ? d.latestSheetsRemaining : null,
          latestDistanceCm: typeof d.latestDistanceCm === 'number' ? d.latestDistanceCm : null,
          mqttTopic: typeof d.mqttTopic === 'string' ? d.mqttTopic : undefined,
          firmwareVersion: typeof d.firmwareVersion === 'string' ? d.firmwareVersion : undefined,
        } as PaperSupplyDevice;
      });
      params.onDevices(items);
    },
    (error) => reportError(error, OperationType.LIST, PAPER_DEVICES_COLLECTION)
  );

  const unsubAlerts = onSnapshot(
    query(
      collection(db, PAPER_ALERTS_COLLECTION),
      orderBy('lastTriggeredAtMs', 'desc'),
      limit(100)
    ),
    (snap) => {
      const items: PaperStockAlert[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          alertId: String(d.alertId),
          branchId: String(d.branchId),
          branchName: String(d.branchName),
          deviceId: String(d.deviceId),
          currentSheets: Number(d.currentSheets),
          thresholdSheets: Number(d.thresholdSheets),
          stockStatus: d.stockStatus,
          severity: d.severity,
          origin: d.origin,
          isHardwareAlert: Boolean(d.isHardwareAlert),
          activeCondition: Boolean(d.activeCondition),
          acknowledged: Boolean(d.acknowledged),
          acknowledgedAt: typeof d.acknowledgedAtMs === 'number' ? d.acknowledgedAtMs : undefined,
          timestamp: Number(d.timestampMs),
          lastTriggeredAt: Number(d.lastTriggeredAtMs),
          resolvedAt: typeof d.resolvedAtMs === 'number' ? d.resolvedAtMs : undefined,
          suppressedDuplicates: Number(d.suppressedDuplicates ?? 0),
        } as PaperStockAlert;
      });
      params.onAlerts(items);
    },
    (error) => reportError(error, OperationType.LIST, PAPER_ALERTS_COLLECTION)
  );

  const unsubs: Unsubscribe[] = [
    unsubThresholds,
    unsubInventories,
    unsubReadings,
    unsubDevices,
    unsubAlerts,
  ];

  return {
    unsubscribe: () => {
      for (const unsub of unsubs) unsub();
    },
  };
}

/**
 * Guarded one-time seeding of baseline Paper Supply inventories & thresholds.
 * Also safely provisions an initial inventory record if a new branch is registered later.
 */
export async function ensurePaperSupplySeeded(
  branches: Branch[],
  thresholds: PaperSupplyThresholds,
  uid: string
): Promise<void> {
  if (branches.length === 0) return;
  const seedRef = doc(db, SYSTEM_COLLECTION, PAPER_SEED_DOC);
  const settingsRef = doc(db, PAPER_SETTINGS_COLLECTION, PAPER_THRESHOLDS_DOC);

  try {
    await runTransaction(db, async (tx) => {
      const [seedSnap, settingsSnap, ...invSnaps] = await Promise.all([
        tx.get(seedRef),
        tx.get(settingsRef),
        ...branches.slice(0, 12).map((b) => tx.get(doc(db, PAPER_INVENTORIES_COLLECTION, b.branchId))),
      ]);

      const missingBranches = branches
        .slice(0, 12)
        .filter((_, idx) => !invSnaps[idx]?.exists());

      if (seedSnap.exists() && missingBranches.length === 0) {
        return;
      }

      const now = Date.now();
      if (!settingsSnap.exists()) {
        tx.set(settingsRef, {
          settingId: 'thresholds',
          lowStockSheets: Math.round(thresholds.lowStockSheets),
          mediumStockSheets: Math.round(thresholds.mediumStockSheets),
          maxCapacitySheets: Math.round(thresholds.maxCapacitySheets),
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      }

      missingBranches.forEach((branch, idx) => {
        const slot = idx % 3;
        const baseSheets = slot === 0 ? 3850 : slot === 1 ? 1850 : 720;
        const simDeviceId = sanitizeId(`SIM-ESP32-${branch.branchId}`);
        const reading = createSimulatedPaperReading(
          branch.branchId,
          baseSheets,
          thresholds,
          now - idx * 60_000,
          simDeviceId
        );
        const readingId = sanitizeId(`SEED-${branch.branchId}-${now}`);

        tx.set(doc(db, PAPER_INVENTORIES_COLLECTION, branch.branchId), {
          branchId: branch.branchId,
          branchName: branch.name.slice(0, 80),
          city: branch.city.slice(0, 60),
          currentSheets: Math.round(reading.sheetsRemaining),
          maxCapacitySheets: Math.round(thresholds.maxCapacitySheets),
          lowThresholdSheets: Math.round(thresholds.lowStockSheets),
          mediumThresholdSheets: Math.round(thresholds.mediumStockSheets),
          stockStatus: reading.stockStatus,
          deviceId: simDeviceId,
          dataOrigin: 'simulation',
          isHardwareVerified: false,
          lastUpdatedMs: Math.round(reading.timestamp),
          sensorDistanceCm: clampDistanceCm(reading.distanceCm),
          trayId: `TRAY-${branch.branchId}-01`,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: uid,
          updatedBy: uid,
        });

        tx.set(doc(db, PAPER_DEVICES_COLLECTION, simDeviceId), {
          deviceId: simDeviceId,
          branchId: branch.branchId,
          label: `Demo Tray Node · ${branch.city}`.slice(0, 120),
          protocol: 'ui_simulator',
          origin: 'simulation',
          isHardwareVerified: false,
          connectionStatus: 'Simulated',
          lastHeartbeatAtMs: Math.round(reading.timestamp),
          latestSheetsRemaining: Math.round(reading.sheetsRemaining),
          latestDistanceCm: clampDistanceCm(reading.distanceCm),
          mqttTopic: `branchconnect/${branch.branchId}/paper/telemetry`,
          firmwareVersion: 'sim-preview-v1',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: uid,
          updatedBy: uid,
        });

        tx.set(doc(db, PAPER_READINGS_COLLECTION, readingId), {
          readingId,
          branchId: branch.branchId,
          deviceId: simDeviceId,
          sheetsRemaining: Math.round(reading.sheetsRemaining),
          percentage: computeStockPercentage(reading.sheetsRemaining, thresholds.maxCapacitySheets),
          distanceCm: clampDistanceCm(reading.distanceCm),
          stockStatus: reading.stockStatus,
          origin: 'simulation',
          isHardwareVerified: false,
          protocol: 'ui_simulator',
          timestampMs: Math.round(reading.timestamp),
          note: 'Initial simulated baseline',
          createdAt: serverTimestamp(),
          createdBy: uid,
        });

        if (reading.sheetsRemaining <= thresholds.lowStockSheets) {
          const alertId = sanitizeId(`PSA-${branch.branchId}-SIM-SEED`);
          tx.set(doc(db, PAPER_ALERTS_COLLECTION, alertId), {
            alertId,
            branchId: branch.branchId,
            branchName: branch.name.slice(0, 80),
            deviceId: simDeviceId,
            currentSheets: Math.round(reading.sheetsRemaining),
            thresholdSheets: Math.round(thresholds.lowStockSheets),
            stockStatus: reading.stockStatus,
            severity:
              reading.sheetsRemaining <= Math.round(thresholds.lowStockSheets * 0.5)
                ? 'critical'
                : 'warning',
            origin: 'simulation',
            isHardwareAlert: false,
            activeCondition: true,
            acknowledged: false,
            acknowledgedAtMs: null,
            timestampMs: Math.round(reading.timestamp),
            lastTriggeredAtMs: Math.round(reading.timestamp),
            resolvedAtMs: null,
            suppressedDuplicates: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: uid,
            updatedBy: uid,
          });
        }
      });

      if (!seedSnap.exists()) {
        tx.set(seedRef, {
          seeded: true,
          seededAt: serverTimestamp(),
          seededBy: uid,
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SYSTEM_COLLECTION}/${PAPER_SEED_DOC}`);
  }
}

export async function persistPaperSupplyReading(params: {
  reading: PaperStockReading;
  branches: Branch[];
  existingInventories: BranchPaperInventory[];
  existingDevices: PaperSupplyDevice[];
  existingAlerts: PaperStockAlert[];
  thresholds: PaperSupplyThresholds;
  uid: string;
}): Promise<void> {
  const { reading, branches, existingInventories, existingDevices, existingAlerts, thresholds, uid } =
    params;

  const branchMap = new Map(branches.map((b) => [b.branchId, b]));
  const safeDeviceId = sanitizeId(reading.deviceId);
  const safeReadingId = sanitizeId(reading.readingId);
  const normalizedReading: PaperStockReading = {
    ...reading,
    readingId: safeReadingId,
    deviceId: safeDeviceId,
    timestamp: Math.round(reading.timestamp),
    sheetsRemaining: Math.round(reading.sheetsRemaining),
    percentage: Math.round(reading.percentage),
    distanceCm: clampDistanceCm(reading.distanceCm),
  };

  const { inventories, devices } = applyReadingToInventoryAndDevices({
    reading: normalizedReading,
    inventories: existingInventories,
    devices: existingDevices,
    branchesById: branchMap,
    thresholds,
  });
  const targetInventory = inventories.find((i) => i.branchId === normalizedReading.branchId);
  const targetDevice = devices.find((d) => d.deviceId === safeDeviceId);
  const nextAlerts = evaluatePaperStockAlertsWithDeduplication(
    [normalizedReading],
    existingAlerts,
    branchMap,
    thresholds
  );

  // Find the alert that was created, updated, or resolved for this (branchId, isHardware) pair.
  const isHardware = normalizedReading.isHardwareVerified;
  const previousActiveAlert = existingAlerts.find(
    (a) => a.branchId === normalizedReading.branchId && a.isHardwareAlert === isHardware && a.activeCondition
  );
  const updatedAlert = previousActiveAlert
    ? nextAlerts.find((a) => a.alertId === previousActiveAlert.alertId)
    : nextAlerts.find(
        (a) => a.branchId === normalizedReading.branchId && a.isHardwareAlert === isHardware && a.activeCondition
      );

  const invRef = doc(db, PAPER_INVENTORIES_COLLECTION, normalizedReading.branchId);
  const devRef = doc(db, PAPER_DEVICES_COLLECTION, safeDeviceId);
  const readingRef = doc(db, PAPER_READINGS_COLLECTION, safeReadingId);
  const alertRef = updatedAlert ? doc(db, PAPER_ALERTS_COLLECTION, sanitizeId(updatedAlert.alertId)) : null;

  try {
    await runTransaction(db, async (tx) => {
      const [invSnap, devSnap, alertSnap] = await Promise.all([
        tx.get(invRef),
        tx.get(devRef),
        alertRef ? tx.get(alertRef) : Promise.resolve(null),
      ]);

      tx.set(readingRef, {
        readingId: safeReadingId,
        branchId: normalizedReading.branchId,
        deviceId: safeDeviceId,
        sheetsRemaining: normalizedReading.sheetsRemaining,
        percentage: normalizedReading.percentage,
        distanceCm: normalizedReading.distanceCm ?? null,
        stockStatus: computePaperStockStatus(normalizedReading.sheetsRemaining, thresholds),
        origin: normalizedReading.origin,
        isHardwareVerified: normalizedReading.origin !== 'simulation',
        protocol: normalizedReading.protocol,
        timestampMs: normalizedReading.timestamp,
        note: normalizedReading.note ? normalizedReading.note.slice(0, 240) : null,
        createdAt: serverTimestamp(),
        createdBy: uid,
      });

      if (targetInventory) {
        if (!invSnap.exists()) {
          tx.set(invRef, {
            branchId: targetInventory.branchId,
            branchName: targetInventory.branchName.slice(0, 80),
            city: targetInventory.city.slice(0, 60),
            currentSheets: Math.round(targetInventory.currentSheets),
            maxCapacitySheets: Math.round(thresholds.maxCapacitySheets),
            lowThresholdSheets: Math.round(thresholds.lowStockSheets),
            mediumThresholdSheets: Math.round(thresholds.mediumStockSheets),
            stockStatus: targetInventory.stockStatus,
            deviceId: safeDeviceId,
            dataOrigin: targetInventory.dataOrigin,
            isHardwareVerified: targetInventory.dataOrigin !== 'simulation',
            lastUpdatedMs: Math.round(targetInventory.lastUpdated),
            sensorDistanceCm: clampDistanceCm(targetInventory.sensorDistanceCm),
            trayId: targetInventory.trayId.slice(0, 48),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: uid,
            updatedBy: uid,
          });
        } else {
          tx.update(invRef, {
            branchName: targetInventory.branchName.slice(0, 80),
            city: targetInventory.city.slice(0, 60),
            currentSheets: Math.round(targetInventory.currentSheets),
            maxCapacitySheets: Math.round(thresholds.maxCapacitySheets),
            lowThresholdSheets: Math.round(thresholds.lowStockSheets),
            mediumThresholdSheets: Math.round(thresholds.mediumStockSheets),
            stockStatus: targetInventory.stockStatus,
            deviceId: safeDeviceId,
            dataOrigin: targetInventory.dataOrigin,
            isHardwareVerified: targetInventory.dataOrigin !== 'simulation',
            lastUpdatedMs: Math.round(targetInventory.lastUpdated),
            sensorDistanceCm: clampDistanceCm(targetInventory.sensorDistanceCm),
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        }
      }

      if (targetDevice) {
        if (!devSnap.exists()) {
          tx.set(devRef, {
            deviceId: safeDeviceId,
            branchId: targetDevice.branchId,
            label: targetDevice.label.slice(0, 120),
            protocol: targetDevice.protocol,
            origin: targetDevice.origin,
            isHardwareVerified: targetDevice.origin !== 'simulation',
            connectionStatus: targetDevice.connectionStatus,
            lastHeartbeatAtMs:
              targetDevice.lastHeartbeatAt !== null ? Math.round(targetDevice.lastHeartbeatAt) : null,
            latestSheetsRemaining:
              targetDevice.latestSheetsRemaining !== null
                ? Math.round(targetDevice.latestSheetsRemaining)
                : null,
            latestDistanceCm: clampDistanceCm(targetDevice.latestDistanceCm),
            mqttTopic: targetDevice.mqttTopic ? targetDevice.mqttTopic.slice(0, 160) : null,
            firmwareVersion: targetDevice.firmwareVersion
              ? targetDevice.firmwareVersion.slice(0, 64)
              : null,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: uid,
            updatedBy: uid,
          });
        } else {
          tx.update(devRef, {
            label: targetDevice.label.slice(0, 120),
            protocol: targetDevice.protocol,
            origin: targetDevice.origin,
            isHardwareVerified: targetDevice.origin !== 'simulation',
            connectionStatus: targetDevice.connectionStatus,
            lastHeartbeatAtMs:
              targetDevice.lastHeartbeatAt !== null ? Math.round(targetDevice.lastHeartbeatAt) : null,
            latestSheetsRemaining:
              targetDevice.latestSheetsRemaining !== null
                ? Math.round(targetDevice.latestSheetsRemaining)
                : null,
            latestDistanceCm: clampDistanceCm(targetDevice.latestDistanceCm),
            mqttTopic: targetDevice.mqttTopic ? targetDevice.mqttTopic.slice(0, 160) : null,
            firmwareVersion: targetDevice.firmwareVersion
              ? targetDevice.firmwareVersion.slice(0, 64)
              : null,
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        }
      }

      if (updatedAlert && alertRef) {
        if (!alertSnap || !alertSnap.exists()) {
          tx.set(alertRef, {
            alertId: sanitizeId(updatedAlert.alertId),
            branchId: updatedAlert.branchId,
            branchName: updatedAlert.branchName.slice(0, 80),
            deviceId: sanitizeId(updatedAlert.deviceId),
            currentSheets: Math.round(updatedAlert.currentSheets),
            thresholdSheets: Math.round(updatedAlert.thresholdSheets),
            stockStatus: updatedAlert.stockStatus,
            severity: updatedAlert.severity,
            origin: updatedAlert.origin,
            isHardwareAlert: updatedAlert.origin !== 'simulation',
            activeCondition: updatedAlert.activeCondition,
            acknowledged: updatedAlert.acknowledged,
            acknowledgedAtMs: updatedAlert.acknowledgedAt ? Math.round(updatedAlert.acknowledgedAt) : null,
            timestampMs: Math.round(updatedAlert.timestamp),
            lastTriggeredAtMs: Math.round(updatedAlert.lastTriggeredAt),
            resolvedAtMs: updatedAlert.resolvedAt ? Math.round(updatedAlert.resolvedAt) : null,
            suppressedDuplicates: Math.round(updatedAlert.suppressedDuplicates),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: uid,
            updatedBy: uid,
          });
        } else {
          tx.update(alertRef, {
            branchName: updatedAlert.branchName.slice(0, 80),
            deviceId: sanitizeId(updatedAlert.deviceId),
            currentSheets: Math.round(updatedAlert.currentSheets),
            thresholdSheets: Math.round(updatedAlert.thresholdSheets),
            stockStatus: updatedAlert.stockStatus,
            severity: updatedAlert.severity,
            origin: updatedAlert.origin,
            activeCondition: updatedAlert.activeCondition,
            lastTriggeredAtMs: Math.round(updatedAlert.lastTriggeredAt),
            resolvedAtMs: updatedAlert.resolvedAt ? Math.round(updatedAlert.resolvedAt) : null,
            suppressedDuplicates: Math.round(updatedAlert.suppressedDuplicates),
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        }
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${PAPER_READINGS_COLLECTION}/${safeReadingId}`);
  }
}

export async function persistPaperThresholdsUpdate(params: {
  nextThresholds: PaperSupplyThresholds;
  inventories: BranchPaperInventory[];
  alerts: PaperStockAlert[];
  uid: string;
}): Promise<void> {
  const { nextThresholds, inventories, alerts, uid } = params;
  const { inventories: nextInvs, alerts: nextAlerts } = reevaluateInventoriesForThresholds(
    inventories,
    alerts,
    nextThresholds
  );

  const settingsRef = doc(db, PAPER_SETTINGS_COLLECTION, PAPER_THRESHOLDS_DOC);
  try {
    await runTransaction(db, async (tx) => {
      const settingsSnap = await tx.get(settingsRef);
      const invSnaps = await Promise.all(
        nextInvs.map((inv) => tx.get(doc(db, PAPER_INVENTORIES_COLLECTION, inv.branchId)))
      );
      const alertSnaps = await Promise.all(
        nextAlerts.map((al) => tx.get(doc(db, PAPER_ALERTS_COLLECTION, sanitizeId(al.alertId))))
      );

      if (!settingsSnap.exists()) {
        tx.set(settingsRef, {
          settingId: 'thresholds',
          lowStockSheets: Math.round(nextThresholds.lowStockSheets),
          mediumStockSheets: Math.round(nextThresholds.mediumStockSheets),
          maxCapacitySheets: Math.round(nextThresholds.maxCapacitySheets),
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      } else {
        tx.update(settingsRef, {
          lowStockSheets: Math.round(nextThresholds.lowStockSheets),
          mediumStockSheets: Math.round(nextThresholds.mediumStockSheets),
          maxCapacitySheets: Math.round(nextThresholds.maxCapacitySheets),
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      }

      nextInvs.forEach((inv, idx) => {
        if (!invSnaps[idx]?.exists()) return;
        tx.update(doc(db, PAPER_INVENTORIES_COLLECTION, inv.branchId), {
          maxCapacitySheets: Math.round(inv.maxCapacitySheets),
          lowThresholdSheets: Math.round(inv.lowThresholdSheets),
          mediumThresholdSheets: Math.round(inv.mediumThresholdSheets),
          stockStatus: inv.stockStatus,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      });

      nextAlerts.forEach((al, idx) => {
        if (!alertSnaps[idx]?.exists()) return;
        tx.update(doc(db, PAPER_ALERTS_COLLECTION, sanitizeId(al.alertId)), {
          branchName: al.branchName.slice(0, 80),
          deviceId: sanitizeId(al.deviceId),
          currentSheets: Math.round(al.currentSheets),
          thresholdSheets: Math.round(al.thresholdSheets),
          stockStatus: al.stockStatus,
          severity: al.severity,
          origin: al.origin,
          activeCondition: al.activeCondition,
          lastTriggeredAtMs: Math.round(al.lastTriggeredAt),
          resolvedAtMs: al.resolvedAt ? Math.round(al.resolvedAt) : null,
          suppressedDuplicates: Math.round(al.suppressedDuplicates),
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      });
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `${PAPER_SETTINGS_COLLECTION}/${PAPER_THRESHOLDS_DOC}`
    );
  }
}

export async function persistPaperAlertAcknowledge(
  alertId: string,
  uid: string,
  now: number = Date.now()
): Promise<void> {
  const safeId = sanitizeId(alertId);
  const path = `${PAPER_ALERTS_COLLECTION}/${safeId}`;
  try {
    await updateDoc(doc(db, PAPER_ALERTS_COLLECTION, safeId), {
      acknowledged: true,
      acknowledgedAtMs: Math.round(now),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function persistAcknowledgeAllPaperAlerts(
  alertsToAck: PaperStockAlert[],
  uid: string,
  now: number = Date.now()
): Promise<void> {
  if (alertsToAck.length === 0) return;
  const batch = writeBatch(db);
  for (const alert of alertsToAck) {
    const safeId = sanitizeId(alert.alertId);
    batch.update(doc(db, PAPER_ALERTS_COLLECTION, safeId), {
      acknowledged: true,
      acknowledgedAtMs: Math.round(now),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, PAPER_ALERTS_COLLECTION);
  }
}
