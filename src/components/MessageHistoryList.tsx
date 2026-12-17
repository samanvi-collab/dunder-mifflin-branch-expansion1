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
      <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-700">
        <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
        read
      </span>
    );
  }
  if (status === 'delivered') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
        <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
        delivered
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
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
      className={`bg-white border rounded-lg p-4 space-y-2.5 ${
        isIncoming && message.deliveryStatus !== 'read'
          ? 'border-blue-300'
          : 'border-slate-200'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {isIncoming ? (
            <span className="inline-flex items-center gap-1 font-medium text-slate-900">
              <ArrowDownLeft className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
              From{' '}
              <span className="font-mono font-semibold tabular-nums">
                {message.senderBranchId}
              </span>
              {senderName && <span className="text-slate-500 font-normal">({senderName})</span>}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 font-medium text-slate-900">
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-600 shrink-0" aria-hidden="true" />
              To{' '}
              <span className="font-mono font-semibold tabular-nums">
                {message.recipientBranchId}
              </span>
              {recipientName && (
                <span className="text-slate-500 font-normal">({recipientName})</span>
              )}
            </span>
          )}

          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          {renderStatusLabel(message.deliveryStatus)}
        </div>

        <div className="inline-flex items-center gap-1 text-xs font-mono text-slate-500 tabular-nums shrink-0">
          <Clock className="w-3 h-3 text-slate-400" aria-hidden="true" />
          <span>{formatFirestoreTimestamp(message.timestamp)}</span>
        </div>
      </div>

      <p className="text-sm text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
        {message.content}
      </p>

      <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
        <span className="font-mono text-slate-400 tabular-nums truncate">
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
          <div key={slot} className="border border-slate-200 rounded-lg p-4 h-24 animate-pulse">
            <div className="h-3.5 w-40 bg-slate-200 rounded" />
            <div className="mt-3 h-4 w-3/4 bg-slate-100 rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (messages.length === 0) {
    return (
      <div className="border border-slate-200 rounded-lg p-10 text-center">
        <p className="text-sm font-medium text-slate-900">{emptyTitle}</p>
        <p className="mt-1 text-xs text-slate-500">{emptyDescription}</p>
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
