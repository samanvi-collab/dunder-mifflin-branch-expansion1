import type { Timestamp } from 'firebase/firestore';

export type BranchRegistrationStatus = 'active';

export interface Branch {
  branchId: string;
  name: string;
  city: string;
  status: BranchRegistrationStatus;
  createdAt: Timestamp | null;
  lastSeen: Timestamp | null;
  createdBy: string;
}

export interface BranchRegistrationInput {
  name: string;
  city: string;
}

export interface BranchCounter {
  prefix: string;
  lastNumber: number;
  updatedAt: Timestamp | null;
  updatedBy: string;
}

export type DashboardSection =
  | 'overview'
  | 'branches'
  | 'messages'
  | 'monitoring'
  | 'resources'
  | 'paper-supply'
  | 'network-resilience'
  | 'alerts'
  | 'select'
  | 'register'
  | 'analytics';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

/**
 * Validation constants synchronized directly with firebase-blueprint.json
 * and firestore.rules to guarantee client/server schema parity.
 */
export const BRANCH_SCHEMA_LIMITS = {
  BRANCH_ID_LENGTH: 6,
  BRANCH_ID_PATTERN: /^[A-Z]{3}-[0-9]{2}$/,
  PREFIX_LENGTH: 3,
  PREFIX_PATTERN: /^[A-Z]{3}$/,
  NAME_MIN_LENGTH: 2,
  NAME_MAX_LENGTH: 80,
  CITY_MIN_LENGTH: 3,
  CITY_MAX_LENGTH: 60,
  MAX_COUNTER: 99,
} as const;
