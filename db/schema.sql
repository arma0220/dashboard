-- Dashboard ARMA — esquema Postgres
-- Aplicar con: psql "$DATABASE_URL" -f db/schema.sql
-- En Render, se aplica una sola vez desde la terminal del servicio web
-- o desde psql local apuntando a la DATABASE_URL de Render.
-- No cobra ni factura nada por sí solo: los pagos y el timbrado
-- solo se activan cuando se configuran las claves reales en .env.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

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

-- Reparaciones / servicios: tarjetas de control del taller.
-- Cliente, servicio, equipo y conceptos con precio por renglón
-- (items en JSONB: [{"concepto":"Limpieza","precio":150}, ...]);
-- el total es la suma de los conceptos, recalculada en el servidor.
-- Cada tarjeta crea su orden vinculada tipo 'reparacion' (order_id)
-- para que pagos, facturas y envíos sigan conectados por folio.
-- Borrar la orden borra la tarjeta, y borrar la tarjeta desde el
-- panel borra también su orden con sus pagos y envíos.
CREATE TABLE IF NOT EXISTS reparaciones (
  id SERIAL PRIMARY KEY,
  order_id INTEGER UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  customer_phone TEXT,
  service_type TEXT NOT NULL DEFAULT 'mantenimiento'
    CHECK (service_type IN ('mantenimiento', 'reparacion', 'diagnostico', 'instalacion', 'otro')),
  service_other TEXT,
  equipment TEXT,
  description TEXT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  total NUMERIC(12,2) NOT NULL DEFAULT 0,
  stage TEXT NOT NULL DEFAULT 'nueva'
    CHECK (stage IN ('nueva', 'diagnostico', 'en_reparacion', 'lista', 'entregada', 'cancelada')),
  payment_status TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (payment_status IN ('pendiente', 'anticipo', 'pagado')),
  received_at DATE,
  promised_at DATE,
  notes TEXT,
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

-- Facturas (SAT). Dos caminos:
-- 1) Registro manual: la factura se emite en la app/portal gratuito del
--    SAT (que NO tiene API para conectar este dashboard) y aquí solo se
--    registra para llevar el control (source = 'manual_sat').
-- 2) Facturación automática real: vía un PAC con API (Facturama, SW
--    sapien, Finkok, etc.) con RFC, CSD y llaves del PAC (source = 'pac').
-- Sin RFC del negocio y sin PAC configurado, la automática queda en
-- 'pendiente' y no se timbra nada.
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
  source TEXT NOT NULL DEFAULT 'manual_sat'
    CHECK (source IN ('manual_sat', 'pac', 'manual')),
  notes TEXT,
  issued_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Envíos / guías (registro manual o vía API de la paquetería)
CREATE TABLE IF NOT EXISTS shipments (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  carrier TEXT NOT NULL DEFAULT 'estafeta'
    CHECK (carrier IN ('estafeta', 'fedex', 'redpack', 'dhl', 'otra')),
  tracking_number TEXT,
  estimated_time TEXT,
  destination TEXT,
  recipient_name TEXT,
  recipient_phone TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pendiente'
    CHECK (status IN ('pendiente', 'en_transito', 'entregado', 'cancelado', 'devuelto')),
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

-- ---------------------------------------------------------------------
-- Migración idempotente para bases que ya existen (16 dic 2026):
-- envíos con Redpack/otra, tiempo estimado y destino; facturas con
-- origen (manual SAT / PAC) y notas; y la tabla de reparaciones
-- (CREATE TABLE IF NOT EXISTS de arriba). Se puede correr las veces que sea.
-- El servidor también aplica esta misma migración solo al arrancar, así
-- que en Render basta redesplegar; correr este archivo a mano es opcional.
-- ---------------------------------------------------------------------
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS estimated_time TEXT;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS destination TEXT;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS recipient_name TEXT;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS recipient_phone TEXT;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'manual_sat';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS notes TEXT;

ALTER TABLE shipments DROP CONSTRAINT IF EXISTS shipments_carrier_check;
ALTER TABLE shipments ADD CONSTRAINT shipments_carrier_check
  CHECK (carrier IN ('estafeta', 'fedex', 'redpack', 'dhl', 'otra'));
ALTER TABLE shipments DROP CONSTRAINT IF EXISTS shipments_status_check;
ALTER TABLE shipments ADD CONSTRAINT shipments_status_check
  CHECK (status IN ('pendiente', 'en_transito', 'entregado', 'cancelado', 'devuelto'));
ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_source_check;
ALTER TABLE invoices ADD CONSTRAINT invoices_source_check
  CHECK (source IN ('manual_sat', 'pac', 'manual'));

INSERT INTO integrations (name, provider, kind, status, mode) VALUES
  ('Redpack', 'redpack', 'envio', 'sin_conectar', 'prueba')
ON CONFLICT (name) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reparaciones_created_at ON reparaciones (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_order_id ON payments (order_id);
CREATE INDEX IF NOT EXISTS idx_invoices_order_id ON invoices (order_id);
CREATE INDEX IF NOT EXISTS idx_shipments_order_id ON shipments (order_id);
CREATE INDEX IF NOT EXISTS idx_products_stock ON products (stock);
CREATE INDEX IF NOT EXISTS idx_supplier_products_supplier ON supplier_products (supplier_id);
