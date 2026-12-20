import type {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ProductSort,
  ProductStatus,
  UserRole,
} from './constants';

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  parent_id: string | null;
  image_url: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  product_count?: number;
}

export interface ProductImage {
  id: string;
  product_id: string;
  storage_path: string;
  url: string;
  alt_text: string;
  sort_order: number;
  created_at: string;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  sku: string;
  size: string;
  color: string;
  color_hex: string | null;
  price: number;
  stock: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CategoryRef {
  id: string;
  name: string;
  slug: string;
}

export interface ProductSummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  category_id: string | null;
  category: CategoryRef | null;
  status: ProductStatus;
  is_featured: boolean;
  price_min: number;
  price_max: number;
  total_stock: number;
  in_stock: boolean;
  primary_image: ProductImage | null;
  created_at: string;
  updated_at: string;
}

export interface ProductDetail extends ProductSummary {
  images: ProductImage[];
  variants: ProductVariant[];
}

export interface ProductListQuery {
  q?: string;
  category?: string;
  sort?: ProductSort;
  page?: number;
  pageSize?: number;
  featured?: boolean;
}

export interface CartItem {
  id: string;
  variant_id: string;
  quantity: number;
  variant: ProductVariant & {
    product: { id: string; name: string; slug: string; status: ProductStatus };
  };
  image: ProductImage | null;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  variant_id: string | null;
  product_name: string;
  product_slug: string;
  sku: string;
  size: string;
  color: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  image_url: string | null;
}

export interface OrderStatusHistoryEntry {
  id: string;
  order_id: string;
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  note: string | null;
  changed_by: string | null;
  created_at: string;
}

export interface PaymentRecord {
  id: string;
  order_id: string;
  provider: PaymentMethod;
  amount: number;
  currency: string;
  status: PaymentStatus;
  provider_ref: string | null;
  created_at: string;
  updated_at: string;
  verified_at: string | null;
}

export interface Order {
  id: string;
  order_number: string;
  user_id: string | null;
  recipient_name: string;
  recipient_phone: string;
  delivery_province: string;
  delivery_district: string;
  delivery_municipality: string;
  delivery_ward: string;
  delivery_street: string;
  delivery_landmark: string | null;
  delivery_notes: string | null;
  subtotal: number;
  delivery_fee: number;
  total: number;
  currency: string;
  status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  created_at: string;
  updated_at: string;
  cancelled_at: string | null;
  items: OrderItem[];
  status_history?: OrderStatusHistoryEntry[];
  payments?: PaymentRecord[];
  tracking_token?: string;
}

export interface OrderSummary extends Omit<Order, 'items' | 'status_history' | 'payments'> {
  item_count: number;
  first_item_name: string | null;
  first_item_image: string | null;
}

export interface AuthSession {
  token: string;
  user: { id: string; email: string | null };
  profile: Profile;
}

export interface Profile {
  id: string;
  full_name: string;
  phone: string;
  role: UserRole;
  created_at: string;
  updated_at: string;
  email?: string;
}

export interface Address {
  id: string;
  user_id: string;
  label: string;
  recipient_name: string;
  phone: string;
  province: string;
  district: string;
  municipality: string;
  ward: string;
  street_address: string;
  landmark: string | null;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface StoreSettings {
  store_name: string;
  delivery_fee: number;
  free_delivery_threshold: number | null;
  cod_enabled: boolean;
  online_payments_enabled: boolean;
  delivery_districts: string[] | null;
  delivery_note: string;
  returns_policy: string;
  privacy_policy: string;
  support_phone: string;
  support_email: string;
  updated_at: string;
}

export interface DashboardSummary {
  total_orders: number;
  pending_orders: number;
  orders_today: number;
  revenue_paid: number;
  active_products: number;
  low_stock_variants: Array<{
    variant_id: string;
    product_name: string;
    sku: string;
    size: string;
    color: string;
    stock: number;
  }>;
  recent_orders: OrderSummary[];
}

export interface Review {
  id: string;
  product_id: string;
  user_id: string;
  rating: number;
  title: string | null;
  body: string;
  is_published: boolean;
  reviewer_name?: string;
  /** Present in admin review listings. */
  product_name?: string;
  created_at: string;
  updated_at: string;
}

export interface PaymentInitiation {
  provider: 'esewa' | 'khalti';
  payment_id: string;
  /** eSewa: form fields to POST to the gateway. Khalti: hosted payment URL. */
  redirect_url: string;
  method: 'GET' | 'POST';
  fields?: Record<string, string>;
}

export interface PaymentVerificationResult {
  order_id: string;
  order_number: string;
  payment_status: PaymentStatus;
  order_status: OrderStatus;
  already_processed: boolean;
  /** True when the provider reports the payment as still pending confirmation. */
  pending?: boolean;
}
