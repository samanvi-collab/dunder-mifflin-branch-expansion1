import { useEffect, useMemo, useState } from 'react';
import { Activity, Building2, Database } from 'lucide-react';
import { AlertHistoryPanel } from '../components/AlertHistoryPanel';
import { IoTSimulationControls } from '../components/IoTSimulationControls';
import { SensorTrendChart } from '../components/SensorTrendChart';
import { SmartSensorGaugeCard } from '../components/SmartSensorGaugeCard';
import type { UseSmartOfficeMonitoringResult } from '../hooks/useSmartOfficeMonitoring';
import type { Branch } from '../types/branch';
import {
  SENSOR_METADATA,
  SENSOR_TYPES,
  type MonitoringReading,
  type SensorType,
} from '../types/monitoring';

interface SmartOfficeMonitoringPageProps {
  branches: Branch[];
  selectedBranch: Branch | null;
  selectedBranchId: string | null;
  onSelectBranch: (branchId: string) => Promise<void>;
  monitoring: UseSmartOfficeMonitoringResult;
}

function formatReadingTimestamp(ts: number): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(ts));
}

export function SmartOfficeMonitoringPage({
  branches,
  selectedBranch,
  selectedBranchId,
  onSelectBranch,
  monitoring,
}: SmartOfficeMonitoringPageProps) {
  const [branchFilter, setBranchFilter] = useState<string>(
    selectedBranchId ?? branches[0]?.branchId ?? 'ALL'
  );
  const [sensorTableFilter, setSensorTableFilter] = useState<'all' | SensorType>('all');

  useEffect(() => {
    if (selectedBranchId) {
      setBranchFilter(selectedBranchId);
    } else if (branches.length > 0 && branchFilter === '') {
      setBranchFilter(branches[0].branchId);
    }
  }, [selectedBranchId, branches]);

  const activeControlBranchId = useMemo(() => {
    if (branchFilter !== 'ALL') return branchFilter;
    return selectedBranchId ?? branches[0]?.branchId ?? '';
  }, [branchFilter, selectedBranchId, branches]);

  const activeBranchObj = useMemo(() => {
    if (branchFilter === 'ALL') return null;
    return branches.find((b) => b.branchId === branchFilter) ?? null;
  }, [branches, branchFilter]);

  const branchFilteredReadings = useMemo(() => {
    if (branchFilter === 'ALL') return monitoring.readings;
    return monitoring.readings.filter((r) => r.branchId === branchFilter);
  }, [monitoring.readings, branchFilter]);

  const latestBySensor = useMemo(() => {
    const map: Partial<Record<SensorType, MonitoringReading>> = {};
    for (const reading of branchFilteredReadings) {
      if (!map[reading.sensorType]) {
        map[reading.sensorType] = reading;
      }
      if (Object.keys(map).length === SENSOR_TYPES.length) break;
    }
    return map;
  }, [branchFilteredReadings]);

  const activeAlertsInScope = useMemo(() => {
    return monitoring.alerts.filter(
      (a) => (branchFilter === 'ALL' || a.branchId === branchFilter) && a.activeCondition
    );
  }, [monitoring.alerts, branchFilter]);

  const tableReadings = useMemo(() => {
    const base =
      sensorTableFilter === 'all'
        ? branchFilteredReadings
        : branchFilteredReadings.filter((r) => r.sensorType === sensorTableFilter);
    return base.slice(0, 24);
  }, [branchFilteredReadings, sensorTableFilter]);

  const handleFilterChange = (nextValue: string) => {
    setBranchFilter(nextValue);
    if (nextValue !== 'ALL' && nextValue !== selectedBranchId) {
      void onSelectBranch(nextValue);
    }
  };

  const hasActiveAlert = activeAlertsInScope.length > 0;

  return (
    <div className="space-y-6">
      {/* Header + Branch Integration Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[#1E1B1A]">
              Smart Office Monitoring
            </h1>
            <span className="text-xs font-mono font-semibold text-[#B4691E]">
              · Demo Simulation Mode
            </span>
          </div>
          <p className="mt-1 text-sm text-[#5C534E]">
            Automated environmental monitoring, electricity tracking, and threshold alerts scoped by
            office branch.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="na-glass-subpanel rounded-full px-4 py-2 flex items-center gap-2.5">
            <Building2 className="w-4 h-4 text-[#9F6B74] shrink-0" aria-hidden="true" />
            <label htmlFor="monitoring-branch-filter" className="text-xs font-medium text-[#5C534E]">
              Branch Scope:
            </label>
            <select
              id="monitoring-branch-filter"
              value={branchFilter}
              onChange={(e) => handleFilterChange(e.target.value)}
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

          <div
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full border text-xs font-semibold ${
              hasActiveAlert
                ? 'bg-[#FDEEEF] border-[#B83B4B]/30 text-[#9C2A39]'
                : 'bg-[#EFF7F2] border-[#2B7A5B]/25 text-[#2B7A5B]'
            }`}
          >
            <Activity className="w-4 h-4" aria-hidden="true" />
            <span>
              Status: {hasActiveAlert ? `${activeAlertsInScope.length} Active Alert(s)` : 'Normal'}
              {monitoring.isSimulationRunning ? ' · Auto-Simulating' : ''}
            </span>
          </div>
        </div>
      </div>

      {/* Selected Branch & Non-Persistence Notice */}
      <div className="na-glass-panel rounded-3xl px-5 py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-[#B4691E]/20">
        <div className="flex items-center gap-3 text-xs text-[#5C534E]">
          <Database className="w-4 h-4 text-[#B4691E] shrink-0" aria-hidden="true" />
          <span>
            <strong className="text-[#9B5816]">Temporary In-Memory Demo State:</strong> Readings,
            thresholds, and alerts in this module are kept in client memory only and are not
            permanently saved to Firestore.
          </span>
        </div>
        <div className="text-xs font-mono text-[#6E655F] shrink-0">
          Viewing:{' '}
          <strong className="text-[#1E1B1A]">
            {activeBranchObj
              ? `${activeBranchObj.branchId} (${activeBranchObj.name})`
              : selectedBranch
                ? `All Branches (Tab: ${selectedBranch.branchId})`
                : 'All Branches'}
          </strong>
        </div>
      </div>

      {/* Row 1: Four Circular Gauge Cards */}
      <section
        aria-label="Current Smart Office Sensor Gauges"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        {SENSOR_TYPES.map((type) => (
          <SmartSensorGaugeCard
            key={type}
            sensorType={type}
            reading={latestBySensor[type]}
            threshold={monitoring.thresholds[type]}
          />
        ))}
      </section>

      {/* Row 2: 4 Historical Trend Charts */}
      <section
        aria-label="Historical Sensor Trends"
        className="grid grid-cols-1 lg:grid-cols-2 gap-5"
      >
        {SENSOR_TYPES.map((type) => (
          <SensorTrendChart
            key={type}
            sensorType={type}
            readings={branchFilteredReadings}
            threshold={monitoring.thresholds[type]}
          />
        ))}
      </section>

      {/* Row 3: Demo IoT Simulation Controls */}
      <IoTSimulationControls
        branches={branches}
        activeBranchId={activeControlBranchId}
        isSimulationRunning={monitoring.isSimulationRunning}
        onToggleSimulation={monitoring.setIsSimulationRunning}
        onGenerateSampleBatch={monitoring.generateSampleBatch}
        onSimulateViolation={monitoring.simulateThresholdViolation}
        onSimulateRecovery={monitoring.simulateNormalRecovery}
        onRecordManualReading={monitoring.recordSimulatedReading}
      />

      {/* Row 4: Configurable Thresholds & Alert History */}
      <AlertHistoryPanel
        alerts={monitoring.alerts}
        thresholds={monitoring.thresholds}
        selectedBranchFilter={branchFilter}
        onUpdateThreshold={monitoring.updateThreshold}
        onResetThresholds={monitoring.resetThresholds}
        onAcknowledgeAlert={monitoring.acknowledgeAlert}
        onAcknowledgeAll={monitoring.acknowledgeAllAlerts}
      />

      {/* Row 5: Recent Readings Log */}
      <section className="na-glass-panel rounded-3xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1E1B1A]/8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#1E1B1A]">Recent Sensor Readings</h2>
            <p className="text-xs text-[#6E655F]">
              Showing up to 24 latest telemetry records ({branchFilteredReadings.length} in current
              branch scope)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#FAF6F0] border border-[#1E1B1A]/8 rounded-xl">
            <button
              type="button"
              onClick={() => setSensorTableFilter('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded-lg cursor-pointer ${
                sensorTableFilter === 'all'
                  ? 'bg-white text-[#1E1B1A] border border-[#9F6B74]/22 shadow-xs'
                  : 'text-[#6E655F] hover:text-[#1E1B1A]'
              }`}
            >
              All
            </button>
            {SENSOR_TYPES.map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setSensorTableFilter(type)}
                className={`px-2.5 py-1 text-xs font-medium rounded-lg cursor-pointer ${
                  sensorTableFilter === type
                    ? 'bg-white text-[#1E1B1A] border border-[#9F6B74]/22 shadow-xs'
                    : 'text-[#6E655F] hover:text-[#1E1B1A]'
                }`}
              >
                {SENSOR_METADATA[type].label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF6F0]/80 border-b border-[#1E1B1A]/8 text-xs font-medium text-[#6E655F]">
                <th className="py-3 px-4">Reading ID</th>
                <th className="py-3 px-4">Branch ID</th>
                <th className="py-3 px-4">Sensor Type</th>
                <th className="py-3 px-4 text-right">Reading Value</th>
                <th className="py-3 px-4">Unit</th>
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Data Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E1B1A]/8 text-xs">
              {tableReadings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#6E655F]">
                    No monitoring records available for the selected branch and sensor filter.
                  </td>
                </tr>
              ) : (
                tableReadings.map((reading) => {
                  const meta = SENSOR_METADATA[reading.sensorType];
                  const breached = reading.value > monitoring.thresholds[reading.sensorType];
                  return (
                    <tr key={reading.readingId} className="hover:bg-white/60">
                      <td className="py-2.5 px-4 font-mono font-medium text-[#1E1B1A] whitespace-nowrap">
                        {reading.readingId}
                      </td>
                      <td className="py-2.5 px-4 font-mono font-semibold text-[#9F6B74] whitespace-nowrap">
                        {reading.branchId}
                      </td>
                      <td className="py-2.5 px-4 text-[#1E1B1A]">{meta.label}</td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          breached ? 'text-[#B83B4B]' : 'text-[#1E1B1A]'
                        }`}
                      >
                        {reading.value}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[#6E655F] whitespace-nowrap">
                        {reading.unit}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[#5C534E] tabular-nums whitespace-nowrap">
                        {formatReadingTimestamp(reading.timestamp)}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap font-mono text-[11px]">
                        <span
                          className={
                            reading.dataSource === 'actual_sensor'
                              ? 'text-[#2B7A5B]'
                              : 'text-[#B4691E]'
                          }
                        >
                          {reading.dataSource === 'actual_sensor'
                            ? 'Actual Sensor'
                            : 'Simulation (Demo)'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
