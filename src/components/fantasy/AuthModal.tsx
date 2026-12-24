import { useState, type FormEvent } from 'react';
import { X, Mail, Lock, User, KeyRound, ArrowRight, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiFetch, setSessionToken } from '../../lib/apiClient';
import { signInWithGoogle } from '../../lib/firebase';
import { BrandLogo } from './TeamAvatar';
import type { UserProfile } from '../../fantasyTypes';

type AuthMode = 'login' | 'signup' | 'forgot' | 'reset';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [demoCodeBanner, setDemoCodeBanner] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!open) return null;

  const resetMessages = () => {
    setError(null);
    setSuccess(null);
  };

  const handleGoogleSignIn = async () => {
    resetMessages();
    setLoading(true);
    try {
      await signInWithGoogle();
      setSessionToken(null);
      const data = await apiFetch<{ user: UserProfile }>('/api/me');
      onAuthenticated(data.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setSessionToken(res.token);
        onAuthenticated(res.user);
        onClose();
      } else if (mode === 'signup') {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({ email, password, username }),
        });
        setSessionToken(res.token);
        onAuthenticated(res.user);
        onClose();
      } else if (mode === 'forgot') {
        const res = await apiFetch<{ message: string; demoResetCode?: string }>(
          '/api/auth/forgot-password',
          {
            method: 'POST',
            body: JSON.stringify({ email }),
          }
        );
        setSuccess(res.message);
        if (res.demoResetCode) {
          setDemoCodeBanner(res.demoResetCode);
          setResetCode(res.demoResetCode);
        }
        setMode('reset');
      } else if (mode === 'reset') {
        const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ email, code: resetCode, newPassword: password }),
        });
        setSuccess(res.message);
        setDemoCodeBanner(null);
        setPassword('');
        setMode('login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'w-full rounded-xl bg-slate-50 border border-slate-200 pl-10 pr-4 py-2.5 text-sm text-[#172033] placeholder:text-slate-400 focus:bg-white focus:border-[#2563EB] transition';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Account sign in"
    >
      <div className="surface-card animate-modal-rise w-full max-w-md rounded-2xl p-6 sm:p-7 relative">
        <button
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="mb-5">
          <BrandLogo />
          <h2 className="font-display text-2xl font-bold text-[#172033] mt-4">
            {mode === 'login' && 'Welcome back'}
            {mode === 'signup' && 'Create your manager account'}
            {mode === 'forgot' && 'Reset your password'}
            {mode === 'reset' && 'Set a new password'}
          </h2>
          <p className="text-sm text-[#64748B] mt-1">
            {mode === 'login' && 'Sign in to build squads, join contests, and track live points.'}
            {mode === 'signup' && 'Start with 1,500 free-to-play virtual points. No real money.'}
            {mode === 'forgot' && 'Enter your email address to generate a temporary reset code.'}
            {mode === 'reset' && 'Enter the reset code and choose a new password.'}
          </p>
        </div>

        {(mode === 'login' || mode === 'signup') && (
          <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 mb-5">
            <button
              type="button"
              onClick={() => {
                resetMessages();
                setMode('login');
              }}
              className={`rounded-lg py-2 text-sm font-semibold transition cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-[#172033] shadow-xs'
                  : 'text-[#64748B] hover:text-[#172033]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                resetMessages();
                setMode('signup');
              }}
              className={`rounded-lg py-2 text-sm font-semibold transition cursor-pointer ${
                mode === 'signup'
                  ? 'bg-white text-[#172033] shadow-xs'
                  : 'text-[#64748B] hover:text-[#172033]'
              }`}
            >
              Create Account
            </button>
          </div>
        )}

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="mb-4 flex items-start gap-2 rounded-xl bg-green-50 border border-green-200 px-3.5 py-2.5 text-sm text-green-800">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-[#16A34A]" />
            <span>{success}</span>
          </div>
        )}

        {demoCodeBanner && mode === 'reset' && (
          <div className="mb-4 rounded-xl bg-blue-50 border border-blue-200 px-3.5 py-2.5 text-xs text-blue-900">
            Temporary reset code (valid 15 minutes):{' '}
            <span className="font-mono-num font-bold text-[#2563EB] tracking-wider">
              {demoCodeBanner}
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Manager Name
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={28}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. Rahul Verma"
                  className={inputClass}
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className={inputClass}
              />
            </div>
          </div>

          {mode === 'reset' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Reset Code
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  placeholder="6-digit code"
                  className={`${inputClass} font-mono-num`}
                />
              </div>
            </div>
          )}

          {mode !== 'forgot' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  {mode === 'reset' ? 'New Password' : 'Password'}
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      resetMessages();
                      setMode('forgot');
                    }}
                    className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={mode === 'login' ? 1 : 6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'login' ? 'Enter password' : 'Minimum 6 characters'}
                  className={inputClass}
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#2563EB] hover:bg-blue-700 disabled:opacity-60 text-white font-semibold py-2.5 px-4 text-sm flex items-center justify-center gap-2 transition cursor-pointer mt-2"
          >
            {loading ? (
              'Please wait...'
            ) : (
              <>
                {mode === 'login' && 'Sign In'}
                {mode === 'signup' && 'Create Free Account'}
                {mode === 'forgot' && 'Generate Reset Code'}
                {mode === 'reset' && 'Update Password'}
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        {(mode === 'login' || mode === 'signup') && (
          <>
            <div className="my-4 flex items-center gap-3">
              <div className="h-px bg-slate-200 flex-1" />
              <span className="text-xs font-medium text-slate-400">or</span>
              <div className="h-px bg-slate-200 flex-1" />
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleSignIn}
              className="w-full rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#172033] font-semibold py-2.5 px-4 text-sm flex items-center justify-center gap-2.5 transition cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              Continue with Google
            </button>
          </>
        )}

        {(mode === 'forgot' || mode === 'reset') && (
          <button
            type="button"
            onClick={() => {
              resetMessages();
              setMode('login');
            }}
            className="w-full text-center text-xs font-medium text-[#64748B] hover:text-[#172033] mt-4 cursor-pointer"
          >
            Back to Sign In
          </button>
        )}

        <p className="text-[11px] text-center text-slate-400 mt-5">
          Free-to-play fantasy cricket using virtual points only. No real money or deposits.
        </p>
      </div>
    </div>
  );
}
