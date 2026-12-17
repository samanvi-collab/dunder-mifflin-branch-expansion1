import { ArrowLeftRight, CheckCircle2, Clock, MessageSquare, RefreshCw } from 'lucide-react';
import type { Branch } from '../types/branch';
import { formatFirestoreTimestamp } from './BranchCard';

interface ActiveBranchBannerProps {
  selectedBranch: Branch | null;
  onRefreshCheckIn: () => Promise<void>;
  onNavigateToSelect: () => void;
  onOpenMessages: () => void;
  isCheckingIn: boolean;
}

export function ActiveBranchBanner({
  selectedBranch,
  onRefreshCheckIn,
  onNavigateToSelect,
  onOpenMessages,
  isCheckingIn,
}: ActiveBranchBannerProps) {
  if (!selectedBranch) {
    return (
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-amber-700">No Branch Identity Assigned to This Tab</p>
          <h2 className="mt-1 text-lg font-semibold text-slate-900">
            Select which office branch this browser tab represents
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Each browser tab maintains an independent branch identity so you can run multiple
            office terminals side by side.
          </p>
        </div>
        <button
          type="button"
          onClick={onNavigateToSelect}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeftRight className="w-4 h-4" aria-hidden="true" />
          Select Branch
        </button>
      </section>
    );
  }

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
            <span className="font-medium text-blue-700">Current Tab Branch Identity</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              Registration Status: {selectedBranch.status}
            </span>
            <span aria-hidden="true">·</span>
            <span>Isolated to this browser tab</span>
          </div>

          <div className="mt-2 flex flex-wrap items-baseline gap-3">
            <span className="font-mono text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {selectedBranch.branchId}
            </span>
            <h2 className="text-xl font-semibold text-slate-900 truncate">
              {selectedBranch.name}
            </h2>
            <span className="text-sm text-slate-500">({selectedBranch.city})</span>
          </div>

          <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
            <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            <span>Last seen in Firestore:</span>
            <span className="font-mono text-slate-700 tabular-nums">
              {formatFirestoreTimestamp(selectedBranch.lastSeen)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenMessages}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
            Open Messaging
          </button>
          <button
            type="button"
            onClick={onRefreshCheckIn}
            disabled={isCheckingIn}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isCheckingIn ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {isCheckingIn ? 'Updating...' : 'Update Check-In'}
          </button>
          <button
            type="button"
            onClick={onNavigateToSelect}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
            Switch Branch
          </button>
        </div>
      </div>
    </section>
  );
}
