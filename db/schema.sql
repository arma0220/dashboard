-- Dashboard ARMA — esquema Postgres
-- Aplicar con: psql "$DATABASE_URL" -f db/schema.sql
-- En Render, se aplica una sola vez desde la terminal del servicio web
-- o desde psql local apuntando a la DATABASE_URL de Render.
-- No cobra ni factura nada por sí solo: los pagos y el timbrado
-- solo se activan cuando se configuran las claves reales en .env.

-- Configuración del negocio (una sola fila)
CREATE TABLE IF NOT EXISTS settings (
  id SERIAL PRIMARY KEY,
  business_name TEXT NOT NULL DEFAULT 'ARMA Soluciones Informáticas',
  slogan TEXT NOT NULL DEFAULT 'Tu equipo en buenas manos',
  phone TEXT NOT NULL DEFAULT '2291506400',
  email TEXT NOT NULL DEFAULT 'ranulfto@gmail.com',
  address TEXT DEFAULT 'Infonavit Buena Vista, Veracruz Puerto',
  rfc TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Proveedores (Syscom, Grupo CVA, Ingram Micro, CompuSoluciones, etc.)
CREATE TABLE IF NOT EXISTS suppliers (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT UNIQUE,
  api_base_url TEXT,
  status TEXT NOT NULL DEFAULT 'sin_conectar'
    CHECK (status IN ('sin_conectar', 'conectado', 'error')),
  last_sync_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Inventario propio
CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  sku TEXT UNIQUE,
  name TEXT NOT NULL,
  category TEXT,
  brand TEXT,
  price NUMERIC(12,2) NOT NULL DEFAULT 0,
  cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0,
  min_stock INTEGER NOT NULL DEFAULT 0,
  supplier_id INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Catálogo de proveedores (lo que devuelve su API, no es stock propio)
CREATE TABLE IF NOT EXISTS supplier_products (
  id SERIAL PRIMARY KEY,
  supplier_id INTEGER NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
  supplier_sku TEXT NOT NULL,
  name TEXT NOT NULL,
  price NUMERIC(12,2) NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (supplier_id, supplier_sku)
);

-- Órdenes: venta, reparación o cotización
CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  folio TEXT UNIQUE NOT NULL DEFAULT 'ORD-' || to_char(now(), 'YYYYMMDD') || '-' || lpad(nextval('orders_id_seq')::text, 4, '0'),
  type TEXT NOT NULL DEFAULT 'venta'
    CHECK (type IN ('venta', 'reparacion', 'cotizacion')),
  customer_name TEXT NOT NULL,
  customer_phone TEXT,
  customer_email TEXT,
  customer_rfc TEXT,
  description TEXT,
  total NUMERIC(12,2) NOT NULL DEFAULT 0,
  stage TEXT NOT NULL DEFAULT 'nueva'
    CHECK (stage IN ('nueva', 'diagnostico', 'en_reparacion', 'lista', 'entregada', 'cancelada')),
  payment_status TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (payment_status IN ('pendiente', 'pagado', 'parcial', 'cancelado')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Pagos de una orden
CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'efectivo'
    CHECK (provider IN ('mercado_pago', 'stripe', 'tarjeta', 'transferencia', 'efectivo')),
  method TEXT,
  amount NUMERIC(12,2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (status IN ('pendiente', 'pagado', 'fallido', 'reembolsado')),
  external_reference TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Facturas (SAT). Se genera al marcar un pago como pagado.
-- Sin RFC del negocio y sin PAC configurado, queda en 'pendiente'.
CREATE TABLE IF NOT EXISTS invoices (
  id SERIAL PRIMARY KEY,
  folio TEXT UNIQUE NOT NULL,
  order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  payment_id INTEGER REFERENCES payments(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_rfc TEXT,
  total NUMERIC(12,2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (status IN ('pendiente', 'emitida', 'cancelada', 'error')),
  uuid TEXT,
  issued_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Envíos / guías
CREATE TABLE IF NOT EXISTS shipments (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  carrier TEXT NOT NULL DEFAULT 'estafeta'
    CHECK (carrier IN ('estafeta', 'dhl', 'fedex')),
  tracking_number TEXT,
  status TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (status IN ('pendiente', 'en_transito', 'entregado', 'cancelado')),
  cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Conexiones / integraciones (qué servicio está conectado y con qué modo)
CREATE TABLE IF NOT EXISTS integrations (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  provider TEXT NOT NULL,
  kind TEXT NOT NULL
    CHECK (kind IN ('pago', 'envio', 'facturacion', 'proveedor')),
  status TEXT NOT NULL DEFAULT 'sin_conectar'
    CHECK (status IN ('sin_conectar', 'conectado', 'error')),
  mode TEXT NOT NULL DEFAULT 'prueba'
    CHECK (mode IN ('prueba', 'produccion')),
  last_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_order_id ON payments (order_id);
CREATE INDEX IF NOT EXISTS idx_invoices_order_id ON invoices (order_id);
CREATE INDEX IF NOT EXISTS idx_shipments_order_id ON shipments (order_id);
CREATE INDEX IF NOT EXISTS idx_products_stock ON products (stock);
CREATE INDEX IF NOT EXISTS idx_supplier_products_supplier ON supplier_products (supplier_id);
