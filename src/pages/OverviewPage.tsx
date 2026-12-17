import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { ActiveBranchBanner } from '../components/ActiveBranchBanner';
import { BranchCard } from '../components/BranchCard';
import type { Branch, DashboardSection } from '../types/branch';

interface OverviewPageProps {
  branches: Branch[];
  isLoading: boolean;
  selectedBranch: Branch | null;
  selectedBranchId: string | null;
  onSelectBranch: (branchId: string) => Promise<void>;
  onRefreshCheckIn: () => Promise<void>;
  onNavigate: (section: DashboardSection) => void;
  isCheckingIn: boolean;
  selectingBranchId: string | null;
}

export function OverviewPage({
  branches,
  isLoading,
  selectedBranch,
  selectedBranchId,
  onSelectBranch,
  onRefreshCheckIn,
  onNavigate,
  isCheckingIn,
  selectingBranchId,
}: OverviewPageProps) {
  const [searchTerm, setSearchTerm] = useState('');

  const uniqueCityCount = useMemo(() => {
    return new Set(branches.map((b) => b.city.trim().toLowerCase())).size;
  }, [branches]);

  const filteredBranches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return branches;
    return branches.filter(
      (b) =>
        b.branchId.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q)
    );
  }, [branches, searchTerm]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Distributed Branch Infrastructure
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Centralized branch directory and per-tab identity management backed by Firebase
            Firestore.
          </p>
        </div>
      </div>

      <ActiveBranchBanner
        selectedBranch={selectedBranch}
        onRefreshCheckIn={onRefreshCheckIn}
        onNavigateToSelect={() => onNavigate('select')}
        onOpenMessages={() => onNavigate('messages')}
        isCheckingIn={isCheckingIn}
      />

      {/* Real Firestore KPI Strip */}
      <section aria-label="Infrastructure summary" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Registered Branches</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {isLoading ? '—' : branches.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Live documents in branches collection</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Cities Connected</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {isLoading ? '—' : uniqueCityCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Distinct operating locations</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">This Tab Represents</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums truncate">
            {selectedBranch ? selectedBranch.branchId : 'None'}
          </p>
          <p className="mt-1 text-xs text-slate-500 truncate">
            {selectedBranch ? selectedBranch.name : 'Select a branch to bind this tab'}
          </p>
        </div>
      </section>

      {/* Live Branch Directory Grid */}
      <section aria-label="Registered branches">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Registered Office Branches</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Synchronized in real time from Firestore
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search ID, branch, or city..."
              aria-label="Search registered branches"
              className="w-full pl-9 pr-3.5 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((slot) => (
              <div
                key={slot}
                className="bg-white border border-slate-200 rounded-xl p-5 h-56 animate-pulse"
              >
                <div className="h-4 w-24 bg-slate-200 rounded" />
                <div className="mt-3 h-5 w-44 bg-slate-200 rounded" />
                <div className="mt-4 h-4 w-28 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : filteredBranches.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <p className="text-sm font-medium text-slate-900">No matching branches found</p>
            <p className="mt-1 text-xs text-slate-500">
              {searchTerm
                ? 'Try clearing your search filter or register a new branch.'
                : 'Register your first office branch to populate the directory.'}
            </p>
            <button
              type="button"
              onClick={() => (searchTerm ? setSearchTerm('') : onNavigate('register'))}
              className="mt-4 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              {searchTerm ? 'Clear Search' : 'Register New Branch'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredBranches.map((branch) => (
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
