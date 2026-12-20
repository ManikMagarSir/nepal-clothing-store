import { useState, type FormEvent } from 'react';
import { NEPAL_PROVINCES, type Address } from '@store/shared';
import { apiRequest, errorDetails, getErrorMessage } from '../lib/api';
import { Alert, FieldError } from './ui';

export function AddressForm({
  initial,
  token,
  onSaved,
  onCancel,
}: {
  initial?: Address | null;
  token: string;
  onSaved(address: Address): void;
  onCancel(): void;
}) {
  const [label, setLabel] = useState(initial?.label ?? 'Home');
  const [recipientName, setRecipientName] = useState(initial?.recipient_name ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [province, setProvince] = useState(initial?.province ?? 'Bagmati');
  const [district, setDistrict] = useState(initial?.district ?? '');
  const [municipality, setMunicipality] = useState(initial?.municipality ?? '');
  const [ward, setWard] = useState(initial?.ward ?? '');
  const [streetAddress, setStreetAddress] = useState(initial?.street_address ?? '');
  const [landmark, setLandmark] = useState(initial?.landmark ?? '');
  const [isDefault, setIsDefault] = useState(initial?.is_default ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string[]>>({});

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setErrors({});
    const payload = {
      label: label.trim() || 'Home',
      recipient_name: recipientName.trim(),
      phone: phone.trim(),
      province,
      district: district.trim(),
      municipality: municipality.trim(),
      ward: ward.trim(),
      street_address: streetAddress.trim(),
      landmark: landmark.trim() || null,
      is_default: isDefault,
    };
    try {
      const data = initial
        ? await apiRequest<{ address: Address }>(`/api/addresses/${initial.id}`, {
            method: 'PATCH',
            token,
            body: payload,
          })
        : await apiRequest<{ address: Address }>('/api/addresses', {
            method: 'POST',
            token,
            body: payload,
          });
      onSaved(data.address);
    } catch (err) {
      setError(getErrorMessage(err));
      setErrors(errorDetails(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-4 space-y-4 rounded-lg border border-stone-200 bg-sand-50 p-4"
    >
      <h3 className="text-sm font-semibold text-stone-900">
        {initial ? 'Edit address' : 'Add a new address'}
      </h3>
      {error ? <Alert variant="error">{error}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="addr-label">
            Label
          </label>
          <input
            id="addr-label"
            className="input"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            required
            maxLength={40}
          />
          <FieldError messages={errors.label} />
        </div>
        <div>
          <label className="label" htmlFor="addr-name">
            Recipient name
          </label>
          <input
            id="addr-name"
            className="input"
            value={recipientName}
            onChange={(e) => setRecipientName(e.target.value)}
            required
            minLength={2}
          />
          <FieldError messages={errors.recipient_name} />
        </div>
        <div>
          <label className="label" htmlFor="addr-phone">
            Mobile number
          </label>
          <input
            id="addr-phone"
            className="input"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
            placeholder="98XXXXXXXX"
          />
          <FieldError messages={errors.phone} />
        </div>
        <div>
          <label className="label" htmlFor="addr-province">
            Province
          </label>
          <select
            id="addr-province"
            className="input"
            value={province}
            onChange={(e) => setProvince(e.target.value)}
          >
            {NEPAL_PROVINCES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <FieldError messages={errors.province} />
        </div>
        <div>
          <label className="label" htmlFor="addr-district">
            District
          </label>
          <input
            id="addr-district"
            className="input"
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            required
            minLength={2}
          />
          <FieldError messages={errors.district} />
        </div>
        <div>
          <label className="label" htmlFor="addr-municipality">
            Municipality / Rural municipality
          </label>
          <input
            id="addr-municipality"
            className="input"
            value={municipality}
            onChange={(e) => setMunicipality(e.target.value)}
            required
            minLength={2}
          />
          <FieldError messages={errors.municipality} />
        </div>
        <div>
          <label className="label" htmlFor="addr-ward">
            Ward
          </label>
          <input
            id="addr-ward"
            className="input"
            inputMode="numeric"
            value={ward}
            onChange={(e) => setWard(e.target.value)}
            required
            placeholder="1–32"
          />
          <FieldError messages={errors.ward} />
        </div>
        <div>
          <label className="label" htmlFor="addr-landmark">
            Landmark (optional)
          </label>
          <input
            id="addr-landmark"
            className="input"
            value={landmark}
            onChange={(e) => setLandmark(e.target.value)}
          />
          <FieldError messages={errors.landmark} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="addr-street">
            Street / Tole / House details
          </label>
          <input
            id="addr-street"
            className="input"
            value={streetAddress}
            onChange={(e) => setStreetAddress(e.target.value)}
            required
            minLength={3}
          />
          <FieldError messages={errors.street_address} />
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm text-stone-700">
        <input
          type="checkbox"
          checked={isDefault}
          onChange={(e) => setIsDefault(e.target.checked)}
        />
        Use as my default address
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-primary btn-sm" disabled={saving}>
          {saving ? 'Saving…' : 'Save address'}
        </button>
        <button type="button" className="btn-secondary btn-sm" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
