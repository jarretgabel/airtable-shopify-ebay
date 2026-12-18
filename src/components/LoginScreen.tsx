import { FormEvent, useState } from 'react';
import { useAuthStore } from '@/stores/auth/authStore';
import { SignalPathLockup } from '@/components/app/SignalPathLogo';

interface LoginScreenProps {
  onLoggedIn: () => void;
}

export function LoginScreen({ onLoggedIn }: LoginScreenProps) {
  const login = useAuthStore((state) => state.login);
  const requestPasswordReset = useAuthStore((state) => state.requestPasswordReset);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetStatus, setResetStatus] = useState<string | null>(null);

  async function submitLogin(nextEmail: string, nextPassword: string): Promise<void> {
    if (submitting) return;

    setSubmitting(true);
    const result = await login(nextEmail, nextPassword);
    setSubmitting(false);
    if (!result.success) {
      setError(result.message);
      return;
    }

    setError(null);
    onLoggedIn();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    await submitLogin(email, password);
  }

  async function handleForgotPassword(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const result = await requestPasswordReset(resetEmail);
    setResetStatus(result.message);
  }

  function handleLoginEnterKeyDown(event: React.KeyboardEvent<HTMLInputElement>): void {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }

  const labelClassName = 'text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]';
  const inputClassName = 'w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2.5 text-sm text-[var(--ink)] outline-none transition focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent-soft-bg)]';
  const revealButtonClassName = 'shrink-0 rounded-lg border border-[var(--line)] bg-white/5 px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition hover:bg-white/10';

  return (
    <main className="min-h-screen px-5 py-8 text-[var(--ink)]">
      <section className="mx-auto w-full max-w-xl rounded-[1.4rem] border border-[var(--line)] bg-[var(--panel)] p-6 shadow-[0_30px_60px_rgba(0,0,0,0.45)] backdrop-blur">
        <SignalPathLockup size="lg" tone="page" />
        <h1 className="font-display mt-7 text-[2.6rem] leading-none text-[var(--ink)]">Sign in</h1>
        <p className="mt-3 text-sm leading-6 text-[var(--muted)]">Access is permission-based per user account.</p>

        <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-2.5">
          <label className={labelClassName} htmlFor="login-email">Email</label>
          <input
            id="login-email"
            className={inputClassName}
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            onKeyDown={handleLoginEnterKeyDown}
            required
            autoComplete="email"
          />

          <div className="mt-2 flex items-center justify-between gap-3">
            <label className={labelClassName} htmlFor="login-password">Password</label>
            <button
              type="button"
              className={revealButtonClassName}
              aria-controls="login-password"
              aria-pressed={showPassword}
              onClick={() => setShowPassword((value) => !value)}
            >
              {showPassword ? 'Hide' : 'Reveal'}
            </button>
          </div>
          <input
            id="login-password"
            className={inputClassName}
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            onKeyDown={handleLoginEnterKeyDown}
            required
            autoComplete="current-password"
          />

          {error && <p className="mt-1 text-sm text-[var(--chip-danger-ink)]">{error}</p>}

          <button type="submit" disabled={submitting} className="mt-3 rounded-xl bg-gradient-to-r from-cyan-700 to-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:from-cyan-600 hover:to-blue-500 disabled:cursor-not-allowed disabled:opacity-60">
            {submitting ? 'Logging In...' : 'Log In'}
          </button>
        </form>

        <button
          type="button"
          className="mt-4 text-left text-sm font-medium text-[var(--chip-info-ink)] transition hover:text-[var(--accent)]"
          onClick={() => setShowForgotPassword((value) => !value)}
        >
          Forgot password?
        </button>

        {showForgotPassword && (
          <form onSubmit={handleForgotPassword} className="mt-4 flex flex-col gap-2.5 border-t border-[var(--line)] pt-4">
            <label className={labelClassName} htmlFor="forgot-email">Account email</label>
            <input
              id="forgot-email"
              className={inputClassName}
              type="email"
              value={resetEmail}
              onChange={(event) => setResetEmail(event.target.value)}
              required
              autoComplete="email"
            />
            <button type="submit" className="rounded-xl border border-[var(--line)] bg-white/8 px-4 py-2.5 text-sm font-semibold text-[var(--ink)] transition hover:bg-white/12">
              Send reset email
            </button>
            {resetStatus && <p className="text-sm text-[var(--chip-success-ink)]">{resetStatus}</p>}
          </form>
        )}

      </section>
    </main>
  );
}
