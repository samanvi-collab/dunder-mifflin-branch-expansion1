import { useMemo, useState } from 'react';
import { AlertCircle, ArrowLeftRight, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { MessageComposer } from '../components/MessageComposer';
import { MessageHistoryList } from '../components/MessageHistoryList';
import type { UseBranchMessagesResult } from '../hooks/useBranchMessages';
import type { Branch, DashboardSection } from '../types/branch';

interface MessagesPageProps {
  selectedBranch: Branch | null;
  branches: Branch[];
  userId: string;
  messageState: UseBranchMessagesResult;
  onNavigate: (section: DashboardSection) => void;
}

type HistoryBox = 'all' | 'received' | 'sent';

export function MessagesPage({
  selectedBranch,
  branches,
  userId,
  messageState,
  onNavigate,
}: MessagesPageProps) {
  const [activeBox, setActiveBox] = useState<HistoryBox>('all');
  const [partnerFilter, setPartnerFilter] = useState<string>('ALL');

  const currentBranchId = selectedBranch?.branchId ?? null;

  const {
    receivedMessages,
    sentMessages,
    mergedMessages,
    isLoading,
    isOnline,
    fromCache,
    usingFallbackQuery,
    connectionState,
    listenerError,
    reconnectListeners,
    markMessageAsRead,
  } = messageState;

  const displayedMessages = useMemo(() => {
    const source =
      activeBox === 'received'
        ? receivedMessages
        : activeBox === 'sent'
          ? sentMessages
          : mergedMessages;

    if (partnerFilter === 'ALL' || !currentBranchId) {
      return source;
    }

    return source.filter(
      (msg) =>
        (msg.senderBranchId === currentBranchId && msg.recipientBranchId === partnerFilter) ||
        (msg.recipientBranchId === currentBranchId && msg.senderBranchId === partnerFilter)
    );
  }, [activeBox, receivedMessages, sentMessages, mergedMessages, partnerFilter, currentBranchId]);

  const otherBranches = useMemo(
    () => branches.filter((b) => b.branchId !== currentBranchId),
    [branches, currentBranchId]
  );

  if (!selectedBranch) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[#1E1B1A]">
            Branch Messaging
          </h1>
          <p className="mt-1 text-sm text-[#5C534E]">
            Real-time inter-branch messaging backed by Firebase Firestore listeners.
          </p>
        </div>

        <section className="na-glass-panel rounded-3xl p-8 max-w-xl">
          <h2 className="text-lg font-semibold text-[#1E1B1A]">
            Assign a branch identity to this tab first
          </h2>
          <p className="mt-2 text-sm text-[#5C534E] leading-relaxed">
            Every message requires an active sender branch. Select which branch this browser tab
            represents before composing or receiving real-time messages.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('select')}
            className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E1B1A] rounded-full hover:bg-[#352F2D] transition-colors whitespace-nowrap cursor-pointer"
          >
            <ArrowLeftRight className="w-4 h-4" aria-hidden="true" />
            Select Branch for This Tab
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[#1E1B1A]">
            Branch-to-Branch Messaging
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-[#5C534E]">
            <span>
              Operating as{' '}
              <span className="font-mono font-semibold text-[#9F6B74] tabular-nums">
                {selectedBranch.branchId}
              </span>{' '}
              ({selectedBranch.name})
            </span>
            <span className="text-[#B8ADA5]" aria-hidden="true">
              ·
            </span>
            {connectionState === 'offline' ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B4691E]">
                <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                Offline (cached view)
              </span>
            ) : connectionState === 'error' ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B83B4B]">
                <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                Listener interrupted
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2B7A5B]">
                <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
                {fromCache ? 'Syncing Firestore cache...' : 'Real-time listeners active'}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={reconnectListeners}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#1E1B1A] bg-white/85 border border-[#1E1B1A]/12 rounded-full hover:border-[#9F6B74]/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
            Reconnect Listeners
          </button>
          <button
            type="button"
            onClick={() => onNavigate('select')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#1E1B1A] bg-white/85 border border-[#1E1B1A]/12 rounded-full hover:border-[#9F6B74]/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#8A6A9E]" aria-hidden="true" />
            Switch Sender Branch
          </button>
        </div>
      </div>

      {!isOnline && (
        <div
          role="alert"
          className="p-4 bg-[#FAF2E6] border border-[#B4691E]/25 rounded-3xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-[#9B5816]"
        >
          <div className="flex items-start gap-2.5">
            <WifiOff className="w-4 h-4 text-[#B4691E] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold">Internet connection lost</p>
              <p className="mt-0.5 text-[#7C5221]">
                Real-time Firestore sync is paused. Listeners will recover automatically when your
                connection returns.
              </p>
            </div>
          </div>
        </div>
      )}

      {listenerError && (
        <div
          role="alert"
          className="p-4 bg-[#FDEEEF] border border-[#B83B4B]/25 rounded-3xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-[#9C2A39]"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-[#B83B4B] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold">Real-time listener error</p>
              <p className="mt-0.5">{listenerError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={reconnectListeners}
            className="px-3.5 py-1.5 font-medium text-[#9C2A39] bg-white border border-[#B83B4B]/25 rounded-full hover:bg-[#FAF7F2] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Retry Connection
          </button>
        </div>
      )}

      {usingFallbackQuery && (
        <div className="p-3.5 na-glass-subpanel rounded-2xl text-xs text-[#5C534E]">
          Composite indexes from <span className="font-mono text-[#9F6B74]">firestore.indexes.json</span>{' '}
          are not deployed yet on this project; using single-field real-time listeners with
          client-side chronological sorting.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5">
          <MessageComposer
            senderBranch={selectedBranch}
            branches={branches}
            userId={userId}
            isOnline={isOnline}
          />
        </div>

        <section className="lg:col-span-7 na-glass-panel rounded-3xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#FAF6F0] border border-[#1E1B1A]/8 rounded-xl w-fit">
              <button
                type="button"
                onClick={() => setActiveBox('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  activeBox === 'all'
                    ? 'bg-white text-[#1E1B1A] border border-[#9F6B74]/22 shadow-xs'
                    : 'text-[#6E655F] hover:text-[#1E1B1A]'
                }`}
              >
                Chronological ({mergedMessages.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveBox('received')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  activeBox === 'received'
                    ? 'bg-white text-[#1E1B1A] border border-[#9F6B74]/22 shadow-xs'
                    : 'text-[#6E655F] hover:text-[#1E1B1A]'
                }`}
              >
                Received ({receivedMessages.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveBox('sent')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  activeBox === 'sent'
                    ? 'bg-white text-[#1E1B1A] border border-[#9F6B74]/22 shadow-xs'
                    : 'text-[#6E655F] hover:text-[#1E1B1A]'
                }`}
              >
                Sent ({sentMessages.length})
              </button>
            </div>

            <select
              value={partnerFilter}
              onChange={(e) => setPartnerFilter(e.target.value)}
              aria-label="Filter by partner branch"
              className="na-input px-3 py-1.5 text-xs rounded-xl cursor-pointer"
            >
              <option value="ALL">All branches</option>
              {otherBranches.map((b) => (
                <option key={b.branchId} value={b.branchId}>
                  {b.branchId} — {b.name}
                </option>
              ))}
            </select>
          </div>

          <MessageHistoryList
            messages={displayedMessages}
            currentBranchId={selectedBranch.branchId}
            branches={branches}
            isLoading={isLoading}
            onMessageVisible={markMessageAsRead}
            emptyTitle={
              activeBox === 'received'
                ? `No messages received at ${selectedBranch.branchId}`
                : activeBox === 'sent'
                  ? `No messages sent from ${selectedBranch.branchId}`
                  : `No message history for ${selectedBranch.branchId}`
            }
            emptyDescription="Messages sent between branches via Firestore will appear here automatically in real time."
          />
        </section>
      </div>
    </div>
  );
}
