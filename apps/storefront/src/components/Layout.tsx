import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../contexts/auth-context';
import { useCart } from '../contexts/cart-context';
import { useSettings } from '../contexts/settings-context';

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-2 text-sm font-medium transition ${
    isActive
      ? 'bg-brand-50 text-brand-800'
      : 'text-stone-700 hover:bg-stone-100 hover:text-stone-900'
  }`;

export function Layout() {
  const { settings } = useSettings();
  const { count } = useCart();
  const { user, profile, configured, demoMode, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  const storeName = settings?.store_name || 'Nepal Clothing Store';

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:shadow"
      >
        Skip to main content
      </a>
      {demoMode ? (
        <div className="bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">
          Local demo mode — data is in memory and resets when the demo API restarts. Sign in as{' '}
          <strong>asha@demo.local</strong> (customer) or <strong>admin@demo.local</strong> (admin)
          with any password.
        </div>
      ) : null}
      <div className="bg-brand-800 px-4 py-1.5 text-center text-xs text-brand-50">
        Prices in NPR · Cash on delivery available across Nepal where configured ·{' '}
        <Link to="/track" className="underline underline-offset-2">
          Track your order
        </Link>
      </div>
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="container-page flex h-16 items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2">
            <span
              className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-700 text-sm font-bold text-white"
              aria-hidden="true"
            >
              NC
            </span>
            <span className="text-base font-bold tracking-tight text-stone-900 sm:text-lg">
              {storeName}
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
            <NavLink to="/products" className={navLinkClass}>
              Shop
            </NavLink>
            <NavLink to="/track" className={navLinkClass}>
              Track order
            </NavLink>
            <NavLink to="/policies" className={navLinkClass}>
              Policies
            </NavLink>
            {profile?.role === 'admin' ? (
              <NavLink to="/admin" className={navLinkClass}>
                Admin
              </NavLink>
            ) : null}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/cart"
              className="relative rounded-lg p-2 text-stone-700 hover:bg-stone-100"
              aria-label={`Cart with ${count} item${count === 1 ? '' : 's'}`}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                className="h-6 w-6"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M2.25 3h1.5l2.1 11.2a2.25 2.25 0 002.21 1.8h8.36a2.25 2.25 0 002.2-1.75L20.25 7.5H5.1"
                />
                <circle cx="8.25" cy="20" r="1.25" />
                <circle cx="17.25" cy="20" r="1.25" />
              </svg>
              {count > 0 ? (
                <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-700 px-1 text-xs font-bold text-white">
                  {count > 99 ? '99+' : count}
                </span>
              ) : null}
            </Link>

            {user ? (
              <div className="hidden items-center gap-1 sm:flex">
                <NavLink to="/account" className={navLinkClass}>
                  {profile?.full_name?.split(' ')[0] || 'Account'}
                </NavLink>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="rounded-md px-3 py-2 text-sm font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <div className="hidden items-center gap-1 sm:flex">
                <NavLink to="/login" className={navLinkClass}>
                  Sign in
                </NavLink>
                {configured ? (
                  <Link to="/register" className="btn-primary btn-sm">
                    Create account
                  </Link>
                ) : null}
              </div>
            )}

            <button
              type="button"
              className="rounded-lg p-2 text-stone-700 hover:bg-stone-100 md:hidden"
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              aria-label="Toggle navigation menu"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                className="h-6 w-6"
                aria-hidden="true"
              >
                {menuOpen ? (
                  <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
                ) : (
                  <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />
                )}
              </svg>
            </button>
          </div>
        </div>

        {menuOpen ? (
          <nav
            id="mobile-menu"
            className="border-t border-stone-200 bg-white px-4 py-3 md:hidden"
            aria-label="Mobile navigation"
          >
            <div className="flex flex-col gap-1">
              <NavLink to="/products" className={navLinkClass} onClick={() => setMenuOpen(false)}>
                Shop
              </NavLink>
              <NavLink to="/track" className={navLinkClass} onClick={() => setMenuOpen(false)}>
                Track order
              </NavLink>
              <NavLink to="/policies" className={navLinkClass} onClick={() => setMenuOpen(false)}>
                Policies
              </NavLink>
              {profile?.role === 'admin' ? (
                <NavLink to="/admin" className={navLinkClass} onClick={() => setMenuOpen(false)}>
                  Admin
                </NavLink>
              ) : null}
              {user ? (
                <>
                  <NavLink
                    to="/account"
                    className={navLinkClass}
                    onClick={() => setMenuOpen(false)}
                  >
                    My account
                  </NavLink>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      void signOut();
                    }}
                    className="rounded-md px-3 py-2 text-left text-sm font-medium text-stone-600 hover:bg-stone-100"
                  >
                    Sign out
                  </button>
                </>
              ) : (
                <>
                  <NavLink to="/login" className={navLinkClass} onClick={() => setMenuOpen(false)}>
                    Sign in
                  </NavLink>
                  {configured ? (
                    <NavLink
                      to="/register"
                      className={navLinkClass}
                      onClick={() => setMenuOpen(false)}
                    >
                      Create account
                    </NavLink>
                  ) : null}
                </>
              )}
            </div>
          </nav>
        ) : null}
      </header>

      <main id="main-content" className="flex-1">
        <Outlet />
      </main>

      <footer className="mt-16 border-t border-stone-200 bg-white">
        <div className="container-page grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-900">
              {storeName}
            </h2>
            <p className="mt-2 text-sm text-stone-600">
              Clothing for men, women and kids, delivered across Nepal. All prices are shown in
              Nepalese Rupees (NPR).
            </p>
          </div>
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-900">Shop</h2>
            <ul className="mt-2 space-y-1 text-sm text-stone-600">
              <li>
                <Link className="hover:text-brand-700" to="/products">
                  All products
                </Link>
              </li>
              <li>
                <Link className="hover:text-brand-700" to="/cart">
                  Cart
                </Link>
              </li>
              <li>
                <Link className="hover:text-brand-700" to="/track">
                  Track an order
                </Link>
              </li>
              <li>
                <Link className="hover:text-brand-700" to="/account">
                  My account
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-900">Help</h2>
            <ul className="mt-2 space-y-1 text-sm text-stone-600">
              <li>
                <Link className="hover:text-brand-700" to="/policies#delivery">
                  Delivery
                </Link>
              </li>
              <li>
                <Link className="hover:text-brand-700" to="/policies#returns">
                  Returns
                </Link>
              </li>
              <li>
                <Link className="hover:text-brand-700" to="/policies#privacy">
                  Privacy
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-900">
              Contact
            </h2>
            <ul className="mt-2 space-y-1 text-sm text-stone-600">
              {settings?.support_phone ? <li>Phone: {settings.support_phone}</li> : null}
              {settings?.support_email ? (
                <li>
                  Email:{' '}
                  <a className="hover:text-brand-700" href={`mailto:${settings.support_email}`}>
                    {settings.support_email}
                  </a>
                </li>
              ) : null}
              {!settings?.support_phone && !settings?.support_email ? (
                <li>Support contact details are published by the store.</li>
              ) : null}
            </ul>
          </div>
        </div>
        <div className="border-t border-stone-200 py-4 text-center text-xs text-stone-500">
          © {new Date().getFullYear()} {storeName}. Prices in NPR. Delivery fees and policies are
          shown at checkout and on the policies page.
        </div>
      </footer>
    </div>
  );
}
