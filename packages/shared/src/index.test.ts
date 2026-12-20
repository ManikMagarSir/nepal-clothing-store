import { describe, expect, it } from 'vitest';
import {
  checkoutSchema,
  formatNpr,
  fromPaisa,
  normalizeNepalPhone,
  orderTrackQuerySchema,
  toPaisa,
  variantInputSchema,
} from './index';

const validCheckout = {
  items: [{ variant_id: '11111111-1111-4111-8111-111111111111', quantity: 2 }],
  recipient_name: 'Sita Sharma',
  recipient_phone: '+977 980-000-0000',
  province: 'Bagmati',
  district: 'Kathmandu',
  municipality: 'Kathmandu Metropolitan City',
  ward: '10',
  street_address: 'New Road, near Khichapokhari',
  payment_method: 'cod',
};

describe('Nepal phone validation', () => {
  it('normalizes common formats', () => {
    expect(normalizeNepalPhone('+977 980-000-0000')).toBe('9800000000');
    expect(normalizeNepalPhone('009779800000000')).toBe('9800000000');
    expect(normalizeNepalPhone('9779800000000')).toBe('9800000000');
    expect(normalizeNepalPhone('9812345678')).toBe('9812345678');
  });
  it('rejects invalid numbers', () => {
    expect(normalizeNepalPhone('12345')).toBeNull();
    expect(normalizeNepalPhone('9500000000')).toBeNull();
    expect(normalizeNepalPhone('98000000000')).toBeNull();
  });
});

describe('checkout schema', () => {
  it('accepts a valid guest COD checkout and normalizes the phone', () => {
    const parsed = checkoutSchema.parse(validCheckout);
    expect(parsed.recipient_phone).toBe('9800000000');
    expect(parsed.payment_method).toBe('cod');
  });
  it('rejects invalid phone and ward', () => {
    const result = checkoutSchema.safeParse({
      ...validCheckout,
      recipient_phone: '123',
      ward: '33',
    });
    expect(result.success).toBe(false);
  });
  it('rejects duplicate variants', () => {
    const item = validCheckout.items[0]!;
    const result = checkoutSchema.safeParse({ ...validCheckout, items: [item, item] });
    expect(result.success).toBe(false);
  });
  it('rejects unknown provinces and payment methods', () => {
    expect(checkoutSchema.safeParse({ ...validCheckout, province: 'Texas' }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...validCheckout, payment_method: 'card' }).success).toBe(
      false,
    );
  });
});

describe('variant schema and money helpers', () => {
  it('uppercases SKU and rejects more than 2 decimals', () => {
    const parsed = variantInputSchema.parse({
      sku: 'tee-blk-m',
      size: 'M',
      color: 'Black',
      price: 1500,
      stock: 5,
    });
    expect(parsed.sku).toBe('TEE-BLK-M');
    expect(variantInputSchema.safeParse({ ...parsed, price: 10.999 }).success).toBe(false);
    expect(variantInputSchema.safeParse({ ...parsed, stock: -1 }).success).toBe(false);
  });
  it('formats NPR and converts to paisa', () => {
    expect(formatNpr(1500)).toBe('NPR 1,500');
    expect(formatNpr(1500.5)).toBe('NPR 1,500.50');
    expect(fromPaisa(toPaisa(199.99))).toBe(199.99);
  });
});

describe('order tracking query', () => {
  it('requires a phone or token', () => {
    expect(orderTrackQuerySchema.safeParse({ order_number: 'NC-20260101-000001' }).success).toBe(
      false,
    );
    expect(
      orderTrackQuerySchema.safeParse({ order_number: 'nc-20260101-000001', phone: '9800000000' })
        .success,
    ).toBe(true);
  });
});
