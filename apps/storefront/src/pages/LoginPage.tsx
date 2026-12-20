import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { getErrorMessage } from '../lib/api';
import { useAuth } from '../contexts/auth-context';
import { Alert } from '../components/ui';

export function LoginPage() {
  const { user, configured, demoMode, loading, signIn } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = searchParams.get('redirect') || '/account';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!loading && user) return <Navigate to={redirectTo} replace />;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemoLogin(demoEmail: string) {
    setSubmitting(true);
    setError(null);
    try {
      await signIn(demoEmail, 'demo1234');
      navigate(redirectTo, { replace: true });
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
          <h1 className="text-2xl font-bold text-stone-900">Sign in</h1>
          <p className="mt-1 text-sm text-stone-600">
            Sign in to view your orders, save addresses and write reviews. Guest checkout is always
            available.
          </p>
          {!configured ? (
            <div className="mt-5">
              <Alert variant="warning" title="Customer accounts are not configured">
                Accounts are temporarily unavailable. You can still browse and check out as a guest.
              </Alert>
              <Link to="/products" className="btn-primary mt-4 w-full">
                Continue to shop
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {error ? <Alert variant="error">{error}</Alert> : null}
              {demoMode ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  <p className="font-semibold">Local demo accounts (password: demo1234)</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      disabled={submitting}
                      onClick={() => void handleDemoLogin('asha@example.com')}
                    >
                      Sign in as customer (Asha)
                    </button>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      disabled={submitting}
                      onClick={() => void handleDemoLogin('admin@example.com')}
                    >
                      Sign in as admin
                    </button>
                  </div>
                  <p className="mt-2 text-xs">
                    Or type <strong>asha@demo.local</strong> / <strong>admin@demo.local</strong> in
                    the form below.
                  </p>
                </div>
              ) : null}
              <div>
                <label htmlFor="login-email" className="label">
                  Email address
                </label>
                <input
                  id="login-email"
                  type="email"
                  className="input"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>
              <div>
                <label htmlFor="login-password" className="label">
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  className="input"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
              <button type="submit" className="btn-primary w-full" disabled={submitting}>
                {submitting ? 'Signing in…' : 'Sign in'}
              </button>
              <p className="text-center text-sm text-stone-600">
                New here?{' '}
                <Link
                  to={`/register${redirectTo !== '/account' ? `?redirect=${encodeURIComponent(redirectTo)}` : ''}`}
                  className="link"
                >
                  Create an account
                </Link>
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
