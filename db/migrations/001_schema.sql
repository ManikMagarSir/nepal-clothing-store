-- Helper functions, sequences and trusted role protection.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create sequence if not exists public.order_number_seq start with 1 increment by 1;

-- Users can never change their own role or profile id, even if a grant is misconfigured.
create or replace function public.protect_profile_role()
returns trigger
language plpgsql
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'FORBIDDEN: profile id cannot be changed';
  end if;
  if new.role is distinct from old.role
     and current_user not in ('postgres', 'service_role') then
    raise exception 'FORBIDDEN: role changes require a trusted admin';
  end if;
  return new;
end;
$$;

-- Application accounts (self-hosted auth with scrypt password hashes + JWT sessions).

create table public.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  password_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger users_set_updated_at before update on public.users for each row execute function public.set_updated_at();

-- Every new account starts with a customer profile; roles are never taken from signup input.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone, role)
  values (new.id, '', '', 'customer')
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_user_created
after insert on public.users
for each row execute function public.handle_new_user();

-- Core schema: profiles, catalogue, carts, orders, payments, reviews, settings.

create table public.profiles (
  id uuid primary key references public.users(id) on delete cascade,
  full_name text not null default '',
  phone text not null default '',
  role text not null default 'customer' check (role in ('customer', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  label text not null default 'Home',
  recipient_name text not null,
  phone text not null,
  province text not null check (province in ('Koshi', 'Madhesh', 'Bagmati', 'Gandaki', 'Lumbini', 'Karnali', 'Sudurpashchim')),
  district text not null,
  municipality text not null,
  ward text not null check (ward ~ '^([1-9]|[12][0-9]|3[0-2])$'),
  street_address text not null,
  landmark text,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text not null default '',
  parent_id uuid references public.categories(id) on delete set null,
  image_url text,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint categories_no_self_parent check (parent_id is null or parent_id <> id)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  slug text not null unique,
  description text not null default '',
  status text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  is_featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  storage_path text not null,
  alt_text text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  sku text not null unique,
  size text not null check (length(trim(size)) > 0),
  color text not null check (length(trim(color)) > 0),
  color_hex text check (color_hex is null or color_hex ~ '^#[0-9a-fA-F]{6}$'),
  price numeric(12, 2) not null check (price >= 0),
  stock integer not null default 0 check (stock >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_variants_product_size_color_key unique (product_id, size, color)
);

create table public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  quantity integer not null check (quantity > 0 and quantity <= 99),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cart_items_cart_variant_key unique (cart_id, variant_id)
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  user_id uuid references public.users(id) on delete set null,
  recipient_name text not null,
  recipient_phone text not null,
  delivery_province text not null,
  delivery_district text not null,
  delivery_municipality text not null,
  delivery_ward text not null,
  delivery_street text not null,
  delivery_landmark text,
  delivery_notes text,
  subtotal numeric(12, 2) not null check (subtotal >= 0),
  delivery_fee numeric(12, 2) not null check (delivery_fee >= 0),
  total numeric(12, 2) not null check (total >= 0),
  currency text not null default 'NPR' check (currency = 'NPR'),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled')),
  payment_method text not null default 'cod' check (payment_method in ('cod', 'esewa', 'khalti')),
  payment_status text not null default 'pending' check (payment_status in ('pending', 'paid', 'failed', 'refunded')),
  idempotency_key text unique,
  tracking_token uuid not null default gen_random_uuid(),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_total_matches check (total = subtotal + delivery_fee),
  constraint orders_cancelled_at_matches check ((status = 'cancelled') = (cancelled_at is not null)),
  constraint orders_paid_not_cod_pending check (payment_method <> 'cod' or payment_status in ('pending', 'paid'))
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  -- product_id and variant_id intentionally have no foreign keys: past order snapshots
  -- must remain immutable even when the catalogue product or variant is later deleted.
  product_id uuid,
  variant_id uuid,
  product_name text not null,
  product_slug text not null,
  sku text not null,
  size text not null,
  color text not null,
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  quantity integer not null check (quantity > 0),
  line_total numeric(12, 2) not null check (line_total >= 0),
  image_url text,
  created_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  provider text not null check (provider in ('esewa', 'khalti')),
  amount numeric(12, 2) not null check (amount > 0),
  currency text not null default 'NPR' check (currency = 'NPR'),
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'refunded')),
  provider_ref text,
  idempotency_key text not null unique,
  provider_payload jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  verified_at timestamptz
);

create unique index payments_provider_ref_unique
  on public.payments (provider, provider_ref)
  where provider_ref is not null;

create table public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status text check (from_status is null or from_status in ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled')),
  to_status text not null check (to_status in ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled')),
  note text,
  changed_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  title text,
  body text not null check (length(trim(body)) >= 3),
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reviews_product_user_key unique (product_id, user_id)
);

create table public.store_settings (
  id integer primary key default 1 check (id = 1),
  store_name text not null default 'Nepal Clothing Store',
  delivery_fee numeric(12, 2) not null default 150 check (delivery_fee >= 0),
  free_delivery_threshold numeric(12, 2) check (free_delivery_threshold is null or free_delivery_threshold >= 0),
  cod_enabled boolean not null default true,
  online_payments_enabled boolean not null default false,
  delivery_districts text[],
  delivery_note text not null default '',
  returns_policy text not null default '',
  privacy_policy text not null default '',
  support_phone text not null default '',
  support_email text not null default '',
  updated_at timestamptz not null default now()
);

insert into public.store_settings (id) values (1) on conflict (id) do nothing;

-- Indexes for foreign keys and common filters.
create index addresses_user_id_idx on public.addresses (user_id);
create index categories_parent_id_idx on public.categories (parent_id);
create index categories_active_sort_idx on public.categories (is_active, sort_order);
create index products_category_status_idx on public.products (category_id, status);
create index products_status_created_idx on public.products (status, created_at desc);
create index product_images_product_sort_idx on public.product_images (product_id, sort_order);
create index product_variants_product_id_idx on public.product_variants (product_id);
create index cart_items_cart_id_idx on public.cart_items (cart_id);
create index cart_items_variant_id_idx on public.cart_items (variant_id);
create index orders_user_id_idx on public.orders (user_id);
create index orders_status_idx on public.orders (status);
create index orders_created_at_idx on public.orders (created_at desc);
create index orders_payment_status_idx on public.orders (payment_status);
create index orders_tracking_token_idx on public.orders (tracking_token);
create index order_items_order_id_idx on public.order_items (order_id);
create index order_items_product_id_idx on public.order_items (product_id);
create index order_items_variant_id_idx on public.order_items (variant_id);
create index payments_order_id_idx on public.payments (order_id);
create index payments_status_idx on public.payments (status);
create index order_status_history_order_idx on public.order_status_history (order_id, created_at);
create index reviews_product_published_idx on public.reviews (product_id, is_published);
create index reviews_user_id_idx on public.reviews (user_id);

-- updated_at triggers
create trigger profiles_set_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger addresses_set_updated_at before update on public.addresses for each row execute function public.set_updated_at();
create trigger categories_set_updated_at before update on public.categories for each row execute function public.set_updated_at();
create trigger products_set_updated_at before update on public.products for each row execute function public.set_updated_at();
create trigger product_variants_set_updated_at before update on public.product_variants for each row execute function public.set_updated_at();
create trigger carts_set_updated_at before update on public.carts for each row execute function public.set_updated_at();
create trigger cart_items_set_updated_at before update on public.cart_items for each row execute function public.set_updated_at();
create trigger orders_set_updated_at before update on public.orders for each row execute function public.set_updated_at();
create trigger payments_set_updated_at before update on public.payments for each row execute function public.set_updated_at();
create trigger reviews_set_updated_at before update on public.reviews for each row execute function public.set_updated_at();
create trigger store_settings_set_updated_at before update on public.store_settings for each row execute function public.set_updated_at();

create trigger profiles_protect_role before update on public.profiles for each row execute function public.protect_profile_role();

-- Order items are immutable snapshots.
create or replace function public.prevent_order_item_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'FORBIDDEN: order items are immutable snapshots';
end;
$$;

create trigger order_items_immutable
before update or delete on public.order_items
for each row execute function public.prevent_order_item_mutation();
