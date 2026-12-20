import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { getErrorMessage } from '../lib/api';
import { useAuth } from '../contexts/auth-context';
import { Alert } from '../components/ui';

export function RegisterPage() {
  const { user, configured, loading, signUp } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = searchParams.get('redirect') || '/account';
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);

  if (!loading && user && !needsConfirmation) return <Navigate to={redirectTo} replace />;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (password.length < 8) {
      setError('Please choose a password with at least 8 characters.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await signUp(email.trim(), password, fullName.trim());
      if (result.needsConfirmation) {
        setNeedsConfirmation(true);
      } else {
        navigate(redirectTo, { replace: true });
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="container-page py-12">
      <div className="mx-auto max-w-md">
        <div className="card p-6 sm:p-8">
          <h1 className="text-2xl font-bold text-stone-900">Create an account</h1>
          <p className="mt-1 text-sm text-stone-600">
            An account lets you track your orders and save delivery addresses. It is optional —
            guest checkout is always available.
          </p>
          {!configured ? (
            <>
              <div className="mt-5">
                <Alert variant="warning" title="Customer accounts are not configured">
                  Accounts are temporarily unavailable. You can still check out as a guest.
                </Alert>
              </div>
              <Link to="/products" className="btn-primary mt-4 w-full">
                Continue to shop
              </Link>
            </>
          ) : needsConfirmation ? (
            <div className="mt-6 space-y-4">
              <Alert variant="success" title="Check your email">
                We sent a confirmation link to <strong>{email}</strong>. Confirm your email address,
                then sign in to view your account.
              </Alert>
              <Link to="/login" className="btn-primary w-full">
                Go to sign in
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {error ? <Alert variant="error">{error}</Alert> : null}
              <div>
                <label htmlFor="register-name" className="label">
                  Full name
                </label>
                <input
                  id="register-name"
                  className="input"
                  autoComplete="name"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                />
              </div>
              <div>
                <label htmlFor="register-email" className="label">
                  Email address
                </label>
                <input
                  id="register-email"
                  type="email"
                  className="input"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>
              <div>
                <label htmlFor="register-password" className="label">
                  Password
                </label>
                <input
                  id="register-password"
                  type="password"
                  className="input"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <p className="mt-1 text-xs text-stone-500">Use at least 8 characters.</p>
              </div>
              <div>
                <label htmlFor="register-confirm" className="label">
                  Confirm password
                </label>
                <input
                  id="register-confirm"
                  type="password"
                  className="input"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                />
              </div>
              <button type="submit" className="btn-primary w-full" disabled={submitting}>
                {submitting ? 'Creating account…' : 'Create account'}
              </button>
              <p className="text-center text-sm text-stone-600">
                Already have an account?{' '}
                <Link
                  to={`/login${redirectTo !== '/account' ? `?redirect=${encodeURIComponent(redirectTo)}` : ''}`}
                  className="link"
                >
                  Sign in
                </Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
