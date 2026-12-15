import { FormEvent, useState } from 'react';
import { useAuthStore } from '@/stores/auth/authStore';

interface ResetPasswordScreenProps {
  token: string | null;
  onResetSuccess: () => void;
  onBackToLogin: () => void;
}

export function ResetPasswordScreen({ token, onResetSuccess, onBackToLogin }: ResetPasswordScreenProps) {
  const resetPassword = useAuthStore((state) => state.resetPassword);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    if (!token) {
      setError('Missing reset token. Please use the reset link from your email.');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    const result = await resetPassword(token, password);
    if (!result.success) {
      setError(result.message);
      return;
    }

    setError(null);
    setStatus(result.message);
    window.setTimeout(onResetSuccess, 1000);
  }

  const labelClassName = 'text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-[var(--muted)]';
  const inputClassName = 'w-full rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] px-3 py-2.5 text-sm text-[var(--ink)] outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-500/30';
  const revealButtonClassName = 'shrink-0 rounded-lg border border-[var(--line)] bg-white/5 px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition hover:bg-white/10';

  return (
    <main className="min-h-screen px-5 py-8 text-[var(--ink)]">
      <section className="mx-auto w-full max-w-xl rounded-[1.4rem] border border-[var(--line)] bg-[var(--panel)] p-6 shadow-[0_24px_48px_rgba(6,13,23,0.45)] backdrop-blur">
        <p className="m-0 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--chip-info-ink)]">Account Recovery</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight text-[var(--ink)]">Reset your password</h1>

        <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-3">
            <label className={labelClassName} htmlFor="new-password">New password</label>
            <button
              type="button"
              className={revealButtonClassName}
              aria-controls="new-password confirm-password"
              aria-pressed={showPasswords}
              onClick={() => setShowPasswords((value) => !value)}
            >
              {showPasswords ? 'Hide' : 'Reveal'}
            </button>
          </div>
          <input
            id="new-password"
            className={inputClassName}
            type={showPasswords ? 'text' : 'password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            autoComplete="new-password"
          />

          <div className="mt-2 flex items-center justify-between gap-3">
            <label className={labelClassName} htmlFor="confirm-password">Confirm password</label>
            <button
              type="button"
              className={revealButtonClassName}
              aria-controls="new-password confirm-password"
              aria-pressed={showPasswords}
              onClick={() => setShowPasswords((value) => !value)}
            >
              {showPasswords ? 'Hide' : 'Reveal'}
            </button>
          </div>
          <input
            id="confirm-password"
            className={inputClassName}
            type={showPasswords ? 'text' : 'password'}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
            autoComplete="new-password"
          />

          {error && <p className="mt-1 text-sm text-[var(--chip-danger-ink)]">{error}</p>}
          {status && <p className="mt-1 text-sm text-[var(--chip-success-ink)]">{status}</p>}

          <button type="submit" className="mt-3 rounded-xl bg-gradient-to-r from-cyan-700 to-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:from-cyan-600 hover:to-blue-500">
            Reset password
          </button>
        </form>

        <button type="button" className="mt-4 text-left text-sm font-medium text-[var(--chip-info-ink)] transition hover:text-[var(--accent)]" onClick={onBackToLogin}>
          Back to login
        </button>
      </section>
    </main>
  );
}
