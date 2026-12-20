-- Trusted order JSON builders, transactional COD checkout, guest tracking and order detail.

create or replace function public.order_to_json(
  p_order_id uuid,
  p_include_tracking boolean default false,
  p_include_payments boolean default true
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', o.id,
    'order_number', o.order_number,
    'user_id', o.user_id,
    'recipient_name', o.recipient_name,
    'recipient_phone', o.recipient_phone,
    'delivery_province', o.delivery_province,
    'delivery_district', o.delivery_district,
    'delivery_municipality', o.delivery_municipality,
    'delivery_ward', o.delivery_ward,
    'delivery_street', o.delivery_street,
    'delivery_landmark', o.delivery_landmark,
    'delivery_notes', o.delivery_notes,
    'subtotal', o.subtotal,
    'delivery_fee', o.delivery_fee,
    'total', o.total,
    'currency', o.currency,
    'status', o.status,
    'payment_method', o.payment_method,
    'payment_status', o.payment_status,
    'created_at', o.created_at,
    'updated_at', o.updated_at,
    'cancelled_at', o.cancelled_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', oi.id,
        'order_id', oi.order_id,
        'product_id', oi.product_id,
        'variant_id', oi.variant_id,
        'product_name', oi.product_name,
        'product_slug', oi.product_slug,
        'sku', oi.sku,
        'size', oi.size,
        'color', oi.color,
        'unit_price', oi.unit_price,
        'quantity', oi.quantity,
        'line_total', oi.line_total,
        'image_url', oi.image_url
      ) order by oi.created_at, oi.id)
      from public.order_items oi where oi.order_id = o.id
    ), '[]'::jsonb),
    'status_history', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', h.id,
        'order_id', h.order_id,
        'from_status', h.from_status,
        'to_status', h.to_status,
        'note', h.note,
        'changed_by', h.changed_by,
        'created_at', h.created_at
      ) order by h.created_at, h.id)
      from public.order_status_history h where h.order_id = o.id
    ), '[]'::jsonb)
  )
  || case when p_include_payments then jsonb_build_object(
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'order_id', p.order_id,
        'provider', p.provider,
        'amount', p.amount,
        'currency', p.currency,
        'status', p.status,
        'provider_ref', p.provider_ref,
        'created_at', p.created_at,
        'updated_at', p.updated_at,
        'verified_at', p.verified_at
      ) order by p.created_at, p.id)
      from public.payments p where p.order_id = o.id
    ), '[]'::jsonb)
  ) else '{}'::jsonb end
  || case when p_include_tracking then jsonb_build_object('tracking_token', o.tracking_token) else '{}'::jsonb end
  from public.orders o
  where o.id = p_order_id;
$$;

create or replace function public.get_order_detail(
  p_order_id uuid,
  p_include_tracking boolean default false
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.order_to_json(o.id, p_include_tracking, true)
  from public.orders o
  where o.id = p_order_id;
$$;

-- Transactional checkout: validates stock, calculates totals from DB prices and creates snapshots.
create or replace function public.checkout_create_order(
  p_items jsonb,
  p_recipient_name text,
  p_recipient_phone text,
  p_province text,
  p_district text,
  p_municipality text,
  p_ward text,
  p_street text,
  p_landmark text default null,
  p_notes text default null,
  p_payment_method text default 'cod',
  p_user_id uuid default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_existing_order_id uuid;
  v_order_id uuid;
  v_settings public.store_settings%rowtype;
  v_item record;
  v_variant record;
  v_quantity integer;
  v_subtotal numeric(12, 2) := 0;
  v_delivery_fee numeric(12, 2);
  v_total numeric(12, 2);
  v_item_count integer := 0;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'VALIDATION_ERROR: checkout items are required';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'VALIDATION_ERROR: too many items';
  end if;
  if p_recipient_name is null or length(trim(p_recipient_name)) < 2 then
    raise exception 'VALIDATION_ERROR: recipient name is required';
  end if;
  if p_recipient_phone is null or p_recipient_phone !~ '^9[6-8][0-9]{8}$' then
    raise exception 'VALIDATION_ERROR: recipient phone is invalid';
  end if;
  if p_province not in ('Koshi', 'Madhesh', 'Bagmati', 'Gandaki', 'Lumbini', 'Karnali', 'Sudurpashchim') then
    raise exception 'VALIDATION_ERROR: province is invalid';
  end if;
  if p_district is null or length(trim(p_district)) < 2 then
    raise exception 'VALIDATION_ERROR: district is required';
  end if;
  if p_municipality is null or length(trim(p_municipality)) < 2 then
    raise exception 'VALIDATION_ERROR: municipality is required';
  end if;
  if p_ward is null or p_ward !~ '^([1-9]|[12][0-9]|3[0-2])$' then
    raise exception 'VALIDATION_ERROR: ward is invalid';
  end if;
  if p_street is null or length(trim(p_street)) < 3 then
    raise exception 'VALIDATION_ERROR: street address is required';
  end if;
  if p_payment_method not in ('cod', 'esewa', 'khalti') then
    raise exception 'VALIDATION_ERROR: payment method is invalid';
  end if;

  -- Validate item shape before touching stock.
  if exists (
    select 1
    from jsonb_array_elements(p_items) as e
    where coalesce(e ->> 'variant_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(e ->> 'quantity', '') !~ '^[0-9]{1,2}$'
       or (e ->> 'quantity')::int < 1
       or (e ->> 'quantity')::int > 99
  ) then
    raise exception 'VALIDATION_ERROR: checkout items are invalid';
  end if;

  -- Idempotency: serialize requests sharing a key and replay the existing order.
  if p_idempotency_key is not null then
    perform pg_advisory_xact_lock(hashtextextended('checkout:' || p_idempotency_key, 0));
    select o.id into v_existing_order_id from public.orders o where o.idempotency_key = p_idempotency_key;
    if v_existing_order_id is not null then
      return jsonb_build_object(
        'order', public.order_to_json(v_existing_order_id, true, true),
        'idempotent', true
      );
    end if;
  end if;

  select * into v_settings from public.store_settings where id = 1;
  if not found then
    raise exception 'INTERNAL_ERROR: store settings are missing';
  end if;

  if p_payment_method = 'cod' and not v_settings.cod_enabled then
    raise exception 'PAYMENT_DISABLED: cash on delivery is not available';
  end if;
  if p_payment_method in ('esewa', 'khalti') and not v_settings.online_payments_enabled then
    raise exception 'PAYMENT_DISABLED: online payments are not available';
  end if;
  if v_settings.delivery_districts is not null and not exists (
    select 1 from unnest(v_settings.delivery_districts) d
    where lower(trim(d)) = lower(trim(p_district))
  ) then
    raise exception 'DELIVERY_UNAVAILABLE: delivery is not available to this district';
  end if;

  -- Lock all requested variants in a deterministic order to prevent deadlocks and overselling.
  perform v.id
  from public.product_variants v
  where v.id in (
    select distinct (e ->> 'variant_id')::uuid from jsonb_array_elements(p_items) e
  )
  order by v.id
  for update;

  begin
    for v_item in
      select (e ->> 'variant_id')::uuid as variant_id, sum((e ->> 'quantity')::int) as quantity
      from jsonb_array_elements(p_items) e
      group by 1
      order by 1
    loop
      v_quantity := v_item.quantity;
      if v_quantity < 1 or v_quantity > 99 then
        raise exception 'VALIDATION_ERROR: quantity must be between 1 and 99';
      end if;

      select
        v.id, v.product_id, v.sku, v.size, v.color, v.price, v.stock, v.is_active,
        p.name as product_name, p.slug as product_slug, p.status as product_status,
        (
          select pi.storage_path from public.product_images pi
          where pi.product_id = p.id
          order by pi.sort_order, pi.created_at
          limit 1
        ) as image_path
      into v_variant
      from public.product_variants v
      join public.products p on p.id = v.product_id
      where v.id = v_item.variant_id;

      if not found then
        raise exception 'VALIDATION_ERROR: one or more cart items no longer exist';
      end if;
      if not v_variant.is_active or v_variant.product_status <> 'active' then
        raise exception 'OUT_OF_STOCK: % is no longer available', v_variant.sku;
      end if;
      if v_quantity > v_variant.stock then
        raise exception 'OUT_OF_STOCK: only % left for %', v_variant.stock, v_variant.sku;
      end if;

      v_subtotal := v_subtotal + (v_variant.price * v_quantity);
      v_item_count := v_item_count + 1;
    end loop;

    if v_item_count = 0 then
      raise exception 'VALIDATION_ERROR: checkout items are required';
    end if;

    if v_settings.free_delivery_threshold is not null and v_subtotal >= v_settings.free_delivery_threshold then
      v_delivery_fee := 0;
    else
      v_delivery_fee := v_settings.delivery_fee;
    end if;
    v_total := v_subtotal + v_delivery_fee;

    insert into public.orders (
      order_number, user_id, recipient_name, recipient_phone,
      delivery_province, delivery_district, delivery_municipality, delivery_ward,
      delivery_street, delivery_landmark, delivery_notes,
      subtotal, delivery_fee, total, status, payment_method, payment_status,
      idempotency_key
    ) values (
      'NC-' || to_char(now() at time zone 'Asia/Kathmandu', 'YYYYMMDD') || '-' ||
        lpad(nextval('public.order_number_seq')::text, 6, '0'),
      p_user_id, trim(p_recipient_name), p_recipient_phone,
      p_province, trim(p_district), trim(p_municipality), p_ward,
      trim(p_street), nullif(trim(coalesce(p_landmark, '')), ''), nullif(trim(coalesce(p_notes, '')), ''),
      v_subtotal, v_delivery_fee, v_total, 'pending', p_payment_method, 'pending',
      p_idempotency_key
    )
    returning id into v_order_id;

    for v_item in
      select (e ->> 'variant_id')::uuid as variant_id, sum((e ->> 'quantity')::int) as quantity
      from jsonb_array_elements(p_items) e
      group by 1
      order by 1
    loop
      select
        v.id, v.product_id, v.sku, v.size, v.color, v.price, v.stock,
        p.name as product_name, p.slug as product_slug,
        (
          select pi.storage_path from public.product_images pi
          where pi.product_id = p.id
          order by pi.sort_order, pi.created_at
          limit 1
        ) as image_path
      into v_variant
      from public.product_variants v
      join public.products p on p.id = v.product_id
      where v.id = v_item.variant_id;

      insert into public.order_items (
        order_id, product_id, variant_id, product_name, product_slug,
        sku, size, color, unit_price, quantity, line_total, image_url
      ) values (
        v_order_id, v_variant.product_id, v_variant.id, v_variant.product_name, v_variant.product_slug,
        v_variant.sku, v_variant.size, v_variant.color, v_variant.price, v_item.quantity,
        v_variant.price * v_item.quantity, v_variant.image_path
      );

      update public.product_variants
      set stock = stock - v_item.quantity
      where id = v_variant.id and stock >= v_item.quantity;

      if not found then
        raise exception 'OUT_OF_STOCK: insufficient stock for %', v_variant.sku;
      end if;
    end loop;

    insert into public.order_status_history (order_id, from_status, to_status, note)
    values (v_order_id, null, 'pending', 'Order placed');

    -- Ordered variants leave the customer's saved cart in the same transaction.
    if p_user_id is not null then
      delete from public.cart_items ci
      using public.carts c
      where ci.cart_id = c.id
        and c.user_id = p_user_id
        and ci.variant_id in (
          select distinct (e ->> 'variant_id')::uuid from jsonb_array_elements(p_items) e
        );
    end if;

  exception when unique_violation then
    if p_idempotency_key is not null then
      select o.id into v_existing_order_id from public.orders o where o.idempotency_key = p_idempotency_key;
      if v_existing_order_id is not null then
        return jsonb_build_object(
          'order', public.order_to_json(v_existing_order_id, true, true),
          'idempotent', true
        );
      end if;
    end if;
    raise;
  end;

  return jsonb_build_object(
    'order', public.order_to_json(v_order_id, true, true),
    'idempotent', false
  );
end;
$$;

-- Guest tracking: order number plus either the phone used at checkout or the secret token.
create or replace function public.track_order(
  p_order_number text,
  p_phone text default null,
  p_token uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_order_id uuid;
begin
  if p_order_number is null then
    return null;
  end if;
  select o.id into v_order_id
  from public.orders o
  where o.order_number = upper(trim(p_order_number))
    and (
      (p_token is not null and o.tracking_token = p_token)
      or (p_phone is not null and o.recipient_phone = p_phone)
    )
  limit 1;

  if v_order_id is null then
    return null;
  end if;
  return public.order_to_json(v_order_id, false, true);
end;
$$;

revoke all on function public.order_to_json(uuid, boolean, boolean) from public, anon, authenticated;
revoke all on function public.get_order_detail(uuid, boolean) from public, anon, authenticated;
revoke all on function public.checkout_create_order(jsonb, text, text, text, text, text, text, text, text, text, text, uuid, text) from public, anon, authenticated;
revoke all on function public.track_order(text, text, uuid) from public, anon, authenticated;

grant execute on function public.order_to_json(uuid, boolean, boolean) to service_role;
grant execute on function public.get_order_detail(uuid, boolean) to service_role;
grant execute on function public.checkout_create_order(jsonb, text, text, text, text, text, text, text, text, text, text, uuid, text) to service_role;
grant execute on function public.track_order(text, text, uuid) to service_role;


-- Admin order management, order summaries, customer order list and dashboard metrics.

create or replace function public.order_summary_json(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', o.id,
    'order_number', o.order_number,
    'user_id', o.user_id,
    'recipient_name', o.recipient_name,
    'recipient_phone', o.recipient_phone,
    'delivery_province', o.delivery_province,
    'delivery_district', o.delivery_district,
    'delivery_municipality', o.delivery_municipality,
    'delivery_ward', o.delivery_ward,
    'delivery_street', o.delivery_street,
    'delivery_landmark', o.delivery_landmark,
    'delivery_notes', o.delivery_notes,
    'subtotal', o.subtotal,
    'delivery_fee', o.delivery_fee,
    'total', o.total,
    'currency', o.currency,
    'status', o.status,
    'payment_method', o.payment_method,
    'payment_status', o.payment_status,
    'created_at', o.created_at,
    'updated_at', o.updated_at,
    'cancelled_at', o.cancelled_at,
    'item_count', coalesce((select sum(oi.quantity)::int from public.order_items oi where oi.order_id = o.id), 0),
    'first_item_name', (select oi.product_name from public.order_items oi where oi.order_id = o.id order by oi.created_at, oi.id limit 1),
    'first_item_image', (select oi.image_url from public.order_items oi where oi.order_id = o.id order by oi.created_at, oi.id limit 1)
  )
  from public.orders o
  where o.id = p_order_id;
$$;

create or replace function public.list_user_orders(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(public.order_summary_json(o.id) order by o.created_at desc, o.id),
    '[]'::jsonb
  )
  from public.orders o
  where o.user_id = p_user_id;
$$;

create or replace function public.admin_list_orders(
  p_status text default null,
  p_payment_status text default null,
  p_search text default null,
  p_page integer default 1,
  p_page_size integer default 20
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_page integer := greatest(1, coalesce(p_page, 1));
  v_size integer := least(100, greatest(1, coalesce(p_page_size, 20)));
  v_search text := nullif(trim(coalesce(p_search, '')), '');
  v_total integer;
  v_items jsonb;
begin
  select count(*)::int into v_total
  from public.orders o
  where (p_status is null or o.status = p_status)
    and (p_payment_status is null or o.payment_status = p_payment_status)
    and (
      v_search is null
      or o.order_number ilike '%' || v_search || '%'
      or o.recipient_phone ilike '%' || v_search || '%'
      or o.recipient_name ilike '%' || v_search || '%'
    );

  select coalesce(jsonb_agg(public.order_summary_json(s.id) order by s.created_at desc, s.id), '[]'::jsonb)
  into v_items
  from (
    select o.id, o.created_at
    from public.orders o
    where (p_status is null or o.status = p_status)
      and (p_payment_status is null or o.payment_status = p_payment_status)
      and (
        v_search is null
        or o.order_number ilike '%' || v_search || '%'
        or o.recipient_phone ilike '%' || v_search || '%'
        or o.recipient_name ilike '%' || v_search || '%'
      )
    order by o.created_at desc, o.id
    limit v_size
    offset (v_page - 1) * v_size
  ) s;

  return jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'page', v_page,
    'pageSize', v_size,
    'totalPages', greatest(1, ceil(v_total::numeric / v_size)::int)
  );
end;
$$;

-- Move an order through the allowed lifecycle. Cancelling restores stock exactly once.
create or replace function public.admin_update_order_status(
  p_order_id uuid,
  p_new_status text,
  p_note text default null,
  p_changed_by uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_allowed text[];
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'NOT_FOUND: order does not exist';
  end if;

  v_allowed := case v_order.status
    when 'pending' then array['confirmed', 'cancelled']
    when 'confirmed' then array['processing', 'cancelled']
    when 'processing' then array['shipped', 'cancelled']
    when 'shipped' then array['delivered']
    else array[]::text[]
  end;

  if not (p_new_status = any(v_allowed)) then
    raise exception 'INVALID_TRANSITION: cannot change order from % to %', v_order.status, p_new_status;
  end if;

  if p_new_status = 'cancelled' then
    update public.product_variants v
    set stock = v.stock + oi.quantity
    from public.order_items oi
    where oi.order_id = v_order.id
      and oi.variant_id = v.id;
  end if;

  update public.orders
  set status = p_new_status,
      cancelled_at = case when p_new_status = 'cancelled' then now() else cancelled_at end
  where id = v_order.id;

  insert into public.order_status_history (order_id, from_status, to_status, note, changed_by)
  values (v_order.id, v_order.status, p_new_status, nullif(trim(coalesce(p_note, '')), ''), p_changed_by);

  return public.order_to_json(v_order.id, false, true);
end;
$$;

-- COD is not paid until the admin confirms collection after delivery.
create or replace function public.admin_confirm_cod_payment(
  p_order_id uuid,
  p_changed_by uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'NOT_FOUND: order does not exist';
  end if;
  if v_order.payment_method <> 'cod' then
    raise exception 'VALIDATION_ERROR: only cash on delivery orders are confirmed here';
  end if;
  if v_order.status = 'cancelled' then
    raise exception 'CANCELLED_ORDER: cannot collect payment for a cancelled order';
  end if;
  if v_order.status <> 'delivered' then
    raise exception 'INVALID_TRANSITION: mark the order delivered before confirming cash collection';
  end if;
  if v_order.payment_status = 'paid' then
    return public.order_to_json(v_order.id, false, true);
  end if;

  update public.orders set payment_status = 'paid' where id = v_order.id;
  return public.order_to_json(v_order.id, false, true);
end;
$$;

create or replace function public.get_admin_dashboard()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'total_orders', (select count(*)::int from public.orders),
    'pending_orders', (select count(*)::int from public.orders where status = 'pending'),
    'orders_today', (
      select count(*)::int from public.orders
      where (created_at at time zone 'Asia/Kathmandu')::date = (now() at time zone 'Asia/Kathmandu')::date
    ),
    'revenue_paid', (
      select coalesce(sum(total), 0) from public.orders where payment_status = 'paid'
    ),
    'active_products', (select count(*)::int from public.products where status = 'active'),
    'low_stock_variants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'variant_id', s.id,
        'product_name', s.product_name,
        'sku', s.sku,
        'size', s.size,
        'color', s.color,
        'stock', s.stock
      ) order by s.stock, s.sku)
      from (
        select v.id, p.name as product_name, v.sku, v.size, v.color, v.stock
        from public.product_variants v
        join public.products p on p.id = v.product_id
        where v.is_active = true and v.stock <= 5
        order by v.stock, v.sku
        limit 10
      ) s
    ), '[]'::jsonb),
    'recent_orders', coalesce((
      select jsonb_agg(public.order_summary_json(r.id) order by r.created_at desc, r.id)
      from (
        select o.id, o.created_at from public.orders o
        order by o.created_at desc, o.id
        limit 5
      ) r
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.order_summary_json(uuid) from public, anon, authenticated;
revoke all on function public.list_user_orders(uuid) from public, anon, authenticated;
revoke all on function public.admin_list_orders(text, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.admin_update_order_status(uuid, text, text, uuid) from public, anon, authenticated;
revoke all on function public.admin_confirm_cod_payment(uuid, uuid) from public, anon, authenticated;
revoke all on function public.get_admin_dashboard() from public, anon, authenticated;

grant execute on function public.order_summary_json(uuid) to service_role;
grant execute on function public.list_user_orders(uuid) to service_role;
grant execute on function public.admin_list_orders(text, text, text, integer, integer) to service_role;
grant execute on function public.admin_update_order_status(uuid, text, text, uuid) to service_role;
grant execute on function public.admin_confirm_cod_payment(uuid, uuid) to service_role;
grant execute on function public.get_admin_dashboard() to service_role;


-- Online payment attempts and idempotent server-verified payment recording.

create or replace function public.payment_to_json(p public.payments)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'id', p.id,
    'order_id', p.order_id,
    'provider', p.provider,
    'amount', p.amount,
    'currency', p.currency,
    'status', p.status,
    'provider_ref', p.provider_ref,
    'created_at', p.created_at,
    'updated_at', p.updated_at,
    'verified_at', p.verified_at
  );
$$;

create or replace function public.create_payment_attempt(
  p_order_id uuid,
  p_provider text,
  p_amount numeric,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_settings public.store_settings%rowtype;
begin
  if p_provider not in ('esewa', 'khalti') then
    raise exception 'VALIDATION_ERROR: unsupported payment provider';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'NOT_FOUND: order does not exist';
  end if;
  if v_order.status = 'cancelled' then
    raise exception 'CANCELLED_ORDER: cannot pay a cancelled order';
  end if;
  if v_order.payment_status = 'paid' then
    raise exception 'CONFLICT: order is already paid';
  end if;
  if v_order.payment_method <> p_provider then
    raise exception 'INVALID_PAYMENT: provider does not match the order payment method';
  end if;
  if p_amount is null or p_amount <> v_order.total then
    raise exception 'PAYMENT_MISMATCH: amount does not match order total';
  end if;

  select * into v_settings from public.store_settings where id = 1;
  if not found or not v_settings.online_payments_enabled then
    raise exception 'PAYMENT_DISABLED: online payments are not available';
  end if;

  select * into v_payment from public.payments where idempotency_key = p_idempotency_key for update;
  if found then
    if v_payment.order_id <> p_order_id or v_payment.provider <> p_provider then
      raise exception 'CONFLICT: idempotency key belongs to a different payment';
    end if;
    return public.payment_to_json(v_payment);
  end if;

  insert into public.payments (order_id, provider, amount, idempotency_key, status)
  values (p_order_id, p_provider, v_order.total, p_idempotency_key, 'pending')
  returning * into v_payment;

  return public.payment_to_json(v_payment);
end;
$$;

create or replace function public.attach_payment_reference(
  p_payment_id uuid,
  p_provider_ref text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_payment public.payments%rowtype;
begin
  if p_provider_ref is null or length(trim(p_provider_ref)) = 0 then
    raise exception 'VALIDATION_ERROR: provider reference is required';
  end if;

  select * into v_payment from public.payments where id = p_payment_id for update;
  if not found then
    raise exception 'NOT_FOUND: payment attempt does not exist';
  end if;
  if v_payment.provider_ref is not null and v_payment.provider_ref <> p_provider_ref then
    raise exception 'CONFLICT: payment reference is already attached';
  end if;
  if v_payment.status = 'paid' then
    return public.payment_to_json(v_payment);
  end if;

  begin
    update public.payments
    set provider_ref = p_provider_ref, verified_at = null
    where id = p_payment_id
    returning * into v_payment;
  exception when unique_violation then
    raise exception 'DUPLICATE: provider reference is already used by another payment';
  end;

  return public.payment_to_json(v_payment);
end;
$$;

-- Called only after the API verifies a transaction directly with the provider.
-- Replays are safe: a paid attempt stays paid and returns already_processed = true.
create or replace function public.record_payment_verification(
  p_provider text,
  p_provider_ref text,
  p_order_id uuid,
  p_amount numeric,
  p_status text,
  p_payload jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_already boolean := false;
begin
  if p_provider not in ('esewa', 'khalti') then
    raise exception 'INVALID_PAYMENT: unsupported payment provider';
  end if;
  if p_status not in ('paid', 'failed') then
    raise exception 'INVALID_PAYMENT: invalid verification status';
  end if;
  if p_provider_ref is null or length(trim(p_provider_ref)) = 0 then
    raise exception 'INVALID_PAYMENT: provider reference is required';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'NOT_FOUND: order does not exist';
  end if;
  if v_order.payment_method <> p_provider then
    raise exception 'INVALID_PAYMENT: provider does not match the order';
  end if;

  select * into v_payment
  from public.payments
  where provider = p_provider and provider_ref = p_provider_ref
  for update;
  if not found then
    raise exception 'INVALID_PAYMENT: payment attempt was not initiated';
  end if;
  if v_payment.order_id <> p_order_id then
    raise exception 'PAYMENT_MISMATCH: payment belongs to a different order';
  end if;
  if p_amount is null or p_amount <> v_payment.amount or p_amount <> v_order.total then
    raise exception 'PAYMENT_MISMATCH: verified amount does not match the order total';
  end if;

  if v_payment.status = 'paid' then
    return jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'payment_status', v_order.payment_status,
      'order_status', v_order.status,
      'already_processed', true
    );
  end if;
  if v_order.status = 'cancelled' then
    raise exception 'CANCELLED_ORDER: order has been cancelled';
  end if;
  if v_payment.status = 'failed' and p_status = 'failed' then
    return jsonb_build_object(
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'payment_status', v_order.payment_status,
      'order_status', v_order.status,
      'already_processed', true
    );
  end if;

  if p_status = 'paid' then
    update public.payments
    set status = 'paid', provider_payload = p_payload, verified_at = now()
    where id = v_payment.id;
    update public.orders set payment_status = 'paid' where id = v_order.id;
  else
    update public.payments
    set status = 'failed', provider_payload = p_payload, verified_at = now()
    where id = v_payment.id;
    update public.orders set payment_status = 'failed' where id = v_order.id and payment_status = 'pending';
  end if;

  return jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'payment_status', case when p_status = 'paid' then 'paid' else 'failed' end,
    'order_status', v_order.status,
    'already_processed', v_already
  );
end;
$$;

revoke all on function public.payment_to_json(public.payments) from public, anon, authenticated;
revoke all on function public.create_payment_attempt(uuid, text, numeric, text) from public, anon, authenticated;
revoke all on function public.attach_payment_reference(uuid, text) from public, anon, authenticated;
revoke all on function public.record_payment_verification(text, text, uuid, numeric, text, jsonb) from public, anon, authenticated;

grant execute on function public.payment_to_json(public.payments) to service_role;
grant execute on function public.create_payment_attempt(uuid, text, numeric, text) to service_role;
grant execute on function public.attach_payment_reference(uuid, text) to service_role;
grant execute on function public.record_payment_verification(text, text, uuid, numeric, text, jsonb) to service_role;


-- Catalogue read models (storefront + admin) returning API-ready JSON.

create or replace function public.product_summary_json(
  p_product_id uuid,
  p_public_only boolean default false
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'slug', p.slug,
    'description', p.description,
    'category_id', p.category_id,
    'category', case when c.id is null then null else jsonb_build_object(
      'id', c.id, 'name', c.name, 'slug', c.slug
    ) end,
    'status', p.status,
    'is_featured', p.is_featured,
    'price_min', coalesce(agg.price_min, 0),
    'price_max', coalesce(agg.price_max, 0),
    'total_stock', coalesce(agg.total_stock, 0),
    'in_stock', coalesce(agg.total_stock, 0) > 0,
    'primary_image', (
      select jsonb_build_object(
        'id', pi.id, 'product_id', pi.product_id, 'storage_path', pi.storage_path,
        'url', pi.storage_path, 'alt_text', pi.alt_text, 'sort_order', pi.sort_order,
        'created_at', pi.created_at
      )
      from public.product_images pi
      where pi.product_id = p.id
      order by pi.sort_order, pi.created_at, pi.id
      limit 1
    ),
    'created_at', p.created_at,
    'updated_at', p.updated_at
  )
  from public.products p
  left join public.categories c on c.id = p.category_id
  left join lateral (
    select
      min(v.price) filter (where v.is_active) as price_min,
      max(v.price) filter (where v.is_active) as price_max,
      coalesce(sum(v.stock) filter (where v.is_active), 0)::int as total_stock
    from public.product_variants v
    where v.product_id = p.id
  ) agg on true
  where p.id = p_product_id;
$$;

create or replace function public.product_detail_json(
  p_product_id uuid,
  p_public_only boolean default false
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.product_summary_json(p.id, p_public_only) || jsonb_build_object(
    'images', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pi.id, 'product_id', pi.product_id, 'storage_path', pi.storage_path,
        'url', pi.storage_path, 'alt_text', pi.alt_text, 'sort_order', pi.sort_order,
        'created_at', pi.created_at
      ) order by pi.sort_order, pi.created_at, pi.id)
      from public.product_images pi
      where pi.product_id = p.id
    ), '[]'::jsonb),
    'variants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'product_id', v.product_id, 'sku', v.sku, 'size', v.size,
        'color', v.color, 'color_hex', v.color_hex, 'price', v.price, 'stock', v.stock,
        'is_active', v.is_active, 'created_at', v.created_at, 'updated_at', v.updated_at
      ) order by v.size, v.color, v.id)
      from public.product_variants v
      where v.product_id = p.id and (not p_public_only or v.is_active)
    ), '[]'::jsonb)
  )
  from public.products p
  where p.id = p_product_id;
$$;

create or replace function public.get_storefront_product(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.product_detail_json(p.id, true)
  from public.products p
  where p.slug = lower(trim(p_slug)) and p.status = 'active';
$$;

create or replace function public.get_admin_product(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.product_detail_json(p.id, false)
  from public.products p
  where p.id = p_id;
$$;

create or replace function public.list_storefront_products(
  p_search text default null,
  p_category_slug text default null,
  p_sort text default 'newest',
  p_page integer default 1,
  p_page_size integer default 12,
  p_featured boolean default false
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_search text := nullif(trim(coalesce(p_search, '')), '');
  v_category text := nullif(trim(coalesce(p_category_slug, '')), '');
  v_sort text := coalesce(nullif(trim(coalesce(p_sort, '')), ''), 'newest');
  v_page integer := greatest(1, coalesce(p_page, 1));
  v_size integer := least(50, greatest(1, coalesce(p_page_size, 12)));
  v_total integer;
  v_items jsonb;
begin
  if v_sort not in ('newest', 'price_asc', 'price_desc', 'name_asc') then
    v_sort := 'newest';
  end if;

  with base as (
    select
      pr.id, pr.name, pr.created_at,
      coalesce((select min(v.price) from public.product_variants v where v.product_id = pr.id and v.is_active), 0) as min_price,
      coalesce((select max(v.price) from public.product_variants v where v.product_id = pr.id and v.is_active), 0) as max_price
    from public.products pr
    left join public.categories c on c.id = pr.category_id
    left join public.categories pc on pc.id = c.parent_id
    where pr.status = 'active'
      and exists (select 1 from public.product_variants v where v.product_id = pr.id and v.is_active)
      and (
        v_search is null
        or pr.name ilike '%' || v_search || '%'
        or pr.description ilike '%' || v_search || '%'
      )
      and (v_category is null or c.slug = v_category or pc.slug = v_category)
      and (not coalesce(p_featured, false) or pr.is_featured = true)
  )
  select count(*)::int into v_total from base;

  with base as (
    select
      pr.id, pr.name, pr.created_at,
      coalesce((select min(v.price) from public.product_variants v where v.product_id = pr.id and v.is_active), 0) as min_price,
      coalesce((select max(v.price) from public.product_variants v where v.product_id = pr.id and v.is_active), 0) as max_price
    from public.products pr
    left join public.categories c on c.id = pr.category_id
    left join public.categories pc on pc.id = c.parent_id
    where pr.status = 'active'
      and exists (select 1 from public.product_variants v where v.product_id = pr.id and v.is_active)
      and (
        v_search is null
        or pr.name ilike '%' || v_search || '%'
        or pr.description ilike '%' || v_search || '%'
      )
      and (v_category is null or c.slug = v_category or pc.slug = v_category)
      and (not coalesce(p_featured, false) or pr.is_featured = true)
  )
  select coalesce(jsonb_agg(public.product_summary_json(s.id, true) order by s.rn), '[]'::jsonb)
  into v_items
  from (
    select
      b.id,
      row_number() over (order by
        case when v_sort = 'price_asc' then b.min_price end asc nulls last,
        case when v_sort = 'price_desc' then b.max_price end desc nulls last,
        case when v_sort = 'name_asc' then b.name end asc,
        case when v_sort = 'newest' then b.created_at end desc,
        b.created_at desc, b.id
      ) as rn
    from base b
    order by
      case when v_sort = 'price_asc' then b.min_price end asc nulls last,
      case when v_sort = 'price_desc' then b.max_price end desc nulls last,
      case when v_sort = 'name_asc' then b.name end asc,
      case when v_sort = 'newest' then b.created_at end desc,
      b.created_at desc, b.id
    limit v_size offset (v_page - 1) * v_size
  ) s;

  return jsonb_build_object(
    'items', v_items,
    'page', v_page,
    'pageSize', v_size,
    'total', v_total,
    'totalPages', greatest(1, ceil(v_total::numeric / v_size)::int)
  );
end;
$$;

create or replace function public.list_admin_products(
  p_search text default null,
  p_status text default null,
  p_category_slug text default null,
  p_page integer default 1,
  p_page_size integer default 20
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_search text := nullif(trim(coalesce(p_search, '')), '');
  v_category text := nullif(trim(coalesce(p_category_slug, '')), '');
  v_page integer := greatest(1, coalesce(p_page, 1));
  v_size integer := least(100, greatest(1, coalesce(p_page_size, 20)));
  v_total integer;
  v_items jsonb;
  v_offset integer := (greatest(1, coalesce(p_page, 1)) - 1) * least(100, greatest(1, coalesce(p_page_size, 20)));
begin
  select count(*)::int into v_total
  from public.products pr
  left join public.categories c on c.id = pr.category_id
  where (p_status is null or pr.status = p_status)
    and (v_search is null or pr.name ilike '%' || v_search || '%' or pr.slug ilike '%' || v_search || '%')
    and (v_category is null or c.slug = v_category);

  select coalesce(jsonb_agg(public.product_summary_json(s.id, false) order by s.rn), '[]'::jsonb)
  into v_items
  from (
    select
      pr.id, pr.created_at,
      row_number() over (order by pr.created_at desc, pr.id) as rn
    from public.products pr
    left join public.categories c on c.id = pr.category_id
    where (p_status is null or pr.status = p_status)
      and (v_search is null or pr.name ilike '%' || v_search || '%' or pr.slug ilike '%' || v_search || '%')
      and (v_category is null or c.slug = v_category)
    order by pr.created_at desc, pr.id
    limit v_size offset v_offset
  ) s;

  return jsonb_build_object(
    'items', v_items,
    'page', v_page,
    'pageSize', v_size,
    'total', v_total,
    'totalPages', greatest(1, ceil(v_total::numeric / v_size)::int)
  );
end;
$$;

create or replace function public.list_storefront_categories(p_include_inactive boolean default false)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'slug', c.slug,
    'description', c.description,
    'parent_id', c.parent_id,
    'image_url', c.image_url,
    'is_active', c.is_active,
    'sort_order', c.sort_order,
    'created_at', c.created_at,
    'updated_at', c.updated_at,
    'product_count', (
      select count(*)::int
      from public.products p
      where p.category_id = c.id
        and p.status = 'active'
        and exists (select 1 from public.product_variants v where v.product_id = p.id and v.is_active)
    )
  ) order by c.sort_order, c.name), '[]'::jsonb)
  from public.categories c
  where coalesce(p_include_inactive, false) or c.is_active = true;
$$;

revoke all on function public.product_summary_json(uuid, boolean) from public, anon, authenticated;
revoke all on function public.product_detail_json(uuid, boolean) from public, anon, authenticated;
revoke all on function public.get_storefront_product(text) from public, anon, authenticated;
revoke all on function public.get_admin_product(uuid) from public, anon, authenticated;
revoke all on function public.list_storefront_products(text, text, text, integer, integer, boolean) from public, anon, authenticated;
revoke all on function public.list_admin_products(text, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.list_storefront_categories(boolean) from public, anon, authenticated;

grant execute on function public.product_summary_json(uuid, boolean) to service_role;
grant execute on function public.product_detail_json(uuid, boolean) to service_role;
grant execute on function public.get_storefront_product(text) to service_role;
grant execute on function public.get_admin_product(uuid) to service_role;
grant execute on function public.list_storefront_products(text, text, text, integer, integer, boolean) to service_role;
grant execute on function public.list_admin_products(text, text, text, integer, integer) to service_role;
grant execute on function public.list_storefront_categories(boolean) to service_role;


-- Verified-buyer review read models.

create or replace function public.list_product_reviews(p_product_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'product_id', r.product_id,
    'user_id', r.user_id,
    'rating', r.rating,
    'title', r.title,
    'body', r.body,
    'is_published', r.is_published,
    'reviewer_name', coalesce(nullif(trim(pr.full_name), ''), 'Verified buyer'),
    'created_at', r.created_at,
    'updated_at', r.updated_at
  ) order by r.created_at desc, r.id), '[]'::jsonb)
  from public.reviews r
  left join public.profiles pr on pr.id = r.user_id
  where r.product_id = p_product_id and r.is_published = true;
$$;

create or replace function public.admin_list_reviews()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'product_id', r.product_id,
    'product_name', p.name,
    'user_id', r.user_id,
    'rating', r.rating,
    'title', r.title,
    'body', r.body,
    'is_published', r.is_published,
    'reviewer_name', coalesce(nullif(trim(pr.full_name), ''), 'Verified buyer'),
    'created_at', r.created_at,
    'updated_at', r.updated_at
  ) order by r.created_at desc, r.id), '[]'::jsonb)
  from public.reviews r
  join public.products p on p.id = r.product_id
  left join public.profiles pr on pr.id = r.user_id;
$$;

revoke all on function public.list_product_reviews(uuid) from public, anon, authenticated;
revoke all on function public.admin_list_reviews() from public, anon, authenticated;

grant execute on function public.list_product_reviews(uuid) to service_role;
grant execute on function public.admin_list_reviews() to service_role;
