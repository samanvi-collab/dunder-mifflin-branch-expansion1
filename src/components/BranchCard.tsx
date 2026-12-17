import { CheckCircle2, Clock, MapPin, MonitorCheck } from 'lucide-react';
import type { Timestamp } from 'firebase/firestore';
import type { Branch } from '../types/branch';

interface BranchCardProps {
  branch: Branch;
  isSelectedForTab: boolean;
  onSelectBranch: (branchId: string) => void;
  isSelecting?: boolean;
}

export function formatFirestoreTimestamp(timestamp: Timestamp | null): string {
  if (!timestamp || typeof timestamp.toDate !== 'function') {
    return 'Syncing...';
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(timestamp.toDate());
}

export function BranchCard({
  branch,
  isSelectedForTab,
  onSelectBranch,
  isSelecting = false,
}: BranchCardProps) {
  return (
    <article
      className={`bg-white border rounded-xl p-5 flex flex-col justify-between transition-colors ${
        isSelectedForTab ? 'border-blue-700 ring-1 ring-blue-700/15' : 'border-slate-200'
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {branch.branchId}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Active
              </span>
            </div>
            <h3 className="mt-1.5 text-base font-semibold text-slate-900 truncate">
              {branch.name}
            </h3>
          </div>
          {isSelectedForTab && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 whitespace-nowrap shrink-0">
              <MonitorCheck className="w-4 h-4" aria-hidden="true" />
              Active Tab
            </span>
          )}
        </div>

        <div className="mt-3 flex items-center gap-1.5 text-sm text-slate-600">
          <MapPin className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          <span className="truncate">{branch.city}</span>
        </div>

        <dl className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 gap-2 text-xs">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-500">Registered</dt>
            <dd className="font-mono text-slate-700 tabular-nums">
              {formatFirestoreTimestamp(branch.createdAt)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-500 inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              Last seen
            </dt>
            <dd className="font-mono text-slate-700 tabular-nums">
              {formatFirestoreTimestamp(branch.lastSeen)}
            </dd>
          </div>
        </dl>
      </div>

      <div className="mt-5">
        <button
          type="button"
          onClick={() => onSelectBranch(branch.branchId)}
          disabled={isSelecting}
          className={`w-full px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            isSelectedForTab
              ? 'bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100'
              : 'bg-slate-900 text-white hover:bg-slate-800'
          } disabled:opacity-60`}
        >
          {isSelectedForTab
            ? 'Representing in This Tab'
            : isSelecting
              ? 'Selecting...'
              : 'Select for This Tab'}
        </button>
      </div>
    </article>
  );
}
