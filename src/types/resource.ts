export type ResourceCategory =
  | 'Office equipment'
  | 'Computers and electronics'
  | 'Furniture'
  | 'Stationery'
  | 'Electrical supplies'
  | 'Other office supplies';

export const RESOURCE_CATEGORIES: readonly ResourceCategory[] = [
  'Office equipment',
  'Computers and electronics',
  'Furniture',
  'Stationery',
  'Electrical supplies',
  'Other office supplies',
];

export interface OfficeResource {
  resourceId: string;
  name: string;
  category: ResourceCategory;
  branchId: string;
  totalQuantity: number;
  allocatedQuantity: number;
  availableQuantity: number;
  minimumThreshold: number;
  lastUpdated: number;
}

export interface ResourceUpsertInput {
  name: string;
  category: ResourceCategory;
  branchId: string;
  totalQuantity: number;
  allocatedQuantity: number;
  minimumThreshold: number;
}

export type LowStockSeverity = 'warning' | 'critical';

export interface LowStockAlert {
  alertId: string;
  resourceId: string;
  resourceName: string;
  branchId: string;
  availableQuantity: number;
  minimumThreshold: number;
  severity: LowStockSeverity;
  timestamp: number;
  acknowledged: boolean;
  acknowledgedAt: number | null;
  activeCondition: boolean;
  resolvedAt: number | null;
}

export type ResourceRequestStatus = 'Pending' | 'Approved' | 'Rejected' | 'Completed';

export interface ResourceTransferRequest {
  requestId: string;
  sourceBranchId: string;
  destinationBranchId: string;
  resourceId: string;
  resourceName: string;
  category: ResourceCategory;
  requestedQuantity: number;
  reason: string;
  createdAt: number;
  updatedAt: number;
  status: ResourceRequestStatus;
  reviewNote?: string;
}

export interface CreateTransferRequestInput {
  sourceBranchId: string;
  destinationBranchId: string;
  resourceId: string;
  requestedQuantity: number;
  reason: string;
}

export type ResourceTransactionType =
  | 'Inter-Branch Transfer'
  | 'Stock Added'
  | 'Stock Adjusted';

export interface ResourceTransaction {
  transactionId: string;
  resourceId: string;
  resourceName: string;
  sourceBranchId: string;
  destinationBranchId: string;
  quantityTransferred: number;
  transactionType: ResourceTransactionType;
  timestamp: number;
  requestRef: string | null;
}
