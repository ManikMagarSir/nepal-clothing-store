import {
  fromPaisa,
  toPaisa,
  type Address,
  type AddressInput,
  type OnlinePaymentProvider,
  type Order,
  type PaymentRecord,
  type PaymentVerificationResult,
  type Profile,
  type ProfileUpdate,
  type Review,
  type ReviewInput,
} from '@store/shared';
import type { AccountRecord, PaymentVerificationInput, Store } from '../../src/data/store';
import { clone, memError, nowIso } from './memory-helpers';
import { orderToPublic, toPublicPayment } from './memory-orders';
import type { MemoryPayment, MemoryReview, MemoryState } from './memory-state';

export function memoryAccountStore(
  state: MemoryState,
): Pick<
  Store,
  | 'findAccountByEmail'
  | 'createAccount'
  | 'getProfile'
  | 'updateProfile'
  | 'listAddresses'
  | 'createAddress'
  | 'updateAddress'
  | 'deleteAddress'
  | 'createReview'
  | 'listAllReviews'
  | 'setReviewPublished'
  | 'getOrderForPayment'
  | 'getPaymentByProviderRef'
  | 'createPaymentAttempt'
  | 'attachPaymentReference'
  | 'recordPaymentVerification'
> {
  function reviewWithName(review: MemoryReview): Review {
    return {
      ...clone(review),
      reviewer_name: state.profiles.get(review.user_id)?.full_name.trim() || 'Verified buyer',
    };
  }

  return {
    async findAccountByEmail(email: string): Promise<AccountRecord | null> {
      const account = state.accounts.find((entry) => entry.email === email.trim().toLowerCase());
      return account ? clone(account) : null;
    },

    async createAccount(input): Promise<AccountRecord> {
      const email = input.email.trim().toLowerCase();
      if (state.accounts.some((entry) => entry.email === email)) {
        const error = new Error('DUPLICATE: email already exists') as Error & { code?: string };
        error.code = '23505';
        throw error;
      }
      const id = crypto.randomUUID();
      const now = nowIso(state);
      state.profiles.set(id, {
        id,
        full_name: input.full_name,
        phone: input.phone,
        role: 'customer',
        created_at: now,
        updated_at: now,
      });
      const account: AccountRecord = {
        id,
        email,
        password_hash: input.password_hash,
        full_name: input.full_name,
        phone: input.phone,
        role: 'customer',
      };
      state.accounts.push(account);
      return clone(account);
    },

    async getProfile(userId: string): Promise<Profile | null> {
      const profile = state.profiles.get(userId);
      return profile ? clone(profile) : null;
    },

    async updateProfile(userId: string, input: ProfileUpdate): Promise<Profile> {
      const existing = state.profiles.get(userId);
      const now = nowIso(state);
      const profile: Profile = existing
        ? { ...existing, ...input, updated_at: now }
        : {
            id: userId,
            full_name: input.full_name ?? '',
            phone: input.phone ?? '',
            role: 'customer',
            created_at: now,
            updated_at: now,
          };
      state.profiles.set(userId, profile);
      return clone(profile);
    },

    async listAddresses(userId: string): Promise<Address[]> {
      return clone(
        state.addresses
          .filter((address) => address.user_id === userId)
          .sort(
            (a, b) =>
              Number(b.is_default) - Number(a.is_default) ||
              b.created_at.localeCompare(a.created_at),
          ),
      );
    },

    async createAddress(userId: string, input: AddressInput): Promise<Address> {
      const existing = state.addresses.filter((address) => address.user_id === userId);
      const makeDefault = input.is_default || existing.length === 0;
      if (makeDefault) {
        for (const address of existing) address.is_default = false;
      }
      const now = nowIso(state);
      const address: Address = {
        id: crypto.randomUUID(),
        user_id: userId,
        label: input.label,
        recipient_name: input.recipient_name,
        phone: input.phone,
        province: input.province,
        district: input.district,
        municipality: input.municipality,
        ward: input.ward,
        street_address: input.street_address,
        landmark: input.landmark ?? null,
        is_default: makeDefault,
        created_at: now,
        updated_at: now,
      };
      state.addresses.push(address);
      return clone(address);
    },

    async updateAddress(
      userId: string,
      id: string,
      input: Partial<AddressInput>,
    ): Promise<Address | null> {
      const address = state.addresses.find((entry) => entry.id === id && entry.user_id === userId);
      if (!address) return null;
      if (input.is_default) {
        for (const other of state.addresses) {
          if (other.user_id === userId) other.is_default = false;
        }
      }
      Object.assign(address, input, { updated_at: nowIso(state) });
      return clone(address);
    },

    async deleteAddress(userId: string, id: string): Promise<boolean> {
      const index = state.addresses.findIndex(
        (entry) => entry.id === id && entry.user_id === userId,
      );
      if (index === -1) return false;
      state.addresses.splice(index, 1);
      return true;
    },

    async createReview(userId: string, input: ReviewInput): Promise<Review> {
      const purchased = state.orders.some(
        (order) =>
          order.user_id === userId &&
          order.status === 'delivered' &&
          order.items.some((item) => item.product_id === input.product_id),
      );
      if (!purchased) {
        throw memError('FORBIDDEN', 'Only customers who received this product can leave a review.');
      }
      if (
        state.reviews.some(
          (review) => review.product_id === input.product_id && review.user_id === userId,
        )
      ) {
        throw memError('DUPLICATE', 'You have already reviewed this product.');
      }
      const now = nowIso(state);
      const review: MemoryReview = {
        id: crypto.randomUUID(),
        product_id: input.product_id,
        user_id: userId,
        rating: input.rating,
        title: input.title?.trim() || null,
        body: input.body,
        is_published: true,
        created_at: now,
        updated_at: now,
      };
      state.reviews.push(review);
      return reviewWithName(review);
    },

    async listAllReviews(): Promise<Review[]> {
      return clone(
        state.reviews
          .slice()
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .map((review) => ({
            ...reviewWithName(review),
            product_name: state.products.find((p) => p.id === review.product_id)?.name ?? '',
          })),
      );
    },

    async setReviewPublished(id: string, isPublished: boolean): Promise<Review | null> {
      const review = state.reviews.find((entry) => entry.id === id);
      if (!review) return null;
      review.is_published = isPublished;
      review.updated_at = nowIso(state);
      return reviewWithName(review);
    },

    async getOrderForPayment(orderId: string): Promise<Order | null> {
      const order = state.orders.find((entry) => entry.id === orderId);
      return order ? orderToPublic(order, true) : null;
    },

    async getPaymentByProviderRef(
      provider: OnlinePaymentProvider,
      providerRef: string,
    ): Promise<PaymentRecord | null> {
      const payment = state.payments.find(
        (entry) => entry.provider === provider && entry.provider_ref === providerRef,
      );
      return payment ? clone(toPublicPayment(payment)) : null;
    },

    async createPaymentAttempt(
      orderId: string,
      provider: OnlinePaymentProvider,
      amount: number,
      idempotencyKey: string,
    ): Promise<PaymentRecord> {
      const order = state.orders.find((entry) => entry.id === orderId);
      if (!order) throw memError('NOT_FOUND', 'Order does not exist.');
      if (order.status === 'cancelled') {
        throw memError('CANCELLED_ORDER', 'Cannot pay a cancelled order.');
      }
      if (order.payment_status === 'paid') throw memError('CONFLICT', 'Order is already paid.');
      if (order.payment_method !== provider) {
        throw memError('INVALID_PAYMENT', 'Provider does not match the order payment method.');
      }
      if (toPaisa(amount) !== toPaisa(order.total)) {
        throw memError('PAYMENT_MISMATCH', 'Amount does not match order total.');
      }
      if (!state.settings.online_payments_enabled) {
        throw memError('PAYMENT_DISABLED', 'Online payments are not available.');
      }
      const existing = state.payments.find((entry) => entry.idempotency_key === idempotencyKey);
      if (existing) {
        if (existing.order_id !== orderId || existing.provider !== provider) {
          throw memError('CONFLICT', 'Idempotency key belongs to a different payment.');
        }
        return clone(toPublicPayment(existing));
      }
      const now = nowIso(state);
      const payment: MemoryPayment = {
        id: crypto.randomUUID(),
        order_id: orderId,
        provider,
        amount: order.total,
        currency: 'NPR',
        status: 'pending',
        provider_ref: null,
        created_at: now,
        updated_at: now,
        verified_at: null,
        idempotency_key: idempotencyKey,
        provider_payload: null,
      };
      state.payments.push(payment);
      order.payments.push(payment);
      return clone(toPublicPayment(payment));
    },

    async attachPaymentReference(paymentId: string, providerRef: string): Promise<PaymentRecord> {
      const payment = state.payments.find((entry) => entry.id === paymentId);
      if (!payment) throw memError('NOT_FOUND', 'Payment attempt does not exist.');
      if (payment.provider_ref !== null && payment.provider_ref !== providerRef) {
        throw memError('CONFLICT', 'Payment reference is already attached.');
      }
      if (
        state.payments.some(
          (entry) =>
            entry.id !== paymentId &&
            entry.provider === payment.provider &&
            entry.provider_ref === providerRef,
        )
      ) {
        throw memError('DUPLICATE', 'Provider reference is already used by another payment.');
      }
      if (payment.status === 'paid') return clone(toPublicPayment(payment));
      payment.provider_ref = providerRef;
      payment.verified_at = null;
      payment.updated_at = nowIso(state);
      return clone(toPublicPayment(payment));
    },

    async recordPaymentVerification(
      input: PaymentVerificationInput,
    ): Promise<PaymentVerificationResult> {
      if (input.provider !== 'esewa' && input.provider !== 'khalti') {
        throw memError('INVALID_PAYMENT', 'Unsupported payment provider.');
      }
      if (input.status !== 'paid' && input.status !== 'failed') {
        throw memError('INVALID_PAYMENT', 'Invalid verification status.');
      }
      const order = state.orders.find((entry) => entry.id === input.orderId);
      if (!order) throw memError('NOT_FOUND', 'Order does not exist.');
      if (order.payment_method !== input.provider) {
        throw memError('INVALID_PAYMENT', 'Provider does not match the order.');
      }
      const payment = state.payments.find(
        (entry) => entry.provider === input.provider && entry.provider_ref === input.providerRef,
      );
      if (!payment) throw memError('INVALID_PAYMENT', 'Payment attempt was not initiated.');
      if (payment.order_id !== order.id) {
        throw memError('PAYMENT_MISMATCH', 'Payment belongs to a different order.');
      }
      if (
        toPaisa(input.amount) !== toPaisa(payment.amount) ||
        toPaisa(input.amount) !== toPaisa(order.total)
      ) {
        throw memError('PAYMENT_MISMATCH', 'Verified amount does not match the order total.');
      }
      const result = (already: boolean): PaymentVerificationResult => ({
        order_id: order.id,
        order_number: order.order_number,
        payment_status: order.payment_status,
        order_status: order.status,
        already_processed: already,
      });
      if (payment.status === 'paid') return result(true);
      if (order.status === 'cancelled') {
        throw memError('CANCELLED_ORDER', 'Order has been cancelled.');
      }
      if (payment.status === 'failed' && input.status === 'failed') return result(true);
      const now = nowIso(state);
      payment.status = input.status;
      payment.provider_payload = input.payload ?? null;
      payment.verified_at = now;
      payment.updated_at = now;
      order.updated_at = now;
      if (input.status === 'paid') {
        order.payment_status = 'paid';
      } else if (order.payment_status === 'pending') {
        order.payment_status = 'failed';
      }
      return result(false);
    },
  };
}

export function memoryReviewTotal(reviews: MemoryReview[]): number {
  return reviews.length;
}

export { fromPaisa };
