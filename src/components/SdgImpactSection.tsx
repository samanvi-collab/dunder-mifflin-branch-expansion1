import { ArrowUpRight, Building2, CheckCircle2, Info, Leaf, Network } from 'lucide-react';
import type { Branch } from '../types/branch';
import type { BranchMessage } from '../types/message';

interface SdgImpactSidebarCardProps {
  totalBranches: number;
  onlineBranches: number;
  totalMessages: number;
  onOpenAnalytics: () => void;
}

const SDG_ITEMS = [
  {
    number: '9',
    title: 'Industry, Innovation and Infrastructure',
    bgClass: 'bg-[#F5E7DB] text-[#9B5522] border border-[#E6C7AD]',
  },
  {
    number: '11',
    title: 'Sustainable Cities and Communities',
    bgClass: 'bg-[#F7ECD7] text-[#8E5B13] border border-[#E6CE9E]',
  },
  {
    number: '13',
    title: 'Climate Action',
    bgClass: 'bg-[#E3F1EA] text-[#2B7A5B] border border-[#BADCC9]',
  },
] as const;

export function SdgImpactSidebarCard({
  totalBranches,
  onlineBranches,
  totalMessages,
  onOpenAnalytics,
}: SdgImpactSidebarCardProps) {
  return (
    <button
      type="button"
      onClick={onOpenAnalytics}
      className="w-full text-left rounded-2xl bg-white/80 hover:bg-white border border-[#1E1B1A]/[0.08] p-3.5 transition-all group cursor-pointer shadow-[0_10px_24px_-18px_rgba(72,48,42,0.18)]"
      title="View real measurements and estimated SDG impact in Analytics"
    >
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#1E1B1A]/[0.07]">
        <span className="text-xs font-semibold text-[#1E1B1A] tracking-tight">Our Impact (SDGs)</span>
        <ArrowUpRight
          className="w-3.5 h-3.5 text-[#9F6B74] group-hover:text-[#1E1B1A] transition-colors shrink-0"
          aria-hidden="true"
        />
      </div>

      <div className="mt-2.5 space-y-2">
        {SDG_ITEMS.map((sdg) => (
          <div key={sdg.number} className="flex items-center gap-2.5">
            <div
              className={`w-7 h-7 rounded-xl ${sdg.bgClass} font-mono text-[11px] font-bold flex items-center justify-center shrink-0`}
              aria-hidden="true"
            >
              {sdg.number}
            </div>
            <span className="text-[11px] font-medium text-[#4A423E] leading-snug">
              {sdg.title}
            </span>
          </div>
        ))}
      </div>

      <div className="mt-3 pt-2.5 border-t border-[#1E1B1A]/[0.07] flex items-center justify-between text-[10px] text-[#7D6C69] font-mono tabular-nums">
        <span>
          {onlineBranches}/{totalBranches} online
        </span>
        <span>{totalMessages} digital msgs</span>
      </div>
    </button>
  );
}

interface SdgImpactMetricsPanelProps {
  branches: Branch[];
  onlineBranches: number;
  selectedBranch: Branch | null;
  mergedMessages: BranchMessage[];
}

export function SdgImpactMetricsPanel({
  branches,
  onlineBranches,
  selectedBranch,
  mergedMessages,
}: SdgImpactMetricsPanelProps) {
  const digitalMessagesCount = mergedMessages.length;
  const confirmedDeliveredOrRead = mergedMessages.filter(
    (msg) => msg.deliveryStatus === 'delivered' || msg.deliveryStatus === 'read'
  ).length;

  // Transparently labeled estimation constants (not directly measured from hardware/utilities).
  const ESTIMATED_SHEETS_PER_MESSAGE = 2;
  const ESTIMATED_CO2E_GRAMS_PER_DISPATCH = 10;
  const estimatedPaperSheetsSaved = digitalMessagesCount * ESTIMATED_SHEETS_PER_MESSAGE;
  const estimatedCo2eGramsSaved = digitalMessagesCount * ESTIMATED_CO2E_GRAMS_PER_DISPATCH;

  return (
    <section className="na-glass-panel rounded-3xl p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#1E1B1A]">
            Sustainable Development Goals (SDG) Impact
          </h2>
          <p className="text-xs text-[#6E6560]">
            Clearly separating live Firestore measurements from assumption-based environmental
            estimates.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0 text-[11px] font-medium">
          <span className="inline-flex items-center gap-1.5 text-[#2B7A5B]">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            Measured
          </span>
          <span className="text-[#C8BCB6]" aria-hidden="true">
            ·
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#9B5E16]">
            <Info className="w-3.5 h-3.5" aria-hidden="true" />
            Modeled Estimate
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Column A: Real Firestore Measurements */}
        <div className="rounded-2xl border border-[#C3DFCE] bg-[#F2F9F4]/80 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#23644B]">
              1. Measured from Firestore (Actual)
            </span>
            <span className="text-[11px] font-mono text-[#2B7A5B]">Live records</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="bg-white/85 border border-[#1E1B1A]/[0.07] rounded-2xl p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-[#5A524D]">
                <Network className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
                <span>SDG 9 · Connected Hubs</span>
              </div>
              <p className="mt-1.5 text-xl font-bold text-[#1E1B1A] font-mono tabular-nums">
                {branches.length}
              </p>
              <p className="text-[11px] text-[#6E6560]">
                {onlineBranches} currently online in network
              </p>
            </div>

            <div className="bg-white/85 border border-[#1E1B1A]/[0.07] rounded-2xl p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-[#5A524D]">
                <Building2 className="w-3.5 h-3.5 text-[#8A6A9E]" aria-hidden="true" />
                <span>SDG 11 · Digital Dispatches</span>
              </div>
              <p className="mt-1.5 text-xl font-bold text-[#1E1B1A] font-mono tabular-nums">
                {selectedBranch ? digitalMessagesCount : 0}
              </p>
              <p className="text-[11px] text-[#6E6560]">
                {selectedBranch
                  ? `${confirmedDeliveredOrRead} delivered/read for ${selectedBranch.branchId}`
                  : 'Select a branch to view thread count'}
              </p>
            </div>
          </div>
        </div>

        {/* Column B: Modeled Sustainability Estimates */}
        <div className="rounded-2xl border border-[#EAD6B5] bg-[#FDF8F0]/85 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#8A5012]">
              2. Estimated Equivalents (Modeled)
            </span>
            <span className="text-[11px] font-mono text-[#9B5E16]">Not directly measured</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="bg-white/85 border border-[#1E1B1A]/[0.07] rounded-2xl p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-[#5A524D]">
                <Leaf className="w-3.5 h-3.5 text-[#2B7A5B]" aria-hidden="true" />
                <span>SDG 13 · Est. Paper Saved</span>
              </div>
              <p className="mt-1.5 text-xl font-bold text-[#1E1B1A] font-mono tabular-nums">
                ~{estimatedPaperSheetsSaved} sheets
              </p>
              <p className="text-[11px] text-[#6E6560]">
                Assumes {ESTIMATED_SHEETS_PER_MESSAGE} A4 sheets per memo
              </p>
            </div>

            <div className="bg-white/85 border border-[#1E1B1A]/[0.07] rounded-2xl p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] text-[#5A524D]">
                <Leaf className="w-3.5 h-3.5 text-[#2B7A5B]" aria-hidden="true" />
                <span>SDG 13 · Est. CO₂e Avoided</span>
              </div>
              <p className="mt-1.5 text-xl font-bold text-[#1E1B1A] font-mono tabular-nums">
                ~{estimatedCo2eGramsSaved} g
              </p>
              <p className="text-[11px] text-[#6E6560]">
                Assumes {ESTIMATED_CO2E_GRAMS_PER_DISPATCH}g CO₂e/print lifecycle
              </p>
            </div>
          </div>

          <p className="text-[11px] text-[#7A5220] leading-relaxed">
            Methodology note: Environmental equivalents are linear estimates multiplied by the real
            Firestore message count above and do not account for server energy or device power draw.
          </p>
        </div>
      </div>
    </section>
  );
}
