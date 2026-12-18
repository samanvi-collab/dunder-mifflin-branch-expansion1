import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Building2, Check, CheckCheck, MessageSquare, Send, WifiOff } from 'lucide-react';
import { sendBranchMessage } from '../services/messageService';
import type { Branch } from '../types/branch';
import {
  MESSAGE_SCHEMA_LIMITS,
  type BranchMessage,
  type DeliveryStatus,
  type ListenerConnectionState,
} from '../types/message';
import { formatMessageTime } from '../utils/timeFormat';

interface DashboardChatPanelProps {
  branches: Branch[];
  selectedBranch: Branch | null;
  userId: string;
  mergedMessages: BranchMessage[];
  receivedMessages?: BranchMessage[];
  isLoadingMessages: boolean;
  isOnline: boolean;
  connectionState: ListenerConnectionState;
  preferredRecipientId?: string | null;
  onSelectBranch: (branchId: string) => Promise<void>;
  onMessageVisible: (messageId: string) => Promise<void>;
}

function renderInlineStatus(status: DeliveryStatus) {
  if (status === 'read') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2B7A5B]">
        <CheckCheck className="w-3.5 h-3.5 text-[#2B7A5B]" aria-hidden="true" />
        Read
      </span>
    );
  }
  if (status === 'delivered') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7A5594]">
        <CheckCheck className="w-3.5 h-3.5 text-[#8A6A9E]" aria-hidden="true" />
        Delivered
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#7C736D]">
      <Check className="w-3.5 h-3.5" aria-hidden="true" />
      Sent
    </span>
  );
}

interface ChatBubbleRowProps {
  message: BranchMessage;
  currentBranchId: string;
  onMessageVisible: (messageId: string) => Promise<void>;
}

function ChatBubbleRow({ message, currentBranchId, onMessageVisible }: ChatBubbleRowProps) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const isOutgoing = message.senderBranchId === currentBranchId;
  const isIncomingUnread =
    message.recipientBranchId === currentBranchId &&
    message.senderBranchId !== currentBranchId &&
    message.deliveryStatus !== 'read';

  useEffect(() => {
    const element = rowRef.current;
    if (!element || !isIncomingUnread) return;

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
  }, [message.messageId, isIncomingUnread, onMessageVisible]);

  if (isOutgoing) {
    return (
      <div ref={rowRef} className="flex items-end justify-end gap-2.5">
        <div className="max-w-[82%] sm:max-w-[75%] flex flex-col items-end">
          <div className="flex items-center gap-2 text-[11px] text-[#7C736D] mb-1">
            <span className="font-semibold text-[#8A545E] font-mono tabular-nums">
              {message.senderBranchId} (You)
            </span>
            <span className="font-mono tabular-nums">{formatMessageTime(message.timestamp)}</span>
          </div>
          <div className="bg-gradient-to-br from-[#FBF0F2] via-[#F7E5E8] to-[#F3E9F4] border border-[#9F6B74]/24 text-[#1E1B1A] rounded-2xl rounded-br-sm px-4 py-2.5 shadow-[0_10px_22px_-16px_rgba(159,107,116,0.45)]">
            <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
              {message.content}
            </p>
            <div className="mt-1.5 flex items-center justify-end gap-2">
              <span className="text-[11px] text-[#7C736D] font-mono">
                → {message.recipientBranchId}
              </span>
              {renderInlineStatus(message.deliveryStatus)}
            </div>
          </div>
        </div>
        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#C89197] to-[#9F6B74] text-white flex items-center justify-center shrink-0 shadow-[0_6px_14px_-6px_rgba(159,107,116,0.55)]">
          <Building2 className="w-4 h-4" aria-hidden="true" />
        </div>
      </div>
    );
  }

  return (
    <div ref={rowRef} className="flex items-end justify-start gap-2.5">
      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#B8A5CA] to-[#8A6A9E] text-white flex items-center justify-center shrink-0 shadow-[0_6px_14px_-6px_rgba(138,106,158,0.5)]">
        <Building2 className="w-4 h-4" aria-hidden="true" />
      </div>
      <div className="max-w-[82%] sm:max-w-[75%] flex flex-col items-start">
        <div className="flex items-center gap-2 text-[11px] text-[#7C736D] mb-1">
          <span className="font-semibold text-[#6E5184] font-mono tabular-nums">
            {message.senderBranchId}
          </span>
          <span className="font-mono tabular-nums">{formatMessageTime(message.timestamp)}</span>
        </div>
        <div className="bg-gradient-to-br from-[#FFFFFF]/95 via-[#F7F3FB] to-[#F3EEF8] border border-[#8A6A9E]/20 text-[#1E1B1A] rounded-2xl rounded-bl-sm px-4 py-2.5 shadow-[0_10px_22px_-16px_rgba(138,106,158,0.3)]">
          <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
            {message.content}
          </p>
          <div className="mt-1.5 flex items-center justify-between gap-3">
            {renderInlineStatus(message.deliveryStatus)}
          </div>
        </div>
      </div>
    </div>
  );
}

export function DashboardChatPanel({
  branches,
  selectedBranch,
  userId,
  mergedMessages,
  receivedMessages = [],
  isLoadingMessages,
  isOnline,
  connectionState,
  preferredRecipientId,
  onSelectBranch,
  onMessageVisible,
}: DashboardChatPanelProps) {
  const recipientOptions = useMemo(() => {
    if (!selectedBranch) return branches;
    return branches.filter((b) => b.branchId !== selectedBranch.branchId);
  }, [branches, selectedBranch]);

  const [recipientBranchId, setRecipientBranchId] = useState<string>(
    recipientOptions[0]?.branchId ?? ''
  );
  const [content, setContent] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (
      preferredRecipientId &&
      recipientOptions.some((b) => b.branchId === preferredRecipientId)
    ) {
      setRecipientBranchId(preferredRecipientId);
    }
  }, [preferredRecipientId, recipientOptions]);

  useEffect(() => {
    const stillValid = recipientOptions.some((b) => b.branchId === recipientBranchId);
    if (!stillValid) {
      setRecipientBranchId(recipientOptions[0]?.branchId ?? '');
    }
  }, [recipientOptions, recipientBranchId]);

  const unreadBySender = useMemo(() => {
    const counts = new Map<string, number>();
    if (!selectedBranch) return counts;
    for (const msg of receivedMessages) {
      if (
        msg.recipientBranchId === selectedBranch.branchId &&
        msg.senderBranchId !== selectedBranch.branchId &&
        msg.deliveryStatus !== 'read'
      ) {
        counts.set(msg.senderBranchId, (counts.get(msg.senderBranchId) ?? 0) + 1);
      }
    }
    return counts;
  }, [receivedMessages, selectedBranch]);

  const threadMessages = useMemo(() => {
    if (!selectedBranch) return [];
    if (!recipientBranchId) return mergedMessages;
    return mergedMessages.filter(
      (msg) =>
        (msg.senderBranchId === selectedBranch.branchId &&
          msg.recipientBranchId === recipientBranchId) ||
        (msg.senderBranchId === recipientBranchId &&
          msg.recipientBranchId === selectedBranch.branchId)
    );
  }, [mergedMessages, selectedBranch, recipientBranchId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [threadMessages.length]);

  const submitMessage = async () => {
    if (!selectedBranch) return;
    setSendError(null);

    if (!isOnline) {
      setSendError('You are offline. Reconnect to send this message.');
      return;
    }

    if (!recipientBranchId || recipientBranchId === selectedBranch.branchId) {
      setSendError('Select a different recipient branch.');
      return;
    }

    setIsSending(true);
    try {
      await sendBranchMessage(
        {
          senderBranchId: selectedBranch.branchId,
          recipientBranchId,
          content,
        },
        userId
      );
      setContent('');
    } catch (error) {
      setSendError(error instanceof Error ? error.message : 'Unable to send message.');
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await submitMessage();
  };

  const statusBadge =
    connectionState === 'live' ? (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2B7A5B]">
        <span className="na-live-dot w-2 h-2 rounded-full bg-[#2B7A5B]" aria-hidden="true" />
        Live Stream
      </span>
    ) : connectionState === 'offline' ? (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B4691E]">
        <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
        Offline
      </span>
    ) : connectionState === 'error' ? (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B83B4B]">
        Error
      </span>
    ) : (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8A6A9E]">
        Syncing
      </span>
    );

  return (
    <section className="na-glass-panel rounded-3xl flex flex-col h-full min-h-[560px] overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-[#1E1B1A]/8 flex items-center justify-between gap-3 bg-white/45">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-2xl bg-[#FBF0F2] border border-[#9F6B74]/22 text-[#9F6B74] flex items-center justify-center shrink-0">
            <MessageSquare className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#1E1B1A] truncate">
              Branch Communication
            </h2>
            <p className="text-xs text-[#6E655F] truncate">
              Real-time messaging between branches
            </p>
          </div>
        </div>
        <div className="shrink-0">{statusBadge}</div>
      </div>

      {/* Sender & Recipient Selector Row */}
      <div className="px-5 py-3.5 border-b border-[#1E1B1A]/8 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#FAF6F0]/65">
        <div>
          <label htmlFor="chat-sender-branch" className="block text-xs font-medium text-[#5C534E]">
            Send message from:
          </label>
          <select
            id="chat-sender-branch"
            value={selectedBranch?.branchId ?? ''}
            onChange={(e) => {
              if (e.target.value) {
                void onSelectBranch(e.target.value);
              }
            }}
            className="mt-1 w-full px-3 py-2 text-xs font-medium na-input rounded-xl cursor-pointer"
          >
            {!selectedBranch && <option value="">Select sender branch...</option>}
            {branches.map((branch) => (
              <option key={branch.branchId} value={branch.branchId}>
                {branch.branchId} – {branch.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="chat-recipient-branch"
            className="block text-xs font-medium text-[#5C534E]"
          >
            To:
          </label>
          <select
            id="chat-recipient-branch"
            value={recipientBranchId}
            onChange={(e) => setRecipientBranchId(e.target.value)}
            disabled={!selectedBranch || recipientOptions.length === 0}
            className="mt-1 w-full px-3 py-2 text-xs font-medium na-input rounded-xl cursor-pointer disabled:opacity-50"
          >
            {recipientOptions.length === 0 ? (
              <option value="">No other branches available</option>
            ) : (
              recipientOptions.map((branch) => {
                const unread = unreadBySender.get(branch.branchId) ?? 0;
                return (
                  <option key={branch.branchId} value={branch.branchId}>
                    {branch.branchId} – {branch.name}
                    {unread > 0 ? ` (${unread} unread)` : ''}
                  </option>
                );
              })
            )}
          </select>
        </div>
      </div>

      {/* Real-Time Chat Messages Viewport */}
      <div className="flex-1 px-5 py-4 overflow-y-auto space-y-4 max-h-[420px] min-h-[280px] bg-gradient-to-b from-white/30 to-[#F9F4EE]/45">
        {!selectedBranch ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-10">
            <p className="text-sm font-medium text-[#1E1B1A]">No sender branch selected</p>
            <p className="mt-1 text-xs text-[#6E655F] max-w-xs">
              Select which branch this browser tab represents using the selector above to start
              real-time communication.
            </p>
          </div>
        ) : isLoadingMessages ? (
          <div className="space-y-3 py-4">
            <div className="h-16 w-2/3 bg-[#1E1B1A]/6 rounded-2xl animate-pulse" />
            <div className="h-16 w-2/3 ml-auto bg-[#FBF0F2] rounded-2xl animate-pulse" />
          </div>
        ) : threadMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-10">
            <p className="text-sm font-medium text-[#1E1B1A]">
              No messages between {selectedBranch.branchId} and {recipientBranchId || 'branches'} yet
            </p>
            <p className="mt-1 text-xs text-[#6E655F] max-w-xs">
              Send a message below to store it in Firestore and deliver it in real time.
            </p>
          </div>
        ) : (
          threadMessages.map((msg) => (
            <ChatBubbleRow
              key={msg.messageId}
              message={msg}
              currentBranchId={selectedBranch.branchId}
              onMessageVisible={onMessageVisible}
            />
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Error Notice */}
      {sendError && (
        <div
          role="alert"
          className="mx-5 mb-2 px-3 py-2 bg-[#FDEEEF] border border-[#B83B4B]/25 rounded-xl flex items-center justify-between gap-2 text-xs text-[#9C2A39]"
        >
          <span>{sendError}</span>
          {isOnline && content.trim().length > 0 && (
            <button
              type="button"
              onClick={() => void submitMessage()}
              className="px-2 py-0.5 font-medium bg-white border border-[#B83B4B]/25 rounded-md hover:bg-[#FAF7F2] cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Composer Footer */}
      <form
        onSubmit={handleSubmit}
        className="px-5 py-3.5 border-t border-[#1E1B1A]/8 flex items-center gap-2.5 bg-white/55"
      >
        <input
          type="text"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          maxLength={MESSAGE_SCHEMA_LIMITS.CONTENT_MAX_LENGTH}
          disabled={!selectedBranch || isSending || recipientOptions.length === 0}
          placeholder={
            selectedBranch
              ? 'Type a message...'
              : 'Select a sender branch above to type a message...'
          }
          aria-label="Message input"
          className="flex-1 min-w-0 px-3.5 py-2.5 text-sm na-input rounded-full disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={
            !selectedBranch ||
            isSending ||
            recipientOptions.length === 0 ||
            content.trim().length === 0
          }
          className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium text-white bg-[#1E1B1A] rounded-full hover:bg-[#352F2D] disabled:opacity-40 transition-all whitespace-nowrap shrink-0 shadow-[0_10px_22px_-12px_rgba(30,27,26,0.45)] cursor-pointer"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
          <span>{isSending ? 'Sending...' : 'Send'}</span>
        </button>
      </form>
    </section>
  );
}
