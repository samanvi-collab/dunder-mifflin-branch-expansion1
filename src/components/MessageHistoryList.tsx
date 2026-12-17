import { useEffect, useRef } from 'react';
import { ArrowDownLeft, ArrowUpRight, Check, CheckCheck, Clock } from 'lucide-react';
import { formatFirestoreTimestamp } from './BranchCard';
import type { Branch } from '../types/branch';
import type { BranchMessage, DeliveryStatus } from '../types/message';

interface MessageHistoryListProps {
  messages: BranchMessage[];
  currentBranchId: string;
  branches: Branch[];
  isLoading: boolean;
  emptyTitle: string;
  emptyDescription: string;
  onMessageVisible: (messageId: string) => Promise<void>;
}

function renderStatusLabel(status: DeliveryStatus) {
  if (status === 'read') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#2B7A5B]">
        <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
        read
      </span>
    );
  }
  if (status === 'delivered') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#7A5594]">
        <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
        delivered
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#7C736D]">
      <Check className="w-3.5 h-3.5" aria-hidden="true" />
      sent
    </span>
  );
}

interface MessageItemRowProps {
  message: BranchMessage;
  currentBranchId: string;
  senderName?: string;
  recipientName?: string;
  onMessageVisible: (messageId: string) => Promise<void>;
}

function MessageItemRow({
  message,
  currentBranchId,
  senderName,
  recipientName,
  onMessageVisible,
}: MessageItemRowProps) {
  const rowRef = useRef<HTMLElement | null>(null);
  const isIncoming =
    message.recipientBranchId === currentBranchId &&
    message.senderBranchId !== currentBranchId;
  const shouldObserveRead = isIncoming && message.deliveryStatus !== 'read';

  useEffect(() => {
    const element = rowRef.current;
    if (!element || !shouldObserveRead) {
      return;
    }

    let isIntersecting = false;

    const triggerReadIfVisible = () => {
      if (isIntersecting && document.visibilityState === 'visible') {
        void onMessageVisible(message.messageId);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          isIntersecting = entry.isIntersecting && entry.intersectionRatio >= 0.5;
          triggerReadIfVisible();
        }
      },
      { threshold: 0.5 }
    );

    observer.observe(element);
    document.addEventListener('visibilitychange', triggerReadIfVisible);

    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', triggerReadIfVisible);
    };
  }, [message.messageId, shouldObserveRead, onMessageVisible]);

  return (
    <article
      ref={rowRef}
      className={`na-glass-subpanel rounded-2xl p-4 space-y-2.5 transition-colors ${
        isIncoming && message.deliveryStatus !== 'read'
          ? 'border-[#9F6B74]/35 bg-[#FBF0F2]/80'
          : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {isIncoming ? (
            <span className="inline-flex items-center gap-1 font-medium text-[#1E1B1A]">
              <ArrowDownLeft className="w-3.5 h-3.5 text-[#8A6A9E] shrink-0" aria-hidden="true" />
              From{' '}
              <span className="font-mono font-semibold text-[#6E5184] tabular-nums">
                {message.senderBranchId}
              </span>
              {senderName && <span className="text-[#6E655F] font-normal">({senderName})</span>}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 font-medium text-[#1E1B1A]">
              <ArrowUpRight className="w-3.5 h-3.5 text-[#9F6B74] shrink-0" aria-hidden="true" />
              To{' '}
              <span className="font-mono font-semibold text-[#9F6B74] tabular-nums">
                {message.recipientBranchId}
              </span>
              {recipientName && (
                <span className="text-[#6E655F] font-normal">({recipientName})</span>
              )}
            </span>
          )}

          <span className="text-[#B8ADA5]" aria-hidden="true">
            ·
          </span>
          {renderStatusLabel(message.deliveryStatus)}
        </div>

        <div className="inline-flex items-center gap-1 text-xs font-mono text-[#6E655F] tabular-nums shrink-0">
          <Clock className="w-3 h-3 text-[#8C827B]" aria-hidden="true" />
          <span>{formatFirestoreTimestamp(message.timestamp)}</span>
        </div>
      </div>

      <p className="text-sm text-[#1E1B1A] whitespace-pre-wrap break-words leading-relaxed">
        {message.content}
      </p>

      <div className="pt-2 border-t border-[#1E1B1A]/8 flex flex-wrap items-center justify-between gap-3 text-xs">
        <span className="font-mono text-[#6E655F] tabular-nums truncate">
          {message.senderBranchId} → {message.recipientBranchId} · {message.messageId}
        </span>
      </div>
    </article>
  );
}

export function MessageHistoryList({
  messages,
  currentBranchId,
  branches,
  isLoading,
  emptyTitle,
  emptyDescription,
  onMessageVisible,
}: MessageHistoryListProps) {
  const branchNameLookup = new Map(branches.map((b) => [b.branchId, b.name]));

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((slot) => (
          <div key={slot} className="na-glass-subpanel rounded-2xl p-4 h-24 animate-pulse">
            <div className="h-3.5 w-40 bg-[#1E1B1A]/10 rounded" />
            <div className="mt-3 h-4 w-3/4 bg-[#1E1B1A]/8 rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="na-glass-subpanel rounded-2xl p-10 text-center">
        <p className="text-sm font-medium text-[#1E1B1A]">{emptyTitle}</p>
        <p className="mt-1 text-xs text-[#6E655F]">{emptyDescription}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {messages.map((msg) => (
        <MessageItemRow
          key={msg.messageId}
          message={msg}
          currentBranchId={currentBranchId}
          senderName={branchNameLookup.get(msg.senderBranchId)}
          recipientName={branchNameLookup.get(msg.recipientBranchId)}
          onMessageVisible={onMessageVisible}
        />
      ))}
    </div>
  );
}
