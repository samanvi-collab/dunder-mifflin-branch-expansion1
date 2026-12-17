import { useState } from 'react';
import { LockKeyhole, LogIn, Network, ShieldCheck } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../firebase/config';

export function AuthGate() {
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unable to complete sign-in. Please try again.';
      setAuthError(message);
    } finally {
      setIsSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen na-shell-bg relative flex flex-col justify-center items-center px-6 py-12 overflow-hidden">
      <div className="relative z-10 w-full max-w-md na-hero-surface na-card-hover rounded-3xl p-8 sm:p-9">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#D8A7AE] via-[#B48790] to-[#9E88B5] text-white flex items-center justify-center shrink-0 shadow-[0_8px_20px_-8px_rgba(159,107,116,0.55)]">
            <Network className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#1E1B1A]">BranchConnect</h1>
            <p className="text-xs text-[#7D6C69]">Distributed Smart Office Platform</p>
          </div>
        </div>

        <div className="mt-6 pt-6 border-t border-[#1E1B1A]/10">
          <h2 className="font-editorial text-3xl font-semibold text-[#1E1B1A] leading-tight">
            Sign in to access branch operations
          </h2>
          <p className="mt-2.5 text-sm text-[#5A524D] leading-relaxed">
            Firestore access is restricted to verified operators. Authenticate with your Google
            account to view registered branches, register new offices, and bind this browser tab to a
            branch identity.
          </p>

          <div className="mt-5 space-y-2.5 text-xs text-[#5A524D]">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#2B7A5B] shrink-0" aria-hidden="true" />
              <span>Authenticated Firestore security rules enforced</span>
            </div>
            <div className="flex items-center gap-2.5">
              <LockKeyhole className="w-4 h-4 text-[#9F6B74] shrink-0" aria-hidden="true" />
              <span>Per-tab branch session isolation for multi-office testing</span>
            </div>
          </div>

          {authError && (
            <div
              role="alert"
              className="mt-5 p-3 bg-[#FBECEE] border border-[#E7B9C0] rounded-2xl text-xs text-[#9C2F3F]"
            >
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={handleSignIn}
            disabled={isSigningIn}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium text-white bg-[#1E1B1A] rounded-full hover:bg-[#352F2D] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogIn className="w-4 h-4" aria-hidden="true" />
            {isSigningIn ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </div>
      </div>
    </div>
  );
}
