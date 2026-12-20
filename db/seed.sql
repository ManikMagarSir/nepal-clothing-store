-- Development / initial catalogue seed. Safe to re-run (existing rows are left untouched).
-- Prices are in NPR. Replace sample data with real merchant catalogue before launch.

insert into public.categories (id, name, slug, description, parent_id, sort_order) values
  ('10000000-0000-4000-8000-000000000001', 'Men', 'men', 'Everyday and occasion wear for men.', null, 1),
  ('10000000-0000-4000-8000-000000000002', 'Women', 'women', 'Contemporary clothing for women.', null, 2),
  ('10000000-0000-4000-8000-000000000003', 'Kids', 'kids', 'Comfortable clothing for children.', null, 3),
  ('10000000-0000-4000-8000-000000000004', 'Accessories', 'accessories', 'Caps, mufflers and finishing touches.', null, 4),
  ('10000000-0000-4000-8000-000000000005', 'T-Shirts', 'mens-tshirts', 'T-shirts and polos for men.', '10000000-0000-4000-8000-000000000001', 5),
  ('10000000-0000-4000-8000-000000000006', 'Kurtas', 'womens-kurtas', 'Kurtas and kurta sets for women.', '10000000-0000-4000-8000-000000000002', 6)
on conflict (id) do nothing;

insert into public.products (id, category_id, name, slug, description, status, is_featured) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', 'Classic Cotton Crew T-Shirt', 'classic-cotton-crew-tshirt', 'Soft 100% combed cotton crew-neck T-shirt with a relaxed everyday fit. Pre-shrunk and breathable for Nepal''s climate.', 'active', true),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Oxford Cotton Shirt', 'oxford-cotton-shirt', 'Smart-casual long-sleeve Oxford shirt in breathable cotton. Button-down collar and a clean regular fit.', 'active', false),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000006', 'Handwoven Cotton Kurta', 'handwoven-cotton-kurta', 'Relaxed straight-cut kurta in handwoven cotton with side slits and wooden buttons. Ideal for festivals and daily wear.', 'active', true),
  ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000002', 'Everyday Cotton Top', 'everyday-cotton-top', 'Lightweight round-neck cotton top with a comfortable A-line silhouette.', 'active', false),
  ('20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000003', 'Kids Dino Graphic Tee', 'kids-dino-graphic-tee', 'Playful dinosaur print tee in soft cotton jersey for kids aged 4-10.', 'active', false),
  ('20000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', 'Fleece Zip Hoodie', 'fleece-zip-hoodie', 'Warm brushed-fleece zip hoodie with side pockets and ribbed cuffs for cool mornings.', 'active', false),
  ('20000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000004', 'Dhaka Pattern Baseball Cap', 'dhaka-pattern-baseball-cap', 'Adjustable cotton cap finished with a woven Dhaka-pattern panel.', 'active', false),
  ('20000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000004', 'Wool Blend Muffler', 'wool-blend-muffler', 'Soft wool-blend muffler with fringed ends, warm enough for winter mornings in the hills.', 'draft', false)
on conflict (id) do nothing;

insert into public.product_variants (id, product_id, sku, size, color, color_hex, price, stock, is_active) values
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'TSHIRT-BLK-S', 'S', 'Black', '#111827', 1200.00, 24, true),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 'TSHIRT-BLK-M', 'M', 'Black', '#111827', 1200.00, 30, true),
  ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000001', 'TSHIRT-BLK-L', 'L', 'Black', '#111827', 1200.00, 18, true),
  ('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000001', 'TSHIRT-WHT-M', 'M', 'White', '#f9fafb', 1200.00, 20, true),
  ('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000002', 'OXFORD-BLU-M', 'M', 'Blue', '#2563eb', 2400.00, 12, true),
  ('30000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000002', 'OXFORD-BLU-L', 'L', 'Blue', '#2563eb', 2400.00, 10, true),
  ('30000000-0000-4000-8000-000000000007', '20000000-0000-4000-8000-000000000002', 'OXFORD-WHT-L', 'L', 'White', '#f9fafb', 2400.00, 8, true),
  ('30000000-0000-4000-8000-000000000008', '20000000-0000-4000-8000-000000000003', 'KURTA-IND-M', 'M', 'Indigo', '#312e81', 3200.00, 9, true),
  ('30000000-0000-4000-8000-000000000009', '20000000-0000-4000-8000-000000000003', 'KURTA-IND-L', 'L', 'Indigo', '#312e81', 3200.00, 7, true),
  ('30000000-0000-4000-8000-000000000010', '20000000-0000-4000-8000-000000000003', 'KURTA-WHT-M', 'M', 'White', '#f9fafb', 3200.00, 6, true),
  ('30000000-0000-4000-8000-000000000011', '20000000-0000-4000-8000-000000000004', 'TOP-TEAL-S', 'S', 'Teal', '#0f766e', 1800.00, 14, true),
  ('30000000-0000-4000-8000-000000000012', '20000000-0000-4000-8000-000000000004', 'TOP-TEAL-M', 'M', 'Teal', '#0f766e', 1800.00, 16, true),
  ('30000000-0000-4000-8000-000000000013', '20000000-0000-4000-8000-000000000004', 'TOP-MAR-M', 'M', 'Maroon', '#7f1d1d', 1800.00, 4, true),
  ('30000000-0000-4000-8000-000000000014', '20000000-0000-4000-8000-000000000005', 'KIDSTEE-GRN-4-5', '4-5Y', 'Green', '#15803d', 750.00, 15, true),
  ('30000000-0000-4000-8000-000000000015', '20000000-0000-4000-8000-000000000005', 'KIDSTEE-GRN-6-7', '6-7Y', 'Green', '#15803d', 750.00, 12, true),
  ('30000000-0000-4000-8000-000000000016', '20000000-0000-4000-8000-000000000005', 'KIDSTEE-BLU-6-7', '6-7Y', 'Blue', '#2563eb', 750.00, 10, true),
  ('30000000-0000-4000-8000-000000000017', '20000000-0000-4000-8000-000000000006', 'HOODIE-GRY-M', 'M', 'Grey', '#4b5563', 3600.00, 8, true),
  ('30000000-0000-4000-8000-000000000018', '20000000-0000-4000-8000-000000000006', 'HOODIE-GRY-L', 'L', 'Grey', '#4b5563', 3600.00, 5, true),
  ('30000000-0000-4000-8000-000000000019', '20000000-0000-4000-8000-000000000006', 'HOODIE-NVY-XL', 'XL', 'Navy', '#1e3a8a', 3800.00, 3, true),
  ('30000000-0000-4000-8000-000000000020', '20000000-0000-4000-8000-000000000007', 'CAP-DHKA-OS', 'One Size', 'Multi', null, 950.00, 22, true),
  ('30000000-0000-4000-8000-000000000021', '20000000-0000-4000-8000-000000000008', 'MUFFLER-CHR-OS', 'One Size', 'Charcoal', '#374151', 2100.00, 10, true)
on conflict (id) do nothing;
