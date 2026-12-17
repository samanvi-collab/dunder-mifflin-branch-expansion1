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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Branch Messaging</h1>
          <p className="mt-1 text-sm text-slate-600">
            Real-time inter-branch messaging backed by Firebase Firestore listeners.
          </p>
        </div>

        <section className="bg-white border border-slate-200 rounded-xl p-8 max-w-xl">
          <h2 className="text-lg font-semibold text-slate-900">
            Assign a branch identity to this tab first
          </h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Every message requires an active sender branch. Select which branch this browser tab
            represents before composing or receiving real-time messages.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('select')}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap cursor-pointer"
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Branch-to-Branch Messaging
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-slate-600">
            <span>
              Operating as{' '}
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {selectedBranch.branchId}
              </span>{' '}
              ({selectedBranch.name})
            </span>
            <span className="text-slate-300" aria-hidden="true">
              ·
            </span>
            {connectionState === 'offline' ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                Offline (cached view)
              </span>
            ) : connectionState === 'error' ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
                <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                Listener interrupted
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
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
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Reconnect Listeners
          </button>
          <button
            type="button"
            onClick={() => onNavigate('select')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" aria-hidden="true" />
            Switch Sender Branch
          </button>
        </div>
      </div>

      {!isOnline && (
        <div
          role="alert"
          className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-amber-900"
        >
          <div className="flex items-start gap-2.5">
            <WifiOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold">Internet connection lost</p>
              <p className="mt-0.5 text-amber-800">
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
          className="p-4 bg-red-50 border border-red-200 rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-red-800"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold">Real-time listener error</p>
              <p className="mt-0.5">{listenerError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={reconnectListeners}
            className="px-3 py-1.5 font-medium text-red-900 bg-white border border-red-300 rounded-lg hover:bg-red-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Retry Connection
          </button>
        </div>
      )}

      {usingFallbackQuery && (
        <div className="p-3.5 bg-slate-100 border border-slate-200 rounded-xl text-xs text-slate-700">
          Composite indexes from <span className="font-mono">firestore.indexes.json</span> are not
          deployed yet on this project; using single-field real-time listeners with client-side
          chronological sorting.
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

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setActiveBox('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  activeBox === 'all'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Chronological ({mergedMessages.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveBox('received')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  activeBox === 'received'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Received ({receivedMessages.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveBox('sent')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  activeBox === 'sent'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sent ({sentMessages.length})
              </button>
            </div>

            <select
              value={partnerFilter}
              onChange={(e) => setPartnerFilter(e.target.value)}
              aria-label="Filter by partner branch"
              className="px-3 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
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
