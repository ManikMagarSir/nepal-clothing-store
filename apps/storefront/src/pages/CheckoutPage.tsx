import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  NEPAL_PROVINCES,
  formatNpr,
  type Address,
  type Order,
  type PaymentMethod,
} from '@store/shared';
import { ApiError, apiRequest, errorDetails, getErrorMessage } from '../lib/api';
import { startOnlinePayment } from '../lib/payments';
import { useAuth } from '../contexts/auth-context';
import { useCart } from '../contexts/cart-context';
import { useSettings } from '../contexts/settings-context';
import { Alert, EmptyState, FieldError, LoadingBlock } from '../components/ui';

interface CheckoutFormState {
  recipient_name: string;
  recipient_phone: string;
  province: string;
  district: string;
  municipality: string;
  ward: string;
  street_address: string;
  landmark: string;
  notes: string;
}

export function CheckoutPage() {
  const navigate = useNavigate();
  const { token, profile } = useAuth();
  const cart = useCart();
  const { settings, loading: settingsLoading, error: settingsError, reload } = useSettings();

  const [form, setForm] = useState<CheckoutFormState>({
    recipient_name: '',
    recipient_phone: '',
    province: 'Bagmati',
    district: '',
    municipality: '',
    ward: '',
    street_address: '',
    landmark: '',
    notes: '',
  });
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [prefilled, setPrefilled] = useState(false);

  useEffect(() => {
    if (!prefilled && profile) {
      setForm((previous) => ({
        ...previous,
        recipient_name: previous.recipient_name || profile.full_name || '',
        recipient_phone: previous.recipient_phone || profile.phone || '',
      }));
      setPrefilled(true);
    }
  }, [profile, prefilled]);

  useEffect(() => {
    if (!token) {
      setAddresses([]);
      return;
    }
    let active = true;
    apiRequest<{ items: Address[] }>('/api/addresses', { token })
      .then((data) => {
        if (active) setAddresses(data.items);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [token]);

  const availableMethods = useMemo<PaymentMethod[]>(() => {
    const methods: PaymentMethod[] = [];
    if (settings?.cod_enabled) methods.push('cod');
    if (settings?.online_payments_enabled) {
      methods.push('esewa', 'khalti');
    }
    return methods;
  }, [settings]);

  useEffect(() => {
    if (availableMethods.length > 0 && !availableMethods.includes(paymentMethod)) {
      setPaymentMethod(availableMethods[0]!);
    }
  }, [availableMethods, paymentMethod]);

  useEffect(() => {
    void cart.refresh().catch(() => undefined);
    // Refresh once when checkout mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const subtotal = cart.subtotal;
  const deliveryFee =
    settings === null
      ? null
      : settings.free_delivery_threshold !== null && subtotal >= settings.free_delivery_threshold
        ? 0
        : settings.delivery_fee;
  const total = deliveryFee === null ? null : subtotal + deliveryFee;

  function setField<K extends keyof CheckoutFormState>(key: K, value: CheckoutFormState[K]) {
    setForm((previous) => ({ ...previous, [key]: value }));
  }

  function applySavedAddress(addressId: string) {
    setSelectedAddressId(addressId);
    const address = addresses.find((entry) => entry.id === addressId);
    if (!address) return;
    setForm((previous) => ({
      ...previous,
      recipient_name: address.recipient_name,
      recipient_phone: address.phone,
      province: address.province,
      district: address.district,
      municipality: address.municipality,
      ward: address.ward,
      street_address: address.street_address,
      landmark: address.landmark ?? '',
    }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    setFieldErrors({});
    try {
      const data = await apiRequest<{ order: Order }>('/api/checkout', {
        method: 'POST',
        token,
        body: {
          items: cart.lines.map((line) => ({
            variant_id: line.variant_id,
            quantity: line.quantity,
          })),
          recipient_name: form.recipient_name.trim(),
          recipient_phone: form.recipient_phone.trim(),
          province: form.province,
          district: form.district.trim(),
          municipality: form.municipality.trim(),
          ward: form.ward.trim(),
          street_address: form.street_address.trim(),
          landmark: form.landmark.trim() || null,
          notes: form.notes.trim() || null,
          payment_method: paymentMethod,
          idempotency_key: idempotencyKey,
        },
      });
      const order = data.order;
      await cart.clearAfterCheckout();
      const tokenParam = order.tracking_token
        ? `?token=${encodeURIComponent(order.tracking_token)}`
        : '';
      if (order.payment_method === 'cod') {
        navigate(`/order/${order.order_number}${tokenParam}`);
        return;
      }
      try {
        await startOnlinePayment(order.payment_method, order, token);
      } catch {
        navigate(`/order/${order.order_number}${tokenParam ? `${tokenParam}&` : '?'}pay_error=1`);
      }
    } catch (error) {
      setSubmitError(getErrorMessage(error));
      setFieldErrors(errorDetails(error));
      if (
        error instanceof ApiError &&
        (error.code === 'OUT_OF_STOCK' || error.code === 'VALIDATION_ERROR')
      ) {
        void cart.refresh();
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (cart.loading && cart.lines.length === 0) {
    return (
      <div className="container-page py-10">
        <LoadingBlock label="Loading checkout…" />
      </div>
    );
  }

  if (cart.lines.length === 0) {
    return (
      <div className="container-page py-10">
        <EmptyState
          title="Your cart is empty"
          description="Add a few items to your cart before checking out."
        >
          <Link to="/products" className="btn-primary">
            Browse products
          </Link>
        </EmptyState>
      </div>
    );
  }

  if (settingsError && !settings) {
    return (
      <div className="container-page py-10">
        <Alert variant="error" title="Checkout is temporarily unavailable">
          <p>{settingsError}</p>
          <button type="button" className="btn-secondary btn-sm mt-3" onClick={() => void reload()}>
            Try again
          </button>
        </Alert>
      </div>
    );
  }

  if (settingsLoading && !settings) {
    return (
      <div className="container-page py-10">
        <LoadingBlock label="Preparing checkout…" />
      </div>
    );
  }

  return (
    <div className="container-page py-8">
      <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl">Checkout</h1>
      <p className="mt-1 text-sm text-stone-600">
        Enter your delivery details. You can check out as a guest; an account is optional.
      </p>

      <form
        onSubmit={handleSubmit}
        noValidate={false}
        className="mt-6 grid gap-8 lg:grid-cols-[1fr_380px]"
      >
        <div className="space-y-6">
          {submitError ? (
            <Alert variant="error" title="We couldn't place your order">
              <p>{submitError}</p>
            </Alert>
          ) : null}

          {token && addresses.length > 0 ? (
            <section className="card p-5">
              <label htmlFor="saved-address" className="label">
                Use a saved address
              </label>
              <select
                id="saved-address"
                className="input"
                value={selectedAddressId}
                onChange={(event) => applySavedAddress(event.target.value)}
              >
                <option value="">Enter address manually</option>
                {addresses.map((address) => (
                  <option key={address.id} value={address.id}>
                    {address.label} – {address.recipient_name}, {address.street_address},{' '}
                    {address.district}
                  </option>
                ))}
              </select>
            </section>
          ) : null}

          <section className="card p-5 sm:p-6">
            <h2 className="text-base font-semibold text-stone-900">Contact & delivery address</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="recipient_name" className="label">
                  Recipient full name *
                </label>
                <input
                  id="recipient_name"
                  name="recipient_name"
                  className="input"
                  autoComplete="name"
                  required
                  minLength={2}
                  maxLength={120}
                  value={form.recipient_name}
                  onChange={(event) => setField('recipient_name', event.target.value)}
                />
                <FieldError messages={fieldErrors.recipient_name} />
              </div>
              <div>
                <label htmlFor="recipient_phone" className="label">
                  Mobile number *
                </label>
                <input
                  id="recipient_phone"
                  name="recipient_phone"
                  type="tel"
                  inputMode="tel"
                  className="input"
                  autoComplete="tel"
                  placeholder="98XXXXXXXX"
                  required
                  value={form.recipient_phone}
                  onChange={(event) => setField('recipient_phone', event.target.value)}
                />
                <FieldError messages={fieldErrors.recipient_phone} />
                <p className="mt-1 text-xs text-stone-500">
                  Used to confirm delivery and track this order.
                </p>
              </div>
              <div>
                <label htmlFor="province" className="label">
                  Province *
                </label>
                <select
                  id="province"
                  name="province"
                  className="input"
                  required
                  value={form.province}
                  onChange={(event) => setField('province', event.target.value)}
                >
                  {NEPAL_PROVINCES.map((province) => (
                    <option key={province} value={province}>
                      {province}
                    </option>
                  ))}
                </select>
                <FieldError messages={fieldErrors.province} />
              </div>
              <div>
                <label htmlFor="district" className="label">
                  District *
                </label>
                <input
                  id="district"
                  name="district"
                  className="input"
                  autoComplete="address-level2"
                  required
                  minLength={2}
                  value={form.district}
                  onChange={(event) => setField('district', event.target.value)}
                />
                <FieldError messages={fieldErrors.district} />
              </div>
              <div>
                <label htmlFor="municipality" className="label">
                  Municipality / Rural municipality *
                </label>
                <input
                  id="municipality"
                  name="municipality"
                  className="input"
                  required
                  minLength={2}
                  value={form.municipality}
                  onChange={(event) => setField('municipality', event.target.value)}
                />
                <FieldError messages={fieldErrors.municipality} />
              </div>
              <div>
                <label htmlFor="ward" className="label">
                  Ward number *
                </label>
                <input
                  id="ward"
                  name="ward"
                  className="input"
                  inputMode="numeric"
                  pattern="[0-9]{1,2}"
                  placeholder="1–32"
                  required
                  value={form.ward}
                  onChange={(event) => setField('ward', event.target.value)}
                />
                <FieldError messages={fieldErrors.ward} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="street_address" className="label">
                  Street / Tole / House details *
                </label>
                <input
                  id="street_address"
                  name="street_address"
                  className="input"
                  autoComplete="street-address"
                  required
                  minLength={3}
                  value={form.street_address}
                  onChange={(event) => setField('street_address', event.target.value)}
                />
                <FieldError messages={fieldErrors.street_address} />
              </div>
              <div>
                <label htmlFor="landmark" className="label">
                  Landmark (optional)
                </label>
                <input
                  id="landmark"
                  name="landmark"
                  className="input"
                  value={form.landmark}
                  onChange={(event) => setField('landmark', event.target.value)}
                />
                <FieldError messages={fieldErrors.landmark} />
              </div>
              <div>
                <label htmlFor="notes" className="label">
                  Delivery notes (optional)
                </label>
                <input
                  id="notes"
                  name="notes"
                  className="input"
                  placeholder="e.g. Call before arriving"
                  value={form.notes}
                  onChange={(event) => setField('notes', event.target.value)}
                />
                <FieldError messages={fieldErrors.notes} />
              </div>
            </div>
          </section>

          <section className="card p-5 sm:p-6">
            <h2 className="text-base font-semibold text-stone-900">Payment method</h2>
            {availableMethods.length === 0 ? (
              <Alert variant="warning" title="No payment methods are currently available">
                Please check back soon or contact the store.
              </Alert>
            ) : (
              <div className="mt-4 space-y-3">
                {settings?.cod_enabled ? (
                  <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-stone-200 p-3 hover:border-brand-300">
                    <input
                      type="radio"
                      name="payment_method"
                      value="cod"
                      checked={paymentMethod === 'cod'}
                      onChange={() => setPaymentMethod('cod')}
                      className="mt-1"
                    />
                    <span>
                      <span className="block text-sm font-semibold text-stone-900">
                        Cash on delivery
                      </span>
                      <span className="block text-xs text-stone-600">
                        Pay in cash when your order arrives. Payment status stays pending until
                        collection is confirmed.
                      </span>
                    </span>
                  </label>
                ) : null}
                {settings?.online_payments_enabled
                  ? (['esewa', 'khalti'] as const).map((provider) => (
                      <label
                        key={provider}
                        className="flex cursor-pointer items-start gap-3 rounded-lg border border-stone-200 p-3 hover:border-brand-300"
                      >
                        <input
                          type="radio"
                          name="payment_method"
                          value={provider}
                          checked={paymentMethod === provider}
                          onChange={() => setPaymentMethod(provider)}
                          className="mt-1"
                        />
                        <span>
                          <span className="block text-sm font-semibold text-stone-900">
                            {provider === 'esewa' ? 'eSewa' : 'Khalti'}
                          </span>
                          <span className="block text-xs text-stone-600">
                            You will be redirected to {provider === 'esewa' ? 'eSewa' : 'Khalti'} to
                            complete payment. Orders are confirmed only after the store verifies the
                            payment with the provider.
                          </span>
                        </span>
                      </label>
                    ))
                  : null}
                <FieldError messages={fieldErrors.payment_method} />
              </div>
            )}
          </section>
        </div>

        <aside className="card h-fit p-5 lg:sticky lg:top-24">
          <h2 className="text-base font-semibold text-stone-900">Order summary</h2>
          <ul className="mt-4 divide-y divide-stone-200 text-sm">
            {cart.lines.map((line) => (
              <li key={line.variant_id} className="flex justify-between gap-3 py-2.5">
                <div>
                  <p className="font-medium text-stone-900">{line.productName}</p>
                  <p className="text-xs text-stone-500">
                    {line.size} · {line.color} · Qty {line.quantity}
                  </p>
                </div>
                <span className="font-medium text-stone-900">
                  {formatNpr(line.price * line.quantity)}
                </span>
              </li>
            ))}
          </ul>
          <dl className="mt-4 space-y-2 border-t border-stone-200 pt-3 text-sm">
            <div className="flex justify-between">
              <dt className="text-stone-600">Subtotal</dt>
              <dd className="font-medium text-stone-900">{formatNpr(subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-stone-600">Delivery fee</dt>
              <dd className="font-medium text-stone-900">
                {deliveryFee === null ? '…' : deliveryFee === 0 ? 'Free' : formatNpr(deliveryFee)}
              </dd>
            </div>
            <div className="flex justify-between border-t border-stone-200 pt-2 text-base font-bold">
              <dt>Total</dt>
              <dd>{total === null ? '…' : formatNpr(total)}</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-stone-500">
            The server recalculates prices, stock and delivery fee using current store data when you
            place the order.
          </p>
          {settings?.delivery_note ? (
            <p className="mt-2 rounded-lg bg-sand-100 p-3 text-xs text-stone-700">
              {settings.delivery_note}
            </p>
          ) : null}
          <button
            type="submit"
            className="btn-primary mt-5 w-full"
            disabled={
              submitting ||
              availableMethods.length === 0 ||
              cart.lines.some((line) => line.stock < line.quantity)
            }
          >
            {submitting
              ? 'Placing order…'
              : paymentMethod === 'cod'
                ? 'Place order (cash on delivery)'
                : 'Continue to payment'}
          </button>
          <Link to="/cart" className="btn-secondary mt-3 w-full">
            Back to cart
          </Link>
          <p className="mt-3 text-center text-xs text-stone-500">
            By placing an order you agree to the store&apos;s{' '}
            <Link to="/policies" className="link">
              delivery and returns policies
            </Link>
            .
          </p>
        </aside>
      </form>
    </div>
  );
}
