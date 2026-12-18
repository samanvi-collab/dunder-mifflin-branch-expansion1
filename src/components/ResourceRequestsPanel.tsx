import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  PackageCheck,
  Send,
  XCircle,
} from 'lucide-react';
import type { Branch } from '../types/branch';
import type {
  CreateTransferRequestInput,
  OfficeResource,
  ResourceRequestStatus,
  ResourceTransferRequest,
} from '../types/resource';

interface ResourceRequestsPanelProps {
  branches: Branch[];
  selectedBranchId: string | null;
  branchFilter?: string;
  resources: OfficeResource[];
  requests: ResourceTransferRequest[];
  onCreateRequest: (
    input: CreateTransferRequestInput
  ) => { ok: boolean; error?: string; request?: ResourceTransferRequest };
  onApproveRequest: (requestId: string) => { ok: boolean; error?: string };
  onRejectRequest: (requestId: string) => { ok: boolean; error?: string };
  onCompleteRequest: (requestId: string) => { ok: boolean; error?: string };
}

function formatReqTime(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ts));
}

function statusPillClass(status: ResourceRequestStatus): string {
  switch (status) {
    case 'Pending':
      return 'bg-[#FAF2E6] border-[#B4691E]/25 text-[#9B5816]';
    case 'Approved':
      return 'bg-[#F4F0FA] border-[#8A6A9E]/25 text-[#6E5184]';
    case 'Completed':
      return 'bg-[#EFF7F2] border-[#2B7A5B]/25 text-[#2B7A5B]';
    case 'Rejected':
      return 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#B83B4B]';
  }
}

function TransferStatusTimeline({ status }: { status: ResourceRequestStatus }) {
  const isRejected = status === 'Rejected';
  const step2Done = status === 'Approved' || status === 'Completed';
  const step3Done = status === 'Completed';

  const finalLabel = isRejected ? 'Rejected' : 'Completed';

  return (
    <div
      className="flex items-center gap-2 pt-1.5"
      aria-label={`Transfer progress: ${status}`}
    >
      {/* Step 1: Pending / Submitted */}
      <div className="flex items-center gap-1.5">
        <span className="w-4 h-4 rounded-full bg-[#EFF7F2] border border-[#2B7A5B]/45 text-[#2B7A5B] flex items-center justify-center text-[9px] font-bold">
          1
        </span>
        <span className="text-[11px] font-medium text-[#1E1B1A]">Pending</span>
      </div>

      <div
        className={`flex-1 h-1 rounded-full ${
          isRejected
            ? 'bg-[#B83B4B]/30'
            : step2Done
              ? 'bg-gradient-to-r from-[#2B7A5B] to-[#8A6A9E]'
              : 'bg-[#1E1B1A]/10'
        }`}
      />

      {/* Step 2: Approved */}
      <div className="flex items-center gap-1.5">
        <span
          className={`w-4 h-4 rounded-full border flex items-center justify-center text-[9px] font-bold ${
            isRejected
              ? 'bg-[#FDEEEF] border-[#B83B4B]/35 text-[#B83B4B]'
              : step2Done
                ? 'bg-[#F4F0FA] border-[#8A6A9E]/45 text-[#6E5184]'
                : 'bg-white border-[#1E1B1A]/15 text-[#8C827B]'
          }`}
        >
          2
        </span>
        <span
          className={`text-[11px] font-medium ${
            isRejected ? 'text-[#B83B4B]/80 line-through' : step2Done ? 'text-[#6E5184]' : 'text-[#8C827B]'
          }`}
        >
          Approved
        </span>
      </div>

      <div
        className={`flex-1 h-1 rounded-full ${
          isRejected
            ? 'bg-[#B83B4B]/35'
            : step3Done
              ? 'bg-gradient-to-r from-[#8A6A9E] to-[#2B7A5B]'
              : 'bg-[#1E1B1A]/10'
        }`}
      />

      {/* Step 3: Completed or Rejected */}
      <div className="flex items-center gap-1.5">
        <span
          className={`w-4 h-4 rounded-full border flex items-center justify-center text-[9px] font-bold ${
            isRejected
              ? 'bg-[#FDEEEF] border-[#B83B4B]/45 text-[#B83B4B]'
              : step3Done
                ? 'bg-[#EFF7F2] border-[#2B7A5B]/45 text-[#2B7A5B]'
                : 'bg-white border-[#1E1B1A]/15 text-[#8C827B]'
          }`}
        >
          3
        </span>
        <span
          className={`text-[11px] font-medium ${
            isRejected
              ? 'text-[#B83B4B]'
              : step3Done
                ? 'text-[#2B7A5B]'
                : 'text-[#8C827B]'
          }`}
        >
          {finalLabel}
        </span>
      </div>
    </div>
  );
}

export function ResourceRequestsPanel({
  branches,
  selectedBranchId,
  branchFilter = 'ALL',
  resources,
  requests,
  onCreateRequest,
  onApproveRequest,
  onRejectRequest,
  onCompleteRequest,
}: ResourceRequestsPanelProps) {
  const defaultDest = selectedBranchId ?? branches[0]?.branchId ?? '';
  const defaultSource =
    branches.find((b) => b.branchId !== defaultDest)?.branchId ?? branches[0]?.branchId ?? '';

  const [destinationBranchId, setDestinationBranchId] = useState(defaultDest);
  const [sourceBranchId, setSourceBranchId] = useState(defaultSource);
  const [selectedResourceId, setSelectedResourceId] = useState('');
  const [requestedQty, setRequestedQty] = useState('5');
  const [reason, setReason] = useState('');
  const [formFeedback, setFormFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null
  );
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);
  const [statusFilter, setStatusFilter] = useState<'All' | ResourceRequestStatus>('All');

  useEffect(() => {
    if (selectedBranchId) {
      setDestinationBranchId(selectedBranchId);
      if (sourceBranchId === selectedBranchId) {
        const alt = branches.find((b) => b.branchId !== selectedBranchId);
        if (alt) setSourceBranchId(alt.branchId);
      }
    }
  }, [selectedBranchId, branches]);

  const sourceResources = useMemo(
    () => resources.filter((r) => r.branchId === sourceBranchId),
    [resources, sourceBranchId]
  );

  useEffect(() => {
    if (!sourceResources.some((r) => r.resourceId === selectedResourceId)) {
      const preferred =
        sourceResources.find((r) => r.availableQuantity > 0) ?? sourceResources[0];
      setSelectedResourceId(preferred?.resourceId ?? '');
    }
  }, [sourceResources, selectedResourceId]);

  const selectedSourceResource = useMemo(
    () => sourceResources.find((r) => r.resourceId === selectedResourceId) ?? null,
    [sourceResources, selectedResourceId]
  );

  const branchScopedRequests = useMemo(() => {
    if (branchFilter === 'ALL') return requests;
    return requests.filter(
      (r) => r.sourceBranchId === branchFilter || r.destinationBranchId === branchFilter
    );
  }, [requests, branchFilter]);

  const filteredRequests = useMemo(() => {
    if (statusFilter === 'All') return branchScopedRequests;
    return branchScopedRequests.filter((r) => r.status === statusFilter);
  }, [branchScopedRequests, statusFilter]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormFeedback(null);

    const res = onCreateRequest({
      sourceBranchId,
      destinationBranchId,
      resourceId: selectedResourceId,
      requestedQuantity: Number(requestedQty),
      reason,
    });

    if (!res.ok) {
      setFormFeedback({ type: 'error', text: res.error ?? 'Failed to create request.' });
      return;
    }

    setFormFeedback({
      type: 'ok',
      text: `Created request ${res.request?.requestId}: ${destinationBranchId} requested ${requestedQty} × ${selectedSourceResource?.name ?? 'resource'} from ${sourceBranchId}.`,
    });
    setReason('');
  };

  const handleWorkflowAction = (
    action: () => { ok: boolean; error?: string },
    successText: string
  ) => {
    setActionFeedback(null);
    const result = action();
    if (!result.ok) {
      setActionFeedback({ type: 'error', text: result.error ?? 'Action failed.' });
      return;
    }
    setActionFeedback({ type: 'ok', text: successText });
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Left: Create Transfer Request + Cross-Branch Availability */}
      <section className="xl:col-span-5 na-glass-panel rounded-3xl p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-[#1E1B1A]">
            Request Inter-Branch Resource Transfer
          </h2>
          <p className="text-xs text-[#6E655F]">
            Check live cross-branch availability and request surplus units from another office.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="req-dest" className="block font-medium text-[#5C534E]">
                Destination Branch (Requester)
              </label>
              <select
                id="req-dest"
                value={destinationBranchId}
                onChange={(e) => setDestinationBranchId(e.target.value)}
                className="na-input mt-1 w-full px-2.5 py-2 font-medium rounded-xl cursor-pointer"
              >
                {branches.map((b) => (
                  <option key={b.branchId} value={b.branchId}>
                    {b.branchId} – {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="req-source" className="block font-medium text-[#5C534E]">
                Source Branch (Supplier)
              </label>
              <select
                id="req-source"
                value={sourceBranchId}
                onChange={(e) => setSourceBranchId(e.target.value)}
                className="na-input mt-1 w-full px-2.5 py-2 font-medium rounded-xl cursor-pointer"
              >
                {branches.map((b) => (
                  <option key={b.branchId} value={b.branchId}>
                    {b.branchId} – {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="req-resource" className="block font-medium text-[#5C534E]">
                Resource Available at {sourceBranchId || 'Source'}
              </label>
              <select
                id="req-resource"
                value={selectedResourceId}
                onChange={(e) => setSelectedResourceId(e.target.value)}
                className="na-input mt-1 w-full px-2.5 py-2 font-medium rounded-xl cursor-pointer"
              >
                {sourceResources.length === 0 ? (
                  <option value="">No resources listed at {sourceBranchId}</option>
                ) : (
                  sourceResources.map((item) => (
                    <option key={item.resourceId} value={item.resourceId}>
                      {item.name} ({item.availableQuantity} avail)
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label htmlFor="req-qty" className="block font-medium text-[#5C534E]">
                Quantity
              </label>
              <input
                id="req-qty"
                type="number"
                min={1}
                step={1}
                value={requestedQty}
                onChange={(e) => setRequestedQty(e.target.value)}
                required
                className="na-input mt-1 w-full px-2.5 py-2 font-mono rounded-xl"
              />
            </div>
          </div>

          {selectedSourceResource && (
            <div className="na-glass-subpanel px-3 py-2 rounded-xl flex items-center justify-between text-[11px]">
              <span className="text-[#6E655F]">
                Cross-branch check ({sourceBranchId}):{' '}
                <strong className="text-[#1E1B1A]">{selectedSourceResource.name}</strong>
              </span>
              <span className="font-mono font-semibold text-[#2B7A5B] tabular-nums">
                {selectedSourceResource.availableQuantity} available /{' '}
                {selectedSourceResource.totalQuantity} total
              </span>
            </div>
          )}

          <div>
            <label htmlFor="req-reason" className="block font-medium text-[#5C534E]">
              Request Reason
            </label>
            <input
              id="req-reason"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Onboarding 5 new engineers at Bengaluru HQ"
              required
              className="na-input mt-1 w-full px-3 py-2 rounded-xl"
            />
          </div>

          {formFeedback && (
            <div
              role={formFeedback.type === 'error' ? 'alert' : 'status'}
              className={`p-2.5 rounded-2xl border flex items-start gap-2 ${
                formFeedback.type === 'error'
                  ? 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#9C2A39]'
                  : 'bg-[#EFF7F2] border-[#2B7A5B]/25 text-[#2B7A5B]'
              }`}
            >
              {formFeedback.type === 'error' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <span>{formFeedback.text}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={!selectedResourceId}
            className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-[#1E1B1A] rounded-full hover:bg-[#352F2D] disabled:opacity-45 cursor-pointer shadow-[0_12px_24px_-12px_rgba(30,27,26,0.45)] transition-colors"
          >
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            Submit Resource Request
          </button>
        </form>
      </section>

      {/* Right: Transfer Queue, Timeline & Approval Workflow */}
      <section className="xl:col-span-7 na-glass-panel rounded-3xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#1E1B1A]">
              Inter-Branch Transfer Requests ({branchScopedRequests.length})
            </h2>
            <p className="text-xs text-[#6E655F]">
              Workflow: Pending &rarr; Source Approval &rarr; Completed (updates branch inventory)
            </p>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#FAF6F0] border border-[#1E1B1A]/8 rounded-xl">
            {(['All', 'Pending', 'Approved', 'Completed', 'Rejected'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg cursor-pointer transition-colors ${
                  statusFilter === status
                    ? 'bg-white text-[#1E1B1A] border border-[#9F6B74]/22 shadow-xs'
                    : 'text-[#6E655F] hover:text-[#1E1B1A]'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {actionFeedback && (
          <div
            role={actionFeedback.type === 'error' ? 'alert' : 'status'}
            className={`p-3 rounded-2xl border text-xs flex items-start gap-2 ${
              actionFeedback.type === 'error'
                ? 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#9C2A39]'
                : 'bg-[#EFF7F2] border-[#2B7A5B]/25 text-[#2B7A5B]'
            }`}
          >
            {actionFeedback.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <span>{actionFeedback.text}</span>
          </div>
        )}

        <div className="space-y-3 max-h-[440px] overflow-y-auto pr-1">
          {filteredRequests.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <p className="text-sm font-medium text-[#1E1B1A]">No resource requests yet</p>
              <p className="text-xs text-[#6E655F]">
                Use the form on the left to request stock (e.g., Bengaluru HQ requesting 5 laptops
                from Mumbai).
              </p>
            </div>
          ) : (
            filteredRequests.map((req) => {
              const isSourceTab = selectedBranchId === req.sourceBranchId;
              return (
                <div
                  key={req.requestId}
                  className="na-glass-subpanel rounded-2xl p-3.5 space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#9F6B74]">
                        {req.requestId}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white border border-[#1E1B1A]/10 font-mono text-[11px] font-semibold text-[#1E1B1A]">
                        {req.sourceBranchId}
                        <ArrowRight className="w-3 h-3 text-[#9F6B74]" aria-hidden="true" />
                        {req.destinationBranchId}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${statusPillClass(
                          req.status
                        )}`}
                      >
                        {req.status}
                      </span>
                      {isSourceTab && (
                        <span className="text-[11px] font-semibold text-[#8A6A9E]">
                          · Your Branch Supplies
                        </span>
                      )}
                    </div>

                    <span className="text-[11px] font-mono text-[#7C736D] tabular-nums">
                      {formatReqTime(req.createdAt)}
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-semibold text-[#1E1B1A]">
                        {req.requestedQuantity} &times; {req.resourceName}{' '}
                        <span className="font-normal text-[#6E655F]">({req.category})</span>
                      </p>
                      <p className="text-xs text-[#5C534E]">Reason: {req.reason}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {req.status === 'Pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleWorkflowAction(
                                () => onApproveRequest(req.requestId),
                                `Request ${req.requestId} approved by ${req.sourceBranchId}. Ready to mark Completed.`
                              )
                            }
                            className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-[#1E1B1A] rounded-full hover:bg-[#352F2D] cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleWorkflowAction(
                                () => onRejectRequest(req.requestId),
                                `Request ${req.requestId} marked Rejected.`
                              )
                            }
                            className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-[#9C2A39] bg-[#FDEEEF] border border-[#B83B4B]/25 rounded-full hover:bg-[#FADCE0] cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            Reject
                          </button>
                        </>
                      )}

                      {req.status === 'Approved' && (
                        <button
                          type="button"
                          onClick={() =>
                            handleWorkflowAction(
                              () => onCompleteRequest(req.requestId),
                              `Transfer ${req.requestId} completed! Updated ${req.sourceBranchId} and ${req.destinationBranchId} inventory and recorded transaction.`
                            )
                          }
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-white bg-[#2B7A5B] rounded-full hover:bg-[#23654B] cursor-pointer"
                        >
                          <PackageCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          Mark Completed &amp; Update Stock
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Branch Transfer Status Timeline */}
                  <TransferStatusTimeline status={req.status} />
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
