import type { Timestamp } from 'firebase/firestore';

export type DerivedConnectivity = 'Online' | 'Offline' | 'Never Connected';

const ONLINE_THRESHOLD_MS = 5 * 60 * 1000;

export function formatRelativeTimestamp(timestamp: Timestamp | null, nowMs = Date.now()): string {
  if (!timestamp || typeof timestamp.toMillis !== 'function') {
    return 'Never';
  }
  const diffMs = Math.max(0, nowMs - timestamp.toMillis());
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export function formatMessageTime(timestamp: Timestamp | null): string {
  if (!timestamp || typeof timestamp.toDate !== 'function') {
    return 'Sending...';
  }
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(timestamp.toDate());
}

export function getBranchConnectivity(
  lastSeen: Timestamp | null,
  isCurrentTabBranch: boolean,
  nowMs = Date.now()
): DerivedConnectivity {
  if (isCurrentTabBranch) {
    return 'Online';
  }
  if (!lastSeen || typeof lastSeen.toMillis !== 'function') {
    return 'Never Connected';
  }
  return nowMs - lastSeen.toMillis() <= ONLINE_THRESHOLD_MS ? 'Online' : 'Offline';
}
