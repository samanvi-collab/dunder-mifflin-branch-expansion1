import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import {
  BRANCH_SCHEMA_LIMITS,
  OperationType,
  type Branch,
  type BranchRegistrationInput,
} from '../types/branch';
import { handleFirestoreError } from './firestoreError';

const BRANCHES_COLLECTION = 'branches';
const COUNTERS_COLLECTION = 'branchCounters';
const SYSTEM_COLLECTION = 'system';
const INITIAL_SEED_DOC = 'initialSeed';

export const INITIAL_SEED_BRANCHES: ReadonlyArray<{
  branchId: string;
  prefix: string;
  name: string;
  city: string;
}> = [
  {
    branchId: 'BLR-01',
    prefix: 'BLR',
    name: 'Bengaluru HQ',
    city: 'Bengaluru',
  },
  {
    branchId: 'MUM-01',
    prefix: 'MUM',
    name: 'Mumbai Branch',
    city: 'Mumbai',
  },
  {
    branchId: 'DEL-01',
    prefix: 'DEL',
    name: 'Delhi Branch',
    city: 'Delhi',
  },
];

/**
 * Extracts a 3-letter uppercase city prefix from the city name.
 * Returns null if fewer than 3 ASCII alphabetic characters exist.
 */
export function deriveCityPrefix(city: string): string | null {
  const letters = city.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (letters.length < BRANCH_SCHEMA_LIMITS.PREFIX_LENGTH) {
    return null;
  }
  const prefix = letters.slice(0, BRANCH_SCHEMA_LIMITS.PREFIX_LENGTH);
  return BRANCH_SCHEMA_LIMITS.PREFIX_PATTERN.test(prefix) ? prefix : null;
}

export function validateBranchInput(input: BranchRegistrationInput): {
  name: string;
  city: string;
  prefix: string;
} {
  const name = input.name.trim().replace(/\s+/g, ' ');
  const city = input.city.trim().replace(/\s+/g, ' ');

  if (
    name.length < BRANCH_SCHEMA_LIMITS.NAME_MIN_LENGTH ||
    name.length > BRANCH_SCHEMA_LIMITS.NAME_MAX_LENGTH
  ) {
    throw new Error(
      `Branch name must be between ${BRANCH_SCHEMA_LIMITS.NAME_MIN_LENGTH} and ${BRANCH_SCHEMA_LIMITS.NAME_MAX_LENGTH} characters.`
    );
  }

  if (
    city.length < BRANCH_SCHEMA_LIMITS.CITY_MIN_LENGTH ||
    city.length > BRANCH_SCHEMA_LIMITS.CITY_MAX_LENGTH
  ) {
    throw new Error(
      `City name must be between ${BRANCH_SCHEMA_LIMITS.CITY_MIN_LENGTH} and ${BRANCH_SCHEMA_LIMITS.CITY_MAX_LENGTH} characters.`
    );
  }

  const prefix = deriveCityPrefix(city);
  if (!prefix) {
    throw new Error('City must contain at least 3 English letters to generate a branch prefix.');
  }

  return { name, city, prefix };
}

function sortBranches(items: Branch[]): Branch[] {
  return [...items].sort((a, b) => {
    const aMs = a.createdAt?.toMillis?.() ?? 0;
    const bMs = b.createdAt?.toMillis?.() ?? 0;
    if (aMs !== bMs) return aMs - bMs;
    return a.branchId.localeCompare(b.branchId);
  });
}

/**
 * Guarded one-time initialization of the three required baseline branches
 * (BLR-01, MUM-01, DEL-01) using a persisted sentinel document.
 */
export async function ensureInitialBranchesSeeded(uid: string): Promise<boolean> {
  const seedRef = doc(db, SYSTEM_COLLECTION, INITIAL_SEED_DOC);

  try {
    const existingSeed = await getDoc(seedRef);
    if (existingSeed.exists()) {
      return false;
    }

    await runTransaction(db, async (transaction) => {
      const seedSnap = await transaction.get(seedRef);
      if (seedSnap.exists()) {
        return;
      }

      const branchSnaps = await Promise.all(
        INITIAL_SEED_BRANCHES.map((seed) =>
          transaction.get(doc(db, BRANCHES_COLLECTION, seed.branchId))
        )
      );

      const counterSnaps = await Promise.all(
        INITIAL_SEED_BRANCHES.map((seed) =>
          transaction.get(doc(db, COUNTERS_COLLECTION, seed.prefix))
        )
      );

      INITIAL_SEED_BRANCHES.forEach((seed, index) => {
        if (!branchSnaps[index].exists()) {
          transaction.set(doc(db, BRANCHES_COLLECTION, seed.branchId), {
            branchId: seed.branchId,
            name: seed.name,
            city: seed.city,
            status: 'active',
            createdAt: serverTimestamp(),
            lastSeen: serverTimestamp(),
            createdBy: uid,
          });
        }

        const counterRef = doc(db, COUNTERS_COLLECTION, seed.prefix);
        if (!counterSnaps[index].exists()) {
          transaction.set(counterRef, {
            prefix: seed.prefix,
            lastNumber: 1,
            updatedAt: serverTimestamp(),
            updatedBy: uid,
          });
        }
      });

      transaction.set(seedRef, {
        seeded: true,
        seededAt: serverTimestamp(),
        seededBy: uid,
      });
    });

    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${SYSTEM_COLLECTION}/${INITIAL_SEED_DOC}`);
  }
}

/**
 * Real-time subscription to all active branches stored in Firestore.
 */
export function subscribeToBranches(
  onUpdate: (branches: Branch[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  const path = BRANCHES_COLLECTION;
  const branchesQuery = query(
    collection(db, BRANCHES_COLLECTION),
    where('status', '==', 'active'),
    limit(100)
  );

  return onSnapshot(
    branchesQuery,
    (snapshot) => {
      const items: Branch[] = snapshot.docs.map((docSnap) => docSnap.data() as Branch);
      onUpdate(sortBranches(items));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError) {
          onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    }
  );
}

/**
 * One-time listing of active branches from Firestore.
 */
export async function listBranches(): Promise<Branch[]> {
  const path = BRANCHES_COLLECTION;
  try {
    const q = query(
      collection(db, BRANCHES_COLLECTION),
      where('status', '==', 'active'),
      limit(100)
    );
    const snapshot = await getDocs(q);
    const items = snapshot.docs.map((docSnap) => docSnap.data() as Branch);
    return sortBranches(items);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Fetch a single branch by branchId.
 */
export async function getBranchById(branchId: string): Promise<Branch | null> {
  const path = `${BRANCHES_COLLECTION}/${branchId}`;
  try {
    const snap = await getDoc(doc(db, BRANCHES_COLLECTION, branchId));
    return snap.exists() ? (snap.data() as Branch) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Registers a new branch inside a Firestore transaction, generating a
 * collision-free branchId in the format <3-LETTER-CITY>-<2-DIGIT-COUNTER>.
 */
export async function registerNewBranch(
  input: BranchRegistrationInput,
  uid: string
): Promise<Branch> {
  const { name, city, prefix } = validateBranchInput(input);
  const counterRef = doc(db, COUNTERS_COLLECTION, prefix);

  try {
    const createdBranch = await runTransaction(db, async (transaction) => {
      const counterSnap = await transaction.get(counterRef);
      const existingCounter = counterSnap.exists()
        ? Number(counterSnap.data().lastNumber ?? 0)
        : 0;

      let candidateSeq = existingCounter + 1;
      let chosenBranchId = '';

      while (candidateSeq <= BRANCH_SCHEMA_LIMITS.MAX_COUNTER) {
        const padded = String(candidateSeq).padStart(2, '0');
        const candidateId = `${prefix}-${padded}`;
        const candidateRef = doc(db, BRANCHES_COLLECTION, candidateId);
        const candidateSnap = await transaction.get(candidateRef);

        if (!candidateSnap.exists()) {
          chosenBranchId = candidateId;
          break;
        }
        candidateSeq += 1;
      }

      if (!chosenBranchId || !BRANCH_SCHEMA_LIMITS.BRANCH_ID_PATTERN.test(chosenBranchId)) {
        throw new Error(
          `Maximum branch allocation (${BRANCH_SCHEMA_LIMITS.MAX_COUNTER}) reached for prefix ${prefix}.`
        );
      }

      const branchRef = doc(db, BRANCHES_COLLECTION, chosenBranchId);

      if (counterSnap.exists()) {
        transaction.update(counterRef, {
          lastNumber: candidateSeq,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      } else {
        transaction.set(counterRef, {
          prefix,
          lastNumber: candidateSeq,
          updatedAt: serverTimestamp(),
          updatedBy: uid,
        });
      }

      transaction.set(branchRef, {
        branchId: chosenBranchId,
        name,
        city,
        status: 'active',
        createdAt: serverTimestamp(),
        lastSeen: serverTimestamp(),
        createdBy: uid,
      });

      return {
        branchId: chosenBranchId,
        name,
        city,
        status: 'active' as const,
        createdAt: null,
        lastSeen: null,
        createdBy: uid,
      };
    });

    return createdBranch;
  } catch (error) {
    if (error instanceof Error && error.message.includes('Maximum branch allocation')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `${BRANCHES_COLLECTION}/${prefix}-XX`);
  }
}

/**
 * Updates lastSeen server timestamp when a tab represents or checks in for a branch.
 */
export async function updateBranchLastSeen(branchId: string): Promise<void> {
  const path = `${BRANCHES_COLLECTION}/${branchId}`;
  try {
    await updateDoc(doc(db, BRANCHES_COLLECTION, branchId), {
      lastSeen: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Updates a branch display name (allowed for the operator that created the branch).
 */
export async function updateBranchName(branchId: string, rawName: string): Promise<void> {
  const name = rawName.trim().replace(/\s+/g, ' ');
  if (
    name.length < BRANCH_SCHEMA_LIMITS.NAME_MIN_LENGTH ||
    name.length > BRANCH_SCHEMA_LIMITS.NAME_MAX_LENGTH
  ) {
    throw new Error(
      `Branch name must be between ${BRANCH_SCHEMA_LIMITS.NAME_MIN_LENGTH} and ${BRANCH_SCHEMA_LIMITS.NAME_MAX_LENGTH} characters.`
    );
  }

  const path = `${BRANCHES_COLLECTION}/${branchId}`;
  try {
    await updateDoc(doc(db, BRANCHES_COLLECTION, branchId), {
      name,
      lastSeen: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
