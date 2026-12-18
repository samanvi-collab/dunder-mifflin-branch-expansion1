import { useState, type FormEvent } from 'react';
import { CheckCircle2, PlusCircle } from 'lucide-react';
import { deriveCityPrefix, registerNewBranch } from '../services/branchService';
import { BRANCH_SCHEMA_LIMITS, type Branch } from '../types/branch';

interface BranchRegistrationFormProps {
  userId: string;
  onBranchRegistered: (branch: Branch) => void;
  onSelectBranchForTab: (branchId: string) => void;
}

export function BranchRegistrationForm({
  userId,
  onBranchRegistered,
  onSelectBranchForTab,
}: BranchRegistrationFormProps) {
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [createdBranch, setCreatedBranch] = useState<Branch | null>(null);

  const cityPrefix = deriveCityPrefix(city);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setCreatedBranch(null);
    setIsSubmitting(true);

    try {
      const branch = await registerNewBranch({ name, city }, userId);
      setCreatedBranch(branch);
      setName('');
      setCity('');
      onBranchRegistered(branch);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Failed to register branch in Firestore.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="na-glass-panel rounded-3xl p-6">
      <h2 className="text-lg font-semibold text-[#1E1B1A]">Register New Branch</h2>
      <p className="mt-1 text-sm text-[#5C534E]">
        Branch IDs are generated atomically inside a Firestore transaction using the first three
        uppercase letters of the city and a two-digit counter.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-5">
        <div>
          <label htmlFor="branch-name" className="block text-sm font-medium text-[#1E1B1A]">
            Branch name
          </label>
          <input
            id="branch-name"
            type="text"
            required
            minLength={BRANCH_SCHEMA_LIMITS.NAME_MIN_LENGTH}
            maxLength={BRANCH_SCHEMA_LIMITS.NAME_MAX_LENGTH}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Hyderabad Tech Park Branch"
            className="na-input mt-1.5 w-full px-3.5 py-2.5 text-sm rounded-xl"
          />
          <p className="mt-1 text-xs text-[#6E655F]">
            {BRANCH_SCHEMA_LIMITS.NAME_MIN_LENGTH}–{BRANCH_SCHEMA_LIMITS.NAME_MAX_LENGTH} characters
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="branch-city" className="block text-sm font-medium text-[#1E1B1A]">
              City
            </label>
            <span className="text-xs text-[#9F6B74] font-mono tabular-nums">
              {cityPrefix ? `ID format: ${cityPrefix}-##` : 'ID format: XXX-##'}
            </span>
          </div>
          <input
            id="branch-city"
            type="text"
            required
            minLength={BRANCH_SCHEMA_LIMITS.CITY_MIN_LENGTH}
            maxLength={BRANCH_SCHEMA_LIMITS.CITY_MAX_LENGTH}
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="e.g., Hyderabad"
            className="na-input mt-1.5 w-full px-3.5 py-2.5 text-sm rounded-xl"
          />
          <p className="mt-1 text-xs text-[#6E655F]">
            Enter at least 3 alphabetic characters to derive the city prefix.
          </p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="p-3.5 bg-[#FDEEEF] border border-[#B83B4B]/25 rounded-2xl text-xs text-[#9C2A39]"
          >
            {errorMessage}
          </div>
        )}

        {createdBranch && (
          <div
            role="status"
            className="p-4 bg-[#EFF7F2] border border-[#2B7A5B]/25 rounded-2xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <CheckCircle2
                className="w-4 h-4 text-[#2B7A5B] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="text-xs text-[#1E1B1A]">
                <p className="font-semibold">
                  Branch registered:{' '}
                  <span className="font-mono tabular-nums text-[#2B7A5B]">
                    {createdBranch.branchId}
                  </span>
                </p>
                <p className="mt-0.5 text-[#5C534E]">
                  {createdBranch.name} · {createdBranch.city} · Status: {createdBranch.status}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectBranchForTab(createdBranch.branchId)}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#2B7A5B] rounded-full hover:bg-[#23654B] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Represent in This Tab
            </button>
          </div>
        )}

        <div className="pt-2">
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1E1B1A] rounded-full hover:bg-[#352F2D] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer shadow-[0_12px_24px_-12px_rgba(30,27,26,0.45)]"
          >
            <PlusCircle className="w-4 h-4" aria-hidden="true" />
            {isSubmitting ? 'Registering in Firestore...' : 'Register Branch'}
          </button>
        </div>
      </form>
    </div>
  );
}
