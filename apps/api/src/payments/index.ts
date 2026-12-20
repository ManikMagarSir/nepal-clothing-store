import type { OnlinePaymentProvider } from '@store/shared';
import type { PaymentConfig } from '../env';
import { createEsewaProvider } from './esewa';
import { createKhaltiProvider } from './khalti';
import type { PaymentProvider } from './types';

export * from './types';
export * from './esewa';
export * from './khalti';

export type PaymentProviderRegistry = Record<OnlinePaymentProvider, PaymentProvider>;

export function createPaymentProviders(
  config: PaymentConfig,
  fetchImpl: typeof fetch = fetch,
): PaymentProviderRegistry {
  return {
    esewa: createEsewaProvider(config.esewa, fetchImpl),
    khalti: createKhaltiProvider(config.khalti, fetchImpl),
  };
}
