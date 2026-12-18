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
  DEFAULT_NETWORK_THRESHOLDS,
  type BranchNetworkSample,
  type BranchNetworkSnapshot,
  type NetworkCongestionAlert,
  type NetworkCongestionThresholds,
  type QueuedResilienceDispatch,
  type ResilienceEventLog,
} from '../types/networkResilience';
import { handleFirestoreError } from './firestoreError';
import {
  applyNetworkSampleToSnapshots,
  createNetworkSample,
  deriveResilienceMode,
  evaluateNetworkAlertsWithDeduplication,
  reevaluateSnapshotsForThresholds,
} from './networkResilienceService';

const NETWORK_SETTINGS_COLLECTION = 'networkSettings';
const NETWORK_THRESHOLDS_DOC = 'thresholds';
const NETWORK_SNAPSHOTS_COLLECTION = 'networkSnapshots';
const NETWORK_SAMPLES_COLLECTION = 'networkSamples';
const NETWORK_ALERTS_COLLECTION = 'networkAlerts';
const RESILIENCE_LOGS_COLLECTION = 'resilienceLogs';
const RESILIENCE_OUTBOX_COLLECTION = 'resilienceOutbox';
const SYSTEM_COLLECTION = 'system';
const NETWORK_SEED_DOC = 'networkResilienceSeed';

function sanitizeId(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '-');
  return cleaned.slice(0, 128) || `ID-${Date.now()}`;
}

export function subscribeToNetworkResilienceData(params: {
  onThresholds: (thresholds: NetworkCongestionThresholds) => void;
  onSnapshots: (snapshots: BranchNetworkSnapshot[]) => void;
  onSamples: (samples: BranchNetworkSample[]) => void;
  onAlerts: (alerts: NetworkCongestionAlert[]) => void;
  onLogs: (logs: ResilienceEventLog[]) => void;
  onOutbox: (items: QueuedResilienceDispatch[]) => void;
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
    doc(db, NETWORK_SETTINGS_COLLECTION, NETWORK_THRESHOLDS_DOC),
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      params.onThresholds({
        latencyWarningMs: Math.round(
          Number(d.latencyWarningMs ?? DEFAULT_NETWORK_THRESHOLDS.latencyWarningMs)
        ),
        latencyCriticalMs: Math.round(
          Number(d.latencyCriticalMs ?? DEFAULT_NETWORK_THRESHOLDS.latencyCriticalMs)
        ),
        packetLossWarningPct: Number(
          d.packetLossWarningPct ?? DEFAULT_NETWORK_THRESHOLDS.packetLossWarningPct
        ),
        packetLossCriticalPct: Number(
          d.packetLossCriticalPct ?? DEFAULT_NETWORK_THRESHOLDS.packetLossCriticalPct
        ),
        jitterWarningMs: Math.round(
          Number(d.jitterWarningMs ?? DEFAULT_NETWORK_THRESHOLDS.jitterWarningMs)
        ),
      });
    },
    (error) =>
      reportError(
        error,
        OperationType.GET,
        `${NETWORK_SETTINGS_COLLECTION}/${NETWORK_THRESHOLDS_DOC}`
      )
  );

  const unsubSnapshots = onSnapshot(
    query(collection(db, NETWORK_SNAPSHOTS_COLLECTION), limit(100)),
    (snap) => {
      const items: BranchNetworkSnapshot[] = snap.docs
        .map((docSnap) => {
          const d = docSnap.data();
          return {
            branchId: String(d.branchId),
            branchName: String(d.branchName),
            city: String(d.city),
            healthStatus: d.healthStatus,
            latencyMs: Number(d.latencyMs),
            jitterMs: Number(d.jitterMs),
            packetLossPct: Number(d.packetLossPct),
            throughputKbps: Number(d.throughputKbps),
            origin: d.origin,
            isRealMeasurement: Boolean(d.isRealMeasurement),
            resilienceMode: d.resilienceMode,
            lastCheckedAt: Number(d.lastCheckedAtMs),
            probeRegion: typeof d.probeRegion === 'string' ? d.probeRegion : undefined,
          } as BranchNetworkSnapshot;
        })
        .sort((a, b) => a.branchId.localeCompare(b.branchId));
      params.onSnapshots(items);
    },
    (error) => reportError(error, OperationType.LIST, NETWORK_SNAPSHOTS_COLLECTION)
  );

  const unsubSamples = onSnapshot(
    query(
      collection(db, NETWORK_SAMPLES_COLLECTION),
      orderBy('timestampMs', 'desc'),
      limit(120)
    ),
    (snap) => {
      const items: BranchNetworkSample[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          sampleId: String(d.sampleId),
          branchId: String(d.branchId),
          latencyMs: Number(d.latencyMs),
          jitterMs: Number(d.jitterMs),
          packetLossPct: Number(d.packetLossPct),
          throughputKbps: Number(d.throughputKbps),
          origin: d.origin,
          isRealMeasurement: Boolean(d.isRealMeasurement),
          healthStatus: d.healthStatus,
          timestamp: Number(d.timestampMs),
          note: typeof d.note === 'string' ? d.note : undefined,
        } as BranchNetworkSample;
      });
      params.onSamples(items);
    },
    (error) => reportError(error, OperationType.LIST, NETWORK_SAMPLES_COLLECTION)
  );

  const unsubAlerts = onSnapshot(
    query(
      collection(db, NETWORK_ALERTS_COLLECTION),
      orderBy('lastTriggeredAtMs', 'desc'),
      limit(100)
    ),
    (snap) => {
      const items: NetworkCongestionAlert[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          alertId: String(d.alertId),
          branchId: String(d.branchId),
          branchName: String(d.branchName),
          metricType: d.metricType,
          observedValue: Number(d.observedValue),
          thresholdValue: Number(d.thresholdValue),
          unit: d.unit,
          severity: d.severity,
          origin: d.origin,
          isRealMeasurement: Boolean(d.isRealMeasurement),
          activeCondition: Boolean(d.activeCondition),
          acknowledged: Boolean(d.acknowledged),
          acknowledgedAt: typeof d.acknowledgedAtMs === 'number' ? d.acknowledgedAtMs : undefined,
          timestamp: Number(d.timestampMs),
          lastTriggeredAt: Number(d.lastTriggeredAtMs),
          resolvedAt: typeof d.resolvedAtMs === 'number' ? d.resolvedAtMs : undefined,
          suppressedDuplicates: Number(d.suppressedDuplicates ?? 0),
        } as NetworkCongestionAlert;
      });
      params.onAlerts(items);
    },
    (error) => reportError(error, OperationType.LIST, NETWORK_ALERTS_COLLECTION)
  );

  const unsubLogs = onSnapshot(
    query(
      collection(db, RESILIENCE_LOGS_COLLECTION),
      orderBy('timestampMs', 'desc'),
      limit(60)
    ),
    (snap) => {
      const items: ResilienceEventLog[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          eventId: String(d.eventId),
          branchId: String(d.branchId),
          previousStatus: d.previousStatus,
          nextStatus: d.nextStatus,
          resilienceMode: d.resilienceMode,
          message: String(d.message),
          isRealMeasurement: Boolean(d.isRealMeasurement),
          timestamp: Number(d.timestampMs),
        } as ResilienceEventLog;
      });
      params.onLogs(items);
    },
    (error) => reportError(error, OperationType.LIST, RESILIENCE_LOGS_COLLECTION)
  );

  const unsubOutbox = onSnapshot(
    query(
      collection(db, RESILIENCE_OUTBOX_COLLECTION),
      orderBy('queuedAtMs', 'desc'),
      limit(60)
    ),
    (snap) => {
      const items: QueuedResilienceDispatch[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          queueId: String(d.queueId),
          branchId: String(d.branchId),
          summary: String(d.summary),
          queuedAt: Number(d.queuedAtMs),
          status: d.status,
          flushedAt: typeof d.flushedAtMs === 'number' ? d.flushedAtMs : undefined,
        } as QueuedResilienceDispatch;
      });
      params.onOutbox(items);
    },
    (error) => reportError(error, OperationType.LIST, RESILIENCE_OUTBOX_COLLECTION)
  );

  const unsubs: Unsubscribe[] = [
    unsubThresholds,
    unsubSnapshots,
    unsubSamples,
    unsubAlerts,
    unsubLogs,
    unsubOutbox,
  ];
  return {
    unsubscribe: () => {
      for (const unsub of unsubs) unsub();
    },
  };
}

export async function ensureNetworkResilienceSeeded(
  branches: Branch[],
  thresholds: NetworkCongestionThresholds,
  uid: string
): Promise<void> {
  if (branches.length === 0) return;
  const seedRef = doc(db, SYSTEM_COLLECTION, NETWORK_SEED_DOC);
  const settingsRef = doc(db, NETWORK_SETTINGS_COLLECTION, NETWORK_THRESHOLDS_DOC);

  try {
    await runTransaction(db, async (tx) => {
      const targetBranches = branches.slice(0, 12);
      const [seedSnap, settingsSnap, ...snapDocs] = await Promise.all([
        tx.get(seedRef),
        tx.get(settingsRef),
        ...targetBranches.map((b) => tx.get(doc(db, NETWORK_SNAPSHOTS_COLLECTION, b.branchId))),
      ]);

      const missingBranches = targetBranches.filter((_, idx) => !snapDocs[idx]?.exists());
      if (seedSnap.exists() && missingBranches.length === 0) return;

      if (!settingsSnap.exists()) {
        tx.set(settingsRef, {
          settingId: 'thresholds',
          latencyWarningMs: Math.round(thresholds.latencyWarningMs),
          latencyCriticalMs: Math.round(thresholds.latencyCriticalMs),
          packetLossWarningPct: thresholds.packetLossWarningPct,
          packetLossCriticalPct: thresholds.packetLossCriticalPct,
          jitterWarningMs: Math.round(thresholds.jitterWarningMs),
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      }

      const now = Date.now();
      const branchMap = new Map(missingBranches.map((b) => [b.branchId, b]));
      const seededSamplesForAlerts: BranchNetworkSample[] = [];

      missingBranches.forEach((branch, idx) => {
        const slot = idx % 3;
        const baseLatency = slot === 0 ? 48 : slot === 1 ? 215 : 68;
        const baseLoss = slot === 0 ? 0.2 : slot === 1 ? 3.4 : 0.6;
        const ts = now - idx * 60_000;
        const sample = createNetworkSample({
          branchId: branch.branchId,
          latencyMs: baseLatency,
          jitterMs: Math.max(3, Math.round(baseLatency * 0.14)),
          packetLossPct: baseLoss,
          origin: 'simulation',
          thresholds,
          timestamp: ts,
          note: 'Simulated WAN baseline',
        });
        const sampleId = sanitizeId(`NET-SEED-${branch.branchId}-${now}`);
        seededSamplesForAlerts.push({ ...sample, sampleId });

        tx.set(doc(db, NETWORK_SNAPSHOTS_COLLECTION, branch.branchId), {
          branchId: branch.branchId,
          branchName: branch.name.slice(0, 80),
          city: branch.city.slice(0, 60),
          healthStatus: sample.healthStatus,
          latencyMs: Math.round(sample.latencyMs),
          jitterMs: Math.round(sample.jitterMs),
          packetLossPct: sample.packetLossPct,
          throughputKbps: Math.round(sample.throughputKbps),
          origin: 'simulation',
          isRealMeasurement: false,
          resilienceMode: deriveResilienceMode(sample.healthStatus),
          lastCheckedAtMs: Math.round(sample.timestamp),
          probeRegion: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: uid,
          updatedBy: uid,
        });

        tx.set(doc(db, NETWORK_SAMPLES_COLLECTION, sampleId), {
          sampleId,
          branchId: branch.branchId,
          latencyMs: Math.round(sample.latencyMs),
          jitterMs: Math.round(sample.jitterMs),
          packetLossPct: sample.packetLossPct,
          throughputKbps: Math.round(sample.throughputKbps),
          origin: 'simulation',
          isRealMeasurement: false,
          healthStatus: sample.healthStatus,
          timestampMs: Math.round(sample.timestamp),
          note: 'Simulated WAN baseline',
          createdAt: serverTimestamp(),
          createdBy: uid,
        });
      });

      const alerts = evaluateNetworkAlertsWithDeduplication(
        seededSamplesForAlerts,
        [],
        branchMap,
        thresholds
      );
      for (const al of alerts) {
        const alertId = sanitizeId(`NETAL-SEED-${al.branchId}-${al.metricType}`);
        tx.set(doc(db, NETWORK_ALERTS_COLLECTION, alertId), {
          alertId,
          branchId: al.branchId,
          branchName: al.branchName.slice(0, 80),
          metricType: al.metricType,
          observedValue: al.observedValue,
          thresholdValue: al.thresholdValue,
          unit: al.unit,
          severity: al.severity,
          origin: al.origin,
          isRealMeasurement: false,
          activeCondition: al.activeCondition,
          acknowledged: al.acknowledged,
          acknowledgedAtMs: null,
          timestampMs: Math.round(al.timestamp),
          lastTriggeredAtMs: Math.round(al.lastTriggeredAt),
          resolvedAtMs: null,
          suppressedDuplicates: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: uid,
          updatedBy: uid,
        });
      }

      if (!seedSnap.exists()) {
        tx.set(seedRef, {
          seeded: true,
          seededAt: serverTimestamp(),
          seededBy: uid,
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SYSTEM_COLLECTION}/${NETWORK_SEED_DOC}`);
  }
}

export async function persistNetworkSample(params: {
  sample: BranchNetworkSample;
  branchesById: ReadonlyMap<string, Branch>;
  existingSnapshots: BranchNetworkSnapshot[];
  existingAlerts: NetworkCongestionAlert[];
  thresholds: NetworkCongestionThresholds;
  probeRegion?: string;
  uid: string;
}): Promise<void> {
  const { sample, branchesById, existingSnapshots, existingAlerts, thresholds, probeRegion, uid } =
    params;

  const safeSampleId = sanitizeId(sample.sampleId);
  const normalizedSample: BranchNetworkSample = {
    ...sample,
    sampleId: safeSampleId,
    timestamp: Math.round(sample.timestamp),
    latencyMs: Math.round(sample.latencyMs),
    jitterMs: Math.round(sample.jitterMs),
    throughputKbps: Math.round(sample.throughputKbps),
  };

  const { snapshots: nextSnapshots, transitionLog } = applyNetworkSampleToSnapshots({
    sample: normalizedSample,
    snapshots: existingSnapshots,
    branchesById,
    probeRegion,
  });
  const targetSnap = nextSnapshots.find((s) => s.branchId === normalizedSample.branchId);
  const nextAlerts = evaluateNetworkAlertsWithDeduplication(
    [normalizedSample],
    existingAlerts,
    branchesById,
    thresholds
  );

  const prevAlertsMap = new Map(existingAlerts.map((a) => [a.alertId, a]));
  const changedAlerts = nextAlerts.filter((al) => {
    const prev = prevAlertsMap.get(al.alertId);
    if (!prev) return true;
    return (
      prev.activeCondition !== al.activeCondition ||
      prev.observedValue !== al.observedValue ||
      prev.thresholdValue !== al.thresholdValue ||
      prev.severity !== al.severity ||
      prev.suppressedDuplicates !== al.suppressedDuplicates
    );
  });

  const snapRef = doc(db, NETWORK_SNAPSHOTS_COLLECTION, normalizedSample.branchId);
  const sampleRef = doc(db, NETWORK_SAMPLES_COLLECTION, safeSampleId);

  try {
    await runTransaction(db, async (tx) => {
      const [snapDoc, ...alertSnaps] = await Promise.all([
        tx.get(snapRef),
        ...changedAlerts.map((al) =>
          tx.get(doc(db, NETWORK_ALERTS_COLLECTION, sanitizeId(al.alertId)))
        ),
      ]);

      tx.set(sampleRef, {
        sampleId: safeSampleId,
        branchId: normalizedSample.branchId,
        latencyMs: normalizedSample.latencyMs,
        jitterMs: normalizedSample.jitterMs,
        packetLossPct: normalizedSample.packetLossPct,
        throughputKbps: normalizedSample.throughputKbps,
        origin: normalizedSample.origin,
        isRealMeasurement: normalizedSample.origin !== 'simulation',
        healthStatus: normalizedSample.healthStatus,
        timestampMs: normalizedSample.timestamp,
        note: normalizedSample.note ? normalizedSample.note.slice(0, 240) : null,
        createdAt: serverTimestamp(),
        createdBy: uid,
      });

      if (targetSnap) {
        if (!snapDoc.exists()) {
          tx.set(snapRef, {
            branchId: targetSnap.branchId,
            branchName: targetSnap.branchName.slice(0, 80),
            city: targetSnap.city.slice(0, 60),
            healthStatus: targetSnap.healthStatus,
            latencyMs: Math.round(targetSnap.latencyMs),
            jitterMs: Math.round(targetSnap.jitterMs),
            packetLossPct: targetSnap.packetLossPct,
            throughputKbps: Math.round(targetSnap.throughputKbps),
            origin: targetSnap.origin,
            isRealMeasurement: targetSnap.origin !== 'simulation',
            resilienceMode: targetSnap.resilienceMode,
            lastCheckedAtMs: Math.round(targetSnap.lastCheckedAt),
            probeRegion: targetSnap.probeRegion ? targetSnap.probeRegion.slice(0, 80) : null,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: uid,
            updatedBy: uid,
          });
        } else {
          tx.update(snapRef, {
            branchName: targetSnap.branchName.slice(0, 80),
            city: targetSnap.city.slice(0, 60),
            healthStatus: targetSnap.healthStatus,
            latencyMs: Math.round(targetSnap.latencyMs),
            jitterMs: Math.round(targetSnap.jitterMs),
            packetLossPct: targetSnap.packetLossPct,
            throughputKbps: Math.round(targetSnap.throughputKbps),
            origin: targetSnap.origin,
            isRealMeasurement: targetSnap.origin !== 'simulation',
            resilienceMode: targetSnap.resilienceMode,
            lastCheckedAtMs: Math.round(targetSnap.lastCheckedAt),
            probeRegion: targetSnap.probeRegion ? targetSnap.probeRegion.slice(0, 80) : null,
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        }
      }

      if (transitionLog) {
        const safeEventId = sanitizeId(transitionLog.eventId);
        tx.set(doc(db, RESILIENCE_LOGS_COLLECTION, safeEventId), {
          eventId: safeEventId,
          branchId: transitionLog.branchId,
          previousStatus: transitionLog.previousStatus,
          nextStatus: transitionLog.nextStatus,
          resilienceMode: transitionLog.resilienceMode,
          message: transitionLog.message.slice(0, 280),
          isRealMeasurement: transitionLog.isRealMeasurement,
          timestampMs: Math.round(transitionLog.timestamp),
          createdAt: serverTimestamp(),
          createdBy: uid,
        });
      }

      changedAlerts.forEach((al, idx) => {
        const safeId = sanitizeId(al.alertId);
        const alertRef = doc(db, NETWORK_ALERTS_COLLECTION, safeId);
        if (!alertSnaps[idx]?.exists()) {
          tx.set(alertRef, {
            alertId: safeId,
            branchId: al.branchId,
            branchName: al.branchName.slice(0, 80),
            metricType: al.metricType,
            observedValue: al.observedValue,
            thresholdValue: al.thresholdValue,
            unit: al.unit,
            severity: al.severity,
            origin: al.origin,
            isRealMeasurement: al.origin !== 'simulation',
            activeCondition: al.activeCondition,
            acknowledged: al.acknowledged,
            acknowledgedAtMs: al.acknowledgedAt ? Math.round(al.acknowledgedAt) : null,
            timestampMs: Math.round(al.timestamp),
            lastTriggeredAtMs: Math.round(al.lastTriggeredAt),
            resolvedAtMs: al.resolvedAt ? Math.round(al.resolvedAt) : null,
            suppressedDuplicates: Math.round(al.suppressedDuplicates),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: uid,
            updatedBy: uid,
          });
        } else {
          tx.update(alertRef, {
            observedValue: al.observedValue,
            thresholdValue: al.thresholdValue,
            severity: al.severity,
            origin: al.origin,
            activeCondition: al.activeCondition,
            lastTriggeredAtMs: Math.round(al.lastTriggeredAt),
            resolvedAtMs: al.resolvedAt ? Math.round(al.resolvedAt) : null,
            suppressedDuplicates: Math.round(al.suppressedDuplicates),
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        }
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${NETWORK_SAMPLES_COLLECTION}/${safeSampleId}`);
  }
}

export async function persistNetworkThresholdsUpdate(params: {
  nextThresholds: NetworkCongestionThresholds;
  snapshots: BranchNetworkSnapshot[];
  existingAlerts: NetworkCongestionAlert[];
  uid: string;
}): Promise<void> {
  const { nextThresholds, snapshots, existingAlerts, uid } = params;
  const { snapshots: nextSnaps, alerts: nextAlerts } = reevaluateSnapshotsForThresholds(
    snapshots,
    existingAlerts,
    nextThresholds
  );

  const settingsRef = doc(db, NETWORK_SETTINGS_COLLECTION, NETWORK_THRESHOLDS_DOC);
  try {
    await runTransaction(db, async (tx) => {
      const [settingsSnap, ...snapDocs] = await Promise.all([
        tx.get(settingsRef),
        ...nextSnaps.map((s) => tx.get(doc(db, NETWORK_SNAPSHOTS_COLLECTION, s.branchId))),
      ]);
      const alertSnaps = await Promise.all(
        nextAlerts.map((al) =>
          tx.get(doc(db, NETWORK_ALERTS_COLLECTION, sanitizeId(al.alertId)))
        )
      );

      if (!settingsSnap.exists()) {
        tx.set(settingsRef, {
          settingId: 'thresholds',
          latencyWarningMs: Math.round(nextThresholds.latencyWarningMs),
          latencyCriticalMs: Math.round(nextThresholds.latencyCriticalMs),
          packetLossWarningPct: nextThresholds.packetLossWarningPct,
          packetLossCriticalPct: nextThresholds.packetLossCriticalPct,
          jitterWarningMs: Math.round(nextThresholds.jitterWarningMs),
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      } else {
        tx.update(settingsRef, {
          latencyWarningMs: Math.round(nextThresholds.latencyWarningMs),
          latencyCriticalMs: Math.round(nextThresholds.latencyCriticalMs),
          packetLossWarningPct: nextThresholds.packetLossWarningPct,
          packetLossCriticalPct: nextThresholds.packetLossCriticalPct,
          jitterWarningMs: Math.round(nextThresholds.jitterWarningMs),
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      }

      nextSnaps.forEach((s, idx) => {
        if (!snapDocs[idx]?.exists()) return;
        tx.update(doc(db, NETWORK_SNAPSHOTS_COLLECTION, s.branchId), {
          healthStatus: s.healthStatus,
          resilienceMode: s.resilienceMode,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      });

      nextAlerts.forEach((al, idx) => {
        if (!alertSnaps[idx]?.exists()) return;
        tx.update(doc(db, NETWORK_ALERTS_COLLECTION, sanitizeId(al.alertId)), {
          observedValue: al.observedValue,
          thresholdValue: al.thresholdValue,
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
      `${NETWORK_SETTINGS_COLLECTION}/${NETWORK_THRESHOLDS_DOC}`
    );
  }
}

export async function persistQueueResilienceDispatch(
  item: QueuedResilienceDispatch,
  uid: string
): Promise<void> {
  const safeId = sanitizeId(item.queueId);
  try {
    await setDoc(doc(db, RESILIENCE_OUTBOX_COLLECTION, safeId), {
      queueId: safeId,
      branchId: item.branchId,
      summary: item.summary.slice(0, 240),
      queuedAtMs: Math.round(item.queuedAt),
      status: 'queued',
      flushedAtMs: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: uid,
      updatedBy: uid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${RESILIENCE_OUTBOX_COLLECTION}/${safeId}`);
  }
}

export async function persistFlushResilienceOutbox(
  queuedItems: QueuedResilienceDispatch[],
  uid: string,
  flushedAtMs: number
): Promise<void> {
  if (queuedItems.length === 0) return;
  const batch = writeBatch(db);
  for (const item of queuedItems) {
    if (item.status !== 'queued') continue;
    const safeId = sanitizeId(item.queueId);
    batch.update(doc(db, RESILIENCE_OUTBOX_COLLECTION, safeId), {
      status: 'flushed',
      flushedAtMs: Math.round(flushedAtMs),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, RESILIENCE_OUTBOX_COLLECTION);
  }
}

export async function persistAcknowledgeNetworkAlerts(
  alertsToAck: NetworkCongestionAlert[],
  uid: string,
  now: number = Date.now()
): Promise<void> {
  if (alertsToAck.length === 0) return;
  const batch = writeBatch(db);
  for (const al of alertsToAck) {
    const safeId = sanitizeId(al.alertId);
    batch.update(doc(db, NETWORK_ALERTS_COLLECTION, safeId), {
      acknowledged: true,
      acknowledgedAtMs: Math.round(now),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, NETWORK_ALERTS_COLLECTION);
  }
}
