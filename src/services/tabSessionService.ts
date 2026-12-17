const TAB_BRANCH_STORAGE_KEY = 'branchconnect_tab_branch_id';

/**
 * Reads the branch identity bound strictly to the current browser tab.
 * Uses sessionStorage (isolated per tab) with URL query parameter (?branch=...) support
 * so separate tabs can represent distinct branches simultaneously.
 */
export function getTabSelectedBranchId(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const urlBranch = params.get('branch');
    if (urlBranch && /^[A-Z]{3}-[0-9]{2}$/.test(urlBranch)) {
      window.sessionStorage.setItem(TAB_BRANCH_STORAGE_KEY, urlBranch);
      return urlBranch;
    }
    const stored = window.sessionStorage.getItem(TAB_BRANCH_STORAGE_KEY);
    return stored && /^[A-Z]{3}-[0-9]{2}$/.test(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function setTabSelectedBranchId(branchId: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (branchId) {
      window.sessionStorage.setItem(TAB_BRANCH_STORAGE_KEY, branchId);
      url.searchParams.set('branch', branchId);
    } else {
      window.sessionStorage.removeItem(TAB_BRANCH_STORAGE_KEY);
      url.searchParams.delete('branch');
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // Ignore storage/history failures in restricted environments
  }
}
