import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  Cpu,
  FileSpreadsheet,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import { BranchPaperStockCard } from '../components/paperSupply/BranchPaperStockCard';
import { IntegrationArchitecturePanel } from '../components/paperSupply/IntegrationArchitecturePanel';
import { PaperStockTrendChart } from '../components/paperSupply/PaperStockTrendChart';
import { PaperSupplyAlertsPanel } from '../components/paperSupply/PaperSupplyAlertsPanel';
import type { UsePaperSupplyResult } from '../hooks/usePaperSupply';
import type { Branch } from '../types/branch';

interface PaperSupplyPageProps {
  branches: Branch[];
  selectedBranch: Branch | null;
  selectedBranchId: string | null;
  onSelectBranch: (branchId: string) => Promise<void>;
  paperSupply: UsePaperSupplyResult;
}

export function PaperSupplyPage({
  branches,
  selectedBranch,
  selectedBranchId,
  onSelectBranch,
  paperSupply,
}: PaperSupplyPageProps) {
  const [branchFilter, setBranchFilter] = useState<string>(selectedBranchId ?? 'ALL');
  const [manualBranchId, setManualBranchId] = useState<string>(
    selectedBranchId ?? branches[0]?.branchId ?? ''
  );
  const [manualSheets, setManualSheets] = useState<string>('1450');
  const [manualFeedback, setManualFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const [lowInput, setLowInput] = useState<string>(String(paperSupply.thresholds.lowStockSheets));
  const [medInput, setMedInput] = useState<string>(
    String(paperSupply.thresholds.mediumStockSheets)
  );
  const [capInput, setCapInput] = useState<string>(
    String(paperSupply.thresholds.maxCapacitySheets)
  );
  const [thresholdFeedback, setThresholdFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  useEffect(() => {
    if (selectedBranchId) {
      setManualBranchId(selectedBranchId);
    } else if (!manualBranchId && branches[0]?.branchId) {
      setManualBranchId(branches[0].branchId);
    }
  }, [selectedBranchId, branches, manualBranchId]);

  useEffect(() => {
    setLowInput(String(paperSupply.thresholds.lowStockSheets));
    setMedInput(String(paperSupply.thresholds.mediumStockSheets));
    setCapInput(String(paperSupply.thresholds.maxCapacitySheets));
  }, [paperSupply.thresholds]);

  const activeScopeBranchId =
    branchFilter !== 'ALL' ? branchFilter : (selectedBranchId ?? branches[0]?.branchId ?? '');

  const scopedInventories = useMemo(() => {
    if (branchFilter === 'ALL') return paperSupply.inventories;
    return paperSupply.inventories.filter((inv) => inv.branchId === branchFilter);
  }, [paperSupply.inventories, branchFilter]);

  const chartReadings = useMemo(() => {
    if (!activeScopeBranchId) return [];
    return paperSupply.readings.filter((r) => r.branchId === activeScopeBranchId);
  }, [paperSupply.readings, activeScopeBranchId]);

  const scopedAlerts = useMemo(() => {
    if (branchFilter === 'ALL') return paperSupply.alerts;
    return paperSupply.alerts.filter((a) => a.branchId === branchFilter);
  }, [paperSupply.alerts, branchFilter]);

  const lowCount = paperSupply.inventories.filter((i) => i.stockStatus === 'LOW').length;
  const hardwareNodesCount = paperSupply.devices.filter((d) => d.isHardwareVerified).length;
  const totalNetworkSheets = paperSupply.inventories.reduce((sum, i) => sum + i.currentSheets, 0);

  const handleManualDemoSubmit = (e: FormEvent) => {
    e.preventDefault();
    const target = manualBranchId || activeScopeBranchId;
    const result = paperSupply.recordSimulatedReading(target, Number(manualSheets));
    if (!result.ok) {
      setManualFeedback({ ok: false, text: result.error ?? 'Unable to record reading.' });
      return;
    }
    setManualFeedback({
      ok: true,
      text: `Recorded ${Number(manualSheets).toLocaleString()} simulated sheets for ${target} (tagged Simulated Demo).`,
    });
  };

  const handleThresholdSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = paperSupply.updateThresholds({
      lowStockSheets: Number(lowInput),
      mediumStockSheets: Number(medInput),
      maxCapacitySheets: Number(capInput),
    });
    setThresholdFeedback(
      res.ok
        ? { ok: true, text: 'Paper stock thresholds updated across all branches.' }
        : { ok: false, text: res.error ?? 'Invalid thresholds.' }
    );
  };

  const activeBranchObj = branches.find((b) => b.branchId === activeScopeBranchId);
  const chartBranchLabel = activeBranchObj
    ? `${activeBranchObj.branchId} (${activeBranchObj.city})`
    : activeScopeBranchId || 'Network';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[#1E1B1A]">
            Paper Supply Chain &amp; IoT Telemetry
          </h1>
          <p className="mt-1 text-sm text-[#5C534E]">
            Branch-wise paper tray monitoring with ESP32/MQTT, Node-RED, ThingsBoard, and
            Prometheus architecture.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="na-glass-subpanel rounded-full px-4 py-2 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-[#9F6B74] shrink-0" aria-hidden="true" />
            <label htmlFor="paper-scope-branch" className="text-xs font-medium text-[#5C534E]">
              Scope:
            </label>
            <select
              id="paper-scope-branch"
              value={branchFilter}
              onChange={(e) => {
                const val = e.target.value;
                setBranchFilter(val);
                if (val !== 'ALL' && val !== selectedBranchId) {
                  void onSelectBranch(val);
                }
              }}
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
            onClick={() => paperSupply.setIsSimulationRunning(!paperSupply.isSimulationRunning)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
              paperSupply.isSimulationRunning
                ? 'bg-[#F4E3E6] border-[#9F6B74]/35 text-[#1E1B1A]'
                : 'bg-white/85 border-[#1E1B1A]/12 text-[#1E1B1A] hover:border-[#9F6B74]/35'
            }`}
          >
            {paperSupply.isSimulationRunning ? (
              <>
                <Pause className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
                Pause Demo Stream
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
                Auto-Simulate Usage
              </>
            )}
          </button>
        </div>
      </div>

      {/* Provenance & Persistence Notice */}
      <div className="na-glass-subpanel rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-[#4A423E]">
          <Layers className="w-4 h-4 text-[#8A6A9E] shrink-0" aria-hidden="true" />
          <span>
            Seeded readings are labeled <strong className="text-[#1E1B1A]">Simulated Demo</strong>.
            Hardware badges activate strictly on verified ESP32, Node-RED, or ThingsBoard webhook
            ingestion.
          </span>
        </div>
        <span className="font-mono text-[11px] text-[#7D6C69] shrink-0">
          Repo: {paperSupply.repositoryMode}
        </span>
      </div>

      {/* 4-Card KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="na-glass-panel rounded-3xl p-5">
          <div className="flex items-center justify-between text-xs text-[#6E655F]">
            <span>Monitored Branches</span>
            <Building2 className="w-4 h-4 text-[#9F6B74]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[#1E1B1A] font-mono tabular-nums">
            {paperSupply.inventories.length}
          </p>
          <p className="mt-1 text-xs text-[#7D6C69]">
            Synced with active Firestore branch registry
          </p>
        </div>

        <div className="na-glass-panel rounded-3xl p-5">
          <div className="flex items-center justify-between text-xs text-[#6E655F]">
            <span>Low Stock Branches</span>
            <AlertTriangle className="w-4 h-4 text-[#B83B4B]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[#B83B4B] font-mono tabular-nums">
            {lowCount}
          </p>
          <p className="mt-1 text-xs text-[#7D6C69] font-mono tabular-nums">
            Below {paperSupply.thresholds.lowStockSheets.toLocaleString()} sheets
          </p>
        </div>

        <div className="na-glass-panel rounded-3xl p-5">
          <div className="flex items-center justify-between text-xs text-[#6E655F]">
            <span>Verified Hardware Nodes</span>
            <Cpu className="w-4 h-4 text-[#2B7A5B]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[#1E1B1A] font-mono tabular-nums">
            {hardwareNodesCount}
          </p>
          <p className="mt-1 text-xs text-[#7D6C69] font-mono tabular-nums">
            {paperSupply.devices.length - hardwareNodesCount} simulated preview nodes
          </p>
        </div>

        <div className="na-glass-panel rounded-3xl p-5">
          <div className="flex items-center justify-between text-xs text-[#6E655F]">
            <span>Total Paper Sheets</span>
            <FileSpreadsheet className="w-4 h-4 text-[#8A6A9E]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-bold text-[#1E1B1A] font-mono tabular-nums">
            {totalNetworkSheets.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-[#7D6C69] font-mono tabular-nums">
            {(totalNetworkSheets / 500).toFixed(1)} reams across network
          </p>
        </div>
      </section>

      {/* Branch-Wise Paper Inventory Cards */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <h2 className="text-base font-semibold text-[#1E1B1A]">
            Branch-Wise Paper Inventory ({scopedInventories.length})
          </h2>
          {selectedBranch && (
            <span className="text-xs text-[#6E655F]">
              Active Tab Branch:{' '}
              <span className="font-mono font-semibold text-[#9F6B74]">
                {selectedBranch.branchId}
              </span>
            </span>
          )}
        </div>

        {scopedInventories.length === 0 ? (
          <div className="na-glass-panel rounded-3xl p-8 text-center">
            <p className="text-sm font-medium text-[#1E1B1A]">No registered branches loaded yet</p>
            <p className="mt-1 text-xs text-[#6E655F]">
              Register a branch or select one from the workspace switcher to track paper tray
              levels.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {scopedInventories.map((inv) => (
              <BranchPaperStockCard
                key={inv.branchId}
                inventory={inv}
                isSelectedBranch={selectedBranchId === inv.branchId}
                onSelectBranch={(id) => {
                  setBranchFilter(id);
                  void onSelectBranch(id);
                }}
                onSimulateLowStock={paperSupply.triggerLowStockSimulation}
                onSimulateRestock={paperSupply.simulatePaperRestock}
              />
            ))}
          </div>
        )}
      </section>

      {/* Trend Chart + Threshold / Simulated Input Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8">
          <PaperStockTrendChart
            readings={chartReadings}
            thresholds={paperSupply.thresholds}
            branchLabel={chartBranchLabel}
          />
        </div>

        <div className="lg:col-span-4 space-y-5">
          {/* Simulated Entry Card */}
          <form
            onSubmit={handleManualDemoSubmit}
            className="na-glass-panel rounded-3xl p-5 space-y-3"
          >
            <h2 className="text-sm font-semibold text-[#1E1B1A]">
              Simulated Tray Update (Demo Only)
            </h2>
            <p className="text-[11px] text-[#6E655F]">
              Manually entered readings are stamped as <span className="font-mono">simulation</span>{' '}
              and never treated as ESP32 hardware.
            </p>

            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#5C534E] mb-1">
                  Branch
                </label>
                <select
                  value={manualBranchId}
                  onChange={(e) => setManualBranchId(e.target.value)}
                  className="na-input w-full px-3 py-2 rounded-xl text-xs"
                >
                  {branches.map((b) => (
                    <option key={b.branchId} value={b.branchId}>
                      {b.branchId} – {b.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#5C534E] mb-1">
                  Sheet Count (0 – {paperSupply.thresholds.maxCapacitySheets.toLocaleString()})
                </label>
                <input
                  type="number"
                  min={0}
                  max={paperSupply.thresholds.maxCapacitySheets}
                  value={manualSheets}
                  onChange={(e) => setManualSheets(e.target.value)}
                  className="na-input w-full px-3 py-2 rounded-xl text-xs font-mono tabular-nums"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2 px-4 rounded-full bg-[#1E1B1A] text-white text-xs font-medium hover:bg-[#352F2D] transition-colors cursor-pointer"
            >
              Record Simulated Stock Reading
            </button>

            {manualFeedback && (
              <p
                className={`text-[11px] px-3 py-2 rounded-xl border ${
                  manualFeedback.ok
                    ? 'bg-[#E9F5EE] border-[#2B7A5B]/25 text-[#2B7A5B]'
                    : 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#B83B4B]'
                }`}
              >
                {manualFeedback.text}
              </p>
            )}
          </form>

          {/* Threshold Settings Card */}
          <form
            onSubmit={handleThresholdSubmit}
            className="na-glass-panel rounded-3xl p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Sliders className="w-4 h-4 text-[#9F6B74]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[#1E1B1A]">Alert Thresholds</h2>
              </div>
              <button
                type="button"
                onClick={paperSupply.resetThresholds}
                className="inline-flex items-center gap-1 text-[11px] text-[#6E655F] hover:text-[#1E1B1A] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Reset
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] font-medium text-[#5C534E] mb-1">
                  Low (≤)
                </label>
                <input
                  type="number"
                  min={50}
                  value={lowInput}
                  onChange={(e) => setLowInput(e.target.value)}
                  className="na-input w-full px-2.5 py-1.5 rounded-xl text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-[#5C534E] mb-1">
                  Medium (≤)
                </label>
                <input
                  type="number"
                  min={100}
                  value={medInput}
                  onChange={(e) => setMedInput(e.target.value)}
                  className="na-input w-full px-2.5 py-1.5 rounded-xl text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-[#5C534E] mb-1">
                  Capacity
                </label>
                <input
                  type="number"
                  min={500}
                  value={capInput}
                  onChange={(e) => setCapInput(e.target.value)}
                  className="na-input w-full px-2.5 py-1.5 rounded-xl text-xs font-mono tabular-nums"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2 px-4 rounded-full bg-[#FBF0F2] border border-[#9F6B74]/30 text-[#1E1B1A] text-xs font-semibold hover:bg-[#F6E2E6] transition-colors cursor-pointer"
            >
              Apply Paper Thresholds
            </button>

            {thresholdFeedback && (
              <p
                className={`text-[11px] px-3 py-2 rounded-xl border ${
                  thresholdFeedback.ok
                    ? 'bg-[#E9F5EE] border-[#2B7A5B]/25 text-[#2B7A5B]'
                    : 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#B83B4B]'
                }`}
              >
                {thresholdFeedback.text}
              </p>
            )}
          </form>
        </div>
      </div>

      {/* Low Stock Alerts Panel */}
      <PaperSupplyAlertsPanel
        alerts={scopedAlerts}
        onAcknowledgeAlert={paperSupply.acknowledgeAlert}
        onAcknowledgeAll={() =>
          paperSupply.acknowledgeAllAlerts(branchFilter === 'ALL' ? undefined : branchFilter)
        }
      />

      {/* ESP32, Node-RED, ThingsBoard & Prometheus/Grafana Integration Panel */}
      <IntegrationArchitecturePanel
        branches={branches}
        selectedBranchId={selectedBranchId}
        devices={paperSupply.devices}
        prometheusMetrics={paperSupply.prometheusMetrics}
        onRunDryRunEsp32={paperSupply.ingestEsp32Reading}
        onRunDryRunNodeRed={paperSupply.ingestNodeRedReading}
        onRunDryRunThingsBoard={paperSupply.ingestThingsBoardReading}
      />
    </div>
  );
}
