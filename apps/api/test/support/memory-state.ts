import type {
  Address,
  Category,
  Order,
  OrderItem,
  OrderStatusHistoryEntry,
  PaymentRecord,
  ProductImage,
  ProductVariant,
  Profile,
  Review,
  StoreSettings,
} from '@store/shared';
import type { AccountRecord, StorageService } from '../../src/data/store';

export interface MemoryProduct {
  id: string;
  category_id: string | null;
  name: string;
  slug: string;
  description: string;
  status: 'draft' | 'active' | 'archived';
  is_featured: boolean;
  created_at: string;
  updated_at: string;
}

export interface MemoryOrder extends Order {
  tracking_token: string;
  idempotency_key: string | null;
  items: OrderItem[];
  status_history: OrderStatusHistoryEntry[];
  payments: PaymentRecord[];
}

export interface MemoryPayment extends PaymentRecord {
  idempotency_key: string;
  provider_payload: Record<string, unknown> | null;
}

export interface MemoryReview extends Review {
  product_name?: string;
}

export interface MemoryState {
  accounts: AccountRecord[];
  categories: Category[];
  products: MemoryProduct[];
  variants: ProductVariant[];
  images: ProductImage[];
  settings: StoreSettings;
  carts: Map<
    string,
    Array<{ id: string; variant_id: string; quantity: number; created_at: string }>
  >;
  orders: MemoryOrder[];
  payments: MemoryPayment[];
  profiles: Map<string, Profile>;
  addresses: Address[];
  reviews: MemoryReview[];
  orderCounter: number;
  now: () => string;
  mediaUrl: (path: string) => string;
}

const NOW = '2026-01-15T10:00:00.000Z';

export function createMemoryState(
  overrides: { settings?: Partial<StoreSettings> } = {},
): MemoryState {
  const mediaUrl = (path: string) => `https://media.example.test/product-images/${path}`;
  const categories: Category[] = [
    {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Men',
      slug: 'men',
      description: 'Menswear',
      parent_id: null,
      image_url: null,
      is_active: true,
      sort_order: 1,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: '11111111-1111-4111-8111-111111111112',
      name: 'Women',
      slug: 'women',
      description: 'Womenswear',
      parent_id: null,
      image_url: null,
      is_active: true,
      sort_order: 2,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: '11111111-1111-4111-8111-111111111113',
      name: 'T-Shirts',
      slug: 'mens-tshirts',
      description: 'Tees',
      parent_id: '11111111-1111-4111-8111-111111111111',
      image_url: null,
      is_active: true,
      sort_order: 3,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: '11111111-1111-4111-8111-111111111114',
      name: 'Hidden',
      slug: 'hidden',
      description: 'Inactive category',
      parent_id: null,
      image_url: null,
      is_active: false,
      sort_order: 9,
      created_at: NOW,
      updated_at: NOW,
    },
  ];

  const products: MemoryProduct[] = [
    {
      id: '22222222-2222-4222-8222-222222222221',
      category_id: '11111111-1111-4111-8111-111111111113',
      name: 'Classic Cotton Tee',
      slug: 'classic-cotton-tee',
      description: 'Soft everyday cotton t-shirt.',
      status: 'active',
      is_featured: true,
      created_at: '2026-01-10T10:00:00.000Z',
      updated_at: NOW,
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      category_id: '11111111-1111-4111-8111-111111111111',
      name: 'Himalayan Hoodie',
      slug: 'himalayan-hoodie',
      description: 'Warm fleece hoodie for cool mornings.',
      status: 'active',
      is_featured: true,
      created_at: '2026-01-12T10:00:00.000Z',
      updated_at: NOW,
    },
    {
      id: '22222222-2222-4222-8222-222222222223',
      category_id: '11111111-1111-4111-8111-111111111112',
      name: 'Cotton Kurta',
      slug: 'cotton-kurta',
      description: 'Handwoven straight-cut kurta.',
      status: 'active',
      is_featured: false,
      created_at: '2026-01-11T10:00:00.000Z',
      updated_at: NOW,
    },
    {
      id: '22222222-2222-4222-8222-222222222224',
      category_id: '11111111-1111-4111-8111-111111111112',
      name: 'Draft Muffler',
      slug: 'draft-muffler',
      description: 'Not published yet.',
      status: 'draft',
      is_featured: false,
      created_at: '2026-01-09T10:00:00.000Z',
      updated_at: NOW,
    },
  ];

  const images: ProductImage[] = [
    {
      id: '44444444-4444-4444-8444-444444444441',
      product_id: '22222222-2222-4222-8222-222222222221',
      storage_path: 'products/p-1/front.jpg',
      url: mediaUrl('products/p-1/front.jpg'),
      alt_text: 'Classic Cotton Tee front',
      sort_order: 0,
      created_at: NOW,
    },
  ];

  const variants: ProductVariant[] = [
    {
      id: '33333333-3333-4333-8333-333333333331',
      product_id: '22222222-2222-4222-8222-222222222221',
      sku: 'TEE-BLK-M',
      size: 'M',
      color: 'Black',
      color_hex: '#111827',
      price: 1500,
      stock: 5,
      is_active: true,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: '33333333-3333-4333-8333-333333333332',
      product_id: '22222222-2222-4222-8222-222222222221',
      sku: 'TEE-BLK-L',
      size: 'L',
      color: 'Black',
      color_hex: '#111827',
      price: 1500,
      stock: 2,
      is_active: true,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      product_id: '22222222-2222-4222-8222-222222222221',
      sku: 'TEE-WHT-M',
      size: 'M',
      color: 'White',
      color_hex: '#f9fafb',
      price: 1600,
      stock: 0,
      is_active: true,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: '33333333-3333-4333-8333-333333333334',
      product_id: '22222222-2222-4222-8222-222222222222',
      sku: 'HOODIE-GRY-M',
      size: 'M',
      color: 'Grey',
      color_hex: '#4b5563',
      price: 3500,
      stock: 3,
      is_active: true,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: '33333333-3333-4333-8333-333333333335',
      product_id: '22222222-2222-4222-8222-222222222222',
      sku: 'HOODIE-GRY-L',
      size: 'L',
      color: 'Grey',
      color_hex: '#4b5563',
      price: 3500,
      stock: 10,
      is_active: true,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: '33333333-3333-4333-8333-333333333336',
      product_id: '22222222-2222-4222-8222-222222222223',
      sku: 'KURTA-IND-M',
      size: 'M',
      color: 'Indigo',
      color_hex: '#312e81',
      price: 2800,
      stock: 4,
      is_active: true,
      created_at: NOW,
      updated_at: NOW,
    },
    {
      id: '33333333-3333-4333-8333-333333333337',
      product_id: '22222222-2222-4222-8222-222222222224',
      sku: 'MUFFLER-CHR-OS',
      size: 'One Size',
      color: 'Charcoal',
      color_hex: '#374151',
      price: 1200,
      stock: 5,
      is_active: true,
      created_at: NOW,
      updated_at: NOW,
    },
  ];

  return {
    accounts: [],
    categories,
    products,
    variants,
    images,
    settings: {
      store_name: 'Nepal Clothing Store',
      delivery_fee: 150,
      free_delivery_threshold: null,
      cod_enabled: true,
      online_payments_enabled: false,
      delivery_districts: null,
      delivery_note: '',
      returns_policy: '',
      privacy_policy: '',
      support_phone: '',
      support_email: '',
      updated_at: NOW,
      ...overrides.settings,
    },
    carts: new Map(),
    orders: [],
    payments: [],
    profiles: new Map(),
    addresses: [],
    reviews: [],
    orderCounter: 0,
    now: () => new Date().toISOString(),
    mediaUrl,
  };
}

export interface MemoryStorage extends StorageService {
  files: Map<string, { data: ArrayBuffer; contentType: string }>;
}

export function createMemoryStorage(): MemoryStorage {
  const files = new Map<string, { data: ArrayBuffer; contentType: string }>();
  return {
    files,
    async upload(path, data, contentType) {
      files.set(path, { data, contentType });
    },
    async remove(path) {
      files.delete(path);
    },
  };
}

/** Seed a customer/admin profile (and optional password account) for tests and demo mode. */
export function addMemoryUser(
  state: MemoryState,
  user: {
    id: string;
    email?: string;
    full_name?: string;
    phone?: string;
    role?: 'customer' | 'admin';
    password_hash?: string;
  },
): void {
  state.profiles.set(user.id, {
    id: user.id,
    full_name: user.full_name ?? '',
    phone: user.phone ?? '',
    role: user.role ?? 'customer',
    created_at: NOW,
    updated_at: NOW,
  });
  if (user.email && user.password_hash) {
    state.accounts.push({
      id: user.id,
      email: user.email.toLowerCase(),
      password_hash: user.password_hash,
      full_name: user.full_name ?? '',
      phone: user.phone ?? '',
      role: user.role ?? 'customer',
    });
  }
}

export function addMemoryAddress(state: MemoryState, address: Address): void {
  state.addresses.push(address);
}
