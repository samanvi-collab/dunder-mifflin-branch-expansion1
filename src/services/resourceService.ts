import type { Branch } from '../types/branch';
import {
  RESOURCE_CATEGORIES,
  type CreateTransferRequestInput,
  type LowStockAlert,
  type LowStockSeverity,
  type OfficeResource,
  type ResourceCategory,
  type ResourceTransaction,
  type ResourceTransferRequest,
  type ResourceUpsertInput,
} from '../types/resource';

let resourceSeq = 100;
let alertSeq = 200;
let requestSeq = 1000;
let transactionSeq = 3000;

function nextUniqueSuffix(): string {
  return `${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
}

function nextResourceId(branchId: string): string {
  resourceSeq += 1;
  return `RES-${branchId.replace(/[^A-Z0-9]/g, '')}-${resourceSeq}-${nextUniqueSuffix()}`;
}

function nextLowStockAlertId(branchId: string): string {
  alertSeq += 1;
  return `LSA-${branchId.replace(/[^A-Z0-9]/g, '')}-${alertSeq}-${nextUniqueSuffix()}`;
}

function nextRequestId(): string {
  requestSeq += 1;
  return `REQ-${requestSeq}-${nextUniqueSuffix()}`;
}

function nextTransactionId(): string {
  transactionSeq += 1;
  return `TXN-${transactionSeq}-${nextUniqueSuffix()}`;
}

export function computeAvailableQuantity(totalQuantity: number, allocatedQuantity: number): number {
  return totalQuantity - allocatedQuantity;
}

export function validateResourceInput(input: ResourceUpsertInput): {
  valid: boolean;
  error?: string;
  normalized?: ResourceUpsertInput & { availableQuantity: number };
} {
  const name = input.name.trim().replace(/\s+/g, ' ');
  const branchId = input.branchId.trim();

  if (name.length < 2 || name.length > 80) {
    return { valid: false, error: 'Resource name must be between 2 and 80 characters.' };
  }

  if (!RESOURCE_CATEGORIES.includes(input.category)) {
    return { valid: false, error: 'Select a valid resource category.' };
  }

  if (!branchId) {
    return { valid: false, error: 'Resource must belong to a registered branch.' };
  }

  const { totalQuantity, allocatedQuantity, minimumThreshold } = input;

  if (!Number.isInteger(totalQuantity) || totalQuantity < 0) {
    return { valid: false, error: 'Total quantity must be a whole number >= 0.' };
  }

  if (!Number.isInteger(allocatedQuantity) || allocatedQuantity < 0) {
    return { valid: false, error: 'Allocated quantity must be a whole number >= 0.' };
  }

  if (allocatedQuantity > totalQuantity) {
    return {
      valid: false,
      error: 'Allocated quantity cannot exceed total quantity (would result in negative available stock).',
    };
  }

  if (!Number.isInteger(minimumThreshold) || minimumThreshold < 0) {
    return { valid: false, error: 'Minimum stock threshold must be a whole number >= 0.' };
  }

  return {
    valid: true,
    normalized: {
      name,
      category: input.category,
      branchId,
      totalQuantity,
      allocatedQuantity,
      minimumThreshold,
      availableQuantity: computeAvailableQuantity(totalQuantity, allocatedQuantity),
    },
  };
}

function computeLowStockSeverity(available: number, threshold: number): LowStockSeverity {
  if (available === 0 || available <= Math.floor(threshold / 2)) {
    return 'critical';
  }
  return 'warning';
}

/**
 * Evaluates all current resources and keeps one active alert per unresolved
 * low-stock resource (preventing duplicate active alerts on repeated updates).
 */
export function evaluateLowStockAlerts(
  resources: OfficeResource[],
  existingAlerts: LowStockAlert[]
): LowStockAlert[] {
  const now = Date.now();
  const nextAlerts = existingAlerts.map((a) => ({ ...a }));
  const resourceMap = new Map(resources.map((r) => [r.resourceId, r]));

  for (const resource of resources) {
    const isLow = resource.availableQuantity <= resource.minimumThreshold;
    const activeIdx = nextAlerts.findIndex(
      (a) => a.resourceId === resource.resourceId && a.activeCondition
    );

    if (isLow) {
      const severity = computeLowStockSeverity(
        resource.availableQuantity,
        resource.minimumThreshold
      );
      if (activeIdx !== -1) {
        // Deduplicate: update live values on existing active alert without creating another row.
        nextAlerts[activeIdx] = {
          ...nextAlerts[activeIdx],
          resourceName: resource.name,
          availableQuantity: resource.availableQuantity,
          minimumThreshold: resource.minimumThreshold,
          severity,
        };
      } else {
        nextAlerts.unshift({
          alertId: nextLowStockAlertId(resource.branchId),
          resourceId: resource.resourceId,
          resourceName: resource.name,
          branchId: resource.branchId,
          availableQuantity: resource.availableQuantity,
          minimumThreshold: resource.minimumThreshold,
          severity,
          timestamp: now,
          acknowledged: false,
          acknowledgedAt: null,
          activeCondition: true,
          resolvedAt: null,
        });
      }
    } else if (activeIdx !== -1) {
      nextAlerts[activeIdx] = {
        ...nextAlerts[activeIdx],
        availableQuantity: resource.availableQuantity,
        minimumThreshold: resource.minimumThreshold,
        activeCondition: false,
        resolvedAt: now,
      };
    }
  }

  // Resolve any alert whose resource no longer exists.
  for (let i = 0; i < nextAlerts.length; i += 1) {
    if (nextAlerts[i].activeCondition && !resourceMap.has(nextAlerts[i].resourceId)) {
      nextAlerts[i] = {
        ...nextAlerts[i],
        activeCondition: false,
        resolvedAt: now,
      };
    }
  }

  return nextAlerts.sort((a, b) => b.timestamp - a.timestamp);
}

export function createResourceRecord(
  input: ResourceUpsertInput,
  timestamp = Date.now()
): { ok: true; resource: OfficeResource } | { ok: false; error: string } {
  const validation = validateResourceInput(input);
  if (!validation.valid || !validation.normalized) {
    return { ok: false, error: validation.error ?? 'Invalid resource input.' };
  }

  return {
    ok: true,
    resource: {
      resourceId: nextResourceId(validation.normalized.branchId),
      ...validation.normalized,
      lastUpdated: timestamp,
    },
  };
}

export function validateTransferRequestInput(
  input: CreateTransferRequestInput,
  resources: OfficeResource[]
): { valid: boolean; error?: string; sourceResource?: OfficeResource } {
  const sourceId = input.sourceBranchId.trim();
  const destId = input.destinationBranchId.trim();
  const reason = input.reason.trim();

  if (!sourceId || !destId) {
    return { valid: false, error: 'Both source and destination branches are required.' };
  }

  if (sourceId === destId) {
    return {
      valid: false,
      error: 'Source and destination branch cannot be the same.',
    };
  }

  const sourceResource = resources.find((r) => r.resourceId === input.resourceId);
  if (!sourceResource || sourceResource.branchId !== sourceId) {
    return {
      valid: false,
      error: 'Selected resource does not exist in the specified source branch.',
    };
  }

  if (!Number.isInteger(input.requestedQuantity) || input.requestedQuantity <= 0) {
    return {
      valid: false,
      error: 'Requested quantity must be a whole number greater than 0.',
    };
  }

  if (input.requestedQuantity > sourceResource.availableQuantity) {
    return {
      valid: false,
      error: `Insufficient stock at ${sourceId}: requested ${input.requestedQuantity}, but only ${sourceResource.availableQuantity} available.`,
    };
  }

  if (reason.length < 3 || reason.length > 240) {
    return {
      valid: false,
      error: 'Provide a clear transfer reason (3 to 240 characters).',
    };
  }

  return { valid: true, sourceResource };
}

export function buildTransferRequestRecord(
  input: CreateTransferRequestInput,
  sourceResource: OfficeResource,
  now = Date.now()
): ResourceTransferRequest {
  return {
    requestId: nextRequestId(),
    sourceBranchId: input.sourceBranchId.trim(),
    destinationBranchId: input.destinationBranchId.trim(),
    resourceId: sourceResource.resourceId,
    resourceName: sourceResource.name,
    category: sourceResource.category,
    requestedQuantity: input.requestedQuantity,
    reason: input.reason.trim(),
    createdAt: now,
    updatedAt: now,
    status: 'Pending',
  };
}

export function buildTransactionRecord(params: {
  resourceId: string;
  resourceName: string;
  sourceBranchId: string;
  destinationBranchId: string;
  quantityTransferred: number;
  transactionType: ResourceTransaction['transactionType'];
  requestRef: string | null;
  timestamp?: number;
}): ResourceTransaction {
  return {
    transactionId: nextTransactionId(),
    resourceId: params.resourceId,
    resourceName: params.resourceName,
    sourceBranchId: params.sourceBranchId,
    destinationBranchId: params.destinationBranchId,
    quantityTransferred: params.quantityTransferred,
    transactionType: params.transactionType,
    timestamp: params.timestamp ?? Date.now(),
    requestRef: params.requestRef,
  };
}

/**
 * Completes an Approved transfer request safely:
 * - Prevents duplicate processing of Completed or non-Approved requests.
 * - Verifies source available stock >= requestedQuantity (no negative inventory).
 * - Updates source & destination quantities and returns updated resources + new transaction.
 */
export function executeApprovedTransferCompletion(
  request: ResourceTransferRequest,
  resources: OfficeResource[],
  now = Date.now()
):
  | {
      ok: true;
      updatedResources: OfficeResource[];
      updatedRequest: ResourceTransferRequest;
      transaction: ResourceTransaction;
    }
  | { ok: false; error: string } {
  if (request.status === 'Completed') {
    return {
      ok: false,
      error: `Request ${request.requestId} has already been completed and cannot be processed twice.`,
    };
  }

  if (request.status !== 'Approved') {
    return {
      ok: false,
      error: `Only Approved requests can be completed (current status: ${request.status}).`,
    };
  }

  if (request.sourceBranchId === request.destinationBranchId) {
    return { ok: false, error: 'Cannot transfer resources to the same branch.' };
  }

  const sourceIdx = resources.findIndex(
    (r) => r.resourceId === request.resourceId && r.branchId === request.sourceBranchId
  );
  if (sourceIdx === -1) {
    return {
      ok: false,
      error: `Source resource ${request.resourceName} no longer exists at ${request.sourceBranchId}.`,
    };
  }

  const source = resources[sourceIdx];
  if (request.requestedQuantity <= 0) {
    return { ok: false, error: 'Transfer quantity must be positive.' };
  }

  if (request.requestedQuantity > source.availableQuantity) {
    return {
      ok: false,
      error: `Transfer blocked: ${source.branchId} only has ${source.availableQuantity} available units of ${source.name} (requested ${request.requestedQuantity}).`,
    };
  }

  const nextSourceTotal = source.totalQuantity - request.requestedQuantity;
  const nextSourceAvailable = computeAvailableQuantity(nextSourceTotal, source.allocatedQuantity);
  if (nextSourceTotal < 0 || nextSourceAvailable < 0) {
    return { ok: false, error: 'Operation blocked: would produce negative inventory.' };
  }

  const updatedResources = resources.map((r) => ({ ...r }));
  updatedResources[sourceIdx] = {
    ...source,
    totalQuantity: nextSourceTotal,
    availableQuantity: nextSourceAvailable,
    lastUpdated: now,
  };

  // Credit destination branch (merge into existing resource with same name & category if present).
  const destIdx = updatedResources.findIndex(
    (r) =>
      r.branchId === request.destinationBranchId &&
      r.name.toLowerCase() === source.name.toLowerCase() &&
      r.category === source.category
  );

  if (destIdx !== -1) {
    const dest = updatedResources[destIdx];
    const nextDestTotal = dest.totalQuantity + request.requestedQuantity;
    updatedResources[destIdx] = {
      ...dest,
      totalQuantity: nextDestTotal,
      availableQuantity: computeAvailableQuantity(nextDestTotal, dest.allocatedQuantity),
      lastUpdated: now,
    };
  } else {
    updatedResources.unshift({
      resourceId: nextResourceId(request.destinationBranchId),
      name: source.name,
      category: source.category,
      branchId: request.destinationBranchId,
      totalQuantity: request.requestedQuantity,
      allocatedQuantity: 0,
      availableQuantity: request.requestedQuantity,
      minimumThreshold: Math.min(source.minimumThreshold, Math.max(1, Math.floor(request.requestedQuantity / 2))),
      lastUpdated: now,
    });
  }

  const updatedRequest: ResourceTransferRequest = {
    ...request,
    status: 'Completed',
    updatedAt: now,
  };

  const transaction = buildTransactionRecord({
    resourceId: source.resourceId,
    resourceName: source.name,
    sourceBranchId: request.sourceBranchId,
    destinationBranchId: request.destinationBranchId,
    quantityTransferred: request.requestedQuantity,
    transactionType: 'Inter-Branch Transfer',
    requestRef: request.requestId,
    timestamp: now,
  });

  return {
    ok: true,
    updatedResources,
    updatedRequest,
    transaction,
  };
}

/**
 * Generates realistic temporary in-memory demo resources for branches in Firestore.
 * Mirrors the exact example scenario (Bengaluru low on laptops, Mumbai has surplus).
 */
export function generateInitialDemoResources(branches: Branch[]): {
  resources: OfficeResource[];
  transactions: ResourceTransaction[];
} {
  const now = Date.now();
  const resources: OfficeResource[] = [];
  const transactions: ResourceTransaction[] = [];

  const seedItem = (
    branchId: string,
    name: string,
    category: ResourceCategory,
    totalQuantity: number,
    allocatedQuantity: number,
    minimumThreshold: number,
    offsetMinutes: number
  ) => {
    const ts = now - offsetMinutes * 60 * 1000;
    const res: OfficeResource = {
      resourceId: nextResourceId(branchId),
      name,
      category,
      branchId,
      totalQuantity,
      allocatedQuantity,
      availableQuantity: computeAvailableQuantity(totalQuantity, allocatedQuantity),
      minimumThreshold,
      lastUpdated: ts,
    };
    resources.push(res);
    transactions.push(
      buildTransactionRecord({
        resourceId: res.resourceId,
        resourceName: res.name,
        sourceBranchId: branchId,
        destinationBranchId: branchId,
        quantityTransferred: totalQuantity,
        transactionType: 'Stock Added',
        requestRef: null,
        timestamp: ts,
      })
    );
  };

  branches.forEach((branch, index) => {
    if (branch.branchId === 'BLR-01') {
      seedItem('BLR-01', 'Business Laptops', 'Computers and electronics', 24, 21, 5, 180);
      seedItem('BLR-01', 'Ergonomic Office Chairs', 'Furniture', 40, 30, 8, 160);
      seedItem('BLR-01', 'Network Multifunction Printers', 'Office equipment', 6, 4, 2, 140);
      seedItem('BLR-01', 'A4 Printer Paper Cartons', 'Stationery', 12, 9, 4, 120);
      seedItem('BLR-01', 'UPS Power Backup Units', 'Electrical supplies', 8, 6, 2, 100);
    } else if (branch.branchId === 'MUM-01') {
      seedItem('MUM-01', 'Business Laptops', 'Computers and electronics', 22, 8, 4, 175);
      seedItem('MUM-01', '27-inch Office Monitors', 'Computers and electronics', 18, 10, 4, 150);
      seedItem('MUM-01', 'Ergonomic Office Chairs', 'Furniture', 26, 18, 5, 130);
      seedItem('MUM-01', 'Surge Protector Strips', 'Electrical supplies', 20, 12, 5, 110);
    } else if (branch.branchId === 'DEL-01') {
      seedItem('DEL-01', 'Business Laptops', 'Computers and electronics', 16, 10, 4, 170);
      seedItem('DEL-01', 'Conference Room Projectors', 'Office equipment', 4, 2, 1, 145);
      seedItem('DEL-01', 'Stationery Welcome Kits', 'Other office supplies', 30, 26, 6, 115);
    } else {
      seedItem(
        branch.branchId,
        'Business Laptops',
        'Computers and electronics',
        10 + (index % 5),
        4,
        3,
        90
      );
      seedItem(branch.branchId, 'Ergonomic Office Chairs', 'Furniture', 14, 8, 3, 75);
    }
  });

  return {
    resources,
    transactions: transactions.sort((a, b) => b.timestamp - a.timestamp),
  };
}
