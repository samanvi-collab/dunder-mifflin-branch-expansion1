import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  BellRing,
  Building2,
  ChevronDown,
  Cloud,
  FileSpreadsheet,
  Home,
  LogOut,
  Menu,
  MessageSquare,
  Network,
  Package,
  Plus,
  Radio,
  Settings,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { UseBranchMessagesResult } from '../hooks/useBranchMessages';
import type { Branch, DashboardSection } from '../types/branch';
import { getBranchConnectivity } from '../utils/timeFormat';
import type { UnifiedAlertItem } from '../services/unifiedAlertService';
import { NotificationPanel } from './NotificationPanel';
import { SdgImpactSidebarCard } from './SdgImpactSection';
import { WorkspaceSettingsPanel } from './WorkspaceSettingsPanel';

interface DashboardLayoutProps {
  activeSection: DashboardSection;
  onNavigate: (section: DashboardSection) => void;
  user: User;
  onSignOut: () => Promise<void>;
  branches: Branch[];
  selectedBranch: Branch | null;
  onSelectBranch: (branchId: string) => Promise<void>;
  onRefreshCheckIn: () => Promise<void>;
  messageState: UseBranchMessagesResult;
  monitoringAlertCount?: number;
  resourceBadgeCount?: number;
  paperSupplyBadgeCount?: number;
  networkBadgeCount?: number;
  unifiedAlerts?: UnifiedAlertItem[];
  onAcknowledgeUnifiedAlert?: (item: UnifiedAlertItem) => void;
  onSelectChatPartner?: (branchId: string) => void;
  children: ReactNode;
}

const NAV_ITEMS: ReadonlyArray<{
  id: DashboardSection;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'overview', label: 'Dashboard', icon: Home },
  { id: 'messages', label: 'Messages', icon: MessageSquare },
  { id: 'branches', label: 'Branches', icon: Building2 },
  { id: 'register', label: 'Register Branch', icon: Plus },
  { id: 'select', label: 'Connectivity', icon: Radio },
  { id: 'monitoring', label: 'Smart Monitoring', icon: Activity },
  { id: 'resources', label: 'Resource Management', icon: Package },
  { id: 'paper-supply', label: 'Paper Supply', icon: FileSpreadsheet },
  { id: 'network-resilience', label: 'Cloud & Network', icon: Cloud },
  { id: 'alerts', label: 'Alert Center', icon: BellRing },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
];

export function DashboardLayout({
  activeSection,
  onNavigate,
  user,
  onSignOut,
  branches,
  selectedBranch,
  onSelectBranch,
  onRefreshCheckIn,
  messageState,
  monitoringAlertCount = 0,
  resourceBadgeCount = 0,
  paperSupplyBadgeCount = 0,
  networkBadgeCount = 0,
  unifiedAlerts = [],
  onAcknowledgeUnifiedAlert,
  onSelectChatPartner,
  children,
}: DashboardLayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openPopover, setOpenPopover] = useState<'branch' | 'notifications' | 'settings' | null>(
    null
  );
  const headerControlsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        headerControlsRef.current &&
        !headerControlsRef.current.contains(event.target as Node)
      ) {
        setOpenPopover(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const onlineBranchCount = useMemo(() => {
    const now = Date.now();
    return branches.filter(
      (b) =>
        getBranchConnectivity(b.lastSeen, b.branchId === selectedBranch?.branchId, now) === 'Online'
    ).length;
  }, [branches, selectedBranch?.branchId]);

  const unreadMessagesCount = messageState.unreadCount;
  const unackedUnifiedCount = useMemo(
    () => unifiedAlerts.filter((a) => !a.acknowledged).length,
    [unifiedAlerts]
  );
  const hasAlertIndicator =
    unreadMessagesCount > 0 ||
    unackedUnifiedCount > 0 ||
    messageState.connectionState === 'offline' ||
    Boolean(messageState.listenerError);

  const handleNavClick = (section: DashboardSection) => {
    onNavigate(section);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between text-[#1E1B1A] overflow-y-auto">
      <div>
        <div className="px-5 py-5 border-b border-[#1E1B1A]/[0.07] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => handleNavClick('overview')}
            className="flex items-center gap-3 min-w-0 text-left cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#D7A2A9] via-[#B47E87] to-[#9882B0] text-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-8px_rgba(159,107,116,0.55)] group-hover:scale-105 transition-transform">
              <Network className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <span className="block text-base font-bold tracking-tight text-[#1E1B1A] whitespace-nowrap">
                BranchConnect
              </span>
              <span className="block text-[11px] text-[#7D6C69] truncate">
                Smart Office Network
              </span>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-[#5A524D] hover:text-[#1E1B1A] rounded-lg cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav aria-label="Primary navigation" className="px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-[13px] font-medium rounded-2xl transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-r from-[#F4E3E6] via-[#EFE7F5] to-[#F7F0E9] text-[#1E1B1A] font-semibold border border-[#9F6B74]/25 shadow-[0_8px_18px_-14px_rgba(159,107,116,0.45)]'
                    : 'text-[#544B46] hover:text-[#1E1B1A] hover:bg-[#1E1B1A]/[0.035] border border-transparent'
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                    isActive
                      ? 'bg-white/85 text-[#9F6B74] shadow-xs'
                      : 'bg-[#1E1B1A]/[0.04] text-[#6E6560]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
                <span className="flex-1 text-left truncate">{item.label}</span>
                {item.id === 'messages' && unreadMessagesCount > 0 && (
                  <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#B83B4B] text-white font-mono text-[11px] font-semibold tabular-nums flex items-center justify-center">
                    {unreadMessagesCount}
                  </span>
                )}
                {item.id === 'monitoring' && monitoringAlertCount > 0 && (
                  <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#F5E4C8] text-[#8A5012] border border-[#E4C293] font-mono text-[11px] font-bold tabular-nums flex items-center justify-center">
                    {monitoringAlertCount}
                  </span>
                )}
                {item.id === 'resources' && resourceBadgeCount > 0 && (
                  <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#F5E4C8] text-[#8A5012] border border-[#E4C293] font-mono text-[11px] font-bold tabular-nums flex items-center justify-center">
                    {resourceBadgeCount}
                  </span>
                )}
                {item.id === 'paper-supply' && paperSupplyBadgeCount > 0 && (
                  <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#F5E4C8] text-[#8A5012] border border-[#E4C293] font-mono text-[11px] font-bold tabular-nums flex items-center justify-center">
                    {paperSupplyBadgeCount}
                  </span>
                )}
                {item.id === 'network-resilience' && networkBadgeCount > 0 && (
                  <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#FDEEEF] text-[#B83B4B] border border-[#B83B4B]/25 font-mono text-[11px] font-bold tabular-nums flex items-center justify-center">
                    {networkBadgeCount}
                  </span>
                )}
                {item.id === 'alerts' && unackedUnifiedCount > 0 && (
                  <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#B83B4B] text-white font-mono text-[11px] font-semibold tabular-nums flex items-center justify-center">
                    {unackedUnifiedCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 space-y-3 border-t border-[#1E1B1A]/[0.07] bg-white/35">
        <SdgImpactSidebarCard
          totalBranches={branches.length}
          onlineBranches={onlineBranchCount}
          totalMessages={selectedBranch ? messageState.mergedMessages.length : 0}
          onOpenAnalytics={() => handleNavClick('analytics')}
        />

        <div className="px-2 pt-1 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#1E1B1A] truncate">
              {user.displayName || 'Verified Operator'}
            </p>
            <p className="text-[11px] text-[#7D6C69] truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            title="Sign out"
            aria-label="Sign out"
            className="p-2 text-[#6E6560] hover:text-[#1E1B1A] hover:bg-[#1E1B1A]/[0.05] rounded-xl transition-colors shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen na-shell-bg relative flex">
      {/* Desktop Light Integrated Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 na-sidebar-light z-30">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#1E1B1A]/30 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[82vw] na-sidebar-light h-full z-50">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="relative z-10 flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 na-header-glass px-5 sm:px-7 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-[#5A524D] hover:text-[#1E1B1A] rounded-lg cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold tracking-tight truncate text-[#1E1B1A]">
                <span className="font-bold">BranchConnect</span>
                <span className="hidden sm:inline text-[#6E6560] font-normal">
                  {' '}
                  – Distributed Office Communication System
                </span>
              </h2>
            </div>
          </div>

          {/* Right: Soft Rounded Notifications, Settings, and Branch Switcher */}
          <div className="relative flex items-center gap-2 sm:gap-2.5 shrink-0" ref={headerControlsRef}>
            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenPopover((prev) => (prev === 'notifications' ? null : 'notifications'))
                }
                className={`relative p-2.5 rounded-full border transition-all cursor-pointer ${
                  openPopover === 'notifications'
                    ? 'bg-[#F4E3E6] border-[#9F6B74]/40 text-[#1E1B1A]'
                    : 'bg-white/80 border-[#1E1B1A]/10 text-[#4A423E] hover:text-[#1E1B1A] hover:bg-white'
                }`}
                aria-label={`Notifications${unreadMessagesCount > 0 ? ` (${unreadMessagesCount} unread)` : ''}`}
                aria-expanded={openPopover === 'notifications'}
              >
                <Bell className="w-4 h-4" aria-hidden="true" />
                {hasAlertIndicator && (
                  <span
                    className="na-live-dot absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-[#B83B4B] ring-2 ring-[#FAF7F2]"
                    aria-hidden="true"
                  />
                )}
              </button>

              {openPopover === 'notifications' && (
                <NotificationPanel
                  selectedBranchId={selectedBranch?.branchId ?? null}
                  receivedMessages={messageState.receivedMessages}
                  unreadCount={unreadMessagesCount}
                  unifiedAlerts={unifiedAlerts}
                  connectionState={messageState.connectionState}
                  listenerError={messageState.listenerError}
                  usingFallbackQuery={messageState.usingFallbackQuery}
                  onMarkMessageAsRead={messageState.markMessageAsRead}
                  onAcknowledgeUnifiedAlert={onAcknowledgeUnifiedAlert}
                  onNavigate={onNavigate}
                  onSelectThreadPartner={onSelectChatPartner}
                  onClose={() => setOpenPopover(null)}
                />
              )}
            </div>

            {/* Workspace Settings */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenPopover((prev) => (prev === 'settings' ? null : 'settings'))}
                className={`p-2.5 rounded-full border transition-all cursor-pointer ${
                  openPopover === 'settings'
                    ? 'bg-[#EFE7F5] border-[#8A6A9E]/40 text-[#1E1B1A]'
                    : 'bg-white/80 border-[#1E1B1A]/10 text-[#4A423E] hover:text-[#1E1B1A] hover:bg-white'
                }`}
                aria-label="Workspace settings"
                aria-expanded={openPopover === 'settings'}
              >
                <Settings className="w-4 h-4" aria-hidden="true" />
              </button>

              {openPopover === 'settings' && (
                <WorkspaceSettingsPanel
                  selectedBranch={selectedBranch}
                  userEmail={user.email}
                  connectionState={messageState.connectionState}
                  fromCache={messageState.fromCache}
                  usingFallbackQuery={messageState.usingFallbackQuery}
                  onReconnectListeners={messageState.reconnectListeners}
                  onRefreshCheckIn={onRefreshCheckIn}
                  onSignOut={onSignOut}
                  onClose={() => setOpenPopover(null)}
                />
              )}
            </div>

            {/* Interactive Branch Switcher Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenPopover((prev) => (prev === 'branch' ? null : 'branch'))}
                className="inline-flex items-center gap-2.5 pl-1.5 pr-3.5 py-1.5 rounded-full bg-white/85 border border-[#1E1B1A]/12 hover:border-[#9F6B74]/45 hover:bg-white transition-all cursor-pointer shadow-[0_8px_20px_-16px_rgba(72,48,42,0.35)]"
                aria-expanded={openPopover === 'branch'}
                aria-haspopup="listbox"
              >
                <span className="relative w-7 h-7 rounded-full bg-gradient-to-br from-[#D7A2A9] via-[#B47E87] to-[#9882B0] text-white flex items-center justify-center shrink-0">
                  <Network className="w-3.5 h-3.5" aria-hidden="true" />
                  {selectedBranch && (
                    <span
                      className="na-live-dot absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#2B7A5B] ring-2 ring-white"
                      aria-hidden="true"
                    />
                  )}
                </span>
                <span className="text-left leading-tight hidden sm:block">
                  <span className="block text-xs font-bold text-[#1E1B1A] font-mono tabular-nums whitespace-nowrap">
                    {selectedBranch ? selectedBranch.branchId : 'Select Branch'}
                  </span>
                  <span className="block text-[11px] text-[#7D6C69] max-w-[130px] truncate">
                    {selectedBranch ? selectedBranch.name : 'Unassigned tab'}
                  </span>
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[#6E6560] shrink-0" aria-hidden="true" />
              </button>

              {openPopover === 'branch' && (
                <div
                  role="listbox"
                  aria-label="Switch branch for this tab"
                  className="absolute right-0 mt-2 w-64 na-glass-panel rounded-2xl py-1.5 z-40"
                >
                  <div className="px-3.5 py-2 border-b border-[#1E1B1A]/[0.08]">
                    <p className="text-xs font-semibold text-[#1E1B1A]">Select Tab Branch</p>
                    <p className="text-[11px] text-[#7D6C69]">Scoped to this browser tab</p>
                  </div>
                  <div className="max-h-60 overflow-y-auto py-1">
                    {branches.length === 0 ? (
                      <p className="px-3.5 py-2 text-xs text-[#7D6C69]">No branches available</p>
                    ) : (
                      branches.map((branch) => {
                        const isCurrent = selectedBranch?.branchId === branch.branchId;
                        return (
                          <button
                            key={branch.branchId}
                            type="button"
                            role="option"
                            aria-selected={isCurrent}
                            onClick={() => {
                              void onSelectBranch(branch.branchId);
                              setOpenPopover(null);
                            }}
                            className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                              isCurrent
                                ? 'bg-[#F4E3E6]/75 text-[#1E1B1A] font-semibold'
                                : 'text-[#4A423E] hover:bg-[#1E1B1A]/[0.04]'
                            }`}
                          >
                            <span className="truncate">
                              <span className="font-mono font-semibold tabular-nums text-[#1E1B1A]">
                                {branch.branchId}
                              </span>{' '}
                              · {branch.name}
                            </span>
                            {isCurrent && (
                              <span className="text-[11px] text-[#2B7A5B]">Active</span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-5 sm:px-8 py-7">{children}</main>
      </div>
    </div>
  );
}
