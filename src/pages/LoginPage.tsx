import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo.tsx';
import { useAuth } from '../context/AuthContext.tsx';

export function LoginPage() {
  const { user, loading, authError, signIn } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const intent = searchParams.get('intent');

  useEffect(() => {
    if (loading || !user) return;
    if (user.role === 'admin') {
      navigate('/admin', { replace: true });
    } else if (!user.roleSelected) {
      navigate(intent ? `/onboarding?intent=${intent}` : '/onboarding', { replace: true });
    } else if (user.role === 'seeker') {
      navigate('/seeker', { replace: true });
    } else {
      navigate('/donor', { replace: true });
    }
  }, [user, loading, navigate, intent]);

  const handleGoogleSignIn = async () => {
    setLocalError(null);
    setSubmitting(true);
    try {
      await signIn();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sign-in was cancelled or failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setLocalError('Unable to complete Google sign-in. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex flex-col">
      <div className="max-w-[1200px] w-full mx-auto px-6 h-16 flex items-center justify-between">
        <Link to="/" aria-label="LifeLink home">
          <BrandLogo />
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-[#5B6470] hover:text-[#1A1D21]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to homepage
        </Link>
      </div>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md bg-white border border-neutral-200 rounded-xl p-8">
          <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">
            Sign in to LifeLink
          </h1>
          <p className="mt-2 text-sm text-[#5B6470] leading-relaxed">
            Access your donor profile, submit and track blood requests, or manage platform inventory and donation camps securely.
          </p>

          {(authError || localError) && (
            <div className="mt-5 text-sm text-[#9B1C1C] bg-[#FDF2F2] border border-red-200 rounded-lg px-4 py-3">
              {authError || localError}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={submitting || loading}
            className="mt-6 w-full h-11 inline-flex items-center justify-center gap-3 px-4 text-sm font-semibold text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg transition-colors disabled:opacity-60"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            {submitting ? 'Signing in...' : 'Continue with Google'}
          </button>

          <p className="mt-6 text-xs text-[#5B6470] leading-relaxed">
            New accounts can choose between a <strong className="text-[#1A1D21]">Blood Donor</strong> or <strong className="text-[#1A1D21]">Blood Seeker</strong> role right after signing in. Role permissions are enforced on the server.
          </p>
        </div>
      </main>
    </div>
  );
}
