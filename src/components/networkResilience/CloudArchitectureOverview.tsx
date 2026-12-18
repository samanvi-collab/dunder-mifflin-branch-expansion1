import { ArrowRight, ArrowUpRight, Cloud, Cpu, Database, Globe, MessageSquare, Package, Activity, FileSpreadsheet, ShieldCheck } from 'lucide-react';
import type { DashboardSection } from '../../types/branch';
import type { EdgeProbeResult } from '../../types/networkResilience';

interface CloudArchitectureOverviewProps {
  totalBranches: number;
  onlineBranches: number;
  totalMessages: number;
  monitoringAlertCount: number;
  lowResourceCount: number;
  lowPaperBranchCount: number;
  congestedOrOfflineBranches: number;
  lastProbeResult: EdgeProbeResult | null;
  onNavigate: (section: DashboardSection) => void;
}

export function CloudArchitectureOverview({
  totalBranches,
  onlineBranches,
  totalMessages,
  monitoringAlertCount,
  lowResourceCount,
  lowPaperBranchCount,
  congestedOrOfflineBranches,
  lastProbeResult,
  onNavigate,
}: CloudArchitectureOverviewProps) {
  const cloudNodes = [
    {
      title: 'Branch Terminals (SPA)',
      detail: 'React 19 + Vite static bundle served via edge CDN; per-tab branch identity & offline retry queue.',
      status: 'Live',
      statusClass: 'bg-[#E9F5EE] border-[#2B7A5B]/25 text-[#2B7A5B]',
      Icon: Globe,
    },
    {
      title: 'Vercel Serverless APIs',
      detail: 'Stateless /api/network/health + /api/paper-supply/* routes for RTT probing, IoT ingestion, and Prometheus /metrics.',
      status: lastProbeResult?.endpointAvailable ? 'Verified Live' : 'Vercel Ready',
      statusClass: lastProbeResult?.endpointAvailable
        ? 'bg-[#E9F5EE] border-[#2B7A5B]/25 text-[#2B7A5B]'
        : 'bg-[#F4F0FA] border-[#8A6A9E]/25 text-[#6E5184]',
      Icon: Cloud,
    },
    {
      title: 'Firebase Auth & Firestore',
      detail: 'Verified Google Auth + real-time Firestore listeners for branches, transactional IDs, and message delivery states.',
      status: 'Live',
      statusClass: 'bg-[#E9F5EE] border-[#2B7A5B]/25 text-[#2B7A5B]',
      Icon: Database,
    },
    {
      title: 'External IoT & Metrics Bridges',
      detail: 'ESP32/MQTT broker, Node-RED, ThingsBoard & Prometheus scraper endpoints (requires external gateway deployment).',
      status: 'External Bridge',
      statusClass: 'bg-[#FAF2E6] border-[#B4691E]/25 text-[#9B5816]',
      Icon: Cpu,
    },
  ];

  const checkpoints = [
    {
      checkpoint: 'Checkpoint 1',
      title: 'Distributed Branch Comms',
      metric: `${onlineBranches}/${totalBranches} Online · ${totalMessages} msgs`,
      backing: 'Live Firestore + Auth',
      target: 'messages' as DashboardSection,
      Icon: MessageSquare,
    },
    {
      checkpoint: 'Checkpoint 2',
      title: 'Smart Office & Resources',
      metric: `${monitoringAlertCount} Env Alerts · ${lowResourceCount} Low Stock`,
      backing: 'Client Session Module',
      target: 'monitoring' as DashboardSection,
      Icon: Activity,
    },
    {
      checkpoint: 'Checkpoint 3',
      title: 'Paper Supply Chain',
      metric: `${lowPaperBranchCount} Low Paper Branch(es)`,
      backing: 'Repo + Serverless Contracts',
      target: 'paper-supply' as DashboardSection,
      Icon: FileSpreadsheet,
    },
    {
      checkpoint: 'Checkpoint 4',
      title: 'Cloud & Network Resilience',
      metric: `${congestedOrOfflineBranches} Degraded/Offline`,
      backing: 'RTT Probe + Drill Policy',
      target: 'alerts' as DashboardSection,
      Icon: ShieldCheck,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Cloud Architecture Service Flow */}
      <section className="na-glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#1E1B1A]">
              Cloud Architecture &amp; Service Communication Map
            </h2>
            <p className="text-xs text-[#6E655F]">
              End-to-end communication path across Vercel hosting, Firebase cloud persistence, and
              external IoT ingestion endpoints.
            </p>
          </div>
          {lastProbeResult && (
            <span className="text-[11px] font-mono text-[#5C534E]">
              Last Probe: {lastProbeResult.latencyMs}ms · {lastProbeResult.region}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
          {cloudNodes.map((node, index) => {
            const Icon = node.Icon;
            return (
              <div
                key={node.title}
                className="na-glass-subpanel rounded-2xl p-4 flex flex-col justify-between gap-3 relative"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="w-8 h-8 rounded-xl bg-white border border-[#1E1B1A]/8 text-[#9F6B74] flex items-center justify-center">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${node.statusClass}`}
                    >
                      {node.status}
                    </span>
                  </div>
                  <h3 className="text-xs font-bold text-[#1E1B1A]">{node.title}</h3>
                  <p className="text-[11px] text-[#5C534E] leading-relaxed">{node.detail}</p>
                </div>

                {index < cloudNodes.length - 1 && (
                  <div className="hidden xl:flex items-center justify-end text-[#9F6B74]/60 text-[10px] font-mono">
                    <span>HTTPS / SDK</span>
                    <ArrowRight className="w-3 h-3 ml-1" aria-hidden="true" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Unified 4-Checkpoint Summary */}
      <section className="na-glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#1E1B1A]">
              Unified Four-Checkpoint Platform Status
            </h2>
            <p className="text-xs text-[#6E655F]">
              All four BranchConnect checkpoints integrated in one workspace with transparent data
              backing.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('resources')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9F6B74] hover:text-[#7D4E57] cursor-pointer"
          >
            <Package className="w-3.5 h-3.5" aria-hidden="true" />
            Resource Inventory
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {checkpoints.map((cp) => {
            const Icon = cp.Icon;
            return (
              <button
                key={cp.checkpoint}
                type="button"
                onClick={() => onNavigate(cp.target)}
                className="na-card-hover na-glass-subpanel rounded-2xl p-4 text-left flex flex-col justify-between gap-3 cursor-pointer group"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-semibold text-[#9F6B74]">
                      {cp.checkpoint}
                    </span>
                    <Icon className="w-4 h-4 text-[#8A6A9E]" aria-hidden="true" />
                  </div>
                  <h3 className="text-sm font-semibold text-[#1E1B1A] group-hover:text-[#9F6B74] transition-colors">
                    {cp.title}
                  </h3>
                  <p className="text-xs font-mono font-semibold text-[#1E1B1A] tabular-nums">
                    {cp.metric}
                  </p>
                </div>

                <div className="pt-2 border-t border-[#1E1B1A]/8 flex items-center justify-between text-[11px] text-[#6E655F]">
                  <span>{cp.backing}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
