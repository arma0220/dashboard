-- Dashboard ARMA — datos de ejemplo (DEMO, editables y borrables)
-- Aplicar con: psql "$DATABASE_URL" -f db/seed.sql
-- Solo después de db/schema.sql. No son ventas reales.

INSERT INTO settings (business_name, slogan, phone, email, address)
VALUES ('ARMA Soluciones Informáticas', 'Tu equipo en buenas manos', '2291506400', 'ranulfto@gmail.com', 'Infonavit Buena Vista, Veracruz Puerto')
ON CONFLICT DO NOTHING;

INSERT INTO suppliers (name, code, status) VALUES
  ('Syscom', 'syscom', 'sin_conectar'),
  ('Grupo CVA', 'cva', 'sin_conectar'),
  ('Ingram Micro', 'ingram', 'sin_conectar'),
  ('CompuSoluciones', 'compusoluciones', 'sin_conectar')
ON CONFLICT (code) DO NOTHING;

INSERT INTO products (sku, name, category, brand, price, cost, stock, min_stock) VALUES
  ('LAP-HP-14', 'Laptop HP 14" Ryzen 5 / 8 GB / 256 GB SSD', 'Laptops', 'HP', 12499, 10500, 4, 2),
  ('LAP-LEN-15', 'Laptop Lenovo IdeaPad 15" Core i5 / 8 GB / 512 GB SSD', 'Laptops', 'Lenovo', 13999, 11800, 3, 2),
  ('SSD-480', 'SSD Kingston 480 GB SATA', 'Almacenamiento', 'Kingston', 749, 550, 12, 5),
  ('RAM-8DDR4', 'Memoria RAM 8 GB DDR4 3200 MHz', 'Memoria', 'Kingston', 599, 420, 15, 5),
  ('MON-24', 'Monitor 24" Full HD HDMI', 'Monitores', 'Samsung', 2499, 1950, 5, 2),
  ('TEC-LOG', 'Teclado + mouse inalámbrico', 'Periféricos', 'Logitech', 549, 380, 10, 3)
ON CONFLICT (sku) DO NOTHING;

INSERT INTO supplier_products (supplier_id, supplier_sku, name, price, stock)
SELECT id, 'SYS-SSD-1TB', 'SSD 1 TB NVMe (catálogo Syscom)', 1299, 28 FROM suppliers WHERE code = 'syscom'
UNION ALL
SELECT id, 'CVA-RAM-16', 'Memoria RAM 16 GB DDR4 (catálogo CVA)', 1099, 17 FROM suppliers WHERE code = 'cva';

INSERT INTO orders (folio, type, customer_name, customer_phone, description, total, stage, payment_status) VALUES
  ('ORD-1041', 'reparacion', 'Cliente Demo 1', '2291000001', 'Laptop no enciende, revisión y cambio de cargador', 850, 'lista', 'pagado'),
  ('ORD-1042', 'venta', 'Cliente Demo 2', '2291000002', 'Venta laptop HP 14" + SSD 480 GB', 13248, 'entregada', 'pagado'),
  ('ORD-1043', 'cotizacion', 'Cliente Demo 3', '2291000003', 'Cotización de PC de escritorio para oficina', 0, 'diagnostico', 'pendiente')
ON CONFLICT (folio) DO NOTHING;

INSERT INTO payments (order_id, provider, method, amount, status, paid_at)
SELECT id, 'efectivo', 'Efectivo en tienda', 850, 'pagado', now() FROM orders WHERE folio = 'ORD-1041'
UNION ALL
SELECT id, 'mercado_pago', 'Link de pago (prueba)', 13248, 'pagado', now() FROM orders WHERE folio = 'ORD-1042';

INSERT INTO shipments (order_id, carrier, tracking_number, estimated_time, status, cost, destination)
SELECT id, 'estafeta', 'GUIA-DEMO-001', '2 a 3 días hábiles', 'en_transito', 180, 'Veracruz Puerto (demo)'
FROM orders WHERE folio = 'ORD-1042'
AND NOT EXISTS (SELECT 1 FROM shipments WHERE tracking_number = 'GUIA-DEMO-001');

INSERT INTO invoices (folio, order_id, customer_name, total, status, source, notes, issued_at)
SELECT 'FAC-DEMO-001', id, 'Cliente Demo 2', 13248, 'emitida', 'manual_sat',
       'Ejemplo de registro manual de factura emitida en el SAT (demo)', now()
FROM orders WHERE folio = 'ORD-1042'
ON CONFLICT (folio) DO NOTHING;

INSERT INTO integrations (name, provider, kind, status, mode) VALUES
  ('Mercado Pago', 'mercado_pago', 'pago', 'sin_conectar', 'prueba'),
  ('Stripe', 'stripe', 'pago', 'sin_conectar', 'prueba'),
  ('Estafeta', 'estafeta', 'envio', 'sin_conectar', 'prueba'),
  ('DHL', 'dhl', 'envio', 'sin_conectar', 'prueba'),
  ('FedEx', 'fedex', 'envio', 'sin_conectar', 'prueba'),
  ('Redpack', 'redpack', 'envio', 'sin_conectar', 'prueba'),
  ('Facturación SAT (PAC)', 'facturama', 'facturacion', 'sin_conectar', 'prueba'),
  ('Syscom', 'syscom', 'proveedor', 'sin_conectar', 'prueba'),
  ('Grupo CVA', 'cva', 'proveedor', 'sin_conectar', 'prueba')
ON CONFLICT (name) DO NOTHING;
