import { Cpu, Layers, Radio, RefreshCw, TrendingDown } from 'lucide-react';
import type { BranchPaperInventory, TelemetryOrigin } from '../../types/paperSupply';

interface BranchPaperStockCardProps {
  inventory: BranchPaperInventory;
  isSelectedBranch: boolean;
  onSelectBranch: (branchId: string) => void;
  onSimulateLowStock: (branchId: string) => void;
  onSimulateRestock: (branchId: string) => void;
}

const ORIGIN_LABELS: Record<TelemetryOrigin, string> = {
  esp32_mqtt: 'ESP32 MQTT',
  node_red: 'Node-RED',
  thingsboard: 'ThingsBoard',
  simulation: 'Simulated Demo',
};

function formatTime(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(ts));
}

export function BranchPaperStockCard({
  inventory,
  isSelectedBranch,
  onSelectBranch,
  onSimulateLowStock,
  onSimulateRestock,
}: BranchPaperStockCardProps) {
  const pct = Math.max(
    0,
    Math.min(100, Math.round((inventory.currentSheets / inventory.maxCapacitySheets) * 100))
  );
  const reams = (inventory.currentSheets / 500).toFixed(1);

  const statusBadgeStyle =
    inventory.stockStatus === 'LOW'
      ? 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#B83B4B]'
      : inventory.stockStatus === 'MEDIUM'
        ? 'bg-[#FAF2E6] border-[#B4691E]/25 text-[#9B5816]'
        : 'bg-[#E9F5EE] border-[#2B7A5B]/25 text-[#2B7A5B]';

  const barFillStyle =
    inventory.stockStatus === 'LOW'
      ? 'bg-gradient-to-r from-[#D66A78] to-[#B83B4B]'
      : inventory.stockStatus === 'MEDIUM'
        ? 'bg-gradient-to-r from-[#DF9F54] to-[#B4691E]'
        : 'bg-gradient-to-r from-[#4DA67E] to-[#2B7A5B]';

  const lowPctMarker = Math.min(
    95,
    Math.max(5, Math.round((inventory.lowThresholdSheets / inventory.maxCapacitySheets) * 100))
  );

  return (
    <article
      className={`na-card-hover rounded-3xl p-5 border flex flex-col justify-between gap-4 ${
        isSelectedBranch
          ? 'bg-gradient-to-br from-[#FFFDFC] via-[#FBF1F3] to-[#F4F0FA] border-[#9F6B74]/35'
          : 'na-glass-panel'
      }`}
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <button
            type="button"
            onClick={() => onSelectBranch(inventory.branchId)}
            className="text-left min-w-0 cursor-pointer group"
          >
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold text-[#9F6B74] tabular-nums">
                {inventory.branchId}
              </span>
              {isSelectedBranch && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/85 border border-[#9F6B74]/25 text-[#7B4F57]">
                  Active Branch
                </span>
              )}
            </div>
            <h3 className="mt-1 text-base font-semibold text-[#1E1B1A] truncate group-hover:text-[#9F6B74] transition-colors">
              {inventory.branchName}
            </h3>
            <p className="text-xs text-[#6E655F] truncate">
              {inventory.city} · {inventory.trayId}
            </p>
          </button>

          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide border shrink-0 ${statusBadgeStyle}`}
          >
            {inventory.stockStatus}
          </span>
        </div>

        <div className="flex items-baseline justify-between gap-2">
          <div>
            <p className="text-3xl font-bold text-[#1E1B1A] font-mono tabular-nums">
              {inventory.currentSheets.toLocaleString()}
            </p>
            <p className="text-xs text-[#6E655F] font-mono tabular-nums">
              sheets ({reams} reams) / {inventory.maxCapacitySheets.toLocaleString()} cap
            </p>
          </div>
          <span className="text-lg font-semibold text-[#4A423E] font-mono tabular-nums">
            {pct}%
          </span>
        </div>

        {/* Stock Gauge */}
        <div className="space-y-1.5">
          <div className="relative h-2.5 w-full rounded-full na-bar-track overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${barFillStyle}`}
              style={{ width: `${pct}%` }}
            />
            <div
              title={`Low stock threshold: ${inventory.lowThresholdSheets} sheets`}
              className="absolute inset-y-0 w-0.5 bg-[#1E1B1A]/35"
              style={{ left: `${lowPctMarker}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-[#7D6C69] font-mono tabular-nums">
            <span>Low ≤ {inventory.lowThresholdSheets.toLocaleString()}</span>
            <span>Med ≤ {inventory.mediumThresholdSheets.toLocaleString()}</span>
          </div>
        </div>
      </div>

      {/* Telemetry & Provenance Footer */}
      <div className="pt-3 border-t border-[#1E1B1A]/8 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-medium ${
              inventory.isHardwareVerified
                ? 'bg-[#E9F5EE] border-[#2B7A5B]/25 text-[#2B7A5B]'
                : 'bg-[#FAF2E6] border-[#B4691E]/25 text-[#9B5816]'
            }`}
          >
            {inventory.isHardwareVerified ? (
              <Radio className="w-3 h-3" aria-hidden="true" />
            ) : (
              <Layers className="w-3 h-3" aria-hidden="true" />
            )}
            {ORIGIN_LABELS[inventory.dataOrigin]}
          </span>

          <span className="inline-flex items-center gap-1 font-mono text-[#5C534E] truncate max-w-[165px]">
            <Cpu className="w-3 h-3 text-[#8A6A9E] shrink-0" aria-hidden="true" />
            {inventory.deviceId ?? 'Unassigned'}
          </span>
        </div>

        <div className="flex items-center justify-between text-[11px] text-[#7D6C69] font-mono tabular-nums">
          <span>Updated {formatTime(inventory.lastUpdated)}</span>
          {typeof inventory.sensorDistanceCm === 'number' && (
            <span>Gap {inventory.sensorDistanceCm} cm</span>
          )}
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onSimulateLowStock(inventory.branchId)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/85 border border-[#1E1B1A]/10 text-[11px] font-medium text-[#5C534E] hover:border-[#B83B4B]/35 hover:text-[#B83B4B] transition-colors cursor-pointer"
          >
            <TrendingDown className="w-3 h-3" aria-hidden="true" />
            Sim Low
          </button>
          <button
            type="button"
            onClick={() => onSimulateRestock(inventory.branchId)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/85 border border-[#1E1B1A]/10 text-[11px] font-medium text-[#5C534E] hover:border-[#2B7A5B]/35 hover:text-[#2B7A5B] transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" aria-hidden="true" />
            Sim Restock
          </button>
        </div>
      </div>
    </article>
  );
}
