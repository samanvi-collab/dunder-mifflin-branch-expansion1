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
      <section className="na-glass-panel rounded-3xl p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#B4691E]">No Branch Identity Assigned to This Tab</p>
          <h2 className="mt-1 text-lg font-semibold text-[#1E1B1A]">
            Select which office branch this browser tab represents
          </h2>
          <p className="mt-1 text-sm text-[#5C534E]">
            Each browser tab maintains an independent branch identity so you can run multiple
            office terminals side by side.
          </p>
        </div>
        <button
          type="button"
          onClick={onNavigateToSelect}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E1B1A] rounded-full hover:bg-[#352F2D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeftRight className="w-4 h-4" aria-hidden="true" />
          Select Branch
        </button>
      </section>
    );
  }

  return (
    <section className="na-glass-panel rounded-3xl p-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6E655F]">
            <span className="font-medium text-[#9F6B74]">Current Tab Branch Identity</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 text-[#2B7A5B] font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              Registration Status: {selectedBranch.status}
            </span>
            <span aria-hidden="true">·</span>
            <span>Isolated to this browser tab</span>
          </div>

          <div className="mt-2 flex flex-wrap items-baseline gap-3">
            <span className="font-mono text-2xl font-bold tracking-tight text-[#9F6B74] tabular-nums">
              {selectedBranch.branchId}
            </span>
            <h2 className="text-xl font-semibold text-[#1E1B1A] truncate">
              {selectedBranch.name}
            </h2>
            <span className="text-sm text-[#6E655F]">({selectedBranch.city})</span>
          </div>

          <div className="mt-2 flex items-center gap-2 text-xs text-[#6E655F]">
            <Clock className="w-3.5 h-3.5 text-[#8C827B]" aria-hidden="true" />
            <span>Last seen in Firestore:</span>
            <span className="font-mono text-[#1E1B1A] tabular-nums">
              {formatFirestoreTimestamp(selectedBranch.lastSeen)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenMessages}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1E1B1A] rounded-full hover:bg-[#352F2D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
            Open Messaging
          </button>
          <button
            type="button"
            onClick={onRefreshCheckIn}
            disabled={isCheckingIn}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#1E1B1A] bg-white/85 border border-[#1E1B1A]/12 rounded-full hover:border-[#9F6B74]/40 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-[#9F6B74] ${isCheckingIn ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {isCheckingIn ? 'Updating...' : 'Update Check-In'}
          </button>
          <button
            type="button"
            onClick={onNavigateToSelect}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#1E1B1A] bg-white/85 border border-[#1E1B1A]/12 rounded-full hover:border-[#9F6B74]/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#8A6A9E]" aria-hidden="true" />
            Switch Branch
          </button>
        </div>
      </div>
    </section>
  );
}
