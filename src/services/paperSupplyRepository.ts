import type { Branch } from '../types/branch';
import {
  DEFAULT_PAPER_SUPPLY_THRESHOLDS,
  type PaperSupplySnapshot,
  type PaperSupplyThresholds,
  type PaperStockReading,
} from '../types/paperSupply';
import {
  applyReadingToInventoryAndDevices,
  evaluatePaperStockAlertsWithDeduplication,
  generateInitialDemoPaperSupplyState,
  reevaluateInventoriesForThresholds,
} from './paperSupplyService';

const MAX_READINGS_PER_BRANCH = 120;

/**
 * Swappable persistence boundary for Checkpoint 3 Paper Supply Chain.
 * Current build runs LocalPaperSupplyRepository (client memory + HTTP endpoint contract).
 * A FirestorePaperSupplyRepository can replace this implementation later without touching UI components.
 */
export interface PaperSupplyRepository {
  readonly mode: 'local_adapter' | 'firestore_ready';
  seedForBranches(
    current: PaperSupplySnapshot,
    branches: Branch[]
  ): PaperSupplySnapshot;
  ingestReading(
    current: PaperSupplySnapshot,
    reading: PaperStockReading,
    branches: Branch[]
  ): PaperSupplySnapshot;
  updateThresholds(
    current: PaperSupplySnapshot,
    nextThresholds: PaperSupplyThresholds
  ): PaperSupplySnapshot;
  acknowledgeAlert(current: PaperSupplySnapshot, alertId: string, now?: number): PaperSupplySnapshot;
  acknowledgeAllAlerts(
    current: PaperSupplySnapshot,
    branchId?: string,
    now?: number
  ): PaperSupplySnapshot;
}

export function createEmptyPaperSupplySnapshot(
  thresholds: PaperSupplyThresholds = DEFAULT_PAPER_SUPPLY_THRESHOLDS,
  mode: 'local_adapter' | 'firestore_ready' = 'local_adapter'
): PaperSupplySnapshot {
  return {
    inventories: [],
    readings: [],
    devices: [],
    alerts: [],
    thresholds,
    repositoryMode: mode,
  };
}

export class LocalPaperSupplyRepository implements PaperSupplyRepository {
  readonly mode = 'local_adapter' as const;

  seedForBranches(
    current: PaperSupplySnapshot,
    branches: Branch[]
  ): PaperSupplySnapshot {
    const existingBranchIds = new Set(current.inventories.map((inv) => inv.branchId));
    const missingBranches = branches.filter((b) => !existingBranchIds.has(b.branchId));
    if (missingBranches.length === 0) return current;

    const seeded = generateInitialDemoPaperSupplyState(missingBranches, current.thresholds);
    const branchMap = new Map(branches.map((b) => [b.branchId, b]));

    const combinedReadings = [...seeded.readings, ...current.readings].sort(
      (a, b) => b.timestamp - a.timestamp
    );
    const combinedInventories = [...current.inventories, ...seeded.inventories];
    const combinedDevices = [...current.devices, ...seeded.devices];
    const nextAlerts = evaluatePaperStockAlertsWithDeduplication(
      seeded.inventories.map((inv) => ({
        readingId: `SEED-${inv.branchId}`,
        branchId: inv.branchId,
        deviceId: inv.deviceId ?? `SIM-ESP32-${inv.branchId}`,
        sheetsRemaining: inv.currentSheets,
        percentage: Math.round((inv.currentSheets / inv.maxCapacitySheets) * 100),
        distanceCm: inv.sensorDistanceCm ?? null,
        stockStatus: inv.stockStatus,
        origin: inv.dataOrigin,
        isHardwareVerified: inv.isHardwareVerified,
        protocol: 'ui_simulator',
        timestamp: inv.lastUpdated,
      })),
      current.alerts,
      branchMap,
      current.thresholds
    );

    return {
      ...current,
      inventories: combinedInventories,
      readings: combinedReadings,
      devices: combinedDevices,
      alerts: nextAlerts,
    };
  }

  ingestReading(
    current: PaperSupplySnapshot,
    reading: PaperStockReading,
    branches: Branch[]
  ): PaperSupplySnapshot {
    const branchMap = new Map(branches.map((b) => [b.branchId, b]));
    const { inventories, devices } = applyReadingToInventoryAndDevices({
      reading,
      inventories: current.inventories,
      devices: current.devices,
      branchesById: branchMap,
      thresholds: current.thresholds,
    });

    const combined = [reading, ...current.readings].sort((a, b) => b.timestamp - a.timestamp);
    const counts = new Map<string, number>();
    const boundedReadings = combined.filter((item) => {
      const count = counts.get(item.branchId) ?? 0;
      if (count >= MAX_READINGS_PER_BRANCH) return false;
      counts.set(item.branchId, count + 1);
      return true;
    });

    const alerts = evaluatePaperStockAlertsWithDeduplication(
      [reading],
      current.alerts,
      branchMap,
      current.thresholds
    );

    return {
      ...current,
      inventories,
      readings: boundedReadings,
      devices,
      alerts,
    };
  }

  updateThresholds(
    current: PaperSupplySnapshot,
    nextThresholds: PaperSupplyThresholds
  ): PaperSupplySnapshot {
    const { inventories, alerts } = reevaluateInventoriesForThresholds(
      current.inventories,
      current.alerts,
      nextThresholds
    );
    return {
      ...current,
      inventories,
      alerts,
      thresholds: nextThresholds,
    };
  }

  acknowledgeAlert(
    current: PaperSupplySnapshot,
    alertId: string,
    now: number = Date.now()
  ): PaperSupplySnapshot {
    return {
      ...current,
      alerts: current.alerts.map((alert) =>
        alert.alertId === alertId && !alert.acknowledged
          ? { ...alert, acknowledged: true, acknowledgedAt: now }
          : alert
      ),
    };
  }

  acknowledgeAllAlerts(
    current: PaperSupplySnapshot,
    branchId?: string,
    now: number = Date.now()
  ): PaperSupplySnapshot {
    return {
      ...current,
      alerts: current.alerts.map((alert) => {
        if (branchId && alert.branchId !== branchId) return alert;
        if (alert.acknowledged) return alert;
        return { ...alert, acknowledged: true, acknowledgedAt: now };
      }),
    };
  }
}

export const defaultPaperSupplyRepository: PaperSupplyRepository =
  new LocalPaperSupplyRepository();
