import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Boxes,
  Building2,
  Database,
  Layers,
  PackageCheck,
  Pencil,
  Plus,
  Search,
} from 'lucide-react';
import { LowStockAlertsPanel } from '../components/LowStockAlertsPanel';
import { ResourceHistoryPanel } from '../components/ResourceHistoryPanel';
import { ResourceInventoryFormModal } from '../components/ResourceInventoryFormModal';
import { ResourceRequestsPanel } from '../components/ResourceRequestsPanel';
import type { UseResourceManagementResult } from '../hooks/useResourceManagement';
import type { Branch } from '../types/branch';
import {
  RESOURCE_CATEGORIES,
  type OfficeResource,
  type ResourceCategory,
  type ResourceUpsertInput,
} from '../types/resource';

interface ResourceManagementPageProps {
  branches: Branch[];
  selectedBranch: Branch | null;
  selectedBranchId: string | null;
  onSelectBranch: (branchId: string) => Promise<void>;
  resourceState: UseResourceManagementResult;
}

type SortField = 'name' | 'availableQuantity' | 'allocatedQuantity' | 'totalQuantity' | 'lastUpdated';

function formatTimestamp(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ts));
}

export function ResourceManagementPage({
  branches,
  selectedBranch,
  selectedBranchId,
  onSelectBranch,
  resourceState,
}: ResourceManagementPageProps) {
  const [branchFilter, setBranchFilter] = useState<string>(selectedBranchId ?? 'ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ResourceCategory>('ALL');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [sortField, setSortField] = useState<SortField>('lastUpdated');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingResource, setEditingResource] = useState<OfficeResource | null>(null);

  useEffect(() => {
    if (selectedBranchId) {
      setBranchFilter(selectedBranchId);
    }
  }, [selectedBranchId]);

  const scopedResources = useMemo(() => {
    if (branchFilter === 'ALL') return resourceState.resources;
    return resourceState.resources.filter((r) => r.branchId === branchFilter);
  }, [resourceState.resources, branchFilter]);

  const metrics = useMemo(() => {
    let availableUnits = 0;
    let allocatedUnits = 0;
    let lowStockCount = 0;
    for (const r of scopedResources) {
      availableUnits += r.availableQuantity;
      allocatedUnits += r.allocatedQuantity;
      if (r.availableQuantity <= r.minimumThreshold) {
        lowStockCount += 1;
      }
    }
    return {
      totalTypes: scopedResources.length,
      availableUnits,
      allocatedUnits,
      lowStockCount,
    };
  }, [scopedResources]);

  const resourcesByBranch = useMemo(() => {
    return branches.map((b) => {
      const items = resourceState.resources.filter((r) => r.branchId === b.branchId);
      const available = items.reduce((sum, r) => sum + r.availableQuantity, 0);
      const allocated = items.reduce((sum, r) => sum + r.allocatedQuantity, 0);
      const total = items.reduce((sum, r) => sum + r.totalQuantity, 0);
      const low = items.filter((r) => r.availableQuantity <= r.minimumThreshold).length;
      return {
        branchId: b.branchId,
        name: b.name,
        typesCount: items.length,
        available,
        allocated,
        total,
        low,
      };
    });
  }, [branches, resourceState.resources]);

  const categoryDistribution = useMemo(() => {
    const totalUnits = scopedResources.reduce((sum, r) => sum + r.totalQuantity, 0);
    return RESOURCE_CATEGORIES.map((category) => {
      const items = scopedResources.filter((r) => r.category === category);
      const units = items.reduce((sum, r) => sum + r.totalQuantity, 0);
      const pct = totalUnits > 0 ? Math.round((units / totalUnits) * 100) : 0;
      return {
        category,
        count: items.length,
        units,
        pct,
      };
    });
  }, [scopedResources]);

  const filteredAndSortedInventory = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = scopedResources.filter((r) => {
      if (categoryFilter !== 'ALL' && r.category !== categoryFilter) return false;
      if (lowStockOnly && r.availableQuantity > r.minimumThreshold) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.resourceId.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.branchId.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'name') {
        cmp = a.name.localeCompare(b.name);
      } else {
        cmp = a[sortField] - b[sortField];
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [scopedResources, searchTerm, categoryFilter, lowStockOnly, sortField, sortDir]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'name' ? 'asc' : 'desc');
    }
  };

  const handleBranchScopeChange = (nextScope: string) => {
    setBranchFilter(nextScope);
    if (nextScope !== 'ALL' && nextScope !== selectedBranchId) {
      void onSelectBranch(nextScope);
    }
  };

  const handleSaveModal = (
    input: ResourceUpsertInput,
    editingId?: string
  ): { ok: boolean; error?: string } => {
    if (editingId) {
      return resourceState.updateResource(editingId, input);
    }
    return resourceState.addResource(input);
  };

  const defaultFormBranchId =
    branchFilter !== 'ALL' ? branchFilter : selectedBranchId ?? branches[0]?.branchId ?? '';

  return (
    <div className="space-y-6">
      {/* Page Header + Branch Scope Selector */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[#1E1B1A]">
            Smart Office Resource Management
          </h1>
          <p className="mt-1 text-sm text-[#5C534E]">
            Manage branch inventory, monitor low-stock alerts, and coordinate inter-branch
            resource transfers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="na-glass-subpanel rounded-full px-4 py-2 flex items-center gap-2.5">
            <Building2 className="w-4 h-4 text-[#9F6B74] shrink-0" aria-hidden="true" />
            <label htmlFor="resource-branch-scope" className="text-xs font-medium text-[#5C534E]">
              Inventory Scope:
            </label>
            <select
              id="resource-branch-scope"
              value={branchFilter}
              onChange={(e) => handleBranchScopeChange(e.target.value)}
              className="text-xs font-semibold text-[#1E1B1A] bg-transparent focus:outline-none cursor-pointer"
            >
              <option value="ALL">All Branches ({branches.length})</option>
              {branches.map((branch) => (
                <option key={branch.branchId} value={branch.branchId}>
                  {branch.branchId} – {branch.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingResource(null);
              setModalOpen(true);
            }}
            disabled={branches.length === 0}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-medium text-white bg-[#1E1B1A] rounded-full hover:bg-[#352F2D] disabled:opacity-50 shadow-[0_12px_24px_-12px_rgba(30,27,26,0.45)] cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add Resource
          </button>
        </div>
      </div>

      {/* Clear Temporary Demo State Notice */}
      <div className="na-glass-panel rounded-3xl px-5 py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-[#B4691E]/20">
        <div className="flex items-center gap-3 text-xs text-[#5C534E]">
          <Database className="w-4 h-4 text-[#B4691E] shrink-0" aria-hidden="true" />
          <span>
            <strong className="text-[#9B5816]">Temporary In-Memory Demo State:</strong> Resource
            inventory, low-stock alerts, inter-branch requests, and transaction logs are stored in
            browser memory for this session and are{' '}
            <span className="underline decoration-[#B4691E]/50 text-[#9B5816]">
              not permanently saved
            </span>
            .
          </span>
        </div>
        <div className="text-xs font-mono text-[#6E655F] shrink-0 tabular-nums">
          Active Tab Branch:{' '}
          <strong className="text-[#1E1B1A]">
            {selectedBranch ? `${selectedBranch.branchId} (${selectedBranch.name})` : 'Unassigned'}
          </strong>
        </div>
      </div>

      {/* 4 Editorial Pastel Summary KPI Cards */}
      <section aria-label="Resource KPIs" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="na-glass-panel na-card-hover rounded-3xl p-4 flex items-center gap-4">
          <div className="w-11 h-11 rounded-2xl bg-[#F4F0FA] border border-[#8A6A9E]/20 text-[#8A6A9E] flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-2xl font-bold text-[#1E1B1A] font-mono tabular-nums">
              {metrics.totalTypes}
            </p>
            <p className="text-xs font-medium text-[#6E655F]">Total Resource Types</p>
          </div>
        </div>

        <div className="na-glass-panel na-card-hover rounded-3xl p-4 flex items-center gap-4">
          <div className="w-11 h-11 rounded-2xl bg-[#EFF7F2] border border-[#2B7A5B]/20 text-[#2B7A5B] flex items-center justify-center shrink-0">
            <PackageCheck className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-2xl font-bold text-[#1E1B1A] font-mono tabular-nums">
              {metrics.availableUnits}
            </p>
            <p className="text-xs font-medium text-[#6E655F]">Total Available Units</p>
          </div>
        </div>

        <div className="na-glass-panel na-card-hover rounded-3xl p-4 flex items-center gap-4">
          <div className="w-11 h-11 rounded-2xl bg-[#FBF0F2] border border-[#9F6B74]/20 text-[#9F6B74] flex items-center justify-center shrink-0">
            <Boxes className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-2xl font-bold text-[#1E1B1A] font-mono tabular-nums">
              {metrics.allocatedUnits}
            </p>
            <p className="text-xs font-medium text-[#6E655F]">Allocated Resources</p>
          </div>
        </div>

        <div className="na-glass-panel na-card-hover rounded-3xl p-4 flex items-center gap-4">
          <div className="w-11 h-11 rounded-2xl bg-[#FAF2E6] border border-[#B4691E]/20 text-[#B4691E] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-2xl font-bold text-[#1E1B1A] font-mono tabular-nums">
              {metrics.lowStockCount}
            </p>
            <p className="text-xs font-medium text-[#6E655F]">Low-Stock Resources</p>
          </div>
        </div>
      </section>

      {/* Resources by Branch + Category Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section className="lg:col-span-6 na-glass-panel rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#1E1B1A]">Resources by Branch</h2>
              <p className="text-xs text-[#6E655F]">
                Cross-branch stock snapshot (click a branch to filter inventory)
              </p>
            </div>
            {branchFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setBranchFilter('ALL')}
                className="text-xs font-semibold text-[#9F6B74] hover:text-[#7D4E57] cursor-pointer"
              >
                Show All
              </button>
            )}
          </div>

          <div className="divide-y divide-[#1E1B1A]/8 max-h-[260px] overflow-y-auto pr-1">
            {resourcesByBranch.map((row) => {
              const isSelected = branchFilter === row.branchId;
              const availRatio = row.total > 0 ? Math.round((row.available / row.total) * 100) : 0;
              return (
                <button
                  key={row.branchId}
                  type="button"
                  onClick={() => handleBranchScopeChange(row.branchId)}
                  className={`w-full py-2.5 px-3 rounded-2xl flex items-center justify-between gap-3 text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-gradient-to-r from-[#FBF0F2] to-[#F4F0FA] border border-[#9F6B74]/24'
                      : 'hover:bg-white/70 border border-transparent'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs font-bold text-[#1E1B1A] font-mono tabular-nums truncate">
                      {row.branchId}{' '}
                      <span className="font-sans font-medium text-[#5C534E]">· {row.name}</span>
                    </p>
                    <div className="flex items-center gap-2.5">
                      <span className="text-[11px] text-[#6E655F] font-mono tabular-nums">
                        {row.typesCount} types · {row.allocated} alloc · {availRatio}% free
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 font-mono text-xs tabular-nums">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#EFF7F2] border border-[#2B7A5B]/25 text-[#2B7A5B] font-semibold">
                      {row.available} avail
                    </span>
                    {row.low > 0 && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FDEEEF] border border-[#B83B4B]/25 text-[#B83B4B] font-semibold">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#B83B4B] na-live-dot" />
                        {row.low} low
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-6 na-glass-panel rounded-3xl p-5 space-y-3.5">
          <div>
            <h2 className="text-base font-semibold text-[#1E1B1A]">
              Resource Category Distribution
            </h2>
            <p className="text-xs text-[#6E655F]">
              Capacity distribution in current scope (
              {branchFilter === 'ALL' ? 'All Branches' : branchFilter})
            </p>
          </div>

          <div className="space-y-3">
            {categoryDistribution.map((item, idx) => {
              const barGradients = [
                'from-[#C89197] via-[#9F6B74] to-[#8A6A9E]',
                'from-[#89AEC4] via-[#4F7E99] to-[#8A6A9E]',
                'from-[#B8A5CA] via-[#8A6A9E] to-[#9F6B74]',
                'from-[#6FA991] via-[#2B7A5B] to-[#4F7E99]',
                'from-[#D6A66E] via-[#B4691E] to-[#C89197]',
              ];
              const grad = barGradients[idx % barGradients.length];
              return (
                <div key={item.category} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-[#1E1B1A] truncate">{item.category}</span>
                    <span className="font-mono text-[#6E655F] tabular-nums shrink-0">
                      {item.units} units ({item.count} types · {item.pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 na-bar-track rounded-full overflow-hidden p-[1px]">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${grad} transition-all duration-300`}
                      style={{ width: `${Math.max(item.pct, item.units > 0 ? 4 : 0)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Resource Inventory Table with Search, Filter, Sort, and Stock Level Bars */}
      <section className="na-glass-panel rounded-3xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1E1B1A]/8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#1E1B1A]">
              Office Resource Inventory ({filteredAndSortedInventory.length})
            </h2>
            <p className="text-xs text-[#6E655F]">
              Available Quantity = Total Quantity &minus; Allocated Quantity · Real-time stock
              health bars
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-52">
              <Search
                className="w-3.5 h-3.5 text-[#8C827B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search name, ID, branch..."
                aria-label="Search inventory"
                className="na-input w-full pl-8 pr-3 py-1.5 text-xs rounded-xl"
              />
            </div>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | ResourceCategory)}
              className="na-input px-2.5 py-1.5 text-xs font-medium rounded-xl cursor-pointer"
            >
              <option value="ALL">All Categories</option>
              {RESOURCE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setLowStockOnly((prev) => !prev)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-full border cursor-pointer transition-colors ${
                lowStockOnly
                  ? 'bg-[#FDEEEF] border-[#B83B4B]/30 text-[#9C2A39]'
                  : 'bg-white/80 border-[#1E1B1A]/12 text-[#5C534E] hover:text-[#1E1B1A]'
              }`}
            >
              {lowStockOnly ? 'Low-Stock Only ✓' : 'Low-Stock Only'}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF6F0]/85 border-b border-[#1E1B1A]/8 text-xs font-medium text-[#6E655F]">
                <th className="py-3 px-4">Resource ID</th>
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('name')}
                    className="inline-flex items-center gap-1 hover:text-[#1E1B1A] cursor-pointer"
                  >
                    Resource Name
                    <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Branch ID</th>
                <th className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('totalQuantity')}
                    className="inline-flex items-center gap-1 hover:text-[#1E1B1A] cursor-pointer"
                  >
                    Total
                    <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('allocatedQuantity')}
                    className="inline-flex items-center gap-1 hover:text-[#1E1B1A] cursor-pointer"
                  >
                    Allocated
                    <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('availableQuantity')}
                    className="inline-flex items-center gap-1 hover:text-[#1E1B1A] cursor-pointer"
                  >
                    Available &amp; Level
                    <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right">Min Threshold</th>
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('lastUpdated')}
                    className="inline-flex items-center gap-1 hover:text-[#1E1B1A] cursor-pointer"
                  >
                    Last Updated
                    <ArrowUpDown className="w-3 h-3" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E1B1A]/8 text-xs">
              {filteredAndSortedInventory.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-[#6E655F]">
                    No inventory items match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredAndSortedInventory.map((item) => {
                  const isLow = item.availableQuantity <= item.minimumThreshold;
                  const levelPct =
                    item.totalQuantity > 0
                      ? Math.min(100, Math.round((item.availableQuantity / item.totalQuantity) * 100))
                      : 0;
                  return (
                    <tr
                      key={item.resourceId}
                      className={`hover:bg-white/65 transition-colors ${
                        isLow ? 'bg-[#FDEEEF]/55' : ''
                      }`}
                    >
                      <td className="py-2.5 px-4 font-mono font-medium text-[#9F6B74] whitespace-nowrap">
                        {item.resourceId}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-[#1E1B1A]">{item.name}</td>
                      <td className="py-2.5 px-4 text-[#5C534E]">{item.category}</td>
                      <td className="py-2.5 px-4 font-mono font-semibold text-[#8A6A9E] whitespace-nowrap">
                        {item.branchId}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#1E1B1A]">
                        {item.totalQuantity}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#6E655F]">
                        {item.allocatedQuantity}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                        <div className="inline-flex flex-col items-end gap-1 min-w-[82px]">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border ${
                              isLow
                                ? 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#B83B4B]'
                                : 'bg-[#EFF7F2] border-[#2B7A5B]/25 text-[#2B7A5B]'
                            }`}
                          >
                            {isLow && <span className="w-1.5 h-1.5 rounded-full bg-[#B83B4B] na-live-dot" />}
                            {item.availableQuantity}
                          </span>
                          <div className="w-20 h-1.5 na-bar-track rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                isLow
                                  ? 'bg-gradient-to-r from-[#B83B4B] to-[#D6A66E]'
                                  : 'bg-gradient-to-r from-[#589C81] to-[#2B7A5B]'
                              }`}
                              style={{ width: `${Math.max(levelPct, item.availableQuantity > 0 ? 8 : 0)}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#6E655F]">
                        {item.minimumThreshold}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[#6E655F] tabular-nums whitespace-nowrap">
                        {formatTimestamp(item.lastUpdated)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingResource(item);
                            setModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium text-[#1E1B1A] bg-white/85 border border-[#1E1B1A]/12 rounded-full hover:border-[#9F6B74]/40 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3 text-[#9F6B74]" aria-hidden="true" />
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Low-Stock Alerts */}
      <LowStockAlertsPanel
        alerts={resourceState.lowStockAlerts}
        selectedBranchFilter={branchFilter}
        onAcknowledgeAlert={resourceState.acknowledgeLowStockAlert}
        onAcknowledgeAll={resourceState.acknowledgeAllLowStockAlerts}
      />

      {/* Inter-Branch Resource Transfer Requests */}
      <ResourceRequestsPanel
        branches={branches}
        selectedBranchId={selectedBranchId}
        branchFilter={branchFilter}
        resources={resourceState.resources}
        requests={resourceState.requests}
        onCreateRequest={resourceState.createTransferRequest}
        onApproveRequest={resourceState.approveTransferRequest}
        onRejectRequest={resourceState.rejectTransferRequest}
        onCompleteRequest={resourceState.completeTransferRequest}
      />

      {/* Resource Transaction History */}
      <ResourceHistoryPanel
        transactions={resourceState.transactions}
        selectedBranchFilter={branchFilter}
      />

      {/* Add / Edit Resource Modal */}
      <ResourceInventoryFormModal
        isOpen={modalOpen}
        editingResource={editingResource}
        branches={branches}
        defaultBranchId={defaultFormBranchId}
        onClose={() => {
          setModalOpen(false);
          setEditingResource(null);
        }}
        onSave={handleSaveModal}
      />
    </div>
  );
}
