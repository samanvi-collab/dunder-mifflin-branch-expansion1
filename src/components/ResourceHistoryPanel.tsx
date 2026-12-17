import { useMemo, useState } from 'react';
import { ArrowRight, History } from 'lucide-react';
import type { ResourceTransaction, ResourceTransactionType } from '../types/resource';

interface ResourceHistoryPanelProps {
  transactions: ResourceTransaction[];
  selectedBranchFilter: string;
}

function formatTxnTime(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(ts));
}

export function ResourceHistoryPanel({
  transactions,
  selectedBranchFilter,
}: ResourceHistoryPanelProps) {
  const [typeFilter, setTypeFilter] = useState<'All' | ResourceTransactionType>('All');

  const filtered = useMemo(() => {
    return transactions.filter((txn) => {
      if (
        selectedBranchFilter !== 'ALL' &&
        txn.sourceBranchId !== selectedBranchFilter &&
        txn.destinationBranchId !== selectedBranchFilter
      ) {
        return false;
      }
      if (typeFilter !== 'All' && txn.transactionType !== typeFilter) {
        return false;
      }
      return true;
    });
  }, [transactions, selectedBranchFilter, typeFilter]);

  return (
    <section className="na-glass-panel rounded-3xl overflow-hidden">
      <div className="px-5 py-4 border-b border-[#1E1B1A]/8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#FAF2E6] border border-[#9C6D3B]/20 text-[#9C6D3B] flex items-center justify-center shrink-0">
            <History className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[#1E1B1A]">Resource Transaction History</h2>
            <p className="text-xs text-[#6E655F]">
              Audit trail of inter-branch transfers and stock adjustments ({filtered.length} records)
            </p>
          </div>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#FAF6F0] border border-[#1E1B1A]/8 rounded-xl">
          {(['All', 'Inter-Branch Transfer', 'Stock Added', 'Stock Adjusted'] as const).map(
            (type) => (
              <button
                key={type}
                type="button"
                onClick={() => setTypeFilter(type)}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg cursor-pointer transition-colors ${
                  typeFilter === type
                    ? 'bg-white text-[#1E1B1A] border border-[#9F6B74]/22 shadow-xs'
                    : 'text-[#6E655F] hover:text-[#1E1B1A]'
                }`}
              >
                {type}
              </button>
            )
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#FAF6F0]/85 border-b border-[#1E1B1A]/8 text-xs font-medium text-[#6E655F]">
              <th className="py-3 px-4">Transaction ID</th>
              <th className="py-3 px-4">Resource</th>
              <th className="py-3 px-4">Route (Source &rarr; Destination)</th>
              <th className="py-3 px-4 text-right">Quantity</th>
              <th className="py-3 px-4">Transaction Type</th>
              <th className="py-3 px-4">Request Ref</th>
              <th className="py-3 px-4">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E1B1A]/8 text-xs">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-[#6E655F]">
                  No resource transactions match the current filter.
                </td>
              </tr>
            ) : (
              filtered.slice(0, 30).map((txn) => (
                <tr key={txn.transactionId} className="hover:bg-white/65 transition-colors">
                  <td className="py-2.5 px-4 font-mono font-medium text-[#9F6B74] whitespace-nowrap">
                    {txn.transactionId}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-[#1E1B1A]">{txn.resourceName}</td>
                  <td className="py-2.5 px-4 font-mono text-[#5C534E] whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      <span>{txn.sourceBranchId}</span>
                      <ArrowRight className="w-3 h-3 text-[#9F6B74]" aria-hidden="true" />
                      <span>{txn.destinationBranchId}</span>
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-[#1E1B1A] whitespace-nowrap">
                    {txn.quantityTransferred}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <span
                      className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${
                        txn.transactionType === 'Inter-Branch Transfer'
                          ? 'bg-[#F4F0FA] border-[#8A6A9E]/25 text-[#6E5184]'
                          : txn.transactionType === 'Stock Added'
                            ? 'bg-[#EFF7F2] border-[#2B7A5B]/25 text-[#2B7A5B]'
                            : 'bg-[#FAF6F0] border-[#1E1B1A]/12 text-[#5C534E]'
                      }`}
                    >
                      {txn.transactionType}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#6E655F] whitespace-nowrap">
                    {txn.requestRef ?? '—'}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#6E655F] tabular-nums whitespace-nowrap">
                    {formatTxnTime(txn.timestamp)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
