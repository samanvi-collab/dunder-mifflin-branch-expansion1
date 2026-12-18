import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { AuthGate } from './components/AuthGate';
import { DashboardLayout } from './components/DashboardLayout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { auth, isFirebaseConfigured } from './firebase/config';
import { useBranchMessages } from './hooks/useBranchMessages';
import { useNetworkResilience } from './hooks/useNetworkResilience';
import { usePaperSupply } from './hooks/usePaperSupply';
import { useResourceManagement } from './hooks/useResourceManagement';
import { useSmartOfficeMonitoring } from './hooks/useSmartOfficeMonitoring';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { BranchesPage } from './pages/BranchesPage';
import { BranchSelectionPage } from './pages/BranchSelectionPage';
import { MessagesPage } from './pages/MessagesPage';
import { NetworkResiliencePage } from './pages/NetworkResiliencePage';
import { OverviewPage } from './pages/OverviewPage';
import { PaperSupplyPage } from './pages/PaperSupplyPage';
import { RegisterBranchPage } from './pages/RegisterBranchPage';
import { ResourceManagementPage } from './pages/ResourceManagementPage';
import { SmartOfficeMonitoringPage } from './pages/SmartOfficeMonitoringPage';
import { UnifiedAlertCenterPage } from './pages/UnifiedAlertCenterPage';
import {
  ensureInitialBranchesSeeded,
  subscribeToBranches,
  updateBranchLastSeen,
} from './services/branchService';
import { getTabSelectedBranchId, setTabSelectedBranchId } from './services/tabSessionService';
import { buildUnifiedAlerts, type UnifiedAlertItem } from './services/unifiedAlertService';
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
  const [preferredChatPartnerId, setPreferredChatPartnerId] = useState<string | null>(null);
  const [acknowledgedTransferKeys, setAcknowledgedTransferKeys] = useState<Set<string>>(
    () => new Set()
  );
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

  const isVerifiedAuth = Boolean(authReady && uid && emailVerified);

  const messageState = useBranchMessages({
    selectedBranchId,
    isAuthenticated: isVerifiedAuth,
  });

  const monitoring = useSmartOfficeMonitoring({
    branches,
    selectedBranchId,
    userId: uid,
    isAuthenticated: isVerifiedAuth,
    onFirestoreError: setFirestoreError,
  });

  const resourceState = useResourceManagement({
    branches,
    userId: uid,
    isAuthenticated: isVerifiedAuth,
    onFirestoreError: setFirestoreError,
  });

  const paperSupply = usePaperSupply({
    branches,
    selectedBranchId,
    userId: uid,
    isAuthenticated: isVerifiedAuth,
    onFirestoreError: setFirestoreError,
  });

  const networkResilience = useNetworkResilience({
    branches,
    selectedBranchId,
    firestoreConnectionState: messageState.connectionState,
    isBrowserOnline: messageState.isOnline,
    userId: uid,
    isAuthenticated: isVerifiedAuth,
    onFirestoreError: setFirestoreError,
  });

  const unifiedAlerts = useMemo(
    () =>
      buildUnifiedAlerts({
        monitoringAlerts: monitoring.alerts,
        lowStockAlerts: resourceState.lowStockAlerts,
        paperStockAlerts: paperSupply.alerts,
        networkAlerts: networkResilience.alerts,
        transferRequests: resourceState.requests,
        acknowledgedTransferKeys,
      }),
    [
      monitoring.alerts,
      resourceState.lowStockAlerts,
      paperSupply.alerts,
      networkResilience.alerts,
      resourceState.requests,
      acknowledgedTransferKeys,
    ]
  );

  const handleAcknowledgeUnifiedAlert = useCallback(
    (item: UnifiedAlertItem) => {
      if (item.sourceKind === 'monitoring') {
        monitoring.acknowledgeAlert(item.sourceId);
      } else if (item.sourceKind === 'low_stock') {
        resourceState.acknowledgeLowStockAlert(item.sourceId);
      } else if (item.sourceKind === 'paper_stock') {
        paperSupply.acknowledgeAlert(item.sourceId);
      } else if (item.sourceKind === 'network') {
        networkResilience.acknowledgeAlert(item.sourceId);
      } else {
        setAcknowledgedTransferKeys((prev) => {
          const next = new Set(prev);
          next.add(item.sourceId);
          return next;
        });
      }
    },
    [monitoring, resourceState, paperSupply, networkResilience]
  );

  const handleAcknowledgeAllUnifiedAlerts = useCallback(
    (items: UnifiedAlertItem[]) => {
      const transferIdsToAck: string[] = [];
      for (const item of items) {
        if (item.sourceKind === 'monitoring') {
          monitoring.acknowledgeAlert(item.sourceId);
        } else if (item.sourceKind === 'low_stock') {
          resourceState.acknowledgeLowStockAlert(item.sourceId);
        } else if (item.sourceKind === 'paper_stock') {
          paperSupply.acknowledgeAlert(item.sourceId);
        } else if (item.sourceKind === 'network') {
          networkResilience.acknowledgeAlert(item.sourceId);
        } else {
          transferIdsToAck.push(item.sourceId);
        }
      }
      if (transferIdsToAck.length > 0) {
        setAcknowledgedTransferKeys((prev) => {
          const next = new Set(prev);
          for (const key of transferIdsToAck) next.add(key);
          return next;
        });
      }
    },
    [monitoring, resourceState, paperSupply, networkResilience]
  );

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

  if (!isFirebaseConfigured) {
    return (
      <div className="min-h-screen na-shell-bg flex items-center justify-center p-6">
        <div className="w-full max-w-lg na-glass-panel rounded-3xl p-8">
          <h1 className="text-xl font-bold text-[#1E1B1A]">Firebase Configuration Required</h1>
          <p className="mt-2 text-sm text-[#5A524D] leading-relaxed">
            BranchConnect requires valid Firebase client configuration before connecting to
            Firestore. Populate your <span className="font-mono text-[#8A5A62]">.env</span> file
            using the variables listed in{' '}
            <span className="font-mono text-[#8A5A62]">.env.example</span> or verify{' '}
            <span className="font-mono text-[#8A5A62]">firebase-applet-config.json</span>.
          </p>
        </div>
      </div>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen na-shell-bg flex items-center justify-center p-6">
        <p className="text-sm text-[#6E6560] font-mono">
          Initializing BranchConnect Workspace...
        </p>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  if (!user.emailVerified) {
    return (
      <div className="min-h-screen na-shell-bg flex items-center justify-center p-6">
        <div className="w-full max-w-md na-glass-panel rounded-3xl p-8">
          <h1 className="text-xl font-semibold text-[#1E1B1A]">Email Verification Required</h1>
          <p className="mt-2 text-sm text-[#5A524D]">
            Firestore access requires a verified email address. Please sign in with a verified
            Google account.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-6 px-5 py-2.5 text-sm font-medium text-white bg-[#1E1B1A] rounded-full hover:bg-[#352F2D] transition-colors cursor-pointer"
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
      branches={branches}
      selectedBranch={selectedBranch}
      onSelectBranch={handleSelectBranch}
      onRefreshCheckIn={handleRefreshCheckIn}
      messageState={messageState}
      monitoringAlertCount={monitoring.unacknowledgedAlertCount}
      resourceBadgeCount={resourceState.unacknowledgedAlertCount + resourceState.pendingRequestCount}
      paperSupplyBadgeCount={paperSupply.unacknowledgedAlertCount}
      networkBadgeCount={networkResilience.unacknowledgedAlertCount}
      unifiedAlerts={unifiedAlerts}
      onAcknowledgeUnifiedAlert={handleAcknowledgeUnifiedAlert}
      onSelectChatPartner={setPreferredChatPartnerId}
    >
      {activeSection === 'overview' && (
        <OverviewPage
          branches={branches}
          isLoading={isLoadingBranches}
          selectedBranch={selectedBranch}
          selectedBranchId={selectedBranchId}
          userId={user.uid}
          messageState={messageState}
          monitoring={monitoring}
          resourceState={resourceState}
          paperSupply={paperSupply}
          networkResilience={networkResilience}
          preferredChatPartnerId={preferredChatPartnerId}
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

      {activeSection === 'monitoring' && (
        <SmartOfficeMonitoringPage
          branches={branches}
          selectedBranch={selectedBranch}
          selectedBranchId={selectedBranchId}
          onSelectBranch={handleSelectBranch}
          monitoring={monitoring}
        />
      )}

      {activeSection === 'resources' && (
        <ResourceManagementPage
          branches={branches}
          selectedBranch={selectedBranch}
          selectedBranchId={selectedBranchId}
          onSelectBranch={handleSelectBranch}
          resourceState={resourceState}
        />
      )}

      {activeSection === 'paper-supply' && (
        <PaperSupplyPage
          branches={branches}
          selectedBranch={selectedBranch}
          selectedBranchId={selectedBranchId}
          onSelectBranch={handleSelectBranch}
          paperSupply={paperSupply}
        />
      )}

      {activeSection === 'network-resilience' && (
        <NetworkResiliencePage
          branches={branches}
          selectedBranch={selectedBranch}
          selectedBranchId={selectedBranchId}
          onSelectBranch={handleSelectBranch}
          onNavigate={setActiveSection}
          messageState={messageState}
          monitoring={monitoring}
          resourceState={resourceState}
          paperSupply={paperSupply}
          networkResilience={networkResilience}
        />
      )}

      {activeSection === 'alerts' && (
        <UnifiedAlertCenterPage
          branches={branches}
          selectedBranch={selectedBranch}
          selectedBranchId={selectedBranchId}
          unifiedAlerts={unifiedAlerts}
          onSelectBranch={handleSelectBranch}
          onAcknowledgeAlert={handleAcknowledgeUnifiedAlert}
          onAcknowledgeAll={handleAcknowledgeAllUnifiedAlerts}
          onNavigate={setActiveSection}
        />
      )}

      {activeSection === 'select' && (
        <BranchSelectionPage
          branches={branches}
          isLoading={isLoadingBranches}
          selectedBranch={selectedBranch}
          selectedBranchId={selectedBranchId}
          mergedMessages={selectedBranch ? messageState.mergedMessages : []}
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
            setActiveSection('overview');
          }}
        />
      )}

      {activeSection === 'analytics' && (
        <AnalyticsPage
          selectedBranch={selectedBranch}
          branches={branches}
          messageState={messageState}
          onNavigate={setActiveSection}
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
