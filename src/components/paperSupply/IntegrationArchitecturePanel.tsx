import { useState } from 'react';
import { Activity, Check, Copy, Cpu, GitBranch, Play, Radio, Server } from 'lucide-react';
import type { Branch } from '../../types/branch';
import type {
  Esp32MqttPayload,
  NodeRedProcessedPayload,
  PaperSupplyDevice,
  PrometheusMetricSample,
  ThingsBoardTelemetryPayload,
} from '../../types/paperSupply';

interface IntegrationArchitecturePanelProps {
  branches: Branch[];
  selectedBranchId: string | null;
  devices: PaperSupplyDevice[];
  prometheusMetrics: { samples: PrometheusMetricSample[]; expositionText: string };
  onRunDryRunEsp32: (payload: Esp32MqttPayload) => { ok: boolean; error?: string };
  onRunDryRunNodeRed: (payload: NodeRedProcessedPayload) => { ok: boolean; error?: string };
  onRunDryRunThingsBoard: (payload: ThingsBoardTelemetryPayload) => { ok: boolean; error?: string };
}

type IntegrationTab = 'esp32' | 'node_red' | 'thingsboard' | 'grafana';

function formatHeartbeat(ts: number | null): string {
  if (!ts) return 'Never';
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(ts));
}

export function IntegrationArchitecturePanel({
  branches,
  selectedBranchId,
  devices,
  prometheusMetrics,
  onRunDryRunEsp32,
  onRunDryRunNodeRed,
  onRunDryRunThingsBoard,
}: IntegrationArchitecturePanelProps) {
  const [activeTab, setActiveTab] = useState<IntegrationTab>('esp32');
  const [testBranchId, setTestBranchId] = useState<string>(
    selectedBranchId ?? branches[0]?.branchId ?? 'BLR-01'
  );
  const [testSheets, setTestSheets] = useState<string>('820');
  const [testDistanceCm, setTestDistanceCm] = useState<string>('19.5');
  const [statusMessage, setStatusMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedPrometheus, setCopiedPrometheus] = useState(false);

  const effectiveBranchId = branches.some((b) => b.branchId === testBranchId)
    ? testBranchId
    : (selectedBranchId ?? branches[0]?.branchId ?? 'BLR-01');

  const handleDryRunTest = () => {
    const sheetsNum = Number(testSheets);
    const distNum = Number(testDistanceCm);

    // UI button tests ALWAYS pass `simulated: true` so simulated tests never spoof genuine hardware provenance.
    if (activeTab === 'esp32') {
      const res = onRunDryRunEsp32({
        branchId: effectiveBranchId,
        deviceId: `SIM-ESP32-${effectiveBranchId}`,
        distanceCm: Number.isFinite(distNum) ? distNum : 18.0,
        trayDepthCm: 25,
        mqttTopic: `branchconnect/${effectiveBranchId}/paper/telemetry`,
        simulated: true,
      });
      setStatusMessage(
        res.ok
          ? {
              ok: true,
              text: `ESP32 contract validated for ${effectiveBranchId} (tagged as Simulated Demo in UI).`,
            }
          : { ok: false, text: res.error ?? 'Contract check failed.' }
      );
      return;
    }

    if (activeTab === 'node_red') {
      const res = onRunDryRunNodeRed({
        branchId: effectiveBranchId,
        deviceId: `SIM-NRD-${effectiveBranchId}`,
        stockSheets: Number.isFinite(sheetsNum) ? sheetsNum : 820,
        flowId: 'flow-paper-stock-evaluator',
        simulated: true,
      });
      setStatusMessage(
        res.ok
          ? {
              ok: true,
              text: `Node-RED contract processed for ${effectiveBranchId} (tagged as Simulated Demo in UI).`,
            }
          : { ok: false, text: res.error ?? 'Node-RED contract check failed.' }
      );
      return;
    }

    if (activeTab === 'thingsboard') {
      const res = onRunDryRunThingsBoard({
        deviceId: `SIM-TB-${effectiveBranchId}`,
        branchId: effectiveBranchId,
        values: {
          paper_sheets: Number.isFinite(sheetsNum) ? sheetsNum : 820,
          ultrasonic_cm: Number.isFinite(distNum) ? distNum : 18.0,
          wifi_rssi: -58,
          device_online: true,
        },
        simulated: true,
      });
      setStatusMessage(
        res.ok
          ? {
              ok: true,
              text: `ThingsBoard telemetry contract synced for ${effectiveBranchId} (tagged as Simulated Demo in UI).`,
            }
          : { ok: false, text: res.error ?? 'ThingsBoard contract check failed.' }
      );
    }
  };

  const handleCopyPrometheus = async () => {
    try {
      await navigator.clipboard.writeText(prometheusMetrics.expositionText);
      setCopiedPrometheus(true);
      window.setTimeout(() => setCopiedPrometheus(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted frames.
    }
  };

  return (
    <section className="na-glass-panel rounded-3xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#1E1B1A]">
            IoT Telemetry &amp; Observability Integrations
          </h2>
          <p className="text-xs text-[#6E655F]">
            Production HTTP webhook contracts for ESP32/MQTT, Node-RED, ThingsBoard, and Prometheus
            scraping.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#FAF6F0] border border-[#1E1B1A]/8 rounded-2xl">
          {(
            [
              { id: 'esp32', label: 'ESP32 & MQTT', icon: Cpu },
              { id: 'node_red', label: 'Node-RED', icon: GitBranch },
              { id: 'thingsboard', label: 'ThingsBoard', icon: Radio },
              { id: 'grafana', label: 'Prometheus & Grafana', icon: Activity },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setStatusMessage(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-white text-[#1E1B1A] border border-[#9F6B74]/25 shadow-xs'
                    : 'text-[#6E655F] hover:text-[#1E1B1A]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      {activeTab !== 'grafana' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 na-glass-subpanel rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#1E1B1A]">
                {activeTab === 'esp32' && 'POST /api/paper-supply/ingest (ESP32 MQTT Bridge)'}
                {activeTab === 'node_red' && 'POST /api/paper-supply/node-red (Node-RED Flow)'}
                {activeTab === 'thingsboard' &&
                  'POST /api/paper-supply/thingsboard (ThingsBoard Rule Engine)'}
              </span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-white/80 border border-[#1E1B1A]/10 text-[#5C534E]">
                Header: x-branchconnect-secret
              </span>
            </div>

            <pre className="text-[11px] font-mono text-[#3D3532] bg-white/80 border border-[#1E1B1A]/8 rounded-xl p-3 overflow-x-auto leading-relaxed">
              {activeTab === 'esp32' &&
                JSON.stringify(
                  {
                    branchId: effectiveBranchId,
                    deviceId: `ESP32-HC-SR04-${effectiveBranchId}`,
                    distanceCm: Number(testDistanceCm) || 19.5,
                    trayDepthCm: 25,
                    mqttTopic: `branchconnect/${effectiveBranchId}/paper/telemetry`,
                    simulated: false,
                  },
                  null,
                  2
                )}
              {activeTab === 'node_red' &&
                JSON.stringify(
                  {
                    branchId: effectiveBranchId,
                    deviceId: `ESP32-HC-SR04-${effectiveBranchId}`,
                    stockSheets: Number(testSheets) || 820,
                    flowId: 'flow-paper-stock-evaluator',
                    simulated: false,
                  },
                  null,
                  2
                )}
              {activeTab === 'thingsboard' &&
                JSON.stringify(
                  {
                    deviceId: `TB-ESP32-${effectiveBranchId}`,
                    branchId: effectiveBranchId,
                    values: {
                      paper_sheets: Number(testSheets) || 820,
                      ultrasonic_cm: Number(testDistanceCm) || 19.5,
                      wifi_rssi: -58,
                      device_online: true,
                    },
                    simulated: false,
                  },
                  null,
                  2
                )}
            </pre>

            <p className="text-[11px] text-[#6E655F] leading-relaxed">
              External ESP32 hardware via MQTT broker, Node-RED HTTP nodes, or ThingsBoard Rule
              Chains call this endpoint with <span className="font-mono">simulated: false</span> to
              record verified hardware telemetry.
            </p>
          </div>

          <div className="lg:col-span-5 na-glass-subpanel rounded-2xl p-4 space-y-3">
            <div>
              <h3 className="text-xs font-semibold text-[#1E1B1A]">
                Browser UI Contract Dry-Run (Tagged Simulated)
              </h3>
              <p className="text-[11px] text-[#6E655F] mt-0.5">
                Tests payload parsing and alert evaluation while keeping hardware provenance clean.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#5C534E] mb-1">
                  Target Branch
                </label>
                <select
                  value={effectiveBranchId}
                  onChange={(e) => setTestBranchId(e.target.value)}
                  className="na-input w-full px-2.5 py-1.5 rounded-xl text-xs"
                >
                  {branches.map((b) => (
                    <option key={b.branchId} value={b.branchId}>
                      {b.branchId} – {b.city}
                    </option>
                  ))}
                </select>
              </div>

              {activeTab === 'esp32' ? (
                <div>
                  <label className="block text-[11px] font-medium text-[#5C534E] mb-1">
                    HC-SR04 Gap (cm)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="25"
                    value={testDistanceCm}
                    onChange={(e) => setTestDistanceCm(e.target.value)}
                    className="na-input w-full px-2.5 py-1.5 rounded-xl text-xs font-mono tabular-nums"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-medium text-[#5C534E] mb-1">
                    Processed Sheets
                  </label>
                  <input
                    type="number"
                    step="50"
                    min="0"
                    max="5000"
                    value={testSheets}
                    onChange={(e) => setTestSheets(e.target.value)}
                    className="na-input w-full px-2.5 py-1.5 rounded-xl text-xs font-mono tabular-nums"
                  />
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleDryRunTest}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-[#1E1B1A] text-white text-xs font-medium hover:bg-[#352F2D] transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              Run Simulated Contract Test
            </button>

            {statusMessage && (
              <p
                className={`text-[11px] px-3 py-2 rounded-xl border ${
                  statusMessage.ok
                    ? 'bg-[#E9F5EE] border-[#2B7A5B]/25 text-[#2B7A5B]'
                    : 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#B83B4B]'
                }`}
              >
                {statusMessage.text}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 na-glass-subpanel rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-[#8A6A9E]" aria-hidden="true" />
              <h3 className="text-xs font-semibold text-[#1E1B1A]">
                Prometheus + Grafana Monitoring Pipeline
              </h3>
            </div>
            <ul className="space-y-2 text-xs text-[#4A423E]">
              <li>
                <span className="font-semibold text-[#1E1B1A]">1. Scrape Endpoint:</span>{' '}
                <span className="font-mono text-[#8A6A9E]">GET /api/paper-supply/metrics</span>
              </li>
              <li>
                <span className="font-semibold text-[#1E1B1A]">2. Exported Gauges:</span>{' '}
                <span className="font-mono">branchconnect_paper_stock_sheets</span>,{' '}
                <span className="font-mono">branchconnect_paper_low_stock_alert</span>,{' '}
                <span className="font-mono">branchconnect_iot_device_connected</span>
              </li>
              <li>
                <span className="font-semibold text-[#1E1B1A]">3. Grafana Dashboards:</span> Query
                Prometheus by <span className="font-mono">branch_id</span> and{' '}
                <span className="font-mono">hardware_verified</span> labels to keep hardware trends
                separate from simulated demos.
              </li>
            </ul>
          </div>

          <div className="lg:col-span-7 na-glass-subpanel rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#1E1B1A]">
                Live Prometheus Exposition Preview ({prometheusMetrics.samples.length} metrics)
              </span>
              <button
                type="button"
                onClick={handleCopyPrometheus}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#1E1B1A]/12 text-[11px] font-medium text-[#1E1B1A] hover:border-[#9F6B74]/40 cursor-pointer"
              >
                {copiedPrometheus ? (
                  <>
                    <Check className="w-3 h-3 text-[#2B7A5B]" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    Copy Output
                  </>
                )}
              </button>
            </div>
            <pre className="max-h-48 overflow-auto text-[11px] font-mono text-[#3D3532] bg-white/85 border border-[#1E1B1A]/8 rounded-xl p-3 leading-relaxed">
              {prometheusMetrics.expositionText}
            </pre>
          </div>
        </div>
      )}

      {/* Device Connectivity Matrix */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6E655F]">
            Registered Telemetry Nodes ({devices.length})
          </h3>
          <span className="text-[11px] text-[#7D6C69]">
            Stale after 3m · Disconnected after 10m
          </span>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[#1E1B1A]/8 bg-white/70">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#1E1B1A]/8 text-[11px] text-[#6E655F] bg-[#FAF6F0]/80">
              <tr>
                <th className="py-2.5 px-3.5 font-semibold">Device ID</th>
                <th className="py-2.5 px-3.5 font-semibold">Branch</th>
                <th className="py-2.5 px-3.5 font-semibold">Protocol</th>
                <th className="py-2.5 px-3.5 font-semibold">Status</th>
                <th className="py-2.5 px-3.5 font-semibold text-right">Latest Sheets</th>
                <th className="py-2.5 px-3.5 font-semibold text-right">Last Heartbeat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E1B1A]/6">
              {devices.map((dev) => {
                const badgeClass =
                  dev.connectionStatus === 'Connected'
                    ? 'bg-[#E9F5EE] border-[#2B7A5B]/25 text-[#2B7A5B]'
                    : dev.connectionStatus === 'Stale'
                      ? 'bg-[#FAF2E6] border-[#B4691E]/25 text-[#9B5816]'
                      : dev.connectionStatus === 'Simulated'
                        ? 'bg-[#F4F0FA] border-[#8A6A9E]/25 text-[#6E5184]'
                        : 'bg-[#FDEEEF] border-[#B83B4B]/25 text-[#B83B4B]';

                return (
                  <tr key={dev.deviceId} className="hover:bg-white/75">
                    <td className="py-2.5 px-3.5 font-mono font-semibold text-[#1E1B1A]">
                      {dev.deviceId}
                    </td>
                    <td className="py-2.5 px-3.5 font-mono text-[#9F6B74] font-semibold">
                      {dev.branchId}
                    </td>
                    <td className="py-2.5 px-3.5 text-[#5C534E] font-mono text-[11px]">
                      {dev.protocol}
                    </td>
                    <td className="py-2.5 px-3.5">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border ${badgeClass}`}
                      >
                        {dev.connectionStatus}
                      </span>
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-[#1E1B1A]">
                      {dev.latestSheetsRemaining !== null
                        ? dev.latestSheetsRemaining.toLocaleString()
                        : '—'}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-[#6E655F]">
                      {formatHeartbeat(dev.lastHeartbeatAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
