/**
 * Security Rules Specification Verification Suite (Dirty Dozen Payloads)
 * Designed for @firebase/rules-unit-testing against firestore.rules.
 */

export interface DirtyDozenCase {
  id: string;
  description: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    description: 'Unauthenticated user attempts to list branches',
    operation: 'list',
    path: 'branches',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    description: 'Unverified email user attempts to create branch',
    operation: 'create',
    path: 'branches/HYD-01',
    auth: { uid: 'user-unverified', email_verified: false },
    payload: {
      branchId: 'HYD-01',
      name: 'Hyderabad Hub',
      city: 'Hyderabad',
      status: 'active',
      createdAt: 'REQUEST_TIME',
      lastSeen: 'REQUEST_TIME',
      createdBy: 'user-unverified',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    description: 'Shadow field injection on branch creation',
    operation: 'create',
    path: 'branches/HYD-01',
    auth: { uid: 'user-1', email_verified: true },
    payload: {
      branchId: 'HYD-01',
      name: 'Hyderabad Hub',
      city: 'Hyderabad',
      status: 'active',
      createdAt: 'REQUEST_TIME',
      lastSeen: 'REQUEST_TIME',
      createdBy: 'user-1',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    description: 'Connectivity status poisoning (status = offline)',
    operation: 'create',
    path: 'branches/HYD-01',
    auth: { uid: 'user-1', email_verified: true },
    payload: {
      branchId: 'HYD-01',
      name: 'Hyderabad Hub',
      city: 'Hyderabad',
      status: 'offline',
      createdAt: 'REQUEST_TIME',
      lastSeen: 'REQUEST_TIME',
      createdBy: 'user-1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    description: 'Mismatched branchId field vs document ID',
    operation: 'create',
    path: 'branches/HYD-01',
    auth: { uid: 'user-1', email_verified: true },
    payload: {
      branchId: 'CHE-01',
      name: 'Hyderabad Hub',
      city: 'Hyderabad',
      status: 'active',
      createdAt: 'REQUEST_TIME',
      lastSeen: 'REQUEST_TIME',
      createdBy: 'user-1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    description: 'Malformed document ID poisoning',
    operation: 'create',
    path: 'branches/hyderabad_invalid_long_id',
    auth: { uid: 'user-1', email_verified: true },
    payload: {
      branchId: 'hyderabad_invalid_long_id',
      name: 'Hyderabad Hub',
      city: 'Hyderabad',
      status: 'active',
      createdAt: 'REQUEST_TIME',
      lastSeen: 'REQUEST_TIME',
      createdBy: 'user-1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    description: 'Creator UID spoofing',
    operation: 'create',
    path: 'branches/HYD-01',
    auth: { uid: 'user-1', email_verified: true },
    payload: {
      branchId: 'HYD-01',
      name: 'Hyderabad Hub',
      city: 'Hyderabad',
      status: 'active',
      createdAt: 'REQUEST_TIME',
      lastSeen: 'REQUEST_TIME',
      createdBy: 'victim-uid',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    description: 'Client-forged createdAt timestamp',
    operation: 'create',
    path: 'branches/HYD-01',
    auth: { uid: 'user-1', email_verified: true },
    payload: {
      branchId: 'HYD-01',
      name: 'Hyderabad Hub',
      city: 'Hyderabad',
      status: 'active',
      createdAt: '2020-01-01T00:00:00Z',
      lastSeen: 'REQUEST_TIME',
      createdBy: 'user-1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    description: 'Immutable city/createdBy mutation during update',
    operation: 'update',
    path: 'branches/BLR-01',
    auth: { uid: 'user-1', email_verified: true },
    payload: {
      city: 'Chennai',
      lastSeen: 'REQUEST_TIME',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    description: 'Non-creator attempts to rename branch',
    operation: 'update',
    path: 'branches/BLR-01',
    auth: { uid: 'user-2', email_verified: true },
    payload: {
      name: 'Hijacked HQ',
      lastSeen: 'REQUEST_TIME',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    description: 'Branch counter rollback attack',
    operation: 'update',
    path: 'branchCounters/MUM',
    auth: { uid: 'user-1', email_verified: true },
    payload: {
      lastNumber: 1,
      updatedAt: 'REQUEST_TIME',
      updatedBy: 'user-1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    description: 'Unauthorized listing of branchCounters',
    operation: 'list',
    path: 'branchCounters',
    auth: { uid: 'user-1', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
