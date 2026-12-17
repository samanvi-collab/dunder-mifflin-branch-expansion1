import { CheckCircle2, Copy, MonitorCheck, XCircle } from 'lucide-react';
import { useState } from 'react';
import { BranchCard, formatFirestoreTimestamp } from '../components/BranchCard';
import type { Branch } from '../types/branch';

interface BranchSelectionPageProps {
  branches: Branch[];
  isLoading: boolean;
  selectedBranch: Branch | null;
  selectedBranchId: string | null;
  onSelectBranch: (branchId: string) => Promise<void>;
  onClearSelection: () => void;
  selectingBranchId: string | null;
}

export function BranchSelectionPage({
  branches,
  isLoading,
  selectedBranch,
  selectedBranchId,
  onSelectBranch,
  onClearSelection,
  selectingBranchId,
}: BranchSelectionPageProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);

  const handleCopyTabUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Select Branch Identity for This Tab
        </h1>
        <p className="mt-1 text-sm text-slate-600 max-w-2xl">
          Choose which registered office branch this browser tab represents. Selections are scoped
          per tab so multiple branches can run simultaneously across separate tabs or devices.
        </p>
      </div>

      {/* Selected Branch Identity Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        {selectedBranch ? (
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div>
              <div className="flex items-center gap-2 text-xs text-blue-700 font-medium">
                <MonitorCheck className="w-4 h-4" aria-hidden="true" />
                <span>Active Identity Bound to Current Browser Tab</span>
              </div>
              <div className="mt-2 flex flex-wrap items-baseline gap-3">
                <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                  {selectedBranch.branchId}
                </span>
                <span className="text-xl font-semibold text-slate-900">{selectedBranch.name}</span>
                <span className="text-sm text-slate-500">· {selectedBranch.city}</span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Status: {selectedBranch.status}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  Last seen: {formatFirestoreTimestamp(selectedBranch.lastSeen)}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleCopyTabUrl}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                {copiedUrl ? 'Tab URL Copied' : 'Copy Branch Tab URL'}
              </button>
              <button
                type="button"
                onClick={onClearSelection}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                Clear Tab Identity
              </button>
            </div>
          </div>
        ) : (
          <div>
            <p className="text-sm font-medium text-slate-900">
              No branch is currently assigned to this tab.
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Pick any registered branch below to bind this browser tab and update its{' '}
              <span className="font-mono">lastSeen</span> timestamp in Firestore.
            </p>
          </div>
        )}
      </section>

      {/* Multi-Tab Guidance + Selection Grid */}
      <section>
        <div className="mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <h2 className="text-lg font-semibold text-slate-900">Available Branches</h2>
          <p className="text-xs text-slate-500">
            Open another browser tab to select a different branch simultaneously.
          </p>
        </div>

        {isLoading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
            Fetching registered branches from Firestore...
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {branches.map((branch) => (
              <BranchCard
                key={branch.branchId}
                branch={branch}
                isSelectedForTab={selectedBranchId === branch.branchId}
                onSelectBranch={onSelectBranch}
                isSelecting={selectingBranchId === branch.branchId}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
