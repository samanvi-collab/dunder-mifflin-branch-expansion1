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
    <section className="na-glass-panel rounded-3xl p-6">
      <h2 className="text-lg font-semibold text-[#1E1B1A]">Compose Branch Message</h2>
      <p className="mt-1 text-xs text-[#6E655F]">
        Dispatch an inter-branch message stored directly in Firestore.
      </p>

      <form onSubmit={handleSubmit} className="mt-5 space-y-5">
        <div>
          <label className="block text-xs font-medium text-[#6E655F]">Current Sender Branch</label>
          <div className="na-glass-subpanel mt-1.5 px-3.5 py-2.5 rounded-2xl text-sm text-[#1E1B1A] flex items-center justify-between gap-2">
            <span className="font-medium truncate">
              <span className="font-mono font-semibold text-[#9F6B74] tabular-nums">
                {senderBranch.branchId}
              </span>
              <span className="mx-1.5 text-[#B8ADA5]" aria-hidden="true">
                ·
              </span>
              <span>{senderBranch.name}</span>
            </span>
            <span className="text-xs text-[#6E655F] shrink-0">{senderBranch.city}</span>
          </div>
        </div>

        <div>
          <label htmlFor="recipient-branch" className="block text-sm font-medium text-[#1E1B1A]">
            Recipient branch
          </label>
          <select
            id="recipient-branch"
            value={recipientBranchId}
            onChange={(e) => setRecipientBranchId(e.target.value)}
            disabled={recipientOptions.length === 0 || isSending}
            required
            className="na-input mt-1.5 w-full px-3.5 py-2.5 text-sm rounded-xl cursor-pointer"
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
            <label htmlFor="message-content" className="block text-sm font-medium text-[#1E1B1A]">
              Message
            </label>
            <span className="text-xs font-mono text-[#6E655F] tabular-nums">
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
            className="na-input mt-1.5 w-full px-3.5 py-2.5 text-sm rounded-2xl resize-y"
          />
        </div>

        {!isOnline && (
          <div
            role="status"
            className="p-3 bg-[#FAF2E6] border border-[#B4691E]/25 rounded-2xl flex items-center gap-2 text-xs text-[#9B5816]"
          >
            <WifiOff className="w-4 h-4 text-[#B4691E] shrink-0" aria-hidden="true" />
            <span>You are currently offline. Reconnect to send new messages.</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="p-3 bg-[#FDEEEF] border border-[#B83B4B]/25 rounded-2xl flex items-center justify-between gap-3 text-xs text-[#9C2A39]"
          >
            <span>{errorMessage}</span>
            {isOnline && content.trim().length > 0 && (
              <button
                type="button"
                onClick={() => void submitMessage()}
                className="px-2.5 py-1 font-medium text-[#9C2A39] bg-white border border-[#B83B4B]/25 rounded-full hover:bg-[#FAF7F2] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        )}

        {lastSentMessage && (
          <div
            role="status"
            className="p-3.5 bg-[#EFF7F2] border border-[#2B7A5B]/25 rounded-2xl flex items-start gap-2.5 text-xs text-[#1E1B1A]"
          >
            <CheckCircle2 className="w-4 h-4 text-[#2B7A5B] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold">
                Message stored in Firestore ({lastSentMessage.senderBranchId} →{' '}
                {lastSentMessage.recipientBranchId})
              </p>
              <p className="mt-0.5 text-[#5C534E] font-mono truncate">
                ID: {lastSentMessage.messageId} · Status: {lastSentMessage.deliveryStatus}
              </p>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={isSending || recipientOptions.length === 0 || content.trim().length === 0}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1E1B1A] rounded-full hover:bg-[#352F2D] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer shadow-[0_12px_24px_-12px_rgba(30,27,26,0.45)]"
        >
          <Send className="w-4 h-4" aria-hidden="true" />
          {isSending ? 'Sending to Firestore...' : 'Send Message'}
        </button>
      </form>
    </section>
  );
}
