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
      className={`na-card-hover na-glass-panel rounded-3xl p-5 flex flex-col justify-between ${
        isSelectedForTab
          ? 'border-[#9F6B74]/40 ring-1 ring-[#9F6B74]/20'
          : ''
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[#6E655F]">
              <span className="font-mono font-semibold text-[#9F6B74] tabular-nums">
                {branch.branchId}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-[#2B7A5B] font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Active
              </span>
            </div>
            <h3 className="mt-1.5 text-base font-semibold text-[#1E1B1A] truncate">
              {branch.name}
            </h3>
          </div>
          {isSelectedForTab && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#8A6A9E] whitespace-nowrap shrink-0">
              <MonitorCheck className="w-4 h-4" aria-hidden="true" />
              Active Tab
            </span>
          )}
        </div>

        <div className="mt-3 flex items-center gap-1.5 text-sm text-[#5C534E]">
          <MapPin className="w-4 h-4 text-[#9F6B74] shrink-0" aria-hidden="true" />
          <span className="truncate">{branch.city}</span>
        </div>

        <dl className="mt-4 pt-4 border-t border-[#1E1B1A]/8 grid grid-cols-1 gap-2 text-xs">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-[#6E655F]">Registered</dt>
            <dd className="font-mono text-[#5C534E] tabular-nums">
              {formatFirestoreTimestamp(branch.createdAt)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-[#6E655F] inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#8C827B]" aria-hidden="true" />
              Last seen
            </dt>
            <dd className="font-mono text-[#5C534E] tabular-nums">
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
          className={`w-full px-4 py-2 text-xs font-medium rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            isSelectedForTab
              ? 'bg-[#FBF0F2] text-[#9F6B74] border border-[#9F6B74]/25 hover:bg-[#F6E2E6]'
              : 'bg-[#1E1B1A] text-white hover:bg-[#352F2D]'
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
