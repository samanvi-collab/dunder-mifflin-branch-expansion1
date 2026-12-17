import { useMemo, useState } from 'react';
import { Check, CheckCircle2, Pencil, Search, X } from 'lucide-react';
import { BranchCard, formatFirestoreTimestamp } from '../components/BranchCard';
import { updateBranchName } from '../services/branchService';
import type { Branch } from '../types/branch';
import { getBranchConnectivity } from '../utils/timeFormat';

interface BranchesPageProps {
  branches: Branch[];
  isLoading: boolean;
  selectedBranchId: string | null;
  currentUserId: string;
  onSelectBranch: (branchId: string) => Promise<void>;
  selectingBranchId: string | null;
}

export function BranchesPage({
  branches,
  isLoading,
  selectedBranchId,
  currentUserId,
  onSelectBranch,
  selectingBranchId,
}: BranchesPageProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [connectivityFilter, setConnectivityFilter] = useState<'all' | 'online' | 'offline'>('all');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [editNameValue, setEditNameValue] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const filteredBranches = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const now = Date.now();
    return branches.filter((b) => {
      const conn = getBranchConnectivity(b.lastSeen, b.branchId === selectedBranchId, now);
      if (connectivityFilter === 'online' && conn !== 'Online') return false;
      if (connectivityFilter === 'offline' && conn === 'Online') return false;
      if (!q) return true;
      return (
        b.branchId.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q)
      );
    });
  }, [branches, searchTerm, connectivityFilter, selectedBranchId]);

  const startEditing = (branch: Branch) => {
    setEditingBranchId(branch.branchId);
    setEditNameValue(branch.name);
    setEditError(null);
  };

  const cancelEditing = () => {
    setEditingBranchId(null);
    setEditNameValue('');
    setEditError(null);
  };

  const saveEdit = async (branchId: string) => {
    setIsSavingEdit(true);
    setEditError(null);
    try {
      await updateBranchName(branchId, editNameValue);
      setEditingBranchId(null);
    } catch (error) {
      setEditError(error instanceof Error ? error.message : 'Unable to update branch name.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[#1E1B1A]">
            Branch Directory
          </h1>
          <p className="mt-1 text-sm text-[#5C534E]">
            All office branches stored in Firestore under{' '}
            <span className="font-mono text-[#9F6B74]">branches/{'{branchId}'}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-56">
            <Search
              className="w-4 h-4 text-[#8C827B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter branches..."
              aria-label="Filter branches"
              className="na-input w-full pl-9 pr-3 py-2 text-sm rounded-xl"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#FAF6F0] border border-[#1E1B1A]/8 rounded-xl">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'online', label: 'Online' },
                { id: 'offline', label: 'Offline' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setConnectivityFilter(opt.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  connectivityFilter === opt.id
                    ? 'bg-white text-[#1E1B1A] border border-[#9F6B74]/22 shadow-xs'
                    : 'text-[#6E655F] hover:text-[#1E1B1A]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#FAF6F0] border border-[#1E1B1A]/8 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white text-[#1E1B1A] border border-[#9F6B74]/22 shadow-xs'
                  : 'text-[#6E655F] hover:text-[#1E1B1A]'
              }`}
            >
              Table View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'cards'
                  ? 'bg-white text-[#1E1B1A] border border-[#9F6B74]/22 shadow-xs'
                  : 'text-[#6E655F] hover:text-[#1E1B1A]'
              }`}
            >
              Card View
            </button>
          </div>
        </div>
      </div>

      {editError && (
        <div
          role="alert"
          className="p-3 bg-[#FDEEEF] border border-[#B83B4B]/25 rounded-2xl text-xs text-[#9C2A39]"
        >
          {editError}
        </div>
      )}

      {isLoading ? (
        <div className="na-glass-panel rounded-3xl p-8 text-sm text-[#6E655F]">
          Loading branches from Firestore...
        </div>
      ) : filteredBranches.length === 0 ? (
        <div className="na-glass-panel rounded-3xl p-10 text-center text-sm text-[#6E655F]">
          No branches match the current filter.
        </div>
      ) : viewMode === 'cards' ? (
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
      ) : (
        <div className="na-glass-panel rounded-3xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1E1B1A]/8 bg-[#FAF6F0]/85 text-xs font-medium text-[#6E655F]">
                  <th className="py-3 px-4">Branch ID</th>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">City</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Created At</th>
                  <th className="py-3 px-4">Last Seen</th>
                  <th className="py-3 px-4 text-right">Tab Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E1B1A]/8 text-sm">
                {filteredBranches.map((branch) => {
                  const isSelected = selectedBranchId === branch.branchId;
                  const canEdit = branch.createdBy === currentUserId;
                  const isEditing = editingBranchId === branch.branchId;

                  return (
                    <tr key={branch.branchId} className="hover:bg-white/60 transition-colors">
                      <td className="py-3 px-4 font-mono font-semibold text-[#9F6B74] tabular-nums whitespace-nowrap">
                        {branch.branchId}
                      </td>
                      <td className="py-3 px-4 text-[#1E1B1A]">
                        {isEditing ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={editNameValue}
                              onChange={(e) => setEditNameValue(e.target.value)}
                              className="na-input px-2.5 py-1 text-sm rounded-lg"
                              aria-label="Edit branch name"
                            />
                            <button
                              type="button"
                              onClick={() => saveEdit(branch.branchId)}
                              disabled={isSavingEdit}
                              className="p-1 text-[#2B7A5B] hover:bg-[#EFF7F2] rounded cursor-pointer"
                              aria-label="Save branch name"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={cancelEditing}
                              className="p-1 text-[#6E655F] hover:bg-[#FAF6F0] rounded cursor-pointer"
                              aria-label="Cancel edit"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{branch.name}</span>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => startEditing(branch)}
                                className="p-1 text-[#8C827B] hover:text-[#1E1B1A] rounded cursor-pointer"
                                title="Rename branch"
                                aria-label={`Rename ${branch.branchId}`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[#5C534E]">{branch.city}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2B7A5B]">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {branch.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#6E655F] tabular-nums whitespace-nowrap">
                        {formatFirestoreTimestamp(branch.createdAt)}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#6E655F] tabular-nums whitespace-nowrap">
                        {formatFirestoreTimestamp(branch.lastSeen)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectBranch(branch.branchId)}
                          disabled={selectingBranchId === branch.branchId}
                          className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            isSelected
                              ? 'bg-[#FBF0F2] text-[#9F6B74] border border-[#9F6B74]/25'
                              : 'bg-[#1E1B1A] text-white hover:bg-[#352F2D]'
                          }`}
                        >
                          {isSelected ? 'Selected in Tab' : 'Select Branch'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
