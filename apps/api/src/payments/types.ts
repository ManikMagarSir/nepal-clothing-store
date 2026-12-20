import type { OnlinePaymentProvider, Order, PaymentRecord } from '@store/shared';

export type ProviderVerificationStatus = 'paid' | 'failed' | 'pending';

export interface ProviderInitiationRequest {
  order: Order;
  payment: PaymentRecord;
  customer: { name: string; phone: string; email?: string | null };
}

export interface ProviderInitiationResult {
  redirectUrl: string;
  method: 'GET' | 'POST';
  fields?: Record<string, string>;
  providerRef: string;
}

export interface ProviderVerificationRequest {
  order: Order;
  payment: PaymentRecord;
}

export interface ProviderVerificationResult {
  status: ProviderVerificationStatus;
  providerRef: string;
  payload: Record<string, unknown>;
}

export interface PaymentProvider {
  readonly name: OnlinePaymentProvider;
  isConfigured(): boolean;
  initiate(request: ProviderInitiationRequest): Promise<ProviderInitiationResult>;
  verify(request: ProviderVerificationRequest): Promise<ProviderVerificationResult>;
}
