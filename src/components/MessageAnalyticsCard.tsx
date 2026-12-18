import { BarChart3 } from 'lucide-react';
import type { BranchMessage } from '../types/message';

interface MessageAnalyticsCardProps {
  sentCount: number;
  receivedCount: number;
  mergedMessages: BranchMessage[];
}

export function MessageAnalyticsCard({
  sentCount,
  receivedCount,
  mergedMessages,
}: MessageAnalyticsCardProps) {
  const total = sentCount + receivedCount;
  const sentPct = total > 0 ? Math.round((sentCount / total) * 100) : 0;
  const receivedPct = total > 0 ? 100 - sentPct : 0;

  const statusCounts = mergedMessages.reduce(
    (acc, msg) => {
      acc[msg.deliveryStatus] += 1;
      return acc;
    },
    { sent: 0, delivered: 0, read: 0 }
  );

  // SVG ring geometry (r = 42 -> circumference ~ 263.89)
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const sentStroke = total > 0 ? (sentCount / total) * circumference : 0;
  const receivedStroke = total > 0 ? (receivedCount / total) * circumference : 0;

  return (
    <section className="na-glass-panel na-card-hover rounded-3xl p-5">
      <div className="flex items-start gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-[#F4F0FA] border border-[#8A6A9E]/22 text-[#8A6A9E] flex items-center justify-center shrink-0">
          <BarChart3 className="w-4 h-4" aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-base font-semibold text-[#1E1B1A]">Message Analytics</h2>
          <p className="text-xs text-[#6E655F]">Branch communication overview</p>
        </div>
      </div>

      <div className="mt-5 flex items-center justify-between gap-4">
        <div className="relative w-28 h-28 shrink-0 flex items-center justify-center">
          <div
            className="absolute inset-2 rounded-full bg-[#F2D0D6]/35 blur-md pointer-events-none"
            aria-hidden="true"
          />
          <svg
            viewBox="0 0 110 110"
            className="w-full h-full -rotate-90 drop-shadow-[0_6px_12px_rgba(102,64,68,0.12)]"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="naSentGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#C89197" />
                <stop offset="100%" stopColor="#9F6B74" />
              </linearGradient>
              <linearGradient id="naRecvGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#B8A5CA" />
                <stop offset="100%" stopColor="#8A6A9E" />
              </linearGradient>
            </defs>
            <circle
              cx="55"
              cy="55"
              r={radius}
              fill="none"
              stroke="rgba(30, 27, 26, 0.08)"
              strokeWidth="11"
            />
            {total > 0 && (
              <>
                <circle
                  cx="55"
                  cy="55"
                  r={radius}
                  fill="none"
                  stroke="url(#naRecvGrad)"
                  strokeWidth="11"
                  strokeDasharray={`${receivedStroke} ${circumference}`}
                  strokeDashoffset={-sentStroke}
                  strokeLinecap="butt"
                />
                <circle
                  cx="55"
                  cy="55"
                  r={radius}
                  fill="none"
                  stroke="url(#naSentGrad)"
                  strokeWidth="11"
                  strokeDasharray={`${sentStroke} ${circumference}`}
                  strokeDashoffset={0}
                  strokeLinecap="butt"
                />
              </>
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-xl font-bold text-[#1E1B1A] font-mono tabular-nums leading-none">
              {total}
            </span>
            <span className="mt-1 text-[10px] font-medium text-[#6E655F]">Total Msgs</span>
          </div>
        </div>

        <div className="flex-1 min-w-0 space-y-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#1E1B1A]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#9F6B74] shrink-0" aria-hidden="true" />
              <span className="font-mono tabular-nums">Sent ({sentCount})</span>
            </div>
            <p className="pl-4.5 text-xs text-[#6E655F] font-mono tabular-nums">{sentPct}%</p>
          </div>

          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-[#1E1B1A]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#8A6A9E] shrink-0" aria-hidden="true" />
              <span className="font-mono tabular-nums">Received ({receivedCount})</span>
            </div>
            <p className="pl-4.5 text-xs text-[#6E655F] font-mono tabular-nums">
              {receivedPct}%
            </p>
          </div>
        </div>
      </div>

      <div className="mt-5 pt-3.5 border-t border-[#1E1B1A]/8 flex items-center justify-between text-[11px] text-[#6E655F] font-mono tabular-nums">
        <span>Sent: {statusCounts.sent}</span>
        <span className="text-[#7A5594]">Delivered: {statusCounts.delivered}</span>
        <span className="text-[#2B7A5B]">Read: {statusCounts.read}</span>
      </div>
    </section>
  );
}
