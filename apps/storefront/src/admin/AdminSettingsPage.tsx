import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { StoreSettings } from '@store/shared';
import { apiRequest, errorDetails, getErrorMessage } from '../lib/api';
import { useAuth } from '../contexts/auth-context';
import { Alert, FieldError, LoadingBlock } from '../components/ui';

export function AdminSettingsPage() {
  const { token } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const [storeName, setStoreName] = useState('');
  const [deliveryFee, setDeliveryFee] = useState('0');
  const [thresholdEnabled, setThresholdEnabled] = useState(false);
  const [threshold, setThreshold] = useState('');
  const [codEnabled, setCodEnabled] = useState(true);
  const [onlineEnabled, setOnlineEnabled] = useState(false);
  const [allDistricts, setAllDistricts] = useState(true);
  const [districtsText, setDistrictsText] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('');
  const [returnsPolicy, setReturnsPolicy] = useState('');
  const [privacyPolicy, setPrivacyPolicy] = useState('');
  const [supportPhone, setSupportPhone] = useState('');
  const [supportEmail, setSupportEmail] = useState('');

  const applySettings = useCallback((settings: StoreSettings) => {
    setStoreName(settings.store_name);
    setDeliveryFee(String(settings.delivery_fee));
    setThresholdEnabled(settings.free_delivery_threshold !== null);
    setThreshold(
      settings.free_delivery_threshold === null ? '' : String(settings.free_delivery_threshold),
    );
    setCodEnabled(settings.cod_enabled);
    setOnlineEnabled(settings.online_payments_enabled);
    setAllDistricts(settings.delivery_districts === null);
    setDistrictsText((settings.delivery_districts ?? []).join('\n'));
    setDeliveryNote(settings.delivery_note);
    setReturnsPolicy(settings.returns_policy);
    setPrivacyPolicy(settings.privacy_policy);
    setSupportPhone(settings.support_phone);
    setSupportEmail(settings.support_email);
  }, []);

  useEffect(() => {
    if (!token) return;
    let active = true;
    setLoading(true);
    apiRequest<{ settings: StoreSettings }>('/api/admin/settings', { token })
      .then((data) => {
        if (active) applySettings(data.settings);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, applySettings]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    setFieldErrors({});
    const districts = allDistricts
      ? null
      : districtsText
          .split(/[\n,]/)
          .map((entry) => entry.trim())
          .filter(Boolean);
    try {
      const data = await apiRequest<{ settings: StoreSettings }>('/api/admin/settings', {
        method: 'PATCH',
        token,
        body: {
          store_name: storeName.trim(),
          delivery_fee: Number(deliveryFee),
          free_delivery_threshold: thresholdEnabled ? Number(threshold) : null,
          cod_enabled: codEnabled,
          online_payments_enabled: onlineEnabled,
          delivery_districts: districts,
          delivery_note: deliveryNote.trim(),
          returns_policy: returnsPolicy.trim(),
          privacy_policy: privacyPolicy.trim(),
          support_phone: supportPhone.trim(),
          support_email: supportEmail.trim(),
        },
      });
      applySettings(data.settings);
      setSuccess('Store settings saved.');
    } catch (err) {
      setError(getErrorMessage(err));
      setFieldErrors(errorDetails(err));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <LoadingBlock label="Loading store settings…" />;

  return (
    <form onSubmit={handleSubmit} className="card max-w-3xl space-y-6 p-5 sm:p-6">
      <div>
        <h2 className="text-xl font-bold text-stone-900">Store settings</h2>
        <p className="mt-1 text-sm text-stone-600">
          Delivery charges, payment availability and published policies are read from these settings
          at checkout and on the storefront. Only enable options you have confirmed for your store.
        </p>
      </div>
      {error ? <Alert variant="error">{error}</Alert> : null}
      {success ? <Alert variant="success">{success}</Alert> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="settings-store-name" className="label">
            Store name
          </label>
          <input
            id="settings-store-name"
            className="input"
            required
            value={storeName}
            onChange={(e) => setStoreName(e.target.value)}
          />
          <FieldError messages={fieldErrors.store_name} />
        </div>
        <div>
          <label htmlFor="settings-delivery-fee" className="label">
            Delivery fee (NPR)
          </label>
          <input
            id="settings-delivery-fee"
            type="number"
            min="0"
            step="0.01"
            className="input"
            required
            value={deliveryFee}
            onChange={(e) => setDeliveryFee(e.target.value)}
          />
          <FieldError messages={fieldErrors.delivery_fee} />
        </div>
        <div>
          <label className="flex items-center gap-2 text-sm font-medium text-stone-700">
            <input
              type="checkbox"
              checked={thresholdEnabled}
              onChange={(e) => setThresholdEnabled(e.target.checked)}
            />
            Offer free delivery above a subtotal
          </label>
          {thresholdEnabled ? (
            <>
              <input
                aria-label="Free delivery threshold in NPR"
                type="number"
                min="0"
                step="0.01"
                className="input mt-2"
                required
                placeholder="e.g. 5000"
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
              />
              <FieldError messages={fieldErrors.free_delivery_threshold} />
            </>
          ) : (
            <p className="mt-2 text-xs text-stone-500">No free-delivery threshold is applied.</p>
          )}
        </div>
      </div>

      <fieldset className="space-y-3 rounded-lg border border-stone-200 p-4">
        <legend className="px-1 text-sm font-semibold text-stone-900">Payment availability</legend>
        <label className="flex items-start gap-2 text-sm text-stone-700">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={codEnabled}
            onChange={(e) => setCodEnabled(e.target.checked)}
          />
          <span>
            Cash on delivery
            <span className="block text-xs text-stone-500">
              Customers pay in cash when the order is delivered.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm text-stone-700">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={onlineEnabled}
            onChange={(e) => setOnlineEnabled(e.target.checked)}
          />
          <span>
            Online payments (eSewa / Khalti)
            <span className="block text-xs text-stone-500">
              Only enable this after merchant onboarding is complete and provider credentials are
              configured on the API server.
            </span>
          </span>
        </label>
      </fieldset>

      <fieldset className="space-y-3 rounded-lg border border-stone-200 p-4">
        <legend className="px-1 text-sm font-semibold text-stone-900">Delivery coverage</legend>
        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input
            type="checkbox"
            checked={allDistricts}
            onChange={(e) => setAllDistricts(e.target.checked)}
          />
          Deliver to all districts
        </label>
        {!allDistricts ? (
          <div>
            <label htmlFor="settings-districts" className="label">
              Districts served (one per line or comma separated)
            </label>
            <textarea
              id="settings-districts"
              className="input min-h-28"
              placeholder={'Kathmandu\nLalitpur\nBhaktapur'}
              value={districtsText}
              onChange={(e) => setDistrictsText(e.target.value)}
            />
            <p className="mt-1 text-xs text-stone-500">
              Checkout rejects addresses outside this list. Leave the list empty to block all
              deliveries.
            </p>
            <FieldError messages={fieldErrors.delivery_districts} />
          </div>
        ) : (
          <p className="text-xs text-stone-500">
            All districts of Nepal are currently accepted at checkout.
          </p>
        )}
      </fieldset>

      <div className="space-y-4">
        <div>
          <label htmlFor="settings-delivery-note" className="label">
            Delivery information (published on the policies page)
          </label>
          <textarea
            id="settings-delivery-note"
            className="input min-h-24"
            placeholder="Describe delivery times, coverage and any conditions customers should know."
            value={deliveryNote}
            onChange={(e) => setDeliveryNote(e.target.value)}
          />
          <FieldError messages={fieldErrors.delivery_note} />
        </div>
        <div>
          <label htmlFor="settings-returns" className="label">
            Returns, exchanges & cancellation policy
          </label>
          <textarea
            id="settings-returns"
            className="input min-h-28"
            placeholder="Publish your returns and exchange terms here."
            value={returnsPolicy}
            onChange={(e) => setReturnsPolicy(e.target.value)}
          />
          <FieldError messages={fieldErrors.returns_policy} />
        </div>
        <div>
          <label htmlFor="settings-privacy" className="label">
            Privacy policy
          </label>
          <textarea
            id="settings-privacy"
            className="input min-h-28"
            placeholder="Describe how customer information is used and protected."
            value={privacyPolicy}
            onChange={(e) => setPrivacyPolicy(e.target.value)}
          />
          <FieldError messages={fieldErrors.privacy_policy} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="settings-phone" className="label">
            Support phone
          </label>
          <input
            id="settings-phone"
            className="input"
            value={supportPhone}
            onChange={(e) => setSupportPhone(e.target.value)}
          />
          <FieldError messages={fieldErrors.support_phone} />
        </div>
        <div>
          <label htmlFor="settings-email" className="label">
            Support email
          </label>
          <input
            id="settings-email"
            type="email"
            className="input"
            value={supportEmail}
            onChange={(e) => setSupportEmail(e.target.value)}
          />
          <FieldError messages={fieldErrors.support_email} />
        </div>
      </div>

      <button type="submit" className="btn-primary" disabled={saving}>
        {saving ? 'Saving…' : 'Save settings'}
      </button>
    </form>
  );
}
