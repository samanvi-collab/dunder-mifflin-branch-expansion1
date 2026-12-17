import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CheckCircle2, Send, WifiOff } from 'lucide-react';
import { sendBranchMessage } from '../services/messageService';
import type { Branch } from '../types/branch';
import { MESSAGE_SCHEMA_LIMITS, type BranchMessage } from '../types/message';

interface MessageComposerProps {
  senderBranch: Branch;
  branches: Branch[];
  userId: string;
  isOnline: boolean;
}

export function MessageComposer({
  senderBranch,
  branches,
  userId,
  isOnline,
}: MessageComposerProps) {
  const recipientOptions = useMemo(
    () => branches.filter((branch) => branch.branchId !== senderBranch.branchId),
    [branches, senderBranch.branchId]
  );

  const [recipientBranchId, setRecipientBranchId] = useState<string>(
    recipientOptions[0]?.branchId ?? ''
  );
  const [content, setContent] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastSentMessage, setLastSentMessage] = useState<BranchMessage | null>(null);

  useEffect(() => {
    const stillValid = recipientOptions.some((b) => b.branchId === recipientBranchId);
    if (!stillValid) {
      setRecipientBranchId(recipientOptions[0]?.branchId ?? '');
    }
  }, [recipientOptions, recipientBranchId]);

  const submitMessage = async () => {
    setErrorMessage(null);
    setLastSentMessage(null);

    if (!isOnline) {
      setErrorMessage('Connection offline. Your draft is preserved—retry once reconnected.');
      return;
    }

    if (!recipientBranchId || recipientBranchId === senderBranch.branchId) {
      setErrorMessage('Select a different recipient branch.');
      return;
    }

    setIsSending(true);
    try {
      const created = await sendBranchMessage(
        {
          senderBranchId: senderBranch.branchId,
          recipientBranchId,
          content,
        },
        userId
      );
      setLastSentMessage(created);
      setContent('');
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Unable to send message to Firestore.'
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await submitMessage();
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-6">
      <h2 className="text-lg font-semibold text-slate-900">Compose Branch Message</h2>
      <p className="mt-1 text-xs text-slate-500">
        Dispatch an inter-branch message stored directly in Firestore.
      </p>

      <form onSubmit={handleSubmit} className="mt-5 space-y-5">
        <div>
          <label className="block text-xs font-medium text-slate-500">Current Sender Branch</label>
          <div className="mt-1.5 px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-900 flex items-center justify-between gap-2">
            <span className="font-medium truncate">
              <span className="font-mono font-semibold tabular-nums">{senderBranch.branchId}</span>
              <span className="mx-1.5 text-slate-400" aria-hidden="true">
                ·
              </span>
              <span>{senderBranch.name}</span>
            </span>
            <span className="text-xs text-slate-500 shrink-0">{senderBranch.city}</span>
          </div>
        </div>

        <div>
          <label htmlFor="recipient-branch" className="block text-sm font-medium text-slate-800">
            Recipient branch
          </label>
          <select
            id="recipient-branch"
            value={recipientBranchId}
            onChange={(e) => setRecipientBranchId(e.target.value)}
            disabled={recipientOptions.length === 0 || isSending}
            required
            className="mt-1.5 w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
          >
            {recipientOptions.length === 0 ? (
              <option value="">No other branches available</option>
            ) : (
              recipientOptions.map((branch) => (
                <option key={branch.branchId} value={branch.branchId}>
                  {branch.branchId} — {branch.name} ({branch.city})
                </option>
              ))
            )}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="message-content" className="block text-sm font-medium text-slate-800">
              Message
            </label>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {content.trim().length} / {MESSAGE_SCHEMA_LIMITS.CONTENT_MAX_LENGTH}
            </span>
          </div>
          <textarea
            id="message-content"
            rows={4}
            required
            maxLength={MESSAGE_SCHEMA_LIMITS.CONTENT_MAX_LENGTH}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Write an operational update or dispatch note for the recipient branch..."
            className="mt-1.5 w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700 resize-y"
          />
        </div>

        {!isOnline && (
          <div
            role="status"
            className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-center gap-2 text-xs text-amber-900"
          >
            <WifiOff className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
            <span>You are currently offline. Reconnect to send new messages.</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-center justify-between gap-3 text-xs text-red-700"
          >
            <span>{errorMessage}</span>
            {isOnline && content.trim().length > 0 && (
              <button
                type="button"
                onClick={() => void submitMessage()}
                className="px-2.5 py-1 font-medium text-red-800 bg-white border border-red-300 rounded hover:bg-red-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {lastSentMessage && (
          <div
            role="status"
            className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg flex items-start gap-2.5 text-xs text-emerald-900"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold">
                Message stored in Firestore ({lastSentMessage.senderBranchId} →{' '}
                {lastSentMessage.recipientBranchId})
              </p>
              <p className="mt-0.5 text-emerald-800 font-mono truncate">
                ID: {lastSentMessage.messageId} · Status: {lastSentMessage.deliveryStatus}
              </p>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={isSending || recipientOptions.length === 0 || content.trim().length === 0}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
          {isSending ? 'Sending to Firestore...' : 'Send Message'}
        </button>
      </form>
    </section>
  );
}
