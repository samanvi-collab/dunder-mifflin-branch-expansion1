import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  mergeAndSortMessagesChronologically,
  subscribeToReceivedMessages,
  subscribeToSentMessages,
  transitionMessageDeliveryStatus,
} from '../services/messageService';
import type { BranchMessage, ListenerConnectionState } from '../types/message';

interface UseBranchMessagesOptions {
  selectedBranchId: string | null;
  isAuthenticated: boolean;
}

export interface UseBranchMessagesResult {
  receivedMessages: BranchMessage[];
  sentMessages: BranchMessage[];
  mergedMessages: BranchMessage[];
  unreadCount: number;
  isLoading: boolean;
  isOnline: boolean;
  fromCache: boolean;
  usingFallbackQuery: boolean;
  connectionState: ListenerConnectionState;
  listenerError: string | null;
  permissionError: Error | null;
  reconnectListeners: () => void;
  markMessageAsRead: (messageId: string) => Promise<void>;
}

export function useBranchMessages({
  selectedBranchId,
  isAuthenticated,
}: UseBranchMessagesOptions): UseBranchMessagesResult {
  const [receivedMessages, setReceivedMessages] = useState<BranchMessage[]>([]);
  const [sentMessages, setSentMessages] = useState<BranchMessage[]>([]);
  const [loadingReceived, setLoadingReceived] = useState(false);
  const [loadingSent, setLoadingSent] = useState(false);
  const [receivedFromCache, setReceivedFromCache] = useState(false);
  const [sentFromCache, setSentFromCache] = useState(false);
  const [usingFallbackQuery, setUsingFallbackQuery] = useState(false);
  const [listenerError, setListenerError] = useState<string | null>(null);
  const [permissionError, setPermissionError] = useState<Error | null>(null);
  const [listenerEpoch, setListenerEpoch] = useState(0);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Guard refs prevent repeated writes across snapshot emissions for the same message.
  const deliveryAttemptedRef = useRef<Set<string>>(new Set());
  const readAttemptedRef = useRef<Set<string>>(new Set());

  const reconnectListeners = useCallback(() => {
    setListenerError(null);
    setListenerEpoch((prev) => prev + 1);
  }, []);

  // Track browser online/offline state and recover listeners automatically on reconnect.
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setListenerError(null);
      setListenerEpoch((prev) => prev + 1);
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Attach TWO separate onSnapshot listeners (recipientBranchId & senderBranchId).
  useEffect(() => {
    deliveryAttemptedRef.current.clear();
    readAttemptedRef.current.clear();

    if (!isAuthenticated || !selectedBranchId) {
      setReceivedMessages([]);
      setSentMessages([]);
      setLoadingReceived(false);
      setLoadingSent(false);
      setListenerError(null);
      setUsingFallbackQuery(false);
      return;
    }

    let isMounted = true;
    setLoadingReceived(true);
    setLoadingSent(true);
    setListenerError(null);

    const handleError = (err: Error) => {
      if (!isMounted) return;
      setLoadingReceived(false);
      setLoadingSent(false);

      const code = (err as { code?: string }).code;
      const isPermissionDenied =
        code === 'permission-denied' ||
        err.message.includes('Missing or insufficient permissions') ||
        err.message.includes('operationType');

      if (isPermissionDenied) {
        setPermissionError(err);
        return;
      }

      setListenerError(err.message || 'Real-time listener interrupted. Retry to reconnect.');
    };

    const unsubReceived = subscribeToReceivedMessages(
      selectedBranchId,
      (items, meta) => {
        if (!isMounted) return;
        setReceivedMessages(items);
        setReceivedFromCache(meta.fromCache);
        if (meta.usingFallbackQuery) {
          setUsingFallbackQuery(true);
        }
        setLoadingReceived(false);
        setListenerError(null);
      },
      handleError
    );

    const unsubSent = subscribeToSentMessages(
      selectedBranchId,
      (items, meta) => {
        if (!isMounted) return;
        setSentMessages(items);
        setSentFromCache(meta.fromCache);
        if (meta.usingFallbackQuery) {
          setUsingFallbackQuery(true);
        }
        setLoadingSent(false);
        setListenerError(null);
      },
      handleError
    );

    return () => {
      isMounted = false;
      unsubReceived();
      unsubSent();
    };
  }, [isAuthenticated, selectedBranchId, listenerEpoch]);

  // Recipient-only transition: sent -> delivered when received through active recipient listener.
  useEffect(() => {
    if (!isAuthenticated || !selectedBranchId || !isOnline) {
      return;
    }

    const pendingDeliveries = receivedMessages.filter(
      (msg) =>
        msg.recipientBranchId === selectedBranchId &&
        msg.senderBranchId !== selectedBranchId &&
        msg.deliveryStatus === 'sent' &&
        !deliveryAttemptedRef.current.has(msg.messageId)
    );

    for (const msg of pendingDeliveries) {
      deliveryAttemptedRef.current.add(msg.messageId);
      void transitionMessageDeliveryStatus(msg.messageId, selectedBranchId, 'delivered').catch(
        (err) => {
          deliveryAttemptedRef.current.delete(msg.messageId);
          const message = err instanceof Error ? err.message : String(err);
          if (message.includes('operationType') || message.includes('permission')) {
            setPermissionError(err instanceof Error ? err : new Error(message));
          }
        }
      );
    }
  }, [isAuthenticated, selectedBranchId, isOnline, receivedMessages]);

  // Recipient-only transition: delivered/sent -> read when message is actually visible on screen.
  const markMessageAsRead = useCallback(
    async (messageId: string) => {
      if (!isAuthenticated || !selectedBranchId || !isOnline) {
        return;
      }

      const target = receivedMessages.find((msg) => msg.messageId === messageId);
      if (
        !target ||
        target.recipientBranchId !== selectedBranchId ||
        target.senderBranchId === selectedBranchId ||
        target.deliveryStatus === 'read' ||
        readAttemptedRef.current.has(messageId)
      ) {
        return;
      }

      readAttemptedRef.current.add(messageId);
      try {
        await transitionMessageDeliveryStatus(messageId, selectedBranchId, 'read');
      } catch (err) {
        readAttemptedRef.current.delete(messageId);
        const message = err instanceof Error ? err.message : String(err);
        if (message.includes('operationType') || message.includes('permission')) {
          setPermissionError(err instanceof Error ? err : new Error(message));
        }
      }
    },
    [isAuthenticated, selectedBranchId, isOnline, receivedMessages]
  );

  const mergedMessages = useMemo(
    () => mergeAndSortMessagesChronologically(receivedMessages, sentMessages),
    [receivedMessages, sentMessages]
  );

  const unreadCount = useMemo(() => {
    if (!selectedBranchId) return 0;
    return receivedMessages.filter(
      (msg) => msg.recipientBranchId === selectedBranchId && msg.deliveryStatus !== 'read'
    ).length;
  }, [receivedMessages, selectedBranchId]);

  const isLoading = loadingReceived || loadingSent;
  const fromCache = receivedFromCache || sentFromCache;

  const connectionState: ListenerConnectionState = useMemo(() => {
    if (!isOnline) return 'offline';
    if (listenerError || permissionError) return 'error';
    if (isLoading) return 'connecting';
    return 'live';
  }, [isOnline, listenerError, permissionError, isLoading]);

  return {
    receivedMessages,
    sentMessages,
    mergedMessages,
    unreadCount,
    isLoading,
    isOnline,
    fromCache,
    usingFallbackQuery,
    connectionState,
    listenerError,
    permissionError,
    reconnectListeners,
    markMessageAsRead,
  };
}
