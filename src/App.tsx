import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { AuthGate } from './components/AuthGate';
import { DashboardLayout } from './components/DashboardLayout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { auth } from './firebase/config';
import { useBranchMessages } from './hooks/useBranchMessages';
import { BranchesPage } from './pages/BranchesPage';
import { BranchSelectionPage } from './pages/BranchSelectionPage';
import { MessagesPage } from './pages/MessagesPage';
import { OverviewPage } from './pages/OverviewPage';
import { RegisterBranchPage } from './pages/RegisterBranchPage';
import {
  ensureInitialBranchesSeeded,
  subscribeToBranches,
  updateBranchLastSeen,
} from './services/branchService';
import { getTabSelectedBranchId, setTabSelectedBranchId } from './services/tabSessionService';
import type { Branch, DashboardSection } from './types/branch';

function BranchConnectApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [activeSection, setActiveSection] = useState<DashboardSection>('overview');
  const [branches, setBranches] = useState<Branch[]>([]);
  const [isLoadingBranches, setIsLoadingBranches] = useState(true);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(() =>
    getTabSelectedBranchId()
  );
  const [selectingBranchId, setSelectingBranchId] = useState<string | null>(null);
  const [isCheckingIn, setIsCheckingIn] = useState(false);
  const [firestoreError, setFirestoreError] = useState<Error | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const uid = user?.uid ?? null;
  const emailVerified = user?.emailVerified ?? false;

  useEffect(() => {
    if (!authReady || !uid || !emailVerified) {
      setBranches([]);
      setIsLoadingBranches(false);
      return;
    }

    let isMounted = true;
    setIsLoadingBranches(true);
    setFirestoreError(null);

    void ensureInitialBranchesSeeded(uid).catch((error) => {
      if (isMounted) {
        setFirestoreError(error instanceof Error ? error : new Error(String(error)));
      }
    });

    const unsubscribe = subscribeToBranches(
      (nextBranches) => {
        if (!isMounted) return;
        setBranches(nextBranches);
        setIsLoadingBranches(false);
      },
      (error) => {
        if (!isMounted) return;
        setFirestoreError(error);
        setIsLoadingBranches(false);
      }
    );

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [authReady, uid, emailVerified]);

  const messageState = useBranchMessages({
    selectedBranchId,
    isAuthenticated: Boolean(authReady && uid && emailVerified),
  });

  if (firestoreError) {
    throw firestoreError;
  }

  if (messageState.permissionError) {
    throw messageState.permissionError;
  }

  const selectedBranch = useMemo(() => {
    if (!selectedBranchId) return null;
    return branches.find((b) => b.branchId === selectedBranchId) ?? null;
  }, [branches, selectedBranchId]);

  const handleSelectBranch = useCallback(async (branchId: string) => {
    setSelectingBranchId(branchId);
    setTabSelectedBranchId(branchId);
    setSelectedBranchId(branchId);
    try {
      await updateBranchLastSeen(branchId);
    } catch (error) {
      setFirestoreError(error instanceof Error ? error : new Error(String(error)));
    } finally {
      setSelectingBranchId(null);
    }
  }, []);

  const handleClearSelection = useCallback(() => {
    setTabSelectedBranchId(null);
    setSelectedBranchId(null);
  }, []);

  const handleRefreshCheckIn = useCallback(async () => {
    if (!selectedBranchId) return;
    setIsCheckingIn(true);
    try {
      await updateBranchLastSeen(selectedBranchId);
    } catch (error) {
      setFirestoreError(error instanceof Error ? error : new Error(String(error)));
    } finally {
      setIsCheckingIn(false);
    }
  }, [selectedBranchId]);

  const handleBranchRegistered = useCallback((_branch: Branch) => {
    // Live onSnapshot automatically reflects the newly registered branch.
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOut(auth);
  }, []);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <p className="text-sm text-slate-600">Initializing BranchConnect workspace...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  if (!user.emailVerified) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
          <h1 className="text-lg font-semibold text-slate-900">Email Verification Required</h1>
          <p className="mt-2 text-sm text-slate-600">
            Firestore access requires a verified email address. Please sign in with a verified
            Google account.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-6 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <DashboardLayout
      activeSection={activeSection}
      onNavigate={setActiveSection}
      user={user}
      onSignOut={handleSignOut}
      selectedBranch={selectedBranch}
      unreadMessagesCount={messageState.unreadCount}
    >
      {activeSection === 'overview' && (
        <OverviewPage
          branches={branches}
          isLoading={isLoadingBranches}
          selectedBranch={selectedBranch}
          selectedBranchId={selectedBranchId}
          onSelectBranch={handleSelectBranch}
          onRefreshCheckIn={handleRefreshCheckIn}
          onNavigate={setActiveSection}
          isCheckingIn={isCheckingIn}
          selectingBranchId={selectingBranchId}
        />
      )}

      {activeSection === 'branches' && (
        <BranchesPage
          branches={branches}
          isLoading={isLoadingBranches}
          selectedBranchId={selectedBranchId}
          currentUserId={user.uid}
          onSelectBranch={handleSelectBranch}
          selectingBranchId={selectingBranchId}
        />
      )}

      {activeSection === 'messages' && (
        <MessagesPage
          selectedBranch={selectedBranch}
          branches={branches}
          userId={user.uid}
          messageState={messageState}
          onNavigate={setActiveSection}
        />
      )}

      {activeSection === 'select' && (
        <BranchSelectionPage
          branches={branches}
          isLoading={isLoadingBranches}
          selectedBranch={selectedBranch}
          selectedBranchId={selectedBranchId}
          onSelectBranch={handleSelectBranch}
          onClearSelection={handleClearSelection}
          selectingBranchId={selectingBranchId}
        />
      )}

      {activeSection === 'register' && (
        <RegisterBranchPage
          userId={user.uid}
          branches={branches}
          onBranchRegistered={handleBranchRegistered}
          onSelectBranchForTab={async (branchId) => {
            await handleSelectBranch(branchId);
            setActiveSection('select');
          }}
        />
      )}
    </DashboardLayout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BranchConnectApp />
    </ErrorBoundary>
  );
}
