import { useMemo, useState } from 'react';
import { Check, CheckCircle2, Pencil, Search, X } from 'lucide-react';
import { BranchCard, formatFirestoreTimestamp } from '../components/BranchCard';
import { updateBranchName } from '../services/branchService';
import type { Branch } from '../types/branch';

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
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [editNameValue, setEditNameValue] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Branch Directory</h1>
          <p className="mt-1 text-sm text-slate-600">
            All office branches stored in Firestore under <span className="font-mono">branches/{'{branchId}'}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full sm:w-64">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter branches..."
              aria-label="Filter branches"
              className="w-full pl-9 pr-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Table View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'cards'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Card View
            </button>
          </div>
        </div>
      </div>

      {editError && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
          {editError}
        </div>
      )}

      {isLoading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
          Loading branches from Firestore...
        </div>
      ) : filteredBranches.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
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
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Branch ID</th>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">City</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Created At</th>
                  <th className="py-3 px-4">Last Seen</th>
                  <th className="py-3 px-4 text-right">Tab Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredBranches.map((branch) => {
                  const isSelected = selectedBranchId === branch.branchId;
                  const canEdit = branch.createdBy === currentUserId;
                  const isEditing = editingBranchId === branch.branchId;

                  return (
                    <tr key={branch.branchId} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {branch.branchId}
                      </td>
                      <td className="py-3 px-4 text-slate-900">
                        {isEditing ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={editNameValue}
                              onChange={(e) => setEditNameValue(e.target.value)}
                              className="px-2.5 py-1 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-blue-700"
                              aria-label="Edit branch name"
                            />
                            <button
                              type="button"
                              onClick={() => saveEdit(branch.branchId)}
                              disabled={isSavingEdit}
                              className="p-1 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                              aria-label="Save branch name"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={cancelEditing}
                              className="p-1 text-slate-500 hover:bg-slate-100 rounded cursor-pointer"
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
                                className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
                                title="Rename branch"
                                aria-label={`Rename ${branch.branchId}`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{branch.city}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          {branch.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatFirestoreTimestamp(branch.createdAt)}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {formatFirestoreTimestamp(branch.lastSeen)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectBranch(branch.branchId)}
                          disabled={selectingBranchId === branch.branchId}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            isSelected
                              ? 'bg-blue-50 text-blue-800 border border-blue-200'
                              : 'bg-slate-900 text-white hover:bg-slate-800'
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
