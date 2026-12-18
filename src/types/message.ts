import type { Timestamp } from 'firebase/firestore';

export type DeliveryStatus = 'sent' | 'delivered' | 'read';

export const DELIVERY_STATUS_ORDER: Record<DeliveryStatus, number> = {
  sent: 1,
  delivered: 2,
  read: 3,
};

export interface BranchMessage {
  messageId: string;
  senderBranchId: string;
  recipientBranchId: string;
  content: string;
  timestamp: Timestamp | null;
  deliveryStatus: DeliveryStatus;
  createdBy: string;
}

export interface SendBranchMessageInput {
  senderBranchId: string;
  recipientBranchId: string;
  content: string;
}

export type ListenerConnectionState = 'connecting' | 'live' | 'offline' | 'error';

/**
 * Validation constants synchronized with firebase-blueprint.json and firestore.rules.
 */
export const MESSAGE_SCHEMA_LIMITS = {
  CONTENT_MIN_LENGTH: 1,
  CONTENT_MAX_LENGTH: 2000,
  BRANCH_ID_PATTERN: /^[A-Z]{3}-[0-9]{2}$/,
} as const;
