import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LoginScreen } from '@/components/LoginScreen';

const useAuthStoreMock = vi.fn();

vi.mock('@/stores/auth/authStore', () => ({
  useAuthStore: (selector: (state: { login: (...args: unknown[]) => unknown; requestPasswordReset: (...args: unknown[]) => unknown }) => unknown) => useAuthStoreMock(selector),
}));

describe('LoginScreen', () => {
  it('submits the sign-in form when Enter is pressed in the password field', async () => {
    const login = vi.fn().mockResolvedValue({ success: true, message: '' });
    const requestPasswordReset = vi.fn().mockResolvedValue({ message: 'ok', resetLink: null });
    useAuthStoreMock.mockImplementation((selector) => selector({ login, requestPasswordReset }));
    const onLoggedIn = vi.fn();

    render(<LoginScreen onLoggedIn={onLoggedIn} />);

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'owner@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Owner123!' } });
    fireEvent.keyDown(screen.getByLabelText('Password'), { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      expect(login).toHaveBeenCalledWith('owner@example.com', 'Owner123!');
    });
    expect(onLoggedIn).toHaveBeenCalledTimes(1);
  });

  it('does not render the owner package-script note', () => {
    const login = vi.fn().mockResolvedValue({ success: true, message: '' });
    const requestPasswordReset = vi.fn().mockResolvedValue({ message: 'ok', resetLink: null });
    useAuthStoreMock.mockImplementation((selector) => selector({ login, requestPasswordReset }));

    render(<LoginScreen onLoggedIn={vi.fn()} />);

    expect(screen.queryByText('Owner accounts are created or promoted manually with the package script.')).not.toBeInTheDocument();
  });

  it('does not render quick login links and keeps development reset links hidden', async () => {
    const login = vi.fn().mockResolvedValue({ success: true, message: '' });
    const requestPasswordReset = vi.fn().mockResolvedValue({ message: 'Reset sent.', resetLink: 'http://localhost/reset' });
    useAuthStoreMock.mockImplementation((selector) => selector({ login, requestPasswordReset }));

    render(<LoginScreen onLoggedIn={vi.fn()} />);

    expect(screen.queryByText('Test account logins')).not.toBeInTheDocument();
    expect(screen.queryByText(/@example\.com \//)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Log In as / })).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Forgot password?'));
    fireEvent.change(screen.getByLabelText('Account email'), { target: { value: 'user@example.com' } });
    fireEvent.click(screen.getByText('Send reset email'));

    await waitFor(() => {
      expect(requestPasswordReset).toHaveBeenCalledWith('user@example.com');
    });

    expect(screen.queryByText(/Development reset link:/)).not.toBeInTheDocument();
  });
});