import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { HeartHandshake, Search } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api } from '../services/api.ts';
import { extractApiError } from '../types/lifelink.ts';

export function OnboardingPage() {
  const { user, refreshSession } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const initialIntent = searchParams.get('intent') === 'seeker' ? 'seeker' : 'donor';

  const [selectedRole, setSelectedRole] = useState<'donor' | 'seeker'>(initialIntent);
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      toast.error('Please enter your full name.');
      return;
    }
    setSubmitting(true);
    try {
      await api.post('/auth/select-role', {
        role: selectedRole,
        fullName: fullName.trim(),
        phone: phone.trim(),
      });
      await refreshSession();
      toast.success('Account setup complete.');
      navigate(selectedRole === 'donor' ? '/donor/profile' : '/seeker', { replace: true });
    } catch (err) {
      toast.error(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex flex-col items-center justify-center px-6 py-12">
      <div className="mb-8">
        <BrandLogo />
      </div>

      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl bg-white border border-neutral-200 rounded-xl p-8 space-y-6"
      >
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">
            Complete your LifeLink setup
          </h1>
          <p className="mt-1.5 text-sm text-[#5B6470]">
            Choose how you will use the platform. Administrator access is provisioned exclusively by the server.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setSelectedRole('donor')}
            className={`text-left p-5 rounded-xl border transition-colors ${
              selectedRole === 'donor'
                ? 'border-[#9B1C1C] bg-[#FDF2F2]'
                : 'border-neutral-200 bg-white hover:border-neutral-300'
            }`}
          >
            <HeartHandshake className="w-5 h-5 text-[#9B1C1C]" />
            <div className="mt-3 text-sm font-semibold text-[#1A1D21]">Blood Donor</div>
            <p className="mt-1 text-xs text-[#5B6470] leading-relaxed">
              Manage your blood group, consent preferences, matching requests, donation history, and camp seats.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSelectedRole('seeker')}
            className={`text-left p-5 rounded-xl border transition-colors ${
              selectedRole === 'seeker'
                ? 'border-[#9B1C1C] bg-[#FDF2F2]'
                : 'border-neutral-200 bg-white hover:border-neutral-300'
            }`}
          >
            <Search className="w-5 h-5 text-[#9B1C1C]" />
            <div className="mt-3 text-sm font-semibold text-[#1A1D21]">Blood Seeker</div>
            <p className="mt-1 text-xs text-[#5B6470] leading-relaxed">
              Search verified compatible donors, submit hospital blood requests, and track donor responses.
            </p>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="onb-name" className="block text-xs font-medium text-[#5B6470] mb-1">
              Full name
            </label>
            <input
              id="onb-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="onb-phone" className="block text-xs font-medium text-[#5B6470] mb-1">
              Contact phone (optional)
            </label>
            <input
              id="onb-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98450 00000"
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full h-11 text-sm font-semibold text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg transition-colors disabled:opacity-60"
        >
          {submitting
            ? 'Saving...'
            : selectedRole === 'donor'
              ? 'Continue to Donor Profile'
              : 'Continue to Seeker Dashboard'}
        </button>
      </form>
    </div>
  );
}
