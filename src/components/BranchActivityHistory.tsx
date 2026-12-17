import { useMemo, useState } from 'react';
import { Building2, CheckCheck, History, MessageSquare, Radio } from 'lucide-react';
import type { Branch } from '../types/branch';
import type { BranchMessage } from '../types/message';
import { formatMessageTime, formatRelativeTimestamp } from '../utils/timeFormat';

interface BranchActivityHistoryProps {
  branches: Branch[];
  mergedMessages: BranchMessage[];
  selectedBranchId: string | null;
  maxItems?: number;
}

type ActivityCategory = 'all' | 'messages' | 'connectivity';

interface ActivityEvent {
  id: string;
  category: 'messages' | 'connectivity';
  timestampMs: number;
  timeLabel: string;
  relativeLabel: string;
  title: string;
  detail: string;
  badgeText: string;
  badgeTone: 'rose' | 'lavender' | 'sage' | 'stone';
}

export function BranchActivityHistory({
  branches,
  mergedMessages,
  selectedBranchId,
  maxItems = 12,
}: BranchActivityHistoryProps) {
  const [filter, setFilter] = useState<ActivityCategory>('all');

  const events = useMemo(() => {
    const items: ActivityEvent[] = [];

    for (const branch of branches) {
      if (branch.createdAt && typeof branch.createdAt.toMillis === 'function') {
        items.push({
          id: `reg-${branch.branchId}`,
          category: 'connectivity',
          timestampMs: branch.createdAt.toMillis(),
          timeLabel: formatMessageTime(branch.createdAt),
          relativeLabel: formatRelativeTimestamp(branch.createdAt),
          title: `${branch.branchId} registered (${branch.name})`,
          detail: `City: ${branch.city} · Registration status: ${branch.status}`,
          badgeText: 'Registered',
          badgeTone: 'stone',
        });
      }

      if (branch.lastSeen && typeof branch.lastSeen.toMillis === 'function') {
        items.push({
          id: `seen-${branch.branchId}`,
          category: 'connectivity',
          timestampMs: branch.lastSeen.toMillis(),
          timeLabel: formatMessageTime(branch.lastSeen),
          relativeLabel: formatRelativeTimestamp(branch.lastSeen),
          title: `${branch.branchId} checked in`,
          detail: `${branch.name} updated its Firestore lastSeen heartbeat`,
          badgeText: branch.branchId === selectedBranchId ? 'Active Tab' : 'Check-In',
          badgeTone: 'sage',
        });
      }
    }

    for (const msg of mergedMessages) {
      if (msg.timestamp && typeof msg.timestamp.toMillis === 'function') {
        const isOutgoing = selectedBranchId && msg.senderBranchId === selectedBranchId;
        items.push({
          id: `msg-${msg.messageId}`,
          category: 'messages',
          timestampMs: msg.timestamp.toMillis(),
          timeLabel: formatMessageTime(msg.timestamp),
          relativeLabel: formatRelativeTimestamp(msg.timestamp),
          title: `${msg.senderBranchId} → ${msg.recipientBranchId}`,
          detail: msg.content,
          badgeText:
            msg.deliveryStatus === 'read'
              ? 'Read'
              : msg.deliveryStatus === 'delivered'
                ? 'Delivered'
                : 'Sent',
          badgeTone:
            msg.deliveryStatus === 'read'
              ? 'sage'
              : isOutgoing
                ? 'rose'
                : 'lavender',
        });
      }
    }

    items.sort((a, b) => b.timestampMs - a.timestampMs);
    return items;
  }, [branches, mergedMessages, selectedBranchId]);

  const filteredEvents = useMemo(() => {
    const base = filter === 'all' ? events : events.filter((e) => e.category === filter);
    return base.slice(0, maxItems);
  }, [events, filter, maxItems]);

  return (
    <section className="na-glass-panel rounded-3xl p-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#FAF2E6] border border-[#9C6D3B]/20 text-[#9C6D3B] flex items-center justify-center shrink-0">
            <History className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[#1E1B1A]">Branch Activity History</h2>
            <p className="text-xs text-[#6E655F]">
              Chronological audit log derived from Firestore branches &amp; messages
            </p>
          </div>
        </div>

        <div className="inline-flex items-center p-1 bg-[#FAF6F0] border border-[#1E1B1A]/8 rounded-xl self-start sm:self-auto">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'messages', label: 'Messages' },
              { id: 'connectivity', label: 'Check-ins' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                filter === tab.id
                  ? 'bg-white text-[#1E1B1A] border border-[#9F6B74]/22 shadow-xs'
                  : 'text-[#6E655F] hover:text-[#1E1B1A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 divide-y divide-[#1E1B1A]/8 max-h-[320px] overflow-y-auto">
        {filteredEvents.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#6E655F]">
            No Firestore activity recorded for the selected filter yet.
          </p>
        ) : (
          filteredEvents.map((event) => {
            const toneText =
              event.badgeTone === 'sage'
                ? 'text-[#2B7A5B]'
                : event.badgeTone === 'rose'
                  ? 'text-[#9F6B74]'
                  : event.badgeTone === 'lavender'
                    ? 'text-[#7A5594]'
                    : 'text-[#6E655F]';

            return (
              <div key={event.id} className="py-3 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="mt-0.5 w-7 h-7 rounded-xl bg-white/85 border border-[#1E1B1A]/8 flex items-center justify-center shrink-0">
                    {event.category === 'messages' ? (
                      <MessageSquare className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
                    ) : event.badgeText === 'Registered' ? (
                      <Building2 className="w-3.5 h-3.5 text-[#6E655F]" aria-hidden="true" />
                    ) : (
                      <Radio className="w-3.5 h-3.5 text-[#2B7A5B]" aria-hidden="true" />
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[#1E1B1A] font-mono tabular-nums">
                        {event.title}
                      </span>
                      <span className="text-[#B8ADA5]" aria-hidden="true">
                        ·
                      </span>
                      <span className={`inline-flex items-center gap-1 font-medium ${toneText}`}>
                        {event.badgeTone === 'sage' && event.category === 'messages' && (
                          <CheckCheck className="w-3 h-3" aria-hidden="true" />
                        )}
                        {event.badgeText}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#5C534E] line-clamp-1">{event.detail}</p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p className="text-[11px] font-mono text-[#1E1B1A] tabular-nums">
                    {event.timeLabel}
                  </p>
                  <p className="text-[10px] font-mono text-[#7C736D] tabular-nums">
                    {event.relativeLabel}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
