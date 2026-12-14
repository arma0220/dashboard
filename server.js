// Dashboard ARMA — backend Node + Express + PostgreSQL
// La autenticación HTTP Basic protege el panel y todas las API.
// Pagos, envíos y facturación no ejecutan operaciones reales sin sus integraciones.
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
pool.on('error', (err) => console.error('Error de Postgres:', err.message));

const isConfigured = (name) => Boolean(process.env[name]);
const demoMode = () => !process.env.DATABASE_URL;

// En producción no se permite iniciar si faltan las credenciales administrativas.
if (process.env.NODE_ENV === 'production' && (!process.env.ADMIN_USER || !process.env.ADMIN_PASSWORD)) {
  console.error('Faltan ADMIN_USER y/o ADMIN_PASSWORD. Configúralos en Render > Environment.');
  process.exit(1);
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) {
    // Compara buffers de longitud fija para evitar diferencias de tiempo por longitud.
    const size = Math.max(left.length, right.length, 1);
    const paddedLeft = Buffer.alloc(size);
    const paddedRight = Buffer.alloc(size);
    left.copy(paddedLeft);
    right.copy(paddedRight);
    crypto.timingSafeEqual(paddedLeft, paddedRight);
    return false;
  }
  return crypto.timingSafeEqual(left, right);
}

function requireAdmin(req, res, next) {
  // En desarrollo local puede abrirse sin credenciales; en producción son obligatorias.
  if (process.env.NODE_ENV !== 'production' && !process.env.ADMIN_USER && !process.env.ADMIN_PASSWORD) return next();

  const header = req.headers.authorization || '';
  const [scheme, encoded] = header.split(' ');
  if (scheme !== 'Basic' || !encoded) {
    res.set('WWW-Authenticate', 'Basic realm="Dashboard ARMA", charset="UTF-8"');
    return res.status(401).send('Acceso restringido. Ingresa tu usuario y contraseña.');
  }

  let decoded;
  try { decoded = Buffer.from(encoded, 'base64').toString('utf8'); }
  catch { decoded = ''; }
  const separator = decoded.indexOf(':');
  const user = separator >= 0 ? decoded.slice(0, separator) : '';
  const password = separator >= 0 ? decoded.slice(separator + 1) : '';
  const valid = safeEqual(user, process.env.ADMIN_USER || '') && safeEqual(password, process.env.ADMIN_PASSWORD || '');
  if (!valid) {
    res.set('WWW-Authenticate', 'Basic realm="Dashboard ARMA", charset="UTF-8"');
    return res.status(401).send('Usuario o contraseña incorrectos.');
  }
  next();
}

app.use(express.json({ limit: '100kb' }));

// Endpoint público y mínimo para las comprobaciones de salud de Render.
app.get('/api/health', async (req, res) => {
  if (demoMode()) return res.json({ ok: true, service: 'dashboard-arma', db: 'sin_conectar (modo demo)' });
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, service: 'dashboard-arma', db: 'conectada' });
  } catch (error) {
    res.status(503).json({ ok: false, service: 'dashboard-arma', db: 'error' });
  }
});

// Todo lo que sigue requiere autenticación, incluidos archivos del panel y API.
app.use(requireAdmin);
app.use(express.static(path.join(__dirname, 'public')));

function table(name) {
  const allowed = ['orders', 'products', 'suppliers', 'supplier_products', 'payments', 'invoices', 'shipments', 'integrations', 'settings'];
  if (!allowed.includes(name)) throw new Error('Tabla no permitida');
  return name;
}

async function query(sql, params = []) {
  if (demoMode()) throw new Error('Sin DATABASE_URL: configura PostgreSQL para guardar información.');
  return pool.query(sql, params);
}

app.get('/api/summary', async (req, res) => {
  try {
    const r = await query(`
      SELECT
        COALESCE(SUM(total) FILTER (WHERE payment_status = 'pagado'), 0) AS ventas_pagadas,
        COUNT(*) FILTER (WHERE stage NOT IN ('entregada', 'cancelada')) AS ordenes_abiertas,
        COUNT(*) FILTER (WHERE stage = 'lista') AS listas_para_entregar
      FROM orders`);
    const low = await query('SELECT COUNT(*) AS n FROM products WHERE stock <= min_stock');
    res.json({ ...r.rows[0], stock_bajo: Number(low.rows[0].n) });
  } catch (e) { res.status(503).json({ error: e.message }); }
});

app.get('/api/:resource', async (req, res) => {
  try {
    const r = await query(`SELECT * FROM ${table(req.params.resource)} ORDER BY id DESC LIMIT 100`);
    res.json(r.rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/orders', async (req, res) => {
  const { type = 'venta', customer_name, customer_phone, customer_email, customer_rfc, description, total = 0 } = req.body;
  const amount = Number(total);
  if (!customer_name || !String(customer_name).trim()) return res.status(400).json({ error: 'Falta el nombre del cliente.' });
  if (!Number.isFinite(amount) || amount < 0) return res.status(400).json({ error: 'El total debe ser un número igual o mayor que cero.' });
  if (!['venta', 'reparacion', 'cotizacion'].includes(type)) return res.status(400).json({ error: 'Tipo de orden no válido.' });
  try {
    const r = await query(
      `INSERT INTO orders (type, customer_name, customer_phone, customer_email, customer_rfc, description, total)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [type, String(customer_name).trim(), customer_phone || null, customer_email || null, customer_rfc || null, description || null, amount]);
    res.status(201).json(r.rows[0]);
  } catch (e) { res.status(500).json({ error: 'No se pudo guardar la orden.' }); }
});

app.post('/api/payments/:id/marcar-pagado', async (req, res) => {
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    const pago = await client.query("UPDATE payments SET status='pagado', paid_at=now() WHERE id=$1 RETURNING *", [req.params.id]);
    if (!pago.rows.length) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Pago no encontrado.' }); }
    const p = pago.rows[0];
    await client.query("UPDATE orders SET payment_status='pagado' WHERE id=$1", [p.order_id]);
    const order = await client.query('SELECT * FROM orders WHERE id=$1', [p.order_id]);
    const o = order.rows[0];
    const folio = `FAC-${String(p.id).padStart(4, '0')}`;
    const fac = await client.query(
      `INSERT INTO invoices (folio, order_id, payment_id, customer_name, customer_rfc, total, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (folio) DO UPDATE SET payment_id=EXCLUDED.payment_id
       RETURNING *`,
      [folio, p.order_id, p.id, o.customer_name, o.customer_rfc || null, p.amount, 'pendiente']);
    await client.query('COMMIT');
    res.json({ pago: p, factura: fac.rows[0], aviso: 'Registro actualizado. Esta versión no realiza un cargo ni timbra un CFDI ante el SAT.' });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: 'No se pudo actualizar el pago.' });
  } finally { if (client) client.release(); }
});

app.post('/api/suppliers/:id/sync', async (req, res) => {
  const map = { syscom: 'SYSCOM_API_KEY', cva: 'CVA_API_KEY', ingram: 'INGRAM_API_KEY', compusoluciones: 'COMPUSOLUCIONES_API_KEY' };
  try {
    const s = await query('SELECT * FROM suppliers WHERE id=$1', [req.params.id]);
    if (!s.rows.length) return res.status(404).json({ error: 'Proveedor no encontrado.' });
    const key = map[s.rows[0].code];
    if (!key || !process.env[key]) return res.json({ ok: false, proveedor: s.rows[0].name, aviso: `Sin conectar: falta ${key || 'la clave del proveedor'} en las variables de entorno.` });
    res.json({ ok: false, proveedor: s.rows[0].name, aviso: 'La credencial está configurada, pero la integración con la API del proveedor aún requiere desarrollo.' });
  } catch (e) { res.status(500).json({ error: 'No se pudo consultar el proveedor.' }); }
});

app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

async function initializeDatabase() {
  if (demoMode()) {
    console.log('DATABASE_URL no configurada: modo demo local.');
    return;
  }
  const schema = fs.readFileSync(path.join(__dirname, 'db', 'schema.sql'), 'utf8');
  await pool.query(schema);
  console.log('Esquema PostgreSQL verificado.');
  if (process.env.SEED_DEMO === 'true') {
    const seed = fs.readFileSync(path.join(__dirname, 'db', 'seed.sql'), 'utf8');
    await pool.query(seed);
    console.log('Datos de demostración verificados.');
  }
}

initializeDatabase()
  .then(() => app.listen(PORT, () => console.log(`Dashboard ARMA escuchando en puerto ${PORT}.`)))
  .catch((error) => {
    console.error('No se pudo inicializar PostgreSQL:', error.message);
    process.exit(1);
  });
