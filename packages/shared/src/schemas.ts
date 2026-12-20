import { z } from 'zod';
import {
  MAX_CART_QUANTITY,
  MAX_ORDER_ITEMS,
  NEPAL_PROVINCES,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PRODUCT_SORTS,
  PRODUCT_STATUSES,
  USER_ROLES,
} from './constants';
import { normalizeNepalPhone } from './phone';

export const uuidSchema = z.string().uuid('Must be a valid UUID');

export const slugSchema = z
  .string()
  .trim()
  .min(2, 'Slug must be at least 2 characters')
  .max(80, 'Slug must be at most 80 characters')
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens');

export const skuSchema = z
  .string()
  .trim()
  .min(2)
  .max(40)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/, 'SKU may contain letters, numbers, hyphens and underscores')
  .transform((value) => value.toUpperCase());

export const moneySchema = z.coerce
  .number()
  .finite()
  .min(0, 'Amount cannot be negative')
  .max(9_999_999_999, 'Amount is too large')
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, {
    message: 'At most 2 decimal places are allowed',
  });

export const nepalPhoneSchema = z
  .string()
  .trim()
  .min(7)
  .max(20)
  .refine((value) => normalizeNepalPhone(value) !== null, {
    message: 'Enter a valid Nepali mobile number (e.g. 9800000000)',
  })
  .transform((value) => normalizeNepalPhone(value) ?? value);

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
});

export const productSortSchema = z.enum(PRODUCT_SORTS);
export const productStatusSchema = z.enum(PRODUCT_STATUSES);
export const orderStatusSchema = z.enum(ORDER_STATUSES);
export const paymentStatusSchema = z.enum(PAYMENT_STATUSES);
export const paymentMethodSchema = z.enum(PAYMENT_METHODS);
export const userRoleSchema = z.enum(USER_ROLES);

export const productsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: slugSchema.optional(),
  sort: productSortSchema.default('newest'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
  featured: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .optional()
    .transform((value) => value === true || value === 'true' || value === '1'),
});

export const adminProductsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: productStatusSchema.optional(),
  category: slugSchema.optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const categoryInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: slugSchema,
  description: z.string().trim().max(1000).default(''),
  parent_id: uuidSchema.nullable().optional().default(null),
  image_url: z.string().trim().url().max(500).nullable().optional().default(null),
  is_active: z.boolean().default(true),
  sort_order: z.number().int().min(0).max(9999).default(0),
});
export const categoryUpdateSchema = categoryInputSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field is required',
  });

export const productInputSchema = z.object({
  name: z.string().trim().min(2).max(140),
  slug: slugSchema,
  description: z.string().trim().max(10_000).default(''),
  category_id: uuidSchema.nullable().optional().default(null),
  status: productStatusSchema.default('draft'),
  is_featured: z.boolean().default(false),
});
export const productUpdateSchema = productInputSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field is required',
  });

export const variantInputSchema = z.object({
  sku: skuSchema,
  size: z.string().trim().min(1).max(30),
  color: z.string().trim().min(1).max(40),
  color_hex: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #1f2937')
    .nullable()
    .optional()
    .default(null),
  price: moneySchema,
  stock: z.coerce.number().int().min(0).max(1_000_000),
  is_active: z.boolean().default(true),
});
export const variantUpdateSchema = variantInputSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field is required',
  });

export const imageMetaSchema = z.object({
  alt_text: z.string().trim().max(200).default(''),
  sort_order: z.coerce.number().int().min(0).max(999).default(0),
});

export const cartItemInputSchema = z.object({
  variant_id: uuidSchema,
  quantity: z.coerce.number().int().min(1).max(MAX_CART_QUANTITY),
});

export const cartItemUpdateSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(MAX_CART_QUANTITY),
});

export const checkoutSchema = z
  .object({
    items: z.array(cartItemInputSchema).min(1, 'Your cart is empty').max(MAX_ORDER_ITEMS),
    recipient_name: z.string().trim().min(2, 'Enter the recipient name').max(120),
    recipient_phone: nepalPhoneSchema,
    province: z.enum(NEPAL_PROVINCES),
    district: z.string().trim().min(2, 'Enter the district').max(80),
    municipality: z.string().trim().min(2, 'Enter the municipality or rural municipality').max(100),
    ward: z
      .string()
      .trim()
      .regex(/^\d{1,2}$/, 'Ward must be a number between 1 and 32')
      .refine(
        (value) => Number(value) >= 1 && Number(value) <= 32,
        'Ward must be between 1 and 32',
      ),
    street_address: z.string().trim().min(3, 'Enter the street or tole').max(200),
    landmark: z.string().trim().max(150).optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable(),
    payment_method: paymentMethodSchema.default('cod'),
    idempotency_key: z.string().trim().min(8).max(80).optional(),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    for (const [index, item] of value.items.entries()) {
      if (seen.has(item.variant_id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', index, 'variant_id'],
          message: 'Duplicate variant in cart',
        });
      }
      seen.add(item.variant_id);
    }
  });

export const orderStatusUpdateSchema = z.object({
  status: orderStatusSchema,
  note: z.string().trim().max(500).optional().nullable(),
});

export const orderTrackQuerySchema = z
  .object({
    order_number: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^NC-\d{8}-\d{6}$/, 'Enter a valid order number (e.g. NC-20260101-000001)'),
    phone: z.string().trim().max(20).optional(),
    token: uuidSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.phone && !value.token) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['phone'],
        message: 'Enter the phone number used for the order',
      });
    }
  })
  .transform((value) => ({
    ...value,
    phone: value.phone ? (normalizeNepalPhone(value.phone) ?? '__invalid__') : undefined,
  }));

export const adminOrdersQuerySchema = z.object({
  status: orderStatusSchema.optional(),
  payment_status: paymentStatusSchema.optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const settingsUpdateSchema = z
  .object({
    store_name: z.string().trim().min(2).max(100),
    delivery_fee: moneySchema,
    free_delivery_threshold: moneySchema.nullable(),
    cod_enabled: z.boolean(),
    online_payments_enabled: z.boolean(),
    delivery_districts: z.array(z.string().trim().min(2).max(80)).max(100).nullable(),
    delivery_note: z.string().trim().max(2000),
    returns_policy: z.string().trim().max(5000),
    privacy_policy: z.string().trim().max(5000),
    support_phone: z.string().trim().max(30),
    support_email: z.string().trim().email().max(200).or(z.literal('')),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, { message: 'At least one field is required' });

export const paymentInitiateSchema = z.object({
  order_id: uuidSchema,
  tracking_token: uuidSchema.optional(),
});

export const paymentCallbackQuerySchema = z.object({
  data: z.string().optional(),
  pid: z.string().optional(),
  txnId: z.string().optional(),
  purchase_order_id: z.string().optional(),
  state: z.string().optional(),
});

export const reviewInputSchema = z.object({
  product_id: uuidSchema,
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().max(120).optional().nullable(),
  body: z.string().trim().min(3, 'Write at least a few words').max(2000),
});

export const adminReviewUpdateSchema = z.object({
  is_published: z.boolean(),
});

export const profileUpdateSchema = z
  .object({
    full_name: z.string().trim().max(120),
    phone: z
      .string()
      .trim()
      .max(20)
      .refine((value) => value === '' || normalizeNepalPhone(value) !== null, {
        message: 'Enter a valid Nepali mobile number',
      })
      .transform((value) => (value === '' ? '' : (normalizeNepalPhone(value) ?? value))),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, { message: 'At least one field is required' });

export const addressInputSchema = z.object({
  label: z.string().trim().min(1).max(40).default('Home'),
  recipient_name: z.string().trim().min(2).max(120),
  phone: nepalPhoneSchema,
  province: z.enum(NEPAL_PROVINCES),
  district: z.string().trim().min(2).max(80),
  municipality: z.string().trim().min(2).max(100),
  ward: z
    .string()
    .trim()
    .regex(/^\d{1,2}$/)
    .refine((value) => Number(value) >= 1 && Number(value) <= 32),
  street_address: z.string().trim().min(3).max(200),
  landmark: z.string().trim().max(150).nullable().optional().default(null),
  is_default: z.boolean().default(false),
});

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(200),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(200, 'Password is too long'),
  full_name: z.string().trim().min(2, 'Enter your full name').max(120),
  phone: z
    .string()
    .trim()
    .max(20)
    .refine((value) => value === '' || normalizeNepalPhone(value) !== null, {
      message: 'Enter a valid Nepali mobile number',
    })
    .transform((value) => (value === '' ? '' : (normalizeNepalPhone(value) ?? value)))
    .optional()
    .default(''),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(200),
  password: z.string().min(1, 'Enter your password').max(200),
});

export const addressUpdateSchema = addressInputSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, { message: 'At least one field is required' });

export const paymentCallbackBodySchema = z
  .object({
    data: z.string().max(20000).optional(),
    pidx: z.string().max(200).optional(),
    pid: z.string().max(200).optional(),
    order_id: uuidSchema.optional(),
    tracking_token: uuidSchema.optional(),
    payment_id: uuidSchema.optional(),
  })
  .passthrough();

// Inferred input types
export type ProductsQuery = z.infer<typeof productsQuerySchema>;
export type AdminProductsQuery = z.infer<typeof adminProductsQuerySchema>;
export type CategoryInput = z.infer<typeof categoryInputSchema>;
export type CategoryUpdate = z.infer<typeof categoryUpdateSchema>;
export type ProductInput = z.infer<typeof productInputSchema>;
export type ProductUpdate = z.infer<typeof productUpdateSchema>;
export type VariantInput = z.infer<typeof variantInputSchema>;
export type VariantUpdate = z.infer<typeof variantUpdateSchema>;
export type CartItemInput = z.infer<typeof cartItemInputSchema>;
export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type OrderStatusUpdate = z.infer<typeof orderStatusUpdateSchema>;
export type OrderTrackQuery = z.infer<typeof orderTrackQuerySchema>;
export type AdminOrdersQuery = z.infer<typeof adminOrdersQuerySchema>;
export type SettingsUpdate = z.infer<typeof settingsUpdateSchema>;
export type PaymentInitiateInput = z.infer<typeof paymentInitiateSchema>;
export type ReviewInput = z.infer<typeof reviewInputSchema>;
export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type AddressInput = z.infer<typeof addressInputSchema>;
export type AddressUpdate = z.infer<typeof addressUpdateSchema>;
export type PaymentCallbackBody = z.infer<typeof paymentCallbackBodySchema>;
