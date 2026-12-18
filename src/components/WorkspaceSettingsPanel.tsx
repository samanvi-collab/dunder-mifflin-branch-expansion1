import { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Database,
  LogOut,
  RefreshCw,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { isFirebaseConfigured, testConnection } from '../firebase/config';
import type { Branch } from '../types/branch';
import type { ListenerConnectionState } from '../types/message';

interface WorkspaceSettingsPanelProps {
  selectedBranch: Branch | null;
  userEmail: string | null;
  connectionState: ListenerConnectionState;
  fromCache: boolean;
  usingFallbackQuery: boolean;
  onReconnectListeners: () => void;
  onRefreshCheckIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onClose: () => void;
}

export function WorkspaceSettingsPanel({
  selectedBranch,
  userEmail,
  connectionState,
  fromCache,
  usingFallbackQuery,
  onReconnectListeners,
  onRefreshCheckIn,
  onSignOut,
  onClose,
}: WorkspaceSettingsPanelProps) {
  const [testingDb, setTestingDb] = useState(false);
  const [dbPingResult, setDbPingResult] = useState<'idle' | 'ok' | 'offline'>('idle');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [refreshingCheckIn, setRefreshingCheckIn] = useState(false);

  const handleTestConnection = async () => {
    setTestingDb(true);
    const ok = await testConnection();
    setDbPingResult(ok ? 'ok' : 'offline');
    setTestingDb(false);
  };

  const handleCopyTabUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCheckIn = async () => {
    setRefreshingCheckIn(true);
    try {
      await onRefreshCheckIn();
    } finally {
      setRefreshingCheckIn(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Workspace Settings"
      className="absolute right-0 mt-2 w-80 sm:w-96 na-glass-panel rounded-3xl z-40 overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[#1E1B1A]/[0.08] flex items-center justify-between bg-white/60">
        <div className="flex items-center gap-2">
          <Settings className="w-4 h-4 text-[#9F6B74]" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-[#1E1B1A]">Workspace Settings</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-[#6E6560] hover:text-[#1E1B1A] cursor-pointer"
        >
          Close
        </button>
      </div>

      <div className="p-4 space-y-4 text-xs">
        {/* Firestore Connection Status */}
        <div className="na-glass-subpanel rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E1B1A]">
              <Database className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
              Firestore Sync
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] capitalize text-[#3D3633]">
              <span
                className={`w-2 h-2 rounded-full ${
                  connectionState === 'live'
                    ? 'bg-[#2B7A5B]'
                    : connectionState === 'offline'
                      ? 'bg-[#B4691E]'
                      : 'bg-[#A39892]'
                }`}
                aria-hidden="true"
              />
              {connectionState}
            </span>
          </div>

          <div className="text-[11px] text-[#5A524D] space-y-1">
            <p>
              Config status:{' '}
              <span className="font-medium text-[#1E1B1A]">
                {isFirebaseConfigured ? 'Configured' : 'Incomplete'}
              </span>
            </p>
            <p>
              Snapshot source:{' '}
              <span className="font-medium text-[#1E1B1A]">
                {fromCache ? 'Local cache' : 'Firestore server'}
              </span>
            </p>
            <p>
              Query mode:{' '}
              <span className="font-medium text-[#1E1B1A]">
                {usingFallbackQuery ? 'Single-field fallback' : 'Composite indexed'}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleTestConnection()}
              disabled={testingDb}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white border border-[#1E1B1A]/12 text-[#1E1B1A] font-medium hover:bg-[#F7EFEA] disabled:opacity-60 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-[#2B7A5B]" aria-hidden="true" />
              {testingDb
                ? 'Checking...'
                : dbPingResult === 'ok'
                  ? 'Server Reachable'
                  : dbPingResult === 'offline'
                    ? 'Client Offline'
                    : 'Verify Server'}
            </button>
            <button
              type="button"
              onClick={onReconnectListeners}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white border border-[#1E1B1A]/12 text-[#1E1B1A] font-medium hover:bg-[#F7EFEA] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#9F6B74]" aria-hidden="true" />
              Reconnect
            </button>
          </div>
        </div>

        {/* Tab Session Actions */}
        <div className="space-y-2">
          <p className="font-semibold text-[#1E1B1A]">Tab Identity &amp; Check-In</p>
          <p className="text-[11px] text-[#6E6560]">
            {selectedBranch
              ? `Bound to ${selectedBranch.branchId} (${selectedBranch.name})`
              : 'No branch selected for this browser tab.'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyTabUrl()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/80 border border-[#1E1B1A]/12 text-[#3D3633] font-medium hover:bg-white cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              {copiedUrl ? 'Copied!' : 'Copy Tab URL'}
            </button>
            {selectedBranch && (
              <button
                type="button"
                onClick={() => void handleCheckIn()}
                disabled={refreshingCheckIn}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[#F4E3E6] border border-[#9F6B74]/30 text-[#1E1B1A] font-medium hover:bg-[#EDD6DA] disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${refreshingCheckIn ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {refreshingCheckIn ? 'Updating...' : 'Ping Check-In'}
              </button>
            )}
          </div>
        </div>

        {/* Authenticated Account */}
        <div className="pt-3 border-t border-[#1E1B1A]/[0.08] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1 text-[11px] text-[#2B7A5B] font-medium">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Verified Session</span>
            </div>
            <p className="text-xs text-[#1E1B1A] truncate">{userEmail || 'Authenticated user'}</p>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#1E1B1A]/12 bg-white text-[#1E1B1A] font-medium hover:bg-[#F7EFEA] shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
