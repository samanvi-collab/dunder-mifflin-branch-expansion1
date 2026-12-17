import { Building2 } from 'lucide-react';
import type { Branch } from '../types/branch';
import { getBranchConnectivity, type DerivedConnectivity } from '../utils/timeFormat';

interface OrbitalBranchNetworkProps {
  branches: Branch[];
  selectedBranchId: string | null;
  nowMs: number;
  selectingBranchId: string | null;
  onSelectBranch: (branchId: string) => Promise<void>;
}

function getConnectivityColors(status: DerivedConnectivity) {
  if (status === 'Online') {
    return {
      dot: '#2B7A5B',
      ring: 'rgba(43, 122, 91, 0.28)',
      text: '#2B7A5B',
    };
  }
  if (status === 'Offline') {
    return {
      dot: '#8C827B',
      ring: 'rgba(140, 130, 123, 0.24)',
      text: '#6E655F',
    };
  }
  return {
    dot: '#B4691E',
    ring: 'rgba(180, 105, 30, 0.26)',
    text: '#9B5816',
  };
}

export function OrbitalBranchNetwork({
  branches,
  selectedBranchId,
  nowMs,
  selectingBranchId,
  onSelectBranch,
}: OrbitalBranchNetworkProps) {
  const visibleBranches = branches.slice(0, 6);
  const selectedBranch = branches.find((b) => b.branchId === selectedBranchId) ?? null;

  // Position nodes cleanly across two orbital rings around center (180, 150)
  const centerX = 180;
  const centerY = 150;

  const nodePositions = visibleBranches.map((branch, idx) => {
    const isInner = idx < 3;
    const ringCount = isInner ? Math.min(3, visibleBranches.length) : Math.max(1, visibleBranches.length - 3);
    const ringIdx = isInner ? idx : idx - 3;
    const baseAngle = isInner ? -Math.PI / 2 : -Math.PI / 6;
    const angle = baseAngle + (ringIdx * 2 * Math.PI) / ringCount;
    const rx = isInner ? 86 : 138;
    const ry = isInner ? 68 : 104;

    return {
      branch,
      x: centerX + Math.cos(angle) * rx,
      y: centerY + Math.sin(angle) * ry,
    };
  });

  const onlineCount = branches.filter(
    (b) => getBranchConnectivity(b.lastSeen, b.branchId === selectedBranchId, nowMs) === 'Online'
  ).length;

  return (
    <div className="relative w-full max-w-[380px] mx-auto select-none">
      {/* Ambient blush & lavender halo behind orbital rings */}
      <div
        className="absolute inset-4 rounded-full pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 45% 45%, rgba(242, 208, 214, 0.55) 0%, rgba(226, 216, 244, 0.42) 48%, rgba(241, 224, 198, 0.2) 76%, transparent 100%)',
          filter: 'blur(18px)',
        }}
        aria-hidden="true"
      />

      <div className="relative na-float-slow rounded-3xl bg-white/65 border border-[#9F6B74]/15 backdrop-blur-md p-3 shadow-[0_20px_42px_-26px_rgba(102,64,68,0.22),inset_0_1px_0_rgba(255,255,255,0.9)]">
        <svg
          viewBox="0 0 360 300"
          className="w-full h-auto overflow-visible"
          role="img"
          aria-label={`Interactive orbital map of ${branches.length} registered branches`}
        >
          <defs>
            <radialGradient id="naCoreOrb" cx="40%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#FFFDF9" />
              <stop offset="48%" stopColor="#F5DCE0" />
              <stop offset="100%" stopColor="#C89197" />
            </radialGradient>
            <linearGradient id="naRingRose" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="rgba(159, 107, 116, 0.42)" />
              <stop offset="50%" stopColor="rgba(138, 106, 158, 0.3)" />
              <stop offset="100%" stopColor="rgba(200, 145, 151, 0.42)" />
            </linearGradient>
          </defs>

          {/* Outer rotating orbital track */}
          <g className="na-orbit-cw">
            <ellipse
              cx={centerX}
              cy={centerY}
              rx={138}
              ry={104}
              fill="none"
              stroke="url(#naRingRose)"
              strokeWidth="1.25"
              strokeDasharray="5 6"
            />
          </g>

          {/* Inner rotating orbital track */}
          <g className="na-orbit-ccw">
            <ellipse
              cx={centerX}
              cy={centerY}
              rx={86}
              ry={68}
              fill="none"
              stroke="rgba(138, 106, 158, 0.28)"
              strokeWidth="1.15"
              strokeDasharray="3 5"
            />
          </g>

          {/* Subtle connection filaments from center hub to each branch */}
          {nodePositions.map(({ branch, x, y }) => {
            const isCurrent = branch.branchId === selectedBranchId;
            return (
              <line
                key={`link-${branch.branchId}`}
                x1={centerX}
                y1={centerY}
                x2={x}
                y2={y}
                stroke={isCurrent ? 'rgba(159, 107, 116, 0.55)' : 'rgba(30, 27, 26, 0.11)'}
                strokeWidth={isCurrent ? '1.6' : '1'}
                strokeDasharray={isCurrent ? undefined : '2 4'}
              />
            );
          })}

          {/* Central Network Hub Sphere */}
          <g>
            <circle
              cx={centerX}
              cy={centerY}
              r={34}
              fill="rgba(242, 208, 214, 0.36)"
              stroke="rgba(159, 107, 116, 0.22)"
              strokeWidth="1"
            />
            <circle
              cx={centerX}
              cy={centerY}
              r={25}
              fill="url(#naCoreOrb)"
              stroke="rgba(255, 255, 255, 0.9)"
              strokeWidth="1.5"
            />
            <text
              x={centerX}
              y={centerY - 2}
              textAnchor="middle"
              fill="#1E1B1A"
              fontSize="9.5"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
            >
              {selectedBranch ? selectedBranch.branchId : 'HUB'}
            </text>
            <text
              x={centerX}
              y={centerY + 10}
              textAnchor="middle"
              fill="#6E655F"
              fontSize="7.5"
              fontWeight="500"
              fontFamily="DM Sans, sans-serif"
            >
              {selectedBranch ? selectedBranch.city : 'Select Node'}
            </text>
          </g>

          {/* Interactive Branch Nodes */}
          {nodePositions.map(({ branch, x, y }) => {
            const isCurrent = branch.branchId === selectedBranchId;
            const conn = getBranchConnectivity(branch.lastSeen, isCurrent, nowMs);
            const palette = getConnectivityColors(conn);
            const isSelecting = selectingBranchId === branch.branchId;

            return (
              <g
                key={branch.branchId}
                role="button"
                tabIndex={0}
                aria-label={`Select ${branch.name} (${branch.branchId}), status ${conn}`}
                onClick={() => {
                  if (!isSelecting) void onSelectBranch(branch.branchId);
                }}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && !isSelecting) {
                    e.preventDefault();
                    void onSelectBranch(branch.branchId);
                  }
                }}
                className="cursor-pointer focus:outline-none"
              >
                {isCurrent && (
                  <circle
                    cx={x}
                    cy={y}
                    r={25}
                    fill="none"
                    stroke="rgba(159, 107, 116, 0.45)"
                    strokeWidth="1.5"
                  />
                )}
                <circle
                  cx={x}
                  cy={y}
                  r={19}
                  fill={isCurrent ? '#FFFFFF' : 'rgba(255, 253, 250, 0.94)'}
                  stroke={isCurrent ? '#9F6B74' : 'rgba(30, 27, 26, 0.14)'}
                  strokeWidth={isCurrent ? '1.8' : '1'}
                />
                <circle cx={x + 12} cy={y - 12} r={4.2} fill={palette.dot} stroke="#FFFFFF" strokeWidth="1.2" />
                <text
                  x={x}
                  y={y - 1}
                  textAnchor="middle"
                  fill="#1E1B1A"
                  fontSize="8.5"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {branch.branchId}
                </text>
                <text
                  x={x}
                  y={y + 9}
                  textAnchor="middle"
                  fill="#6E655F"
                  fontSize="7"
                  fontWeight="500"
                  fontFamily="DM Sans, sans-serif"
                >
                  {branch.city.length > 10 ? `${branch.city.slice(0, 9)}…` : branch.city}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="mt-1 px-2 pt-2 border-t border-[#1E1B1A]/8 flex items-center justify-between text-[11px] text-[#6E655F]">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#1E1B1A]">
            <Building2 className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
            {branches.length} Live Branches
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[#2B7A5B] font-medium">
            <span className="na-live-dot w-1.5 h-1.5 rounded-full bg-[#2B7A5B]" aria-hidden="true" />
            {onlineCount} Online
          </span>
        </div>
      </div>
    </div>
  );
}
