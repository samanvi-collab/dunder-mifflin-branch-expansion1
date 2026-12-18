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
import {
  ensureResourcesSeeded,
  persistAcknowledgeLowStockAlerts,
  persistCompletedResourceTransfer,
  persistNewTransferRequest,
  persistTransferRequestDecision,
  persistUpsertResource,
  subscribeToResourceManagementData,
} from '../services/smartOfficeFirestoreService';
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
  userId?: string | null;
  isAuthenticated?: boolean;
  onFirestoreError?: (error: Error) => void;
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
  userId = null,
  isAuthenticated = false,
  onFirestoreError,
}: UseResourceManagementOptions): UseResourceManagementResult {
  const firestoreEnabled = Boolean(isAuthenticated && userId);
  const [resources, setResources] = useState<OfficeResource[]>([]);
  const [lowStockAlerts, setLowStockAlerts] = useState<LowStockAlert[]>([]);
  const [requests, setRequests] = useState<ResourceTransferRequest[]>([]);
  const [transactions, setTransactions] = useState<ResourceTransaction[]>([]);

  const seededBranchIdsRef = useRef<Set<string>>(new Set());
  const resourcesRef = useRef(resources);
  resourcesRef.current = resources;
  const lowStockAlertsRef = useRef(lowStockAlerts);
  lowStockAlertsRef.current = lowStockAlerts;
  const requestsRef = useRef(requests);
  requestsRef.current = requests;

  // Subscribe to Firestore when authenticated; otherwise seed temporary local demo resources.
  useEffect(() => {
    if (!firestoreEnabled) {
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
      return;
    }

    const { unsubscribe } = subscribeToResourceManagementData({
      onResources: (nextResources) => setResources(nextResources),
      onRequests: (nextRequests) => setRequests(nextRequests),
      onTransactions: (nextTransactions) => setTransactions(nextTransactions),
      onLowStockAlerts: (nextAlerts) => setLowStockAlerts(nextAlerts),
      onError: (err) => onFirestoreError?.(err),
    });

    return unsubscribe;
  }, [firestoreEnabled, branches, onFirestoreError]);

  // Guarded one-time resource inventory seeding in Firestore.
  useEffect(() => {
    if (!firestoreEnabled || !userId || branches.length === 0) return;
    void ensureResourcesSeeded(branches, userId).catch((err) => {
      onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
    });
  }, [firestoreEnabled, userId, branches, onFirestoreError]);

  const addResource = useCallback(
    (input: ResourceUpsertInput): { ok: boolean; error?: string } => {
      const currentResources = resourcesRef.current;
      const currentAlerts = lowStockAlertsRef.current;

      const duplicate = currentResources.some(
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

      const nextResources = [result.resource, ...currentResources];
      const txn = buildTransactionRecord({
        resourceId: result.resource.resourceId,
        resourceName: result.resource.name,
        sourceBranchId: result.resource.branchId,
        destinationBranchId: result.resource.branchId,
        quantityTransferred: result.resource.totalQuantity,
        transactionType: 'Stock Added',
        requestRef: null,
        timestamp: result.resource.lastUpdated,
      });

      setResources(nextResources);
      setLowStockAlerts((prevAlerts) => evaluateLowStockAlerts(nextResources, prevAlerts));
      setTransactions((prev) => [txn, ...prev]);

      if (firestoreEnabled && userId) {
        void persistUpsertResource({
          mode: 'create',
          resource: result.resource,
          nextResources,
          existingAlerts: currentAlerts,
          transaction: txn,
          uid: userId,
        }).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }

      return { ok: true };
    },
    [firestoreEnabled, onFirestoreError, userId]
  );

  const updateResource = useCallback(
    (resourceId: string, input: ResourceUpsertInput): { ok: boolean; error?: string } => {
      const currentResources = resourcesRef.current;
      const currentAlerts = lowStockAlertsRef.current;
      const existing = currentResources.find((r) => r.resourceId === resourceId);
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

      const nextResources = currentResources.map((r) =>
        r.resourceId === resourceId ? updatedItem : r
      );
      const qtyDelta = updatedItem.totalQuantity - existing.totalQuantity;
      const txn = buildTransactionRecord({
        resourceId: updatedItem.resourceId,
        resourceName: updatedItem.name,
        sourceBranchId: updatedItem.branchId,
        destinationBranchId: updatedItem.branchId,
        quantityTransferred: Math.abs(qtyDelta),
        transactionType: 'Stock Adjusted',
        requestRef: null,
        timestamp: now,
      });

      setResources(nextResources);
      setLowStockAlerts((prevAlerts) => evaluateLowStockAlerts(nextResources, prevAlerts));
      setTransactions((prev) => [txn, ...prev]);

      if (firestoreEnabled && userId) {
        void persistUpsertResource({
          mode: 'update',
          resource: updatedItem,
          nextResources,
          existingAlerts: currentAlerts,
          transaction: txn,
          uid: userId,
        }).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }

      return { ok: true };
    },
    [firestoreEnabled, onFirestoreError, userId]
  );

  const acknowledgeLowStockAlert = useCallback(
    (alertId: string) => {
      const now = Date.now();
      const target = lowStockAlertsRef.current.find(
        (a) => a.alertId === alertId && !a.acknowledged
      );
      setLowStockAlerts((prev) =>
        prev.map((a) =>
          a.alertId === alertId && !a.acknowledged
            ? { ...a, acknowledged: true, acknowledgedAt: now }
            : a
        )
      );
      if (firestoreEnabled && userId && target) {
        void persistAcknowledgeLowStockAlerts([target], userId, now).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }
    },
    [firestoreEnabled, onFirestoreError, userId]
  );

  const acknowledgeAllLowStockAlerts = useCallback(
    (branchId?: string) => {
      const now = Date.now();
      const targets = lowStockAlertsRef.current.filter(
        (a) => !a.acknowledged && (!branchId || a.branchId === branchId)
      );
      setLowStockAlerts((prev) =>
        prev.map((a) => {
          if (branchId && a.branchId !== branchId) return a;
          if (a.acknowledged) return a;
          return { ...a, acknowledged: true, acknowledgedAt: now };
        })
      );
      if (firestoreEnabled && userId && targets.length > 0) {
        void persistAcknowledgeLowStockAlerts(targets, userId, now).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }
    },
    [firestoreEnabled, onFirestoreError, userId]
  );

  const createTransferRequest = useCallback(
    (
      input: CreateTransferRequestInput
    ): { ok: boolean; error?: string; request?: ResourceTransferRequest } => {
      const currentResources = resourcesRef.current;
      const validation = validateTransferRequestInput(input, currentResources);
      if (!validation.valid || !validation.sourceResource) {
        return { ok: false, error: validation.error ?? 'Invalid resource request.' };
      }

      const request = buildTransferRequestRecord(input, validation.sourceResource);
      setRequests((prev) => [request, ...prev]);

      if (firestoreEnabled && userId) {
        void persistNewTransferRequest(request, userId).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }

      return { ok: true, request };
    },
    [firestoreEnabled, onFirestoreError, userId]
  );

  const approveTransferRequest = useCallback(
    (requestId: string, reviewNote?: string): { ok: boolean; error?: string } => {
      const currentRequests = requestsRef.current;
      const currentResources = resourcesRef.current;
      const req = currentRequests.find((r) => r.requestId === requestId);
      if (!req) {
        return { ok: false, error: 'Resource request not found.' };
      }
      if (req.status !== 'Pending') {
        return {
          ok: false,
          error: `Only Pending requests can be approved (current status: ${req.status}).`,
        };
      }

      const sourceResource = currentResources.find(
        (r) => r.resourceId === req.resourceId && r.branchId === req.sourceBranchId
      );
      const alreadyApprovedReserved = currentRequests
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

      if (firestoreEnabled && userId) {
        void persistTransferRequestDecision({
          requestId,
          status: 'Approved',
          reviewNote,
          updatedAtMs: now,
          uid: userId,
        }).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }
      return { ok: true };
    },
    [firestoreEnabled, onFirestoreError, userId]
  );

  const rejectTransferRequest = useCallback(
    (requestId: string, reviewNote?: string): { ok: boolean; error?: string } => {
      const req = requestsRef.current.find((r) => r.requestId === requestId);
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

      if (firestoreEnabled && userId) {
        void persistTransferRequestDecision({
          requestId,
          status: 'Rejected',
          reviewNote,
          updatedAtMs: now,
          uid: userId,
        }).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }
      return { ok: true };
    },
    [firestoreEnabled, onFirestoreError, userId]
  );

  const completeTransferRequest = useCallback(
    (requestId: string): { ok: boolean; error?: string } => {
      const currentRequests = requestsRef.current;
      const currentResources = resourcesRef.current;
      const currentAlerts = lowStockAlertsRef.current;
      const req = currentRequests.find((r) => r.requestId === requestId);
      if (!req) {
        return { ok: false, error: 'Resource request not found.' };
      }

      const outcome = executeApprovedTransferCompletion(req, currentResources);
      if (!outcome.ok) {
        return { ok: false, error: outcome.error };
      }

      const updatedSource = outcome.updatedResources.find((r) => r.resourceId === req.resourceId);
      const updatedDest = outcome.updatedResources.find(
        (r) =>
          r.branchId === req.destinationBranchId &&
          r.name.toLowerCase() === (updatedSource?.name ?? req.resourceName).toLowerCase() &&
          r.category === req.category
      );
      const destWasCreated = Boolean(
        updatedDest && !currentResources.some((r) => r.resourceId === updatedDest.resourceId)
      );

      setResources(outcome.updatedResources);
      setLowStockAlerts((prevAlerts) =>
        evaluateLowStockAlerts(outcome.updatedResources, prevAlerts)
      );
      setRequests((prev) =>
        prev.map((r) => (r.requestId === requestId ? outcome.updatedRequest : r))
      );
      setTransactions((prev) => [outcome.transaction, ...prev]);

      if (firestoreEnabled && userId && updatedSource && updatedDest) {
        void persistCompletedResourceTransfer({
          sourceResource: updatedSource,
          destinationResource: updatedDest,
          destinationWasCreated: destWasCreated,
          updatedRequest: outcome.updatedRequest,
          updatedResources: outcome.updatedResources,
          existingAlerts: currentAlerts,
          transaction: outcome.transaction,
          uid: userId,
        }).catch((err) => {
          onFirestoreError?.(err instanceof Error ? err : new Error(String(err)));
        });
      }

      return { ok: true };
    },
    [firestoreEnabled, onFirestoreError, userId]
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
