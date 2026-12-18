import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, PackagePlus, X } from 'lucide-react';
import type { Branch } from '../types/branch';
import {
  RESOURCE_CATEGORIES,
  type OfficeResource,
  type ResourceCategory,
  type ResourceUpsertInput,
} from '../types/resource';

interface ResourceInventoryFormModalProps {
  isOpen: boolean;
  editingResource: OfficeResource | null;
  branches: Branch[];
  defaultBranchId: string;
  onClose: () => void;
  onSave: (
    input: ResourceUpsertInput,
    editingResourceId?: string
  ) => { ok: boolean; error?: string };
}

export function ResourceInventoryFormModal({
  isOpen,
  editingResource,
  branches,
  defaultBranchId,
  onClose,
  onSave,
}: ResourceInventoryFormModalProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ResourceCategory>(RESOURCE_CATEGORIES[0]);
  const [branchId, setBranchId] = useState(defaultBranchId);
  const [totalQty, setTotalQty] = useState('10');
  const [allocatedQty, setAllocatedQty] = useState('0');
  const [minThreshold, setMinThreshold] = useState('3');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    if (editingResource) {
      setName(editingResource.name);
      setCategory(editingResource.category);
      setBranchId(editingResource.branchId);
      setTotalQty(String(editingResource.totalQuantity));
      setAllocatedQty(String(editingResource.allocatedQuantity));
      setMinThreshold(String(editingResource.minimumThreshold));
    } else {
      setName('');
      setCategory('Computers and electronics');
      setBranchId(defaultBranchId || branches[0]?.branchId || '');
      setTotalQty('10');
      setAllocatedQty('2');
      setMinThreshold('3');
    }
  }, [isOpen, editingResource, defaultBranchId, branches]);

  if (!isOpen) return null;

  const parsedTotal = Number(totalQty);
  const parsedAllocated = Number(allocatedQty);
  const previewAvailable =
    Number.isFinite(parsedTotal) && Number.isFinite(parsedAllocated)
      ? parsedTotal - parsedAllocated
      : NaN;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMsg(null);

    const result = onSave(
      {
        name,
        category,
        branchId,
        totalQuantity: Number(totalQty),
        allocatedQuantity: Number(allocatedQty),
        minimumThreshold: Number(minThreshold),
      },
      editingResource?.resourceId
    );

    if (!result.ok) {
      setErrorMsg(result.error ?? 'Unable to save resource.');
      return;
    }

    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1E1B1A]/35 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={editingResource ? 'Edit Office Resource' : 'Add Office Resource'}
    >
      <div className="w-full max-w-lg na-glass-panel rounded-3xl overflow-hidden shadow-[0_28px_60px_-24px_rgba(30,27,26,0.3)]">
        <div className="px-5 py-4 border-b border-[#1E1B1A]/8 flex items-center justify-between bg-white/55">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#FBF0F2] border border-[#9F6B74]/22 text-[#9F6B74] flex items-center justify-center">
              <PackagePlus className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#1E1B1A]">
                {editingResource ? `Edit ${editingResource.resourceId}` : 'Add New Office Resource'}
              </h2>
              <p className="text-xs text-[#6E655F]">
                Available stock is automatically calculated as Total − Allocated
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#6E655F] hover:text-[#1E1B1A] rounded-full cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs bg-[#FAF7F2]/60">
          <div>
            <label htmlFor="res-name" className="block font-medium text-[#5C534E]">
              Resource Name
            </label>
            <input
              id="res-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Business Laptops"
              required
              className="na-input mt-1 w-full px-3 py-2 text-sm rounded-xl"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="res-category" className="block font-medium text-[#5C534E]">
                Category
              </label>
              <select
                id="res-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ResourceCategory)}
                className="na-input mt-1 w-full px-3 py-2 text-xs font-medium rounded-xl cursor-pointer"
              >
                {RESOURCE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="res-branch" className="block font-medium text-[#5C534E]">
                Branch
              </label>
              <select
                id="res-branch"
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                disabled={Boolean(editingResource)}
                className="na-input mt-1 w-full px-3 py-2 text-xs font-medium rounded-xl disabled:opacity-60 cursor-pointer"
              >
                {branches.map((branch) => (
                  <option key={branch.branchId} value={branch.branchId}>
                    {branch.branchId} – {branch.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="res-total" className="block font-medium text-[#5C534E]">
                Total Quantity
              </label>
              <input
                id="res-total"
                type="number"
                min={0}
                step={1}
                value={totalQty}
                onChange={(e) => setTotalQty(e.target.value)}
                required
                className="na-input mt-1 w-full px-3 py-2 text-sm font-mono rounded-xl"
              />
            </div>

            <div>
              <label htmlFor="res-allocated" className="block font-medium text-[#5C534E]">
                Allocated Quantity
              </label>
              <input
                id="res-allocated"
                type="number"
                min={0}
                step={1}
                value={allocatedQty}
                onChange={(e) => setAllocatedQty(e.target.value)}
                required
                className="na-input mt-1 w-full px-3 py-2 text-sm font-mono rounded-xl"
              />
            </div>

            <div>
              <label htmlFor="res-threshold" className="block font-medium text-[#5C534E]">
                Min Stock Threshold
              </label>
              <input
                id="res-threshold"
                type="number"
                min={0}
                step={1}
                value={minThreshold}
                onChange={(e) => setMinThreshold(e.target.value)}
                required
                className="na-input mt-1 w-full px-3 py-2 text-sm font-mono rounded-xl"
              />
            </div>
          </div>

          <div
            className={`px-3.5 py-2.5 rounded-2xl border flex items-center justify-between ${
              Number.isNaN(previewAvailable) || previewAvailable < 0
                ? 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#9C2A39]'
                : 'bg-[#FBF0F2] border-[#9F6B74]/22 text-[#1E1B1A]'
            }`}
          >
            <span className="font-medium">Calculated Available Quantity:</span>
            <span className="font-mono text-sm font-bold tabular-nums text-[#1E1B1A]">
              {Number.isNaN(previewAvailable) ? '—' : `${previewAvailable} units`}
            </span>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-2xl bg-[#FDEEEF] border border-[#B83B4B]/25 text-[#9C2A39] flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#5C534E] bg-white border border-[#1E1B1A]/12 rounded-full hover:text-[#1E1B1A] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-medium text-white bg-[#1E1B1A] rounded-full hover:bg-[#352F2D] cursor-pointer"
            >
              {editingResource ? 'Save Changes' : 'Add Resource'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
