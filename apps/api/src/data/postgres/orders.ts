import type {
  AdminOrdersQuery,
  CheckoutInput,
  DashboardSummary,
  Order,
  OrderStatus,
  OrderSummary,
  Paginated,
} from '@store/shared';
import type { CreateOrderResult, Store } from '../store';
import type { PgContext } from './context';

export function postgresOrdersStore(
  ctx: PgContext,
): Pick<
  Store,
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
  return {
    async createOrder(input: CheckoutInput, userId: string | null): Promise<CreateOrderResult> {
      const row = await ctx.one<{ result: CreateOrderResult }>(
        `select public.checkout_create_order(
          $1::jsonb, $2::text, $3::text, $4::text, $5::text, $6::text, $7::text, $8::text,
          $9::text, $10::text, $11::text, $12::uuid, $13::text
        ) as result`,
        [
          JSON.stringify(
            input.items.map((item) => ({ variant_id: item.variant_id, quantity: item.quantity })),
          ),
          input.recipient_name,
          input.recipient_phone,
          input.province,
          input.district,
          input.municipality,
          input.ward,
          input.street_address,
          input.landmark ?? null,
          input.notes ?? null,
          input.payment_method,
          userId,
          input.idempotency_key ?? null,
        ],
      );
      return ctx.decorateMedia(row!.result);
    },

    async listOrdersForUser(userId: string): Promise<OrderSummary[]> {
      const row = await ctx.one<{ result: OrderSummary[] }>(
        'select public.list_user_orders($1::uuid) as result',
        [userId],
      );
      return ctx.decorateMedia(row?.result ?? []);
    },

    async getOrderForUser(userId: string, orderId: string): Promise<Order | null> {
      const row = await ctx.one<{ result: Order | null }>(
        'select public.get_order_detail($1::uuid, false) as result',
        [orderId],
      );
      const order = row?.result ?? null;
      if (!order || order.user_id !== userId) return null;
      return ctx.decorateMedia(order);
    },

    async trackOrder(orderNumber, verification): Promise<Order | null> {
      const row = await ctx.one<{ result: Order | null }>(
        'select public.track_order($1::text, $2::text, $3::uuid) as result',
        [orderNumber, verification.phone ?? null, verification.token ?? null],
      );
      return row?.result ? ctx.decorateMedia(row.result) : null;
    },

    async adminListOrders(query: AdminOrdersQuery): Promise<Paginated<OrderSummary>> {
      const row = await ctx.one<{ result: Paginated<OrderSummary> }>(
        'select public.admin_list_orders($1::text, $2::text, $3::text, $4::int, $5::int) as result',
        [
          query.status ?? null,
          query.payment_status ?? null,
          query.q?.trim() || null,
          query.page ?? 1,
          query.pageSize ?? 20,
        ],
      );
      return ctx.decorateMedia(row!.result);
    },

    async adminGetOrder(id: string): Promise<Order | null> {
      const row = await ctx.one<{ result: Order | null }>(
        'select public.get_order_detail($1::uuid, false) as result',
        [id],
      );
      return row?.result ? ctx.decorateMedia(row.result) : null;
    },

    async updateOrderStatus(
      orderId: string,
      status: OrderStatus,
      note: string | null,
      changedBy: string | null,
    ): Promise<Order> {
      const row = await ctx.one<{ result: Order }>(
        'select public.admin_update_order_status($1::uuid, $2::text, $3::text, $4::uuid) as result',
        [orderId, status, note, changedBy],
      );
      return ctx.decorateMedia(row!.result);
    },

    async confirmCodPayment(orderId: string, changedBy: string | null): Promise<Order> {
      const row = await ctx.one<{ result: Order }>(
        'select public.admin_confirm_cod_payment($1::uuid, $2::uuid) as result',
        [orderId, changedBy],
      );
      return ctx.decorateMedia(row!.result);
    },

    async getDashboard(): Promise<DashboardSummary> {
      const row = await ctx.one<{ result: DashboardSummary }>(
        'select public.get_admin_dashboard() as result',
      );
      return ctx.decorateMedia(row!.result);
    },
  };
}
