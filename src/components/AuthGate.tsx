import { useState } from 'react';
import { Building2, LockKeyhole, LogIn, ShieldCheck } from 'lucide-react';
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
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-6 py-12">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">BranchConnect</h1>
            <p className="text-xs text-slate-500">Distributed Office Communication System</p>
          </div>
        </div>

        <div className="mt-6 pt-6 border-t border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Sign in to access branch infrastructure
          </h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Firestore access is restricted to verified operators. Authenticate with your Google
            account to view registered branches, register new offices, and bind this browser tab to a
            branch identity.
          </p>

          <div className="mt-5 space-y-2.5 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
              <span>Authenticated Firestore security rules enforced</span>
            </div>
            <div className="flex items-center gap-2">
              <LockKeyhole className="w-4 h-4 text-slate-700 shrink-0" aria-hidden="true" />
              <span>Per-tab branch session isolation for multi-office testing</span>
            </div>
          </div>

          {authError && (
            <div
              role="alert"
              className="mt-5 p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700"
            >
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={handleSignIn}
            disabled={isSigningIn}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogIn className="w-4 h-4" aria-hidden="true" />
            {isSigningIn ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </div>
      </div>
    </div>
  );
}
