import type { MonitoringAlert } from '../types/monitoring';
import type { NetworkCongestionAlert } from '../types/networkResilience';
import type { PaperStockAlert } from '../types/paperSupply';
import type { LowStockAlert, ResourceTransferRequest } from '../types/resource';

export type UnifiedAlertCategory =
  | 'Monitoring Threshold'
  | 'High Electricity'
  | 'Room Occupancy'
  | 'Low Stock'
  | 'Paper Stock'
  | 'Network Congestion'
  | 'Resource Transfer';

export type UnifiedAlertSeverity = 'info' | 'warning' | 'critical';

export interface UnifiedAlertItem {
  id: string;
  sourceKind: 'monitoring' | 'low_stock' | 'paper_stock' | 'network' | 'transfer';
  sourceId: string;
  category: UnifiedAlertCategory;
  branchId: string;
  secondaryBranchId?: string;
  title: string;
  detail: string;
  severity: UnifiedAlertSeverity;
  timestamp: number;
  acknowledged: boolean;
  activeCondition: boolean;
  navigateTo: 'monitoring' | 'resources' | 'paper-supply' | 'network-resilience';
}

function mapMonitoringCategory(sensorType: MonitoringAlert['sensorType']): UnifiedAlertCategory {
  if (sensorType === 'electricity') return 'High Electricity';
  if (sensorType === 'occupancy') return 'Room Occupancy';
  return 'Monitoring Threshold';
}

export function buildUnifiedAlerts(params: {
  monitoringAlerts: MonitoringAlert[];
  lowStockAlerts: LowStockAlert[];
  transferRequests: ResourceTransferRequest[];
  acknowledgedTransferKeys: ReadonlySet<string>;
  paperStockAlerts?: PaperStockAlert[];
  networkAlerts?: NetworkCongestionAlert[];
}): UnifiedAlertItem[] {
  const items: UnifiedAlertItem[] = [];

  for (const alert of params.monitoringAlerts) {
    items.push({
      id: `mon:${alert.alertId}`,
      sourceKind: 'monitoring',
      sourceId: alert.alertId,
      category: mapMonitoringCategory(alert.sensorType),
      branchId: alert.branchId,
      title: alert.alertType,
      detail: `Reading ${alert.readingValue} ${alert.unit} vs threshold ${alert.thresholdValue} ${alert.unit} (${alert.dataSource === 'actual_sensor' ? 'Actual Sensor' : 'Simulation'})`,
      severity: alert.severity,
      timestamp: alert.lastTriggeredAt || alert.timestamp,
      acknowledged: alert.acknowledged,
      activeCondition: alert.activeCondition,
      navigateTo: 'monitoring',
    });
  }

  for (const alert of params.lowStockAlerts) {
    items.push({
      id: `stk:${alert.alertId}`,
      sourceKind: 'low_stock',
      sourceId: alert.alertId,
      category: 'Low Stock',
      branchId: alert.branchId,
      title: `Low Stock: ${alert.resourceName}`,
      detail: `Available ${alert.availableQuantity} units (Minimum threshold: ${alert.minimumThreshold})`,
      severity: alert.severity,
      timestamp: alert.timestamp,
      acknowledged: alert.acknowledged,
      activeCondition: alert.activeCondition,
      navigateTo: 'resources',
    });
  }

  for (const alert of params.paperStockAlerts ?? []) {
    const provenanceLabel = alert.isHardwareAlert
      ? `Device (${alert.origin.toUpperCase()})`
      : 'Demo / Simulation';
    items.push({
      id: `pap:${alert.alertId}`,
      sourceKind: 'paper_stock',
      sourceId: alert.alertId,
      category: 'Paper Stock',
      branchId: alert.branchId,
      title: `Low Paper Stock: ${alert.branchName}`,
      detail: `${alert.currentSheets} sheets remaining (Threshold: ${alert.thresholdSheets}) · ${alert.deviceId} · ${provenanceLabel}`,
      severity: alert.severity,
      timestamp: alert.lastTriggeredAt || alert.timestamp,
      acknowledged: alert.acknowledged,
      activeCondition: alert.activeCondition,
      navigateTo: 'paper-supply',
    });
  }

  for (const alert of params.networkAlerts ?? []) {
    const label =
      alert.metricType === 'outage'
        ? 'Branch Connectivity Outage'
        : alert.metricType === 'latency'
          ? 'High Network Latency'
          : 'Network Packet Loss';
    const provenance = alert.isRealMeasurement ? `Real (${alert.origin})` : 'Simulated Demo';
    items.push({
      id: `net:${alert.alertId}`,
      sourceKind: 'network',
      sourceId: alert.alertId,
      category: 'Network Congestion',
      branchId: alert.branchId,
      title: `${label}: ${alert.branchName}`,
      detail: `Observed ${alert.observedValue}${alert.unit} vs threshold ${alert.thresholdValue}${alert.unit} · ${provenance}`,
      severity: alert.severity,
      timestamp: alert.lastTriggeredAt || alert.timestamp,
      acknowledged: alert.acknowledged,
      activeCondition: alert.activeCondition,
      navigateTo: 'network-resilience',
    });
  }

  for (const req of params.transferRequests) {
    const stateKey = `${req.requestId}:${req.status}`;
    const isTerminal = req.status === 'Completed' || req.status === 'Rejected';
    const severity: UnifiedAlertSeverity =
      req.status === 'Rejected'
        ? 'warning'
        : req.status === 'Pending' || req.status === 'Approved'
          ? 'warning'
          : 'info';

    items.push({
      id: `trf:${stateKey}`,
      sourceKind: 'transfer',
      sourceId: stateKey,
      category: 'Resource Transfer',
      branchId: req.sourceBranchId,
      secondaryBranchId: req.destinationBranchId,
      title: `Transfer ${req.status}: ${req.requestedQuantity} × ${req.resourceName}`,
      detail: `${req.requestId} · ${req.sourceBranchId} → ${req.destinationBranchId} · ${req.reason}`,
      severity,
      timestamp: req.updatedAt || req.createdAt,
      acknowledged: params.acknowledgedTransferKeys.has(stateKey),
      activeCondition: !isTerminal,
      navigateTo: 'resources',
    });
  }

  return items.sort((a, b) => b.timestamp - a.timestamp);
}

export function filterUnifiedAlertsByBranch(
  items: UnifiedAlertItem[],
  branchFilter: string
): UnifiedAlertItem[] {
  if (branchFilter === 'ALL') return items;
  return items.filter(
    (item) => item.branchId === branchFilter || item.secondaryBranchId === branchFilter
  );
}
