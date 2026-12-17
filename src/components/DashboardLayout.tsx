import { useState, type ReactNode } from 'react';
import {
  Building2,
  LayoutGrid,
  LogOut,
  Menu,
  MessageSquare,
  MonitorCheck,
  Network,
  PlusSquare,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { Branch, DashboardSection } from '../types/branch';

interface DashboardLayoutProps {
  activeSection: DashboardSection;
  onNavigate: (section: DashboardSection) => void;
  user: User;
  onSignOut: () => Promise<void>;
  selectedBranch: Branch | null;
  unreadMessagesCount?: number;
  children: ReactNode;
}

const NAV_ITEMS: ReadonlyArray<{
  id: DashboardSection;
  label: string;
  icon: typeof LayoutGrid;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'branches', label: 'Branches', icon: Network },
  { id: 'messages', label: 'Messages', icon: MessageSquare },
  { id: 'select', label: 'Select Branch', icon: MonitorCheck },
  { id: 'register', label: 'Register Branch', icon: PlusSquare },
];

const SECTION_TITLES: Record<DashboardSection, string> = {
  overview: 'Overview',
  branches: 'Branch Directory',
  messages: 'Branch Messaging',
  select: 'Tab Branch Selection',
  register: 'Register New Branch',
};

export function DashboardLayout({
  activeSection,
  onNavigate,
  user,
  onSignOut,
  selectedBranch,
  unreadMessagesCount = 0,
  children,
}: DashboardLayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNavClick = (section: DashboardSection) => {
    onNavigate(section);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between">
      <div>
        <div className="px-5 py-5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" aria-hidden="true" />
            </div>
            <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              BranchConnect
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav aria-label="Primary navigation" className="p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="flex-1 text-left">{item.label}</span>
                {item.id === 'messages' && unreadMessagesCount > 0 && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isActive ? 'text-slate-200' : 'text-blue-700'
                    }`}
                  >
                    {unreadMessagesCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-slate-200 space-y-4">
        <div className="text-xs">
          <p className="text-slate-500">Current Tab Identity</p>
          {selectedBranch ? (
            <p className="mt-1 font-medium text-slate-900 truncate">
              <span className="font-mono tabular-nums">{selectedBranch.branchId}</span>
              <span aria-hidden="true"> · </span>
              <span>{selectedBranch.name}</span>
            </p>
          ) : (
            <p className="mt-1 text-slate-600">Unassigned</p>
          )}
        </div>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-900 truncate">
              {user.displayName || 'Verified Operator'}
            </p>
            <p className="text-xs text-slate-500 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            title="Sign out"
            aria-label="Sign out"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors shrink-0 cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] bg-white border-r border-slate-200 h-full z-50">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="font-semibold text-slate-900 whitespace-nowrap shrink-0">
                BranchConnect
              </span>
              <span className="text-slate-400" aria-hidden="true">
                /
              </span>
              <span className="text-slate-600 truncate">{SECTION_TITLES[activeSection]}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('register')}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Register Branch
          </button>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-6 py-8">{children}</main>
      </div>
    </div>
  );
}
