import { AlertTriangle, Bell, BellRing, CheckCheck, MessageSquare, WifiOff } from 'lucide-react';
import {
  filterUnifiedAlertsByBranch,
  type UnifiedAlertItem,
} from '../services/unifiedAlertService';
import type { DashboardSection } from '../types/branch';
import type { BranchMessage, ListenerConnectionState } from '../types/message';
import { formatRelativeTimestamp } from '../utils/timeFormat';

interface NotificationPanelProps {
  selectedBranchId: string | null;
  receivedMessages: BranchMessage[];
  unreadCount: number;
  unifiedAlerts?: UnifiedAlertItem[];
  connectionState: ListenerConnectionState;
  listenerError: string | null;
  usingFallbackQuery: boolean;
  onMarkMessageAsRead: (messageId: string) => Promise<void>;
  onAcknowledgeUnifiedAlert?: (item: UnifiedAlertItem) => void;
  onNavigate: (section: DashboardSection) => void;
  onClose: () => void;
  onSelectThreadPartner?: (branchId: string) => void;
}

export function NotificationPanel({
  selectedBranchId,
  receivedMessages,
  unreadCount,
  unifiedAlerts = [],
  connectionState,
  listenerError,
  usingFallbackQuery,
  onMarkMessageAsRead,
  onAcknowledgeUnifiedAlert,
  onNavigate,
  onClose,
  onSelectThreadPartner,
}: NotificationPanelProps) {
  const unreadMessages = receivedMessages.filter(
    (msg) =>
      selectedBranchId &&
      msg.recipientBranchId === selectedBranchId &&
      msg.senderBranchId !== selectedBranchId &&
      msg.deliveryStatus !== 'read'
  );

  const recentIncoming = receivedMessages.slice(0, 4);

  const scopedUnackedAlerts = filterUnifiedAlertsByBranch(
    unifiedAlerts,
    selectedBranchId ?? 'ALL'
  )
    .filter((a) => !a.acknowledged)
    .slice(0, 4);

  const handleMarkAllRead = async () => {
    await Promise.all(unreadMessages.map((msg) => onMarkMessageAsRead(msg.messageId)));
  };

  return (
    <div
      role="dialog"
      aria-label="Notifications"
      className="absolute right-0 mt-2 w-80 sm:w-96 na-glass-panel rounded-3xl z-40 overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[#1E1B1A]/[0.08] flex items-center justify-between gap-2 bg-white/60">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-[#9F6B74]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-[#1E1B1A]">Notifications</h3>
          {unreadCount > 0 && (
            <span className="text-xs font-mono font-semibold text-[#B83B4B] tabular-nums">
              · {unreadCount} msgs
            </span>
          )}
          {scopedUnackedAlerts.length > 0 && (
            <span className="text-xs font-mono font-semibold text-[#9B5E16] tabular-nums">
              · {scopedUnackedAlerts.length} alerts
            </span>
          )}
        </div>

        {unreadMessages.length > 0 && (
          <button
            type="button"
            onClick={() => void handleMarkAllRead()}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#8A5A62] hover:text-[#1E1B1A] cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Mark all read
          </button>
        )}
      </div>

      {/* System / Connectivity Alerts */}
      {(connectionState === 'offline' || listenerError || usingFallbackQuery) && (
        <div className="px-4 py-2.5 bg-[#FDF5E9] border-b border-[#EBD6B6] space-y-1.5">
          {connectionState === 'offline' && (
            <div className="flex items-start gap-2 text-xs text-[#8A5012]">
              <WifiOff className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
              <span>Browser is offline. Firestore updates will resume when reconnected.</span>
            </div>
          )}
          {listenerError && (
            <div className="flex items-start gap-2 text-xs text-[#9C2F3F]">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{listenerError}</span>
            </div>
          )}
          {usingFallbackQuery && !listenerError && (
            <div className="flex items-start gap-2 text-[11px] text-[#7A5220]">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                Using single-field query fallback (composite Firestore indexes not yet deployed).
              </span>
            </div>
          )}
        </div>
      )}

      {/* Unified Smart Office & Resource Alerts Preview */}
      {scopedUnackedAlerts.length > 0 && (
        <div className="border-b border-[#1E1B1A]/[0.08] bg-[#FBF4EB]/80">
          <div className="px-4 py-2 flex items-center justify-between text-[11px] font-semibold text-[#8A5012]">
            <span className="inline-flex items-center gap-1.5">
              <BellRing className="w-3.5 h-3.5 text-[#B4691E]" aria-hidden="true" />
              Smart Office &amp; Resource Alerts
            </span>
            <button
              type="button"
              onClick={() => {
                onNavigate('alerts');
                onClose();
              }}
              className="text-[#8A5A62] hover:text-[#1E1B1A] cursor-pointer"
            >
              View All
            </button>
          </div>
          <div className="divide-y divide-[#1E1B1A]/[0.07]">
            {scopedUnackedAlerts.map((alert) => (
              <div key={alert.id} className="px-4 py-2 flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onNavigate(alert.navigateTo);
                    onClose();
                  }}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <p className="text-xs font-semibold text-[#1E1B1A] truncate">{alert.title}</p>
                  <p className="text-[11px] text-[#6E6560] truncate">
                    {alert.category} · {alert.branchId}
                  </p>
                </button>
                {onAcknowledgeUnifiedAlert && (
                  <button
                    type="button"
                    onClick={() => onAcknowledgeUnifiedAlert(alert)}
                    className="px-2.5 py-0.5 text-[10px] font-medium text-[#1E1B1A] bg-white border border-[#1E1B1A]/15 rounded-full hover:bg-[#F5ECE8] shrink-0 cursor-pointer"
                  >
                    Ack
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Incoming Messages List */}
      <div className="max-h-72 overflow-y-auto divide-y divide-[#1E1B1A]/[0.07]">
        {!selectedBranchId ? (
          <div className="p-5 text-center space-y-2">
            <p className="text-xs font-medium text-[#1E1B1A]">No tab branch assigned</p>
            <p className="text-[11px] text-[#6E6560]">
              Select a branch identity to receive real-time branch notifications.
            </p>
            <button
              type="button"
              onClick={() => {
                onNavigate('select');
                onClose();
              }}
              className="mt-1 px-4 py-1.5 text-xs font-medium text-white bg-[#1E1B1A] rounded-full hover:bg-[#352F2D] cursor-pointer"
            >
              Select Branch
            </button>
          </div>
        ) : recentIncoming.length === 0 ? (
          <div className="p-5 text-center">
            <MessageSquare className="w-6 h-6 text-[#A39892] mx-auto mb-2" aria-hidden="true" />
            <p className="text-xs font-medium text-[#1E1B1A]">All messages caught up</p>
            <p className="mt-0.5 text-[11px] text-[#6E6560]">
              No incoming messages for{' '}
              <span className="font-mono text-[#1E1B1A]">{selectedBranchId}</span> yet.
            </p>
          </div>
        ) : (
          recentIncoming.map((msg) => {
            const isUnread = msg.deliveryStatus !== 'read';
            return (
              <button
                key={msg.messageId}
                type="button"
                onClick={() => {
                  if (isUnread) {
                    void onMarkMessageAsRead(msg.messageId);
                  }
                  if (onSelectThreadPartner) {
                    onSelectThreadPartner(msg.senderBranchId);
                  }
                  onNavigate('messages');
                  onClose();
                }}
                className={`w-full px-4 py-3 text-left flex items-start gap-3 hover:bg-[#F7EFEA]/70 transition-colors cursor-pointer ${
                  isUnread ? 'bg-[#F8ECEE]/60' : ''
                }`}
              >
                <span
                  className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                    isUnread ? 'bg-[#9F6B74]' : 'bg-[#D0C6C0]'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1E1B1A] font-mono tabular-nums">
                      From {msg.senderBranchId}
                    </span>
                    <span className="text-[10px] text-[#7D6C69] font-mono tabular-nums shrink-0">
                      {formatRelativeTimestamp(msg.timestamp)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#4A423E] line-clamp-2">{msg.content}</p>
                  <span className="mt-1 inline-block text-[10px] font-medium text-[#7D6C69] capitalize">
                    Status: {msg.deliveryStatus}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>

      <div className="px-4 py-2.5 border-t border-[#1E1B1A]/[0.08] bg-white/55 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              onNavigate('messages');
              onClose();
            }}
            className="text-xs font-medium text-[#8A5A62] hover:text-[#1E1B1A] cursor-pointer"
          >
            Messages
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('alerts');
              onClose();
            }}
            className="text-xs font-medium text-[#7C6294] hover:text-[#1E1B1A] cursor-pointer"
          >
            Alert Center
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-[#6E6560] hover:text-[#1E1B1A] cursor-pointer"
        >
          Close
        </button>
      </div>
    </div>
  );
}
