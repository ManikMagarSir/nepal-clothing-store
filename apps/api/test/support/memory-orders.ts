import {
  ORDER_TRANSITIONS,
  fromPaisa,
  toPaisa,
  type CartItem,
  type CartItemInput,
  type CheckoutInput,
  type DashboardSummary,
  type Order,
  type OrderItem,
  type OrderStatus,
  type OrderSummary,
  type Paginated,
  type PaymentRecord,
  type AdminOrdersQuery,
  type OrderStatusHistoryEntry,
} from '@store/shared';
import type { CreateOrderResult, Store } from '../../src/data/store';
import { clone, kathmanduDateString, memError, nowIso, primaryImage } from './memory-helpers';
import type { MemoryOrder, MemoryState } from './memory-state';

export function toPublicPayment(payment: PaymentRecord): PaymentRecord {
  return {
    id: payment.id,
    order_id: payment.order_id,
    provider: payment.provider,
    amount: payment.amount,
    currency: payment.currency,
    status: payment.status,
    provider_ref: payment.provider_ref,
    created_at: payment.created_at,
    updated_at: payment.updated_at,
    verified_at: payment.verified_at,
  };
}

export function orderToPublic(order: MemoryOrder, includeTracking = false): Order {
  const result: Order = {
    id: order.id,
    order_number: order.order_number,
    user_id: order.user_id,
    recipient_name: order.recipient_name,
    recipient_phone: order.recipient_phone,
    delivery_province: order.delivery_province,
    delivery_district: order.delivery_district,
    delivery_municipality: order.delivery_municipality,
    delivery_ward: order.delivery_ward,
    delivery_street: order.delivery_street,
    delivery_landmark: order.delivery_landmark,
    delivery_notes: order.delivery_notes,
    subtotal: order.subtotal,
    delivery_fee: order.delivery_fee,
    total: order.total,
    currency: order.currency,
    status: order.status,
    payment_method: order.payment_method,
    payment_status: order.payment_status,
    created_at: order.created_at,
    updated_at: order.updated_at,
    cancelled_at: order.cancelled_at,
    items: clone(order.items),
    status_history: clone(order.status_history),
    payments: clone(order.payments.map(toPublicPayment)),
  };
  if (includeTracking) result.tracking_token = order.tracking_token;
  return clone(result);
}

export function memoryOrdersStore(
  state: MemoryState,
): Pick<
  Store,
  | 'getCart'
  | 'addCartItem'
  | 'updateCartItem'
  | 'removeCartItem'
  | 'createOrder'
  | 'listOrdersForUser'
  | 'getOrderForUser'
  | 'trackOrder'
  | 'adminListOrders'
  | 'adminGetOrder'
  | 'updateOrderStatus'
  | 'confirmCodPayment'
  | 'getDashboard'
> {
  function buildCartItem(entry: {
    id: string;
    variant_id: string;
    quantity: number;
  }): CartItem | null {
    const variant = state.variants.find((item) => item.id === entry.variant_id);
    if (!variant) return null;
    const product = state.products.find((item) => item.id === variant.product_id);
    if (!product || product.status !== 'active') return null;
    return {
      id: entry.id,
      variant_id: entry.variant_id,
      quantity: entry.quantity,
      variant: {
        ...clone(variant),
        product: {
          id: product.id,
          name: product.name,
          slug: product.slug,
          status: product.status,
        },
      },
      image: clone(primaryImage(state, product.id)),
    };
  }

  function getCartItems(userId: string): CartItem[] {
    const entries = state.carts.get(userId) ?? [];
    return entries.map(buildCartItem).filter((item): item is CartItem => item !== null);
  }

  function summary(order: MemoryOrder): OrderSummary {
    const publicOrder = orderToPublic(order, false);
    const { items: _items, status_history: _history, payments: _payments, ...rest } = publicOrder;
    void _items;
    void _history;
    void _payments;
    return {
      ...rest,
      item_count: order.items.reduce((sum, item) => sum + item.quantity, 0),
      first_item_name: order.items[0]?.product_name ?? null,
      first_item_image: order.items[0]?.image_url ?? null,
    };
  }

  return {
    async getCart(userId: string): Promise<CartItem[]> {
      return clone(getCartItems(userId));
    },

    async addCartItem(userId: string, input: CartItemInput): Promise<CartItem> {
      const variant = state.variants.find((item) => item.id === input.variant_id);
      const product = variant
        ? state.products.find((item) => item.id === variant.product_id)
        : undefined;
      if (!variant || !product || !variant.is_active || product.status !== 'active') {
        throw memError('OUT_OF_STOCK', 'This item is no longer available.');
      }
      const entries = state.carts.get(userId) ?? [];
      const existing = entries.find((entry) => entry.variant_id === input.variant_id);
      const nextQuantity = (existing?.quantity ?? 0) + input.quantity;
      if (nextQuantity > 99) throw memError('VALIDATION_ERROR', 'Maximum quantity is 99.');
      if (nextQuantity > variant.stock) {
        throw memError('OUT_OF_STOCK', 'Not enough stock for the requested quantity.');
      }
      if (existing) {
        existing.quantity = nextQuantity;
      } else {
        entries.push({
          id: crypto.randomUUID(),
          variant_id: input.variant_id,
          quantity: nextQuantity,
          created_at: nowIso(state),
        });
      }
      state.carts.set(userId, entries);
      const item = getCartItems(userId).find((entry) => entry.variant_id === input.variant_id);
      if (!item) throw memError('INTERNAL_ERROR', 'Cart item could not be loaded.');
      return clone(item);
    },

    async updateCartItem(
      userId: string,
      itemId: string,
      quantity: number,
    ): Promise<CartItem | null> {
      const entries = state.carts.get(userId) ?? [];
      const entry = entries.find((item) => item.id === itemId);
      if (!entry) return null;
      const variant = state.variants.find((item) => item.id === entry.variant_id);
      const product = variant
        ? state.products.find((item) => item.id === variant.product_id)
        : undefined;
      if (!variant || !product || !variant.is_active || product.status !== 'active') {
        throw memError('OUT_OF_STOCK', 'This item is no longer available.');
      }
      if (quantity > variant.stock) {
        throw memError('OUT_OF_STOCK', 'Not enough stock for the requested quantity.');
      }
      entry.quantity = quantity;
      const item = getCartItems(userId).find((cartItem) => cartItem.id === itemId);
      return item ? clone(item) : null;
    },

    async removeCartItem(userId: string, itemId: string): Promise<boolean> {
      const entries = state.carts.get(userId) ?? [];
      const index = entries.findIndex((item) => item.id === itemId);
      if (index === -1) return false;
      entries.splice(index, 1);
      return true;
    },

    async createOrder(input: CheckoutInput, userId: string | null): Promise<CreateOrderResult> {
      // Entire body is synchronous: in a single-threaded runtime this is an atomic critical section.
      if (input.idempotency_key) {
        const existing = state.orders.find(
          (order) => order.idempotency_key === input.idempotency_key,
        );
        if (existing) {
          return { order: orderToPublic(existing, true), idempotent: true };
        }
      }
      const settings = state.settings;
      if (input.payment_method === 'cod' && !settings.cod_enabled) {
        throw memError('PAYMENT_DISABLED', 'Cash on delivery is not available.');
      }
      if (input.payment_method !== 'cod' && !settings.online_payments_enabled) {
        throw memError('PAYMENT_DISABLED', 'Online payments are not available.');
      }
      if (
        settings.delivery_districts !== null &&
        !settings.delivery_districts.some(
          (district) => district.trim().toLowerCase() === input.district.trim().toLowerCase(),
        )
      ) {
        throw memError('DELIVERY_UNAVAILABLE', 'Delivery is not available to this district.');
      }

      const resolved: Array<{
        variant: (typeof state.variants)[number];
        product: (typeof state.products)[number];
        quantity: number;
      }> = [];
      for (const item of input.items) {
        const variant = state.variants.find((entry) => entry.id === item.variant_id);
        const product = variant
          ? state.products.find((entry) => entry.id === variant.product_id)
          : undefined;
        if (!variant || !product) {
          throw memError('VALIDATION_ERROR', 'One or more cart items no longer exist.');
        }
        if (!variant.is_active || product.status !== 'active') {
          throw memError('OUT_OF_STOCK', `${variant.sku} is no longer available.`);
        }
        if (item.quantity > variant.stock) {
          throw memError('OUT_OF_STOCK', `Only ${variant.stock} left for ${variant.sku}.`);
        }
        resolved.push({ variant, product, quantity: item.quantity });
      }

      let subtotalPaisa = 0;
      for (const entry of resolved) {
        const linePaisa = toPaisa(entry.variant.price) * entry.quantity;
        subtotalPaisa += linePaisa;
      }
      const freeDelivery =
        settings.free_delivery_threshold !== null &&
        subtotalPaisa >= toPaisa(settings.free_delivery_threshold);
      const deliveryFeePaisa = freeDelivery ? 0 : toPaisa(settings.delivery_fee);
      const totalPaisa = subtotalPaisa + deliveryFeePaisa;

      const now = nowIso(state);
      const orderId = crypto.randomUUID();
      state.orderCounter += 1;
      const orderNumber = `NC-${kathmanduDateString(new Date(now))}-${String(state.orderCounter).padStart(6, '0')}`;

      const items: OrderItem[] = resolved.map((entry) => ({
        id: crypto.randomUUID(),
        order_id: orderId,
        product_id: entry.product.id,
        variant_id: entry.variant.id,
        product_name: entry.product.name,
        product_slug: entry.product.slug,
        sku: entry.variant.sku,
        size: entry.variant.size,
        color: entry.variant.color,
        unit_price: entry.variant.price,
        quantity: entry.quantity,
        line_total: fromPaisa(toPaisa(entry.variant.price) * entry.quantity),
        image_url: primaryImage(state, entry.product.id)?.url ?? null,
        created_at: now,
      }));

      for (const entry of resolved) {
        entry.variant.stock -= entry.quantity;
        entry.variant.updated_at = now;
      }

      const history: OrderStatusHistoryEntry = {
        id: crypto.randomUUID(),
        order_id: orderId,
        from_status: null,
        to_status: 'pending',
        note: 'Order placed',
        changed_by: null,
        created_at: now,
      };

      const order: MemoryOrder = {
        id: orderId,
        order_number: orderNumber,
        user_id: userId,
        recipient_name: input.recipient_name,
        recipient_phone: input.recipient_phone,
        delivery_province: input.province,
        delivery_district: input.district,
        delivery_municipality: input.municipality,
        delivery_ward: input.ward,
        delivery_street: input.street_address,
        delivery_landmark: input.landmark ?? null,
        delivery_notes: input.notes ?? null,
        subtotal: fromPaisa(subtotalPaisa),
        delivery_fee: fromPaisa(deliveryFeePaisa),
        total: fromPaisa(totalPaisa),
        currency: 'NPR',
        status: 'pending',
        payment_method: input.payment_method,
        payment_status: 'pending',
        created_at: now,
        updated_at: now,
        cancelled_at: null,
        tracking_token: crypto.randomUUID(),
        idempotency_key: input.idempotency_key ?? null,
        items,
        status_history: [history],
        payments: [],
      };
      state.orders.push(order);

      if (userId) {
        const cartEntries = state.carts.get(userId);
        if (cartEntries) {
          const ordered = new Set(resolved.map((entry) => entry.variant.id));
          state.carts.set(
            userId,
            cartEntries.filter((entry) => !ordered.has(entry.variant_id)),
          );
        }
      }

      return { order: orderToPublic(order, true), idempotent: false };
    },

    async listOrdersForUser(userId: string): Promise<OrderSummary[]> {
      return clone(
        state.orders
          .filter((order) => order.user_id === userId)
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .map(summary),
      );
    },

    async getOrderForUser(userId: string, orderId: string): Promise<Order | null> {
      const order = state.orders.find((entry) => entry.id === orderId && entry.user_id === userId);
      return order ? orderToPublic(order, false) : null;
    },

    async trackOrder(orderNumber, verification): Promise<Order | null> {
      const order = state.orders.find(
        (entry) =>
          entry.order_number === orderNumber.trim().toUpperCase() &&
          ((verification.token && entry.tracking_token === verification.token) ||
            (verification.phone && entry.recipient_phone === verification.phone)),
      );
      return order ? orderToPublic(order, false) : null;
    },

    async adminListOrders(query: AdminOrdersQuery): Promise<Paginated<OrderSummary>> {
      const search = query.q?.trim().toLowerCase() ?? '';
      const filtered = state.orders
        .filter((order) => {
          if (query.status && order.status !== query.status) return false;
          if (query.payment_status && order.payment_status !== query.payment_status) return false;
          if (
            search &&
            !order.order_number.toLowerCase().includes(search) &&
            !order.recipient_phone.includes(search) &&
            !order.recipient_name.toLowerCase().includes(search)
          ) {
            return false;
          }
          return true;
        })
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map(summary);
      const page = Math.max(1, query.page ?? 1);
      const pageSize = Math.max(1, query.pageSize ?? 20);
      return {
        items: clone(filtered.slice((page - 1) * pageSize, page * pageSize)),
        page,
        pageSize,
        total: filtered.length,
        totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
      };
    },

    async adminGetOrder(id: string): Promise<Order | null> {
      const order = state.orders.find((entry) => entry.id === id);
      return order ? orderToPublic(order, false) : null;
    },

    async updateOrderStatus(
      orderId: string,
      status: OrderStatus,
      note: string | null,
      changedBy: string | null,
    ): Promise<Order> {
      const order = state.orders.find((entry) => entry.id === orderId);
      if (!order) throw memError('NOT_FOUND', 'Order does not exist.');
      if (!ORDER_TRANSITIONS[order.status].includes(status)) {
        throw memError(
          'INVALID_TRANSITION',
          `Cannot change order from ${order.status} to ${status}.`,
        );
      }
      const now = nowIso(state);
      if (status === 'cancelled') {
        for (const item of order.items) {
          if (!item.variant_id) continue;
          const variant = state.variants.find((entry) => entry.id === item.variant_id);
          if (variant) {
            variant.stock += item.quantity;
            variant.updated_at = now;
          }
        }
        order.cancelled_at = now;
      }
      const fromStatus = order.status;
      order.status = status;
      order.updated_at = now;
      order.status_history.push({
        id: crypto.randomUUID(),
        order_id: order.id,
        from_status: fromStatus,
        to_status: status,
        note: note ?? null,
        changed_by: changedBy,
        created_at: now,
      });
      return orderToPublic(order, false);
    },

    async confirmCodPayment(orderId: string, _changedBy: string | null): Promise<Order> {
      const order = state.orders.find((entry) => entry.id === orderId);
      if (!order) throw memError('NOT_FOUND', 'Order does not exist.');
      if (order.payment_method !== 'cod') {
        throw memError('VALIDATION_ERROR', 'Only cash on delivery orders are confirmed here.');
      }
      if (order.status === 'cancelled') {
        throw memError('CANCELLED_ORDER', 'Cannot collect payment for a cancelled order.');
      }
      if (order.status !== 'delivered') {
        throw memError(
          'INVALID_TRANSITION',
          'Mark the order delivered before confirming cash collection.',
        );
      }
      if (order.payment_status !== 'paid') {
        order.payment_status = 'paid';
        order.updated_at = nowIso(state);
      }
      return orderToPublic(order, false);
    },

    async getDashboard(): Promise<DashboardSummary> {
      const today = kathmanduDateString(new Date(state.now()));
      const paidOrders = state.orders.filter((order) => order.payment_status === 'paid');
      const lowStock = state.variants
        .filter((variant) => variant.is_active && variant.stock <= 5)
        .sort((a, b) => a.stock - b.stock || a.sku.localeCompare(b.sku))
        .slice(0, 10)
        .map((variant) => {
          const product = state.products.find((entry) => entry.id === variant.product_id);
          return {
            variant_id: variant.id,
            product_name: product?.name ?? 'Unknown product',
            sku: variant.sku,
            size: variant.size,
            color: variant.color,
            stock: variant.stock,
          };
        });
      return {
        total_orders: state.orders.length,
        pending_orders: state.orders.filter((order) => order.status === 'pending').length,
        orders_today: state.orders.filter(
          (order) => kathmanduDateString(new Date(order.created_at)) === today,
        ).length,
        revenue_paid: fromPaisa(paidOrders.reduce((sum, order) => sum + toPaisa(order.total), 0)),
        active_products: state.products.filter((product) => product.status === 'active').length,
        low_stock_variants: lowStock,
        recent_orders: state.orders
          .slice()
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .slice(0, 5)
          .map(summary),
      };
    },
  };
}
