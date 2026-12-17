import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildTransactionRecord,
  buildTransferRequestRecord,
  computeAvailableQuantity,
  createResourceRecord,
  evaluateLowStockAlerts,
  executeApprovedTransferCompletion,
  generateInitialDemoResources,
  validateResourceInput,
  validateTransferRequestInput,
} from '../services/resourceService';
import type { Branch } from '../types/branch';
import type {
  CreateTransferRequestInput,
  LowStockAlert,
  OfficeResource,
  ResourceTransaction,
  ResourceTransferRequest,
  ResourceUpsertInput,
} from '../types/resource';

interface UseResourceManagementOptions {
  branches: Branch[];
}

export interface UseResourceManagementResult {
  resources: OfficeResource[];
  lowStockAlerts: LowStockAlert[];
  requests: ResourceTransferRequest[];
  transactions: ResourceTransaction[];
  unacknowledgedAlertCount: number;
  pendingRequestCount: number;
  addResource: (input: ResourceUpsertInput) => { ok: boolean; error?: string };
  updateResource: (
    resourceId: string,
    input: ResourceUpsertInput
  ) => { ok: boolean; error?: string };
  acknowledgeLowStockAlert: (alertId: string) => void;
  acknowledgeAllLowStockAlerts: (branchId?: string) => void;
  createTransferRequest: (
    input: CreateTransferRequestInput
  ) => { ok: boolean; error?: string; request?: ResourceTransferRequest };
  approveTransferRequest: (
    requestId: string,
    reviewNote?: string
  ) => { ok: boolean; error?: string };
  rejectTransferRequest: (
    requestId: string,
    reviewNote?: string
  ) => { ok: boolean; error?: string };
  completeTransferRequest: (requestId: string) => { ok: boolean; error?: string };
}

export function useResourceManagement({
  branches,
}: UseResourceManagementOptions): UseResourceManagementResult {
  const [resources, setResources] = useState<OfficeResource[]>([]);
  const [lowStockAlerts, setLowStockAlerts] = useState<LowStockAlert[]>([]);
  const [requests, setRequests] = useState<ResourceTransferRequest[]>([]);
  const [transactions, setTransactions] = useState<ResourceTransaction[]>([]);

  const seededBranchIdsRef = useRef<Set<string>>(new Set());

  // Seed temporary in-memory demo resources when Firestore branches are loaded.
  useEffect(() => {
    const newBranches = branches.filter((b) => !seededBranchIdsRef.current.has(b.branchId));
    if (newBranches.length === 0) return;

    for (const b of newBranches) {
      seededBranchIdsRef.current.add(b.branchId);
    }

    const { resources: initialResources, transactions: initialTxns } =
      generateInitialDemoResources(newBranches);

    setResources((prev) => {
      const merged = [...prev, ...initialResources];
      setLowStockAlerts((prevAlerts) => evaluateLowStockAlerts(merged, prevAlerts));
      return merged;
    });
    setTransactions((prev) =>
      [...initialTxns, ...prev].sort((a, b) => b.timestamp - a.timestamp)
    );
  }, [branches]);

  const addResource = useCallback(
    (input: ResourceUpsertInput): { ok: boolean; error?: string } => {
      const duplicate = resources.some(
        (r) =>
          r.branchId === input.branchId.trim() &&
          r.name.toLowerCase() === input.name.trim().replace(/\s+/g, ' ').toLowerCase() &&
          r.category === input.category
      );
      if (duplicate) {
        return {
          ok: false,
          error: `Resource "${input.name.trim()}" already exists in ${input.branchId}. Edit the existing record instead.`,
        };
      }

      const result = createResourceRecord(input);
      if (!result.ok) {
        return { ok: false, error: result.error };
      }

      const nextResources = [result.resource, ...resources];
      setResources(nextResources);
      setLowStockAlerts((prevAlerts) => evaluateLowStockAlerts(nextResources, prevAlerts));
      setTransactions((prev) => [
        buildTransactionRecord({
          resourceId: result.resource.resourceId,
          resourceName: result.resource.name,
          sourceBranchId: result.resource.branchId,
          destinationBranchId: result.resource.branchId,
          quantityTransferred: result.resource.totalQuantity,
          transactionType: 'Stock Added',
          requestRef: null,
          timestamp: result.resource.lastUpdated,
        }),
        ...prev,
      ]);

      return { ok: true };
    },
    [resources]
  );

  const updateResource = useCallback(
    (resourceId: string, input: ResourceUpsertInput): { ok: boolean; error?: string } => {
      const existing = resources.find((r) => r.resourceId === resourceId);
      if (!existing) {
        return { ok: false, error: 'Resource record not found.' };
      }

      const validation = validateResourceInput({
        ...input,
        branchId: existing.branchId,
      });
      if (!validation.valid || !validation.normalized) {
        return { ok: false, error: validation.error ?? 'Invalid inventory update.' };
      }

      const now = Date.now();
      const updatedItem: OfficeResource = {
        ...existing,
        ...validation.normalized,
        availableQuantity: computeAvailableQuantity(
          validation.normalized.totalQuantity,
          validation.normalized.allocatedQuantity
        ),
        lastUpdated: now,
      };

      const nextResources = resources.map((r) =>
        r.resourceId === resourceId ? updatedItem : r
      );
      setResources(nextResources);
      setLowStockAlerts((prevAlerts) => evaluateLowStockAlerts(nextResources, prevAlerts));

      const qtyDelta = updatedItem.totalQuantity - existing.totalQuantity;
      setTransactions((prev) => [
        buildTransactionRecord({
          resourceId: updatedItem.resourceId,
          resourceName: updatedItem.name,
          sourceBranchId: updatedItem.branchId,
          destinationBranchId: updatedItem.branchId,
          quantityTransferred: Math.abs(qtyDelta),
          transactionType: 'Stock Adjusted',
          requestRef: null,
          timestamp: now,
        }),
        ...prev,
      ]);

      return { ok: true };
    },
    [resources]
  );

  const acknowledgeLowStockAlert = useCallback((alertId: string) => {
    const now = Date.now();
    setLowStockAlerts((prev) =>
      prev.map((a) =>
        a.alertId === alertId && !a.acknowledged
          ? { ...a, acknowledged: true, acknowledgedAt: now }
          : a
      )
    );
  }, []);

  const acknowledgeAllLowStockAlerts = useCallback((branchId?: string) => {
    const now = Date.now();
    setLowStockAlerts((prev) =>
      prev.map((a) => {
        if (branchId && a.branchId !== branchId) return a;
        if (a.acknowledged) return a;
        return { ...a, acknowledged: true, acknowledgedAt: now };
      })
    );
  }, []);

  const createTransferRequest = useCallback(
    (
      input: CreateTransferRequestInput
    ): { ok: boolean; error?: string; request?: ResourceTransferRequest } => {
      const validation = validateTransferRequestInput(input, resources);
      if (!validation.valid || !validation.sourceResource) {
        return { ok: false, error: validation.error ?? 'Invalid resource request.' };
      }

      const request = buildTransferRequestRecord(input, validation.sourceResource);
      setRequests((prev) => [request, ...prev]);
      return { ok: true, request };
    },
    [resources]
  );

  const approveTransferRequest = useCallback(
    (requestId: string, reviewNote?: string): { ok: boolean; error?: string } => {
      const req = requests.find((r) => r.requestId === requestId);
      if (!req) {
        return { ok: false, error: 'Resource request not found.' };
      }
      if (req.status !== 'Pending') {
        return {
          ok: false,
          error: `Only Pending requests can be approved (current status: ${req.status}).`,
        };
      }

      const sourceResource = resources.find(
        (r) => r.resourceId === req.resourceId && r.branchId === req.sourceBranchId
      );
      const alreadyApprovedReserved = requests
        .filter(
          (other) =>
            other.requestId !== req.requestId &&
            other.resourceId === req.resourceId &&
            other.status === 'Approved'
        )
        .reduce((sum, other) => sum + other.requestedQuantity, 0);
      const effectiveAvailable = Math.max(
        0,
        (sourceResource?.availableQuantity ?? 0) - alreadyApprovedReserved
      );

      if (!sourceResource || req.requestedQuantity > effectiveAvailable) {
        return {
          ok: false,
          error: `Cannot approve: ${req.sourceBranchId} has ${effectiveAvailable} unreserved available units (${alreadyApprovedReserved} already reserved by approved requests).`,
        };
      }

      const now = Date.now();
      setRequests((prev) =>
        prev.map((r) =>
          r.requestId === requestId
            ? {
                ...r,
                status: 'Approved',
                updatedAt: now,
                ...(reviewNote?.trim() ? { reviewNote: reviewNote.trim() } : {}),
              }
            : r
        )
      );
      return { ok: true };
    },
    [requests, resources]
  );

  const rejectTransferRequest = useCallback(
    (requestId: string, reviewNote?: string): { ok: boolean; error?: string } => {
      const req = requests.find((r) => r.requestId === requestId);
      if (!req) {
        return { ok: false, error: 'Resource request not found.' };
      }
      if (req.status !== 'Pending') {
        return {
          ok: false,
          error: `Only Pending requests can be rejected (current status: ${req.status}).`,
        };
      }

      const now = Date.now();
      setRequests((prev) =>
        prev.map((r) =>
          r.requestId === requestId
            ? {
                ...r,
                status: 'Rejected',
                updatedAt: now,
                ...(reviewNote?.trim() ? { reviewNote: reviewNote.trim() } : {}),
              }
            : r
        )
      );
      return { ok: true };
    },
    [requests]
  );

  const completeTransferRequest = useCallback(
    (requestId: string): { ok: boolean; error?: string } => {
      const req = requests.find((r) => r.requestId === requestId);
      if (!req) {
        return { ok: false, error: 'Resource request not found.' };
      }

      const outcome = executeApprovedTransferCompletion(req, resources);
      if (!outcome.ok) {
        return { ok: false, error: outcome.error };
      }

      setResources(outcome.updatedResources);
      setLowStockAlerts((prevAlerts) =>
        evaluateLowStockAlerts(outcome.updatedResources, prevAlerts)
      );
      setRequests((prev) =>
        prev.map((r) => (r.requestId === requestId ? outcome.updatedRequest : r))
      );
      setTransactions((prev) => [outcome.transaction, ...prev]);

      return { ok: true };
    },
    [requests, resources]
  );

  const unacknowledgedAlertCount = useMemo(
    () => lowStockAlerts.filter((a) => !a.acknowledged).length,
    [lowStockAlerts]
  );

  const pendingRequestCount = useMemo(
    () => requests.filter((r) => r.status === 'Pending' || r.status === 'Approved').length,
    [requests]
  );

  return {
    resources,
    lowStockAlerts,
    requests,
    transactions,
    unacknowledgedAlertCount,
    pendingRequestCount,
    addResource,
    updateResource,
    acknowledgeLowStockAlert,
    acknowledgeAllLowStockAlerts,
    createTransferRequest,
    approveTransferRequest,
    rejectTransferRequest,
    completeTransferRequest,
  };
}
