import { BranchRegistrationForm } from '../components/BranchRegistrationForm';
import type { Branch } from '../types/branch';
import { formatFirestoreTimestamp } from '../components/BranchCard';

interface RegisterBranchPageProps {
  userId: string;
  branches: Branch[];
  onBranchRegistered: (branch: Branch) => void;
  onSelectBranchForTab: (branchId: string) => void;
}

export function RegisterBranchPage({
  userId,
  branches,
  onBranchRegistered,
  onSelectBranchForTab,
}: RegisterBranchPageProps) {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[#1E1B1A]">
          Register New Office Branch
        </h1>
        <p className="mt-1 text-sm text-[#5C534E] max-w-2xl">
          Add a new office branch to the shared Firestore registry. Every branch receives a
          collision-free deterministic ID via a Firestore transaction.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7">
          <BranchRegistrationForm
            userId={userId}
            onBranchRegistered={onBranchRegistered}
            onSelectBranchForTab={onSelectBranchForTab}
          />
        </div>

        <aside className="lg:col-span-5 na-glass-panel rounded-3xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[#1E1B1A]">ID Generation Specification</h2>
            <ul className="mt-3 space-y-2 text-xs text-[#5C534E] leading-relaxed">
              <li>
                • Prefix: First 3 uppercase alphabetic letters of the city (e.g.,{' '}
                <span className="font-mono text-[#9F6B74]">MUM</span>,{' '}
                <span className="font-mono text-[#9F6B74]">DEL</span>,{' '}
                <span className="font-mono text-[#9F6B74]">HYD</span>).
              </li>
              <li>
                • Counter: Transactional two-digit sequence (<span className="font-mono">01</span>–
                <span className="font-mono">99</span>) tracked per prefix in{' '}
                <span className="font-mono text-[#9F6B74]">branchCounters</span>.
              </li>
              <li>
                • Initial Seeded IDs: <span className="font-mono text-[#9F6B74]">BLR-01</span>,{' '}
                <span className="font-mono text-[#9F6B74]">MUM-01</span>, and{' '}
                <span className="font-mono text-[#9F6B74]">DEL-01</span> are preserved.
              </li>
              <li>
                • Registration State: Always persisted with{' '}
                <span className="font-mono text-[#2B7A5B]">status: &quot;active&quot;</span>.
              </li>
            </ul>
          </div>

          <div className="pt-5 border-t border-[#1E1B1A]/8">
            <h3 className="text-xs font-semibold text-[#1E1B1A]">
              Currently Registered ({branches.length})
            </h3>
            <ul className="mt-3 divide-y divide-[#1E1B1A]/8">
              {branches.slice(0, 6).map((b) => (
                <li key={b.branchId} className="py-2 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <span className="font-mono font-semibold text-[#9F6B74] tabular-nums">
                      {b.branchId}
                    </span>
                    <span className="mx-1.5 text-[#B8ADA5]" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[#1E1B1A] truncate">{b.name}</span>
                  </div>
                  <span className="font-mono text-[#6E655F] tabular-nums shrink-0">
                    {formatFirestoreTimestamp(b.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
