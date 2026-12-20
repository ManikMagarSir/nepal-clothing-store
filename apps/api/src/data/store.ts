import type {
  Address,
  AddressInput,
  AdminOrdersQuery,
  AdminProductsQuery,
  CartItem,
  CartItemInput,
  Category,
  CategoryInput,
  CategoryUpdate,
  CheckoutInput,
  DashboardSummary,
  OnlinePaymentProvider,
  Order,
  OrderStatus,
  OrderSummary,
  Paginated,
  PaymentRecord,
  PaymentVerificationResult,
  ProductDetail,
  ProductImage,
  ProductInput,
  ProductSummary,
  ProductUpdate,
  ProductVariant,
  ProductsQuery,
  Profile,
  ProfileUpdate,
  Review,
  ReviewInput,
  SettingsUpdate,
  StoreSettings,
  VariantInput,
  VariantUpdate,
} from '@store/shared';

export interface CreateOrderResult {
  order: Order;
  idempotent: boolean;
}

export interface NewProductImage {
  storage_path: string;
  alt_text: string;
  sort_order: number;
}

export interface PaymentVerificationInput {
  provider: OnlinePaymentProvider;
  providerRef: string;
  orderId: string;
  amount: number;
  status: 'paid' | 'failed';
  payload?: Record<string, unknown>;
}

/**
 * Data-access boundary for the API. The production implementation is PostgresStore
 * (self-hosted PostgreSQL via pg + SQL functions); tests use an in-memory implementation and the
 * SQL migrations are tested separately against a real PostgreSQL engine (PGlite).
 */
export interface AccountRecord {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  phone: string;
  role: 'customer' | 'admin';
}

export interface CreateAccountInput {
  email: string;
  password_hash: string;
  full_name: string;
  phone: string;
}

export interface Store {
  // Accounts (self-hosted auth)
  findAccountByEmail(email: string): Promise<AccountRecord | null>;
  createAccount(input: CreateAccountInput): Promise<AccountRecord>;

  // Public catalogue
  listProducts(query: ProductsQuery): Promise<Paginated<ProductSummary>>;
  getProductBySlug(slug: string): Promise<ProductDetail | null>;
  listCategories(options?: { includeInactive?: boolean }): Promise<Category[]>;
  getSettings(): Promise<StoreSettings>;
  listProductReviews(productId: string): Promise<Review[]>;

  // Admin catalogue
  adminListProducts(query: AdminProductsQuery): Promise<Paginated<ProductSummary>>;
  adminGetProduct(id: string): Promise<ProductDetail | null>;
  createProduct(input: ProductInput): Promise<ProductDetail>;
  updateProduct(id: string, input: ProductUpdate): Promise<ProductDetail>;
  deleteProduct(id: string): Promise<void>;
  createVariant(productId: string, input: VariantInput): Promise<ProductVariant>;
  updateVariant(id: string, input: VariantUpdate): Promise<ProductVariant>;
  deleteVariant(id: string): Promise<void>;
  addProductImage(productId: string, input: NewProductImage): Promise<ProductImage>;
  deleteProductImage(productId: string, imageId: string): Promise<ProductImage | null>;
  createCategory(input: CategoryInput): Promise<Category>;
  updateCategory(id: string, input: CategoryUpdate): Promise<Category>;
  deleteCategory(id: string): Promise<void>;

  // Account cart
  getCart(userId: string): Promise<CartItem[]>;
  addCartItem(userId: string, input: CartItemInput): Promise<CartItem>;
  updateCartItem(userId: string, itemId: string, quantity: number): Promise<CartItem | null>;
  removeCartItem(userId: string, itemId: string): Promise<boolean>;

  // Checkout and orders
  createOrder(input: CheckoutInput, userId: string | null): Promise<CreateOrderResult>;
  listOrdersForUser(userId: string): Promise<OrderSummary[]>;
  getOrderForUser(userId: string, orderId: string): Promise<Order | null>;
  trackOrder(
    orderNumber: string,
    verification: { phone?: string; token?: string },
  ): Promise<Order | null>;
  adminListOrders(query: AdminOrdersQuery): Promise<Paginated<OrderSummary>>;
  adminGetOrder(id: string): Promise<Order | null>;
  updateOrderStatus(
    orderId: string,
    status: OrderStatus,
    note: string | null,
    changedBy: string | null,
  ): Promise<Order>;
  confirmCodPayment(orderId: string, changedBy: string | null): Promise<Order>;
  getDashboard(): Promise<DashboardSummary>;
  updateSettings(input: SettingsUpdate): Promise<StoreSettings>;

  // Profile, addresses, reviews
  getProfile(userId: string): Promise<Profile | null>;
  updateProfile(userId: string, input: ProfileUpdate): Promise<Profile>;
  listAddresses(userId: string): Promise<Address[]>;
  createAddress(userId: string, input: AddressInput): Promise<Address>;
  updateAddress(userId: string, id: string, input: Partial<AddressInput>): Promise<Address | null>;
  deleteAddress(userId: string, id: string): Promise<boolean>;
  createReview(userId: string, input: ReviewInput): Promise<Review>;
  listAllReviews(): Promise<Review[]>;
  setReviewPublished(id: string, isPublished: boolean): Promise<Review | null>;

  // Payments
  getOrderForPayment(orderId: string): Promise<Order | null>;
  getPaymentByProviderRef(
    provider: OnlinePaymentProvider,
    providerRef: string,
  ): Promise<PaymentRecord | null>;
  createPaymentAttempt(
    orderId: string,
    provider: OnlinePaymentProvider,
    amount: number,
    idempotencyKey: string,
  ): Promise<PaymentRecord>;
  attachPaymentReference(paymentId: string, providerRef: string): Promise<PaymentRecord>;
  recordPaymentVerification(input: PaymentVerificationInput): Promise<PaymentVerificationResult>;
}

export interface AuthUser {
  id: string;
  email: string | null;
}

/** Verifies JWT access tokens server-side. */
export interface AuthService {
  verifyToken(token: string): Promise<AuthUser | null>;
}

/** Product image storage (local disk volume in production). */
export interface StorageService {
  upload(path: string, data: ArrayBuffer, contentType: string): Promise<void>;
  remove(path: string): Promise<void>;
}
