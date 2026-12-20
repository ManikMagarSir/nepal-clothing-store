-- Self-hosted auth helper, database roles, explicit grants and Row Level Security.
-- The API connects as the database owner and enforces authorization server-side; RLS and
-- these grants provide defence in depth for any restricted database role.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create or replace function public.current_user_id()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('app.user_id', true), '')::uuid;
$$;

create or replace function public.is_admin(p_user_id uuid default public.current_user_id())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_user_id and p.role = 'admin'
  );
$$;

revoke all on function public.current_user_id() from public;
grant execute on function public.current_user_id() to anon, authenticated, service_role;
revoke all on function public.is_admin(uuid) from public;
grant execute on function public.is_admin(uuid) to anon, authenticated, service_role;

-- Application users table is never exposed to restricted roles; the API handles auth.
revoke all on table public.users from anon, authenticated;
grant all on table public.users to service_role;

-- Row Level Security policies and explicit table privileges.

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Public read surface.
grant select on public.categories, public.products, public.product_images,
  public.product_variants, public.reviews, public.store_settings to anon, authenticated;

-- Customer-owned data.
grant select, insert on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

grant select, insert, update, delete on public.addresses to authenticated;
grant select, insert, update, delete on public.carts to authenticated;
grant select, insert, update, delete on public.cart_items to authenticated;

grant select on public.orders, public.order_items, public.payments,
  public.order_status_history to authenticated;

grant insert, update, delete on public.reviews to authenticated;

-- Admin catalogue writes are still gated by RLS is_admin() policies below.
grant insert, update, delete on public.products, public.categories,
  public.product_images, public.product_variants to authenticated;
grant update on public.store_settings to authenticated;

grant execute on function public.set_updated_at() to anon, authenticated, service_role;
grant execute on function public.protect_profile_role() to anon, authenticated, service_role;
grant execute on function public.prevent_order_item_mutation() to anon, authenticated, service_role;

alter table public.profiles enable row level security;
alter table public.addresses enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.product_variants enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.order_status_history enable row level security;
alter table public.reviews enable row level security;
alter table public.store_settings enable row level security;

-- profiles
create policy profiles_select_own_or_admin on public.profiles
  for select to authenticated
  using (id = public.current_user_id() or public.is_admin());

create policy profiles_insert_own_customer on public.profiles
  for insert to authenticated
  with check (id = public.current_user_id() and role = 'customer');

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = public.current_user_id())
  with check (id = public.current_user_id());

-- addresses
create policy addresses_select_own on public.addresses
  for select to authenticated using (user_id = public.current_user_id());
create policy addresses_insert_own on public.addresses
  for insert to authenticated with check (user_id = public.current_user_id());
create policy addresses_update_own on public.addresses
  for update to authenticated using (user_id = public.current_user_id()) with check (user_id = public.current_user_id());
create policy addresses_delete_own on public.addresses
  for delete to authenticated using (user_id = public.current_user_id());

-- categories
create policy categories_select_public on public.categories
  for select to anon, authenticated
  using (is_active = true or public.is_admin());
create policy categories_admin_write on public.categories
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- products
create policy products_select_public on public.products
  for select to anon, authenticated
  using (status = 'active' or public.is_admin());
create policy products_admin_write on public.products
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- product_images
create policy product_images_select_public on public.product_images
  for select to anon, authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.products p
      where p.id = product_id and p.status = 'active'
    )
  );
create policy product_images_admin_write on public.product_images
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- product_variants
create policy product_variants_select_public on public.product_variants
  for select to anon, authenticated
  using (
    public.is_admin()
    or (
      is_active = true
      and exists (
        select 1 from public.products p
        where p.id = product_id and p.status = 'active'
      )
    )
  );
create policy product_variants_admin_write on public.product_variants
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- carts
create policy carts_owner_all on public.carts
  for all to authenticated
  using (user_id = public.current_user_id())
  with check (user_id = public.current_user_id());

create policy cart_items_owner_all on public.cart_items
  for all to authenticated
  using (
    exists (select 1 from public.carts c where c.id = cart_id and c.user_id = public.current_user_id())
  )
  with check (
    exists (select 1 from public.carts c where c.id = cart_id and c.user_id = public.current_user_id())
  );

-- orders and related records: read-only for owner or admin. Writes only through trusted functions.
create policy orders_select_owner_or_admin on public.orders
  for select to authenticated
  using (user_id = public.current_user_id() or public.is_admin());

create policy order_items_select_owner_or_admin on public.order_items
  for select to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_id and (o.user_id = public.current_user_id() or public.is_admin())
    )
  );

create policy payments_select_owner_or_admin on public.payments
  for select to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_id and (o.user_id = public.current_user_id() or public.is_admin())
    )
  );

create policy order_status_history_select_owner_or_admin on public.order_status_history
  for select to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_id and (o.user_id = public.current_user_id() or public.is_admin())
    )
  );

-- reviews
create policy reviews_select_public on public.reviews
  for select to anon, authenticated
  using (is_published = true or user_id = public.current_user_id() or public.is_admin());

create policy reviews_insert_verified_buyer on public.reviews
  for insert to authenticated
  with check (
    user_id = public.current_user_id()
    and exists (
      select 1
      from public.orders o
      join public.order_items oi on oi.order_id = o.id
      where o.user_id = public.current_user_id()
        and o.status = 'delivered'
        and oi.product_id = product_id
    )
  );

create policy reviews_update_own on public.reviews
  for update to authenticated
  using (user_id = public.current_user_id())
  with check (
    user_id = public.current_user_id()
    and exists (
      select 1
      from public.orders o
      join public.order_items oi on oi.order_id = o.id
      where o.user_id = public.current_user_id()
        and o.status = 'delivered'
        and oi.product_id = product_id
    )
  );

create policy reviews_delete_own_or_admin on public.reviews
  for delete to authenticated
  using (user_id = public.current_user_id() or public.is_admin());

create policy reviews_admin_all on public.reviews
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- store settings
create policy store_settings_select_public on public.store_settings
  for select to anon, authenticated
  using (true);

create policy store_settings_admin_update on public.store_settings
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());
