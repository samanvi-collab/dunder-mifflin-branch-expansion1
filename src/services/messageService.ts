import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  type FirestoreError,
  type QuerySnapshot,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { OperationType } from '../types/branch';
import {
  DELIVERY_STATUS_ORDER,
  MESSAGE_SCHEMA_LIMITS,
  type BranchMessage,
  type DeliveryStatus,
  type SendBranchMessageInput,
} from '../types/message';
import { handleFirestoreError } from './firestoreError';

const MESSAGES_COLLECTION = 'messages';
const MESSAGE_QUERY_LIMIT = 100;

export function getMessageTimestampMs(message: BranchMessage): number {
  if (message.timestamp && typeof message.timestamp.toMillis === 'function') {
    return message.timestamp.toMillis();
  }
  // Pending serverTimestamp() writes on the local client should sort as newest.
  return Number.MAX_SAFE_INTEGER;
}

/**
 * Merges received and sent message arrays, deduplicates by messageId,
 * and sorts chronologically (oldest -> newest) using timestamp.
 */
export function mergeAndSortMessagesChronologically(
  received: BranchMessage[],
  sent: BranchMessage[]
): BranchMessage[] {
  const byId = new Map<string, BranchMessage>();

  for (const msg of received) {
    byId.set(msg.messageId, msg);
  }
  for (const msg of sent) {
    const existing = byId.get(msg.messageId);
    if (!existing) {
      byId.set(msg.messageId, msg);
    } else {
      // Keep whichever record has the latest deliveryStatus or resolved server timestamp.
      const existingRank = DELIVERY_STATUS_ORDER[existing.deliveryStatus] ?? 0;
      const incomingRank = DELIVERY_STATUS_ORDER[msg.deliveryStatus] ?? 0;
      if (incomingRank > existingRank || (!existing.timestamp && msg.timestamp)) {
        byId.set(msg.messageId, msg);
      }
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    const aMs = getMessageTimestampMs(a);
    const bMs = getMessageTimestampMs(b);
    if (aMs !== bMs) return aMs - bMs;
    return a.messageId.localeCompare(b.messageId);
  });
}

export function validateMessageInput(input: SendBranchMessageInput): {
  senderBranchId: string;
  recipientBranchId: string;
  content: string;
} {
  const senderBranchId = input.senderBranchId.trim().toUpperCase();
  const recipientBranchId = input.recipientBranchId.trim().toUpperCase();
  const content = input.content.trim();

  if (!MESSAGE_SCHEMA_LIMITS.BRANCH_ID_PATTERN.test(senderBranchId)) {
    throw new Error('Select a valid sender branch before sending a message.');
  }

  if (!MESSAGE_SCHEMA_LIMITS.BRANCH_ID_PATTERN.test(recipientBranchId)) {
    throw new Error('Select a valid recipient branch.');
  }

  if (senderBranchId === recipientBranchId) {
    throw new Error('Sender and recipient branch cannot be the same.');
  }

  if (
    content.length < MESSAGE_SCHEMA_LIMITS.CONTENT_MIN_LENGTH ||
    content.length > MESSAGE_SCHEMA_LIMITS.CONTENT_MAX_LENGTH
  ) {
    throw new Error(
      `Message content must be between ${MESSAGE_SCHEMA_LIMITS.CONTENT_MIN_LENGTH} and ${MESSAGE_SCHEMA_LIMITS.CONTENT_MAX_LENGTH} characters.`
    );
  }

  return { senderBranchId, recipientBranchId, content };
}

/**
 * Sends a branch-to-branch message to Firestore with server timestamp and initial deliveryStatus = 'sent'.
 */
export async function sendBranchMessage(
  input: SendBranchMessageInput,
  uid: string
): Promise<BranchMessage> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('You appear to be offline. Reconnect to the internet before sending.');
  }

  const { senderBranchId, recipientBranchId, content } = validateMessageInput(input);
  const messageRef = doc(collection(db, MESSAGES_COLLECTION));
  const messageId = messageRef.id;

  try {
    await setDoc(messageRef, {
      messageId,
      senderBranchId,
      recipientBranchId,
      content,
      timestamp: serverTimestamp(),
      deliveryStatus: 'sent',
      createdBy: uid,
    });

    return {
      messageId,
      senderBranchId,
      recipientBranchId,
      content,
      timestamp: null,
      deliveryStatus: 'sent',
      createdBy: uid,
    };
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (code === 'permission-denied') {
      handleFirestoreError(error, OperationType.CREATE, `${MESSAGES_COLLECTION}/${messageId}`);
    }
    if (code === 'unavailable') {
      throw new Error('Network unavailable. Unable to reach Firestore to send the message.');
    }
    throw error instanceof Error ? error : new Error('Failed to send message to Firestore.');
  }
}

export interface ListenerUpdateMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
  usingFallbackQuery: boolean;
}

function subscribeWithIndexFallback(
  field: 'recipientBranchId' | 'senderBranchId',
  branchId: string,
  onUpdate: (messages: BranchMessage[], meta: ListenerUpdateMeta) => void,
  onError: (error: FirestoreError | Error) => void
): Unsubscribe {
  let activeUnsub: Unsubscribe | null = null;
  let disposed = false;

  const mapSnapshot = (
    snapshot: QuerySnapshot<DocumentData>,
    usingFallbackQuery: boolean
  ) => {
    const items = snapshot.docs.map((docSnap) => docSnap.data() as BranchMessage);
    const sorted = [...items].sort((a, b) => {
      const aMs = getMessageTimestampMs(a);
      const bMs = getMessageTimestampMs(b);
      if (aMs !== bMs) return aMs - bMs;
      return a.messageId.localeCompare(b.messageId);
    });
    onUpdate(sorted, {
      fromCache: snapshot.metadata.fromCache,
      hasPendingWrites: snapshot.metadata.hasPendingWrites,
      usingFallbackQuery,
    });
  };

  const attachFallbackListener = () => {
    if (disposed) return;
    const fallbackQuery = query(
      collection(db, MESSAGES_COLLECTION),
      where(field, '==', branchId),
      limit(MESSAGE_QUERY_LIMIT)
    );
    activeUnsub = onSnapshot(
      fallbackQuery,
      { includeMetadataChanges: true },
      (snapshot) => mapSnapshot(snapshot, true),
      (error) => {
        if (error.code === 'permission-denied') {
          try {
            handleFirestoreError(error, OperationType.LIST, MESSAGES_COLLECTION);
          } catch (wrapped) {
            onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
          return;
        }
        onError(error);
      }
    );
  };

  const indexedQuery = query(
    collection(db, MESSAGES_COLLECTION),
    where(field, '==', branchId),
    orderBy('timestamp', 'desc'),
    limit(MESSAGE_QUERY_LIMIT)
  );

  activeUnsub = onSnapshot(
    indexedQuery,
    { includeMetadataChanges: true },
    (snapshot) => mapSnapshot(snapshot, false),
    (error) => {
      if (error.code === 'failed-precondition') {
        console.warn(
          `Firestore composite index for (${field}, timestamp) is not yet built. Falling back to single-field query.`,
          error.message
        );
        if (activeUnsub) {
          activeUnsub();
          activeUnsub = null;
        }
        attachFallbackListener();
        return;
      }
      if (error.code === 'permission-denied') {
        try {
          handleFirestoreError(error, OperationType.LIST, MESSAGES_COLLECTION);
        } catch (wrapped) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
        return;
      }
      onError(error);
    }
  );

  return () => {
    disposed = true;
    if (activeUnsub) {
      activeUnsub();
      activeUnsub = null;
    }
  };
}

/**
 * Listener 1: Real-time subscription to messages addressed to the selected branch.
 */
export function subscribeToReceivedMessages(
  branchId: string,
  onUpdate: (messages: BranchMessage[], meta: ListenerUpdateMeta) => void,
  onError: (error: FirestoreError | Error) => void
): Unsubscribe {
  return subscribeWithIndexFallback('recipientBranchId', branchId, onUpdate, onError);
}

/**
 * Listener 2: Real-time subscription to messages sent by the selected branch.
 */
export function subscribeToSentMessages(
  branchId: string,
  onUpdate: (messages: BranchMessage[], meta: ListenerUpdateMeta) => void,
  onError: (error: FirestoreError | Error) => void
): Unsubscribe {
  return subscribeWithIndexFallback('senderBranchId', branchId, onUpdate, onError);
}

/**
 * Atomically transitions message deliveryStatus forward (sent -> delivered -> read)
 * inside a Firestore transaction, enforcing recipient-only ownership and preventing
 * race conditions or backward overwrites.
 */
export async function transitionMessageDeliveryStatus(
  messageId: string,
  actingBranchId: string,
  targetStatus: Extract<DeliveryStatus, 'delivered' | 'read'>
): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }

  const messageRef = doc(db, MESSAGES_COLLECTION, messageId);
  const path = `${MESSAGES_COLLECTION}/${messageId}`;

  try {
    const updated = await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(messageRef);
      if (!snap.exists()) {
        return false;
      }

      const data = snap.data() as BranchMessage;

      // Only the recipient branch client may advance deliveryStatus; never the sender.
      if (data.recipientBranchId !== actingBranchId || data.senderBranchId === actingBranchId) {
        return false;
      }

      const currentRank = DELIVERY_STATUS_ORDER[data.deliveryStatus] ?? 0;
      const targetRank = DELIVERY_STATUS_ORDER[targetStatus];

      // Never overwrite a later status with an earlier or equal status.
      if (currentRank >= targetRank) {
        return false;
      }

      transaction.update(messageRef, {
        deliveryStatus: targetStatus,
      });
      return true;
    });

    return updated;
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    if (code === 'permission-denied') {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
    throw error instanceof Error ? error : new Error('Unable to update delivery status.');
  }
}
