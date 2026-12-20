import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { formatNpr } from '@store/shared';
import { useSettings } from '../contexts/settings-context';
import { Alert, LoadingBlock } from '../components/ui';

export function PoliciesPage() {
  const { settings, loading, error, reload } = useSettings();
  const location = useLocation();

  useEffect(() => {
    if (location.hash) {
      const element = document.getElementById(location.hash.slice(1));
      element?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [location.hash, settings]);

  if (loading && !settings) {
    return (
      <div className="container-page py-10">
        <LoadingBlock label="Loading store policies…" />
      </div>
    );
  }
  if (error && !settings) {
    return (
      <div className="container-page py-10">
        <Alert variant="error" title="Could not load store policies">
          <p>{error}</p>
          <button type="button" className="btn-secondary btn-sm mt-3" onClick={() => void reload()}>
            Try again
          </button>
        </Alert>
      </div>
    );
  }

  const contactBits: string[] = [];
  if (settings?.support_phone) contactBits.push(`phone ${settings.support_phone}`);
  if (settings?.support_email) contactBits.push(`email ${settings.support_email}`);
  const contactText =
    contactBits.length > 0 ? ` You can reach the store by ${contactBits.join(' or ')}.` : '';

  const sections = [
    {
      id: 'delivery',
      title: 'Delivery',
      body:
        settings?.delivery_note ||
        `The store has not published detailed delivery information yet.${contactText}`,
      extra: (
        <div className="mt-4 rounded-lg bg-sand-100 p-4 text-sm text-stone-700">
          <p>
            Standard delivery fee configured by the store:{' '}
            <strong>{formatNpr(settings?.delivery_fee ?? 0)}</strong>.
            {settings?.free_delivery_threshold !== null &&
            settings?.free_delivery_threshold !== undefined
              ? ` Orders of ${formatNpr(settings.free_delivery_threshold)} or more qualify for free delivery.`
              : ' No free-delivery threshold is currently configured.'}
          </p>
          <p className="mt-2">
            Delivery coverage:{' '}
            {settings?.delivery_districts && settings.delivery_districts.length > 0
              ? settings.delivery_districts.join(', ')
              : 'all districts of Nepal as configured by the store'}
            . The exact delivery fee and total are always confirmed at checkout before you place an
            order.
          </p>
        </div>
      ),
    },
    {
      id: 'returns',
      title: 'Returns, exchanges & cancellations',
      body:
        settings?.returns_policy ||
        `The store has not published a returns or cancellation policy yet.${contactText}`,
    },
    {
      id: 'privacy',
      title: 'Privacy',
      body:
        settings?.privacy_policy ||
        `The store has not published a privacy policy yet.${contactText}`,
      extra: (
        <p className="mt-3 text-sm text-stone-600">
          The store collects the recipient name, phone number and delivery address you submit so
          orders can be fulfilled and tracked. Payment card details are never collected or stored by
          this store; online payments, when enabled, are completed on the payment provider&apos;s
          own site. Guest checkout never requires an account.
        </p>
      ),
    },
    {
      id: 'payments',
      title: 'Payment options',
      body: '',
      extra: (
        <ul className="list-disc space-y-1 pl-5 text-sm text-stone-700">
          <li>
            Cash on delivery: {settings?.cod_enabled ? 'available' : 'currently unavailable'}.
          </li>
          <li>
            Online payments (eSewa / Khalti):{' '}
            {settings?.online_payments_enabled ? 'enabled' : 'currently unavailable'}.
          </li>
          <li>Currency: Nepalese Rupees (NPR).</li>
        </ul>
      ),
    },
  ];

  return (
    <div className="container-page py-8 sm:py-10">
      <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl">Store policies</h1>
      <p className="mt-1 max-w-2xl text-sm text-stone-600">
        These details are published by the store and can be updated from the store settings.
      </p>
      <div className="mt-8 grid gap-8 lg:grid-cols-[220px_1fr]">
        <nav aria-label="Policy sections" className="card h-fit p-4">
          <ul className="space-y-1 text-sm">
            {sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="block rounded-md px-3 py-2 text-stone-700 hover:bg-sand-100"
                >
                  {section.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="space-y-6">
          {sections.map((section) => (
            <section key={section.id} id={section.id} className="card scroll-mt-24 p-5 sm:p-6">
              <h2 className="text-lg font-semibold text-stone-900">{section.title}</h2>
              {section.body ? (
                <p className="prose-policy mt-3 whitespace-pre-line text-sm leading-relaxed text-stone-700">
                  {section.body}
                </p>
              ) : null}
              {section.extra}
            </section>
          ))}
          <div className="flex flex-wrap gap-3">
            <Link to="/products" className="btn-primary">
              Continue shopping
            </Link>
            {settings?.support_email ? (
              <a href={`mailto:${settings.support_email}`} className="btn-secondary">
                Email support
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
