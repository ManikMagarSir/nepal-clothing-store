import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../contexts/auth-context';
import { Alert, EmptyState, LoadingBlock } from '../components/ui';

const tabClass = ({ isActive }: { isActive: boolean }) =>
  `whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${
    isActive ? 'bg-brand-700 text-white' : 'text-stone-700 hover:bg-stone-200'
  }`;

export function AdminLayout() {
  const { token, user, profile, loading, configured } = useAuth();

  if (loading) {
    return (
      <div className="container-page py-10">
        <LoadingBlock label="Checking admin access…" />
      </div>
    );
  }

  if (!configured) {
    return (
      <div className="container-page py-10">
        <Alert variant="warning" title="Accounts are not configured">
          Admin access requires an authenticated administrator account.
        </Alert>
      </div>
    );
  }

  if (!user || !token) {
    return (
      <div className="container-page py-10">
        <EmptyState
          title="Admin sign in required"
          description="Sign in with an administrator account to manage the store."
        >
          <Link to="/login?redirect=%2Fadmin" className="btn-primary">
            Sign in
          </Link>
        </EmptyState>
      </div>
    );
  }

  if (profile?.role !== 'admin') {
    return (
      <div className="container-page py-10">
        <EmptyState
          title="Admin access required"
          description="Your account does not have administrator permissions. Admin roles are assigned only by trusted store administrators."
        >
          <div className="flex flex-wrap justify-center gap-3">
            <Link to="/account" className="btn-primary">
              Go to my account
            </Link>
            <Link to="/" className="btn-secondary">
              Back to store
            </Link>
          </div>
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="container-page py-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
            Store administration
          </p>
          <h1 className="mt-1 text-2xl font-bold text-stone-900 sm:text-3xl">Admin</h1>
        </div>
        <Link to="/" className="btn-secondary btn-sm">
          View storefront
        </Link>
      </header>
      <nav
        aria-label="Admin sections"
        className="mb-6 flex gap-2 overflow-x-auto rounded-xl bg-stone-100 p-1.5"
      >
        <NavLink to="/admin" end className={tabClass}>
          Dashboard
        </NavLink>
        <NavLink to="/admin/products" className={tabClass}>
          Products
        </NavLink>
        <NavLink to="/admin/categories" className={tabClass}>
          Categories
        </NavLink>
        <NavLink to="/admin/orders" className={tabClass}>
          Orders
        </NavLink>
        <NavLink to="/admin/reviews" className={tabClass}>
          Reviews
        </NavLink>
        <NavLink to="/admin/settings" className={tabClass}>
          Settings
        </NavLink>
      </nav>
      <Outlet />
    </div>
  );
}
