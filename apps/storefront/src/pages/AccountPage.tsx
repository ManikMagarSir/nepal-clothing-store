import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { formatKathmanduDateTime, formatNpr, type Address, type OrderSummary } from '@store/shared';
import { apiRequest, errorDetails, getErrorMessage } from '../lib/api';
import { useAuth } from '../contexts/auth-context';
import { AddressForm } from '../components/AddressForm';
import { Alert, EmptyState, FieldError, LoadingBlock, StatusBadge } from '../components/ui';

export function AccountPage() {
  const { token, user, profile, loading: authLoading, configured, refreshProfile } = useAuth();
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [editingAddress, setEditingAddress] = useState<Address | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileFieldErrors, setProfileFieldErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    setFullName(profile?.full_name ?? '');
    setPhone(profile?.phone ?? '');
  }, [profile]);

  const loadOrders = useCallback(async () => {
    if (!token) return;
    setOrdersLoading(true);
    setOrdersError(null);
    try {
      const data = await apiRequest<{ items: OrderSummary[] }>('/api/orders', { token });
      setOrders(data.items);
    } catch (err) {
      setOrdersError(getErrorMessage(err));
    } finally {
      setOrdersLoading(false);
    }
  }, [token]);

  const loadAddresses = useCallback(async () => {
    if (!token) return;
    setAddressError(null);
    try {
      const data = await apiRequest<{ items: Address[] }>('/api/addresses', { token });
      setAddresses(data.items);
    } catch (err) {
      setAddressError(getErrorMessage(err));
    }
  }, [token]);

  useEffect(() => {
    void loadOrders();
    void loadAddresses();
  }, [loadOrders, loadAddresses]);

  if (authLoading) {
    return (
      <div className="container-page py-10">
        <LoadingBlock label="Loading your account…" />
      </div>
    );
  }

  if (!user || !token) {
    return (
      <div className="container-page py-10">
        <EmptyState
          title="Sign in to view your account"
          description={
            configured
              ? 'View your order history, manage saved addresses and update your profile.'
              : 'Customer accounts are not configured in this environment. You can still check out as a guest and track orders with your order number and phone.'
          }
        >
          <div className="flex flex-wrap justify-center gap-3">
            {configured ? (
              <Link to="/login?redirect=%2Faccount" className="btn-primary">
                Sign in
              </Link>
            ) : null}
            <Link to="/track" className="btn-secondary">
              Track an order
            </Link>
          </div>
        </EmptyState>
      </div>
    );
  }

  async function handleProfileSave(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    setProfileSaving(true);
    setProfileMessage(null);
    setProfileError(null);
    setProfileFieldErrors({});
    try {
      await apiRequest('/api/me', {
        method: 'PATCH',
        token,
        body: { full_name: fullName.trim(), phone: phone.trim() },
      });
      await refreshProfile();
      setProfileMessage('Profile updated.');
    } catch (err) {
      setProfileError(getErrorMessage(err));
      setProfileFieldErrors(errorDetails(err));
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleDeleteAddress(id: string) {
    if (!token) return;
    if (!window.confirm('Remove this saved address?')) return;
    try {
      await apiRequest(`/api/addresses/${id}`, { method: 'DELETE', token });
      await loadAddresses();
    } catch (err) {
      setAddressError(getErrorMessage(err));
    }
  }

  async function handleMakeDefault(id: string) {
    if (!token) return;
    try {
      await apiRequest(`/api/addresses/${id}`, {
        method: 'PATCH',
        token,
        body: { is_default: true },
      });
      await loadAddresses();
    } catch (err) {
      setAddressError(getErrorMessage(err));
    }
  }

  return (
    <div className="container-page space-y-8 py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl">My account</h1>
          <p className="mt-1 text-sm text-stone-600">Signed in as {user.email ?? 'customer'}</p>
        </div>
        {profile?.role === 'admin' ? (
          <Link to="/admin" className="btn-secondary">
            Open admin area
          </Link>
        ) : null}
      </header>

      {!configured ? (
        <Alert variant="warning">Accounts are not configured in this environment.</Alert>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="space-y-8">
          <section aria-labelledby="orders-heading">
            <div className="flex items-center justify-between gap-3">
              <h2 id="orders-heading" className="text-xl font-bold text-stone-900">
                Order history
              </h2>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => void loadOrders()}
              >
                Refresh
              </button>
            </div>
            {ordersError ? (
              <div className="mt-3">
                <Alert variant="error">{ordersError}</Alert>
              </div>
            ) : null}
            {ordersLoading ? (
              <LoadingBlock label="Loading orders…" />
            ) : orders.length === 0 ? (
              <p className="mt-3 text-sm text-stone-600">
                You have no orders yet.{' '}
                <Link to="/products" className="link">
                  Start shopping
                </Link>
                .
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {orders.map((order) => (
                  <li key={order.id} className="card p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <Link
                          to={`/account/orders/${order.id}`}
                          className="font-semibold text-stone-900 hover:text-brand-700"
                        >
                          {order.order_number}
                        </Link>
                        <p className="mt-1 text-xs text-stone-500">
                          {formatKathmanduDateTime(order.created_at)} · {order.item_count} item
                          {order.item_count === 1 ? '' : 's'}
                          {order.first_item_name ? ` · ${order.first_item_name}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={order.status} />
                        <StatusBadge
                          status={order.payment_status}
                          label={`Payment: ${order.payment_status}`}
                        />
                        <span className="font-semibold text-stone-900">
                          {formatNpr(order.total)}
                        </span>
                      </div>
                    </div>
                    <div className="mt-3">
                      <Link to={`/account/orders/${order.id}`} className="link text-sm">
                        View order details
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="addresses-heading">
            <div className="flex items-center justify-between gap-3">
              <h2 id="addresses-heading" className="text-xl font-bold text-stone-900">
                Saved addresses
              </h2>
              {!showAddressForm ? (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => {
                    setEditingAddress(null);
                    setShowAddressForm(true);
                  }}
                >
                  Add address
                </button>
              ) : null}
            </div>
            {addressError ? (
              <div className="mt-3">
                <Alert variant="error">{addressError}</Alert>
              </div>
            ) : null}
            {showAddressForm ? (
              <AddressForm
                initial={editingAddress}
                token={token}
                onCancel={() => {
                  setShowAddressForm(false);
                  setEditingAddress(null);
                }}
                onSaved={() => {
                  setShowAddressForm(false);
                  setEditingAddress(null);
                  void loadAddresses();
                }}
              />
            ) : null}
            {addresses.length === 0 && !showAddressForm ? (
              <p className="mt-3 text-sm text-stone-600">
                No saved addresses yet. You can add one for faster checkout.
              </p>
            ) : (
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {addresses.map((address) => (
                  <li key={address.id} className="card p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold text-stone-900">{address.label}</h3>
                      {address.is_default ? (
                        <span className="badge bg-brand-100 text-brand-800">Default</span>
                      ) : null}
                    </div>
                    <p className="mt-2 text-sm text-stone-700">
                      {address.recipient_name} · {address.phone}
                    </p>
                    <p className="mt-1 text-sm text-stone-600">
                      {address.street_address}
                      {address.landmark ? `, ${address.landmark}` : ''}, Ward {address.ward},{' '}
                      {address.municipality}, {address.district}, {address.province}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-3 text-xs font-medium">
                      <button
                        type="button"
                        className="text-brand-700 underline"
                        onClick={() => {
                          setEditingAddress(address);
                          setShowAddressForm(true);
                        }}
                      >
                        Edit
                      </button>
                      {!address.is_default ? (
                        <button
                          type="button"
                          className="text-stone-600 underline"
                          onClick={() => void handleMakeDefault(address.id)}
                        >
                          Make default
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="text-red-700 underline"
                        onClick={() => void handleDeleteAddress(address.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside>
          <form onSubmit={handleProfileSave} className="card space-y-4 p-5">
            <h2 className="text-lg font-semibold text-stone-900">Profile</h2>
            {profileMessage ? <Alert variant="success">{profileMessage}</Alert> : null}
            {profileError ? <Alert variant="error">{profileError}</Alert> : null}
            <div>
              <label htmlFor="profile-email" className="label">
                Email
              </label>
              <input
                id="profile-email"
                className="input"
                value={user.email ?? ''}
                disabled
                readOnly
              />
            </div>
            <div>
              <label htmlFor="profile-name" className="label">
                Full name
              </label>
              <input
                id="profile-name"
                className="input"
                value={fullName}
                maxLength={120}
                onChange={(event) => setFullName(event.target.value)}
              />
              <FieldError messages={profileFieldErrors.full_name} />
            </div>
            <div>
              <label htmlFor="profile-phone" className="label">
                Mobile number
              </label>
              <input
                id="profile-phone"
                className="input"
                type="tel"
                placeholder="98XXXXXXXX"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
              <FieldError messages={profileFieldErrors.phone} />
            </div>
            <p className="text-xs text-stone-500">
              Account role: <span className="font-medium">{profile?.role ?? 'customer'}</span>.
              Roles are managed by the store and cannot be changed from your profile.
            </p>
            <button type="submit" className="btn-primary w-full" disabled={profileSaving}>
              {profileSaving ? 'Saving…' : 'Save profile'}
            </button>
          </form>
        </aside>
      </div>
    </div>
  );
}
