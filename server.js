// Dashboard ARMA — backend mínimo (Node + Express + Postgres)
// No cobra ni factura de verdad hasta que se configuren claves reales.
// Pagos y facturación en modo prueba: crean el registro, no un cargo real.
//
// Inicio de sesión obligatorio:
// - Admin: credenciales SOLO de ADMIN_USER y ADMIN_PASSWORD (entorno), acceso completo.
// - Invitado opcional: GUEST_USER y GUEST_PASSWORD (entorno), solo lectura.
//   Si no están configuradas o la contraseña es débil, el invitado queda
//   deshabilitado sin afectar el acceso admin. Nunca compartas la clave
//   admin con invitados o clientes: para ellos crea el usuario invitado.
// - La sesión es una cookie httpOnly firmada con SESSION_SECRET (crypto de Node).
// - Nunca pongas la contraseña real en el código ni en GitHub: va en
//   Render > dashboard-arma > Environment.
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
  });
  next();
});

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
pool.on('error', (err) => console.error('Error de Postgres (revisa DATABASE_URL):', err.message));

const isConfigured = (name) => Boolean(process.env[name]);
const demoMode = () => !process.env.DATABASE_URL;
const isProduction = () => process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);

// --- Autenticación -------------------------------------------------------
const SESSION_COOKIE = 'arma_session';
const SESSION_MAX_AGE_SECONDS = 12 * 60 * 60; // 12 horas
const PLACEHOLDERS = new Set([
  'CAMBIA_ESTA_CLAVE',
  'CAMBIA_ESTE_SECRETO_LARGO_Y_UNICO',
  'TU_PASSWORD',
  'password',
  'admin123',
  'CAMBIA_ESTA_CLAVE_INVITADO',
  'invitado123',
]);

function authConfig() {
  const user = (process.env.ADMIN_USER || 'admin').trim();
  const password = process.env.ADMIN_PASSWORD || '';
  const secret = process.env.SESSION_SECRET || '';
  const problems = [];
  if (!user) problems.push('ADMIN_USER está vacío');
  if (!password || PLACEHOLDERS.has(password)) problems.push('falta ADMIN_PASSWORD (o sigue el valor de ejemplo)');
  else if (password.length < 10) problems.push('ADMIN_PASSWORD es demasiado corta (mínimo 10 caracteres)');
  if (!secret || PLACEHOLDERS.has(secret)) problems.push('falta SESSION_SECRET (o sigue el valor de ejemplo)');
  else if (secret.length < 32) problems.push('SESSION_SECRET es demasiado corto (mínimo 32 caracteres)');
  // Usuario invitado opcional (solo lectura). Deshabilitado si falta
  // cualquiera de las dos variables, si la contraseña es de ejemplo o
  // corta (<10), o si el usuario coincide con el admin.
  const guestUser = (process.env.GUEST_USER || '').trim();
  const guestPassword = process.env.GUEST_PASSWORD || '';
  const guestProblems = [];
  if (!guestUser && !guestPassword) guestProblems.push('GUEST_USER y GUEST_PASSWORD no están configuradas');
  else if (!guestUser) guestProblems.push('falta GUEST_USER');
  else if (!guestPassword || PLACEHOLDERS.has(guestPassword)) guestProblems.push('falta GUEST_PASSWORD (o sigue el valor de ejemplo)');
  else if (guestPassword.length < 10) guestProblems.push('GUEST_PASSWORD es demasiado corta (mínimo 10 caracteres)');
  if (guestUser && user && guestUser === user) guestProblems.push('GUEST_USER no puede ser igual a ADMIN_USER');
  const guestEnabled = guestProblems.length === 0;
  return {
    user, password, secret, problems, ok: problems.length === 0,
    guestUser, guestPassword, guestProblems, guestEnabled,
  };
}

function warnAuthConfig() {
  const cfg = authConfig();
  if (cfg.ok) {
    console.log('Inicio de sesión: configurado (usuario desde ADMIN_USER).');
    console.log(cfg.guestEnabled
      ? 'Usuario invitado: habilitado (solo lectura, desde GUEST_USER).'
      : `Usuario invitado: deshabilitado (${cfg.guestProblems.join('; ')}). El acceso admin no se afecta.`);
    return;
  }
  const prefix = isProduction() ? 'ERROR DE CONFIGURACIÓN (producción)' : 'AVISO DE CONFIGURACIÓN';
  console.error(`${prefix}: el panel queda bloqueado porque ${cfg.problems.join('; ')}.`);
  console.error('Configura ADMIN_USER, ADMIN_PASSWORD y SESSION_SECRET en Render > dashboard-arma > Environment (nunca en GitHub) y redespliega. No hay contraseña por defecto.');
}

function safeEqual(a, b) {
  // Comparación en tiempo constante sobre hashes de longitud fija.
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function signSession(user, role, secret) {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({ sub: user, role, iat: now, exp: now + SESSION_MAX_AGE_SECONDS })).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function sessionInfo(req) {
  const cfg = authConfig();
  if (!cfg.ok) return null;
  const token = parseCookies(req)[SESSION_COOKIE];
  if (!token) return null;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) return null;
  const expected = crypto.createHmac('sha256', cfg.secret).update(payload).digest('base64url');
  if (!safeEqual(signature, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.sub || !data.exp || data.exp < Math.floor(Date.now() / 1000)) return null;
    // Sesiones anteriores a los roles (sin role) solo valen para el admin.
    const role = data.role || 'admin';
    if (role === 'admin') {
      if (!safeEqual(data.sub, cfg.user)) return null;
      return { user: data.sub, role: 'admin' };
    }
    if (role === 'guest') {
      if (!cfg.guestEnabled || !safeEqual(data.sub, cfg.guestUser)) return null;
      return { user: data.sub, role: 'guest' };
    }
    return null;
  } catch {
    return null;
  }
}

function sessionUser(req) {
  const session = sessionInfo(req);
  return session ? session.user : null;
}

function cookieOptions(req, maxAgeSeconds, session = null) {
  // Secure cuando la petición llega por HTTPS (en Render, vía su proxy).
  // En local por http://localhost no se marca, para poder probar el login.
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  return [
    `${SESSION_COOKIE}=${maxAgeSeconds && session ? signSession(session.user, session.role, authConfig().secret) : ''}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
    secure ? 'Secure' : '',
  ].filter(Boolean).join('; ');
}

// Límite simple de intentos de login por IP (en memoria).
const loginAttempts = new Map();
function tooManyLoginAttempts(ip) {
  const now = Date.now();
  const recent = (loginAttempts.get(ip) || []).filter((t) => now - t < 15 * 60 * 1000);
  loginAttempts.set(ip, recent);
  return recent.length >= 10;
}
function recordFailedLogin(ip) {
  const list = loginAttempts.get(ip) || [];
  list.push(Date.now());
  loginAttempts.set(ip, list);
}

// Salud del servicio (para Render). Es la única ruta /api pública.
app.get('/api/health', (req, res) => res.json({
  ok: true,
  service: 'dashboard-arma',
  auth: authConfig().ok ? 'configurado' : 'sin_configurar',
  guest: authConfig().guestEnabled ? 'habilitado_solo_lectura' : 'deshabilitado',
  db: demoMode() ? 'sin_conectar (modo demo)' : 'configurada',
  mercadoPago: isConfigured('MERCADO_PAGO_ACCESS_TOKEN') ? 'configurado' : 'sin_conectar',
  stripe: isConfigured('STRIPE_SECRET_KEY') ? 'configurado' : 'sin_conectar',
  facturacion: isConfigured('FACTURAMA_USER') ? 'configurado' : 'sin_conectar',
}));

// Página y proceso de login (públicos; el resto exige sesión).
app.get('/login', (req, res) => {
  if (sessionUser(req)) return res.redirect(303, '/');
  res.set('Cache-Control', 'no-store');
  return res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

app.post('/login', (req, res) => {
  const cfg = authConfig();
  if (!cfg.ok) {
    console.error(`Login rechazado: configuración incompleta (${cfg.problems.join('; ')}).`);
    return res.redirect(303, '/login?error=config');
  }
  if (tooManyLoginAttempts(req.ip)) {
    return res.redirect(303, '/login?error=rate');
  }
  const user = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const adminOk = safeEqual(user, cfg.user) && safeEqual(password, cfg.password);
  const guestOk = cfg.guestEnabled
    && safeEqual(user, cfg.guestUser)
    && safeEqual(password, cfg.guestPassword);
  if (!adminOk && !guestOk) {
    recordFailedLogin(req.ip);
    return res.redirect(303, '/login?error=1');
  }
  loginAttempts.delete(req.ip);
  const session = adminOk ? { user: cfg.user, role: 'admin' } : { user: cfg.guestUser, role: 'guest' };
  res.set('Set-Cookie', cookieOptions(req, SESSION_MAX_AGE_SECONDS, session));
  return res.redirect(303, '/');
});

function logout(req, res) {
  res.set('Set-Cookie', cookieOptions(req, 0));
  res.redirect(303, '/login');
}
app.post('/logout', logout);
app.get('/logout', logout);

// Recursos que la propia página de login necesita (logo y estilos).
const PUBLIC_ASSETS = new Set(['/arma-logo.jpg', '/styles.css', '/favicon.ico']);
app.use((req, res, next) => {
  if (PUBLIC_ASSETS.has(req.path)) return next();
  const session = sessionInfo(req);
  if (!session) {
    if (req.path.startsWith('/api/')) {
      return res.status(401).json({ error: 'No autorizado. Inicia sesión para entrar al dashboard.' });
    }
    return res.redirect(303, '/login');
  }
  req.session = session;
  // Invitado = solo lectura, impuesto en el servidor (no solo en la UI):
  // cualquier intento de escritura se rechaza con 403.
  if (session.role === 'guest' && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return res.status(403).json({ error: 'Usuario invitado: solo lectura. No puedes crear, modificar ni borrar datos.' });
  }
  return next();
});

// Quién soy: el panel lo usa para mostrar el rol y ocultar escrituras.
app.get('/api/me', (req, res) => {
  res.json({ user: req.session.user, role: req.session.role, readOnly: req.session.role === 'guest' });
});

app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html')) res.set('Cache-Control', 'no-store');
  },
}));

function table(name) {
  const allowed = ['orders', 'products', 'suppliers', 'supplier_products', 'payments', 'invoices', 'shipments', 'integrations', 'settings'];
  if (!allowed.includes(name)) throw new Error('Tabla no permitida');
  return name;
}

async function query(sql, params = []) {
  if (demoMode()) throw new Error('Sin DATABASE_URL: corre en modo demo local sin base de datos.');
  return pool.query(sql, params);
}

// Migración idempotente al arrancar (16 dic 2026): envíos con
// Redpack/otra, tiempo estimado y destino; facturas con origen
// (manual SAT / PAC) y notas; y la tabla de reparaciones/servicios
// (tarjetas de control con conceptos y total, vinculadas a su orden).
// Es la misma de db/schema.sql; correrla aquí hace que en Render baste
// redesplegar, sin SQL a mano. Si la base aún no tiene las tablas,
// avisa y sigue: hay que aplicar db/schema.sql.
const SQL_REPARACIONES = `
  CREATE TABLE IF NOT EXISTS reparaciones (
    id SERIAL PRIMARY KEY,
    order_id INTEGER UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
    customer_name TEXT NOT NULL,
    customer_phone TEXT,
    service_type TEXT NOT NULL DEFAULT 'mantenimiento'
      CHECK (service_type IN ('mantenimiento','reparacion','diagnostico','instalacion','otro')),
    service_other TEXT,
    equipment TEXT,
    description TEXT,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    total NUMERIC(12,2) NOT NULL DEFAULT 0,
    stage TEXT NOT NULL DEFAULT 'nueva'
      CHECK (stage IN ('nueva','diagnostico','en_reparacion','lista','entregada','cancelada')),
    payment_status TEXT NOT NULL DEFAULT 'pendiente'
      CHECK (payment_status IN ('pendiente','anticipo','pagado')),
    received_at DATE,
    promised_at DATE,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;
async function ensureSchema() {
  if (demoMode()) return;
  const statements = [
    SQL_REPARACIONES,
    `CREATE INDEX IF NOT EXISTS idx_reparaciones_created_at ON reparaciones (created_at DESC)`,
    `ALTER TABLE shipments ADD COLUMN IF NOT EXISTS estimated_time TEXT`,
    `ALTER TABLE shipments ADD COLUMN IF NOT EXISTS destination TEXT`,
    `ALTER TABLE shipments ADD COLUMN IF NOT EXISTS recipient_name TEXT`,
    `ALTER TABLE shipments ADD COLUMN IF NOT EXISTS recipient_phone TEXT`,
    `ALTER TABLE shipments ADD COLUMN IF NOT EXISTS notes TEXT`,
    `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'manual_sat'`,
    `ALTER TABLE invoices ADD COLUMN IF NOT EXISTS notes TEXT`,
    `ALTER TABLE shipments DROP CONSTRAINT IF EXISTS shipments_carrier_check`,
    `ALTER TABLE shipments ADD CONSTRAINT shipments_carrier_check CHECK (carrier IN ('estafeta','fedex','redpack','dhl','otra'))`,
    `ALTER TABLE shipments DROP CONSTRAINT IF EXISTS shipments_status_check`,
    `ALTER TABLE shipments ADD CONSTRAINT shipments_status_check CHECK (status IN ('pendiente','en_transito','entregado','cancelado','devuelto'))`,
    `ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_source_check`,
    `ALTER TABLE invoices ADD CONSTRAINT invoices_source_check CHECK (source IN ('manual_sat','pac','manual'))`,
    `INSERT INTO integrations (name, provider, kind, status, mode) VALUES ('Redpack','redpack','envio','sin_conectar','prueba') ON CONFLICT (name) DO NOTHING`,
  ];
  try {
    for (const sql of statements) await pool.query(sql);
    console.log('Esquema al día (migración de envíos/facturas/reparaciones aplicada).');
  } catch (e) {
    console.error('No se pudo aplicar la migración automática:', e.message);
    console.error('Si es una base nueva, aplica db/schema.sql una vez (ver README).');
  }
}

// --- Validación básica (errores en español) ------------------------------
const texto = (v) => {
  const s = String(v ?? '').trim();
  return s === '' ? null : s;
};
const numero = (v, campo) => {
  const n = Number(v ?? 0);
  if (!Number.isFinite(n) || n < 0) throw Object.assign(new Error(`${campo} debe ser un número mayor o igual a 0.`), { status: 400 });
  return n;
};
const entero = (v, campo) => {
  const n = Number(v ?? 0);
  if (!Number.isInteger(n) || n < 0) throw Object.assign(new Error(`${campo} debe ser un número entero mayor o igual a 0.`), { status: 400 });
  return n;
};
const opcion = (v, permitidas, campo, porDefecto) => {
  const s = texto(v) || porDefecto;
  if (!permitidas.includes(s)) throw Object.assign(new Error(`${campo} no es válido. Opciones: ${permitidas.join(', ')}.`), { status: 400 });
  return s;
};
const idValido = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw Object.assign(new Error('El registro indicado no es válido.'), { status: 400 });
  return n;
};
const idOpcional = (v) => (v === '' || v == null ? null : idValido(v));
function responderError(res, e) {
  if (e && e.code === '23505') return res.status(409).json({ error: 'Ya existe un registro con ese folio o SKU. Usa otro.' });
  if (e && e.code === '23503') return res.status(400).json({ error: 'La orden o el proveedor relacionado ya no existe. Actualiza la lista e inténtalo otra vez.' });
  return res.status((e && e.status) || 500).json({ error: (e && e.message) || 'Error inesperado.' });
}

// Resumen de ventas
app.get('/api/summary', async (req, res) => {
  try {
    const r = await query(`
      SELECT
        COALESCE(SUM(total) FILTER (WHERE payment_status = 'pagado'), 0) AS ventas_pagadas,
        COUNT(*) FILTER (WHERE stage NOT IN ('entregada', 'cancelada')) AS ordenes_abiertas,
        COUNT(*) FILTER (WHERE stage = 'lista') AS listas_para_entregar
      FROM orders`);
    const low = await query(`SELECT COUNT(*) AS n FROM products WHERE stock <= min_stock`);
    res.json({ ...r.rows[0], stock_bajo: Number(low.rows[0].n) });
  } catch (e) { res.status(503).json({ error: e.message }); }
});

// --- Órdenes -------------------------------------------------------------
const ORDEN_TIPOS = ['venta', 'reparacion', 'cotizacion'];
const ORDEN_ETAPAS = ['nueva', 'diagnostico', 'en_reparacion', 'lista', 'entregada', 'cancelada'];
const ORDEN_PAGOS = ['pendiente', 'pagado', 'parcial', 'cancelado'];
function datosOrden(body) {
  const customer_name = texto(body.customer_name);
  if (!customer_name) throw Object.assign(new Error('Falta el nombre del cliente.'), { status: 400 });
  return [
    opcion(body.type, ORDEN_TIPOS, 'El tipo de orden', 'venta'),
    customer_name,
    texto(body.customer_phone),
    texto(body.customer_email),
    texto(body.customer_rfc) ? texto(body.customer_rfc).toUpperCase() : null,
    texto(body.description),
    numero(body.total, 'El total'),
    opcion(body.stage, ORDEN_ETAPAS, 'La etapa', 'nueva'),
    opcion(body.payment_status, ORDEN_PAGOS, 'El estado de pago', 'pendiente'),
  ];
}
app.get('/api/orders', async (req, res) => {
  try {
    const r = await query(`SELECT * FROM orders ORDER BY id DESC LIMIT 200`);
    res.json(r.rows);
  } catch (e) { responderError(res, e); }
});
app.post('/api/orders', async (req, res) => {
  try {
    const r = await query(
      `INSERT INTO orders (type, customer_name, customer_phone, customer_email, customer_rfc, description, total, stage, payment_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, datosOrden(req.body));
    res.status(201).json(r.rows[0]);
  } catch (e) { responderError(res, e); }
});
app.put('/api/orders/:id', async (req, res) => {
  try {
    const r = await query(
      `UPDATE orders SET type=$1, customer_name=$2, customer_phone=$3, customer_email=$4,
         customer_rfc=$5, description=$6, total=$7, stage=$8, payment_status=$9, updated_at=now()
       WHERE id=$10 RETURNING *`, [...datosOrden(req.body), idValido(req.params.id)]);
    if (!r.rows.length) return res.status(404).json({ error: 'Orden no encontrada.' });
    res.json(r.rows[0]);
  } catch (e) { responderError(res, e); }
});
app.delete('/api/orders/:id', async (req, res) => {
  try {
    const r = await query(`DELETE FROM orders WHERE id=$1 RETURNING folio`, [idValido(req.params.id)]);
    if (!r.rows.length) return res.status(404).json({ error: 'Orden no encontrada.' });
    res.json({ ok: true, aviso: `Orden ${r.rows[0].folio} eliminada, junto con sus pagos y envíos.` });
  } catch (e) { responderError(res, e); }
});

// --- Reparaciones / servicios (tarjetas de control) ------------------------
// Cada servicio es una tarjeta: cliente, servicio, equipo, conceptos con
// precio por renglón (ej. limpieza $150 + batería $500 + antivirus $100 +
// paquetería $100 = $850) y total calculado. Al crearla se crea también su
// orden vinculada tipo Reparación (mismo cliente, descripción resumida y
// total) para que pagos, facturas y envíos sigan conectados por folio.
// Editar actualiza esa misma orden (sin duplicar); eliminar borra también
// la orden vinculada con sus pagos y envíos, igual que borrar una orden.
const SERVICIO_TIPOS = ['mantenimiento', 'reparacion', 'diagnostico', 'instalacion', 'otro'];
const SERVICIO_ETIQUETAS = {
  mantenimiento: 'Mantenimiento', reparacion: 'Reparación', diagnostico: 'Diagnóstico',
  instalacion: 'Instalación', otro: 'Otro',
};
const SERVICIO_PAGOS = ['pendiente', 'anticipo', 'pagado'];
// En la orden, "anticipo" equivale a pago "parcial".
const pagoEnOrden = (p) => (p === 'anticipo' ? 'parcial' : p);
const fechaValida = (v, campo) => {
  const s = texto(v);
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) {
    throw Object.assign(new Error(`${campo} no es una fecha válida.`), { status: 400 });
  }
  return s;
};
function datosReparacion(body) {
  const customer_name = texto(body.customer_name);
  if (!customer_name) throw Object.assign(new Error('Falta el nombre del cliente.'), { status: 400 });
  const description = texto(body.description);
  const crudos = Array.isArray(body.items) ? body.items : [];
  const items = [];
  for (const crudo of crudos) {
    if (!crudo || typeof crudo !== 'object') continue;
    const concepto = texto(crudo.concepto ?? crudo.description ?? crudo.name);
    const precioCrudo = crudo.precio ?? crudo.price ?? crudo.amount;
    const precioVacio = precioCrudo === '' || precioCrudo == null;
    if (!concepto && (precioVacio || Number(precioCrudo) === 0)) continue; // renglón vacío
    if (!concepto) throw Object.assign(new Error('Escribe el concepto de cada renglón con precio (ej. Limpieza).'), { status: 400 });
    const precio = Math.round(numero(precioVacio ? 0 : precioCrudo, `El precio de "${concepto}"`) * 100) / 100;
    items.push({ concepto, precio });
  }
  if (!items.length && !description) {
    throw Object.assign(new Error('Agrega al menos un concepto con su precio, o escribe la descripción del servicio.'), { status: 400 });
  }
  // El total SIEMPRE se recalcula en el servidor desde los conceptos.
  const total = Math.round(items.reduce((suma, i) => suma + i.precio, 0) * 100) / 100;
  let payment_status = texto(body.payment_status) || 'pendiente';
  if (payment_status === 'parcial') payment_status = 'anticipo';
  return {
    customer_name,
    customer_phone: texto(body.customer_phone),
    service_type: opcion(body.service_type, SERVICIO_TIPOS, 'El tipo de servicio', 'mantenimiento'),
    service_other: texto(body.service_other),
    equipment: texto(body.equipment),
    description,
    items,
    total,
    stage: opcion(body.stage, ORDEN_ETAPAS, 'La etapa', 'nueva'),
    payment_status: opcion(payment_status, SERVICIO_PAGOS, 'El estado de pago', 'pendiente'),
    received_at: fechaValida(body.received_at, 'La fecha de ingreso'),
    promised_at: fechaValida(body.promised_at, 'La fecha promesa de entrega'),
    notes: texto(body.notes),
  };
}
function descripcionOrdenServicio(d) {
  const servicio = d.service_type === 'otro' && d.service_other
    ? d.service_other : SERVICIO_ETIQUETAS[d.service_type];
  const partes = [servicio];
  if (d.equipment) partes.push(d.equipment);
  let resumen = partes.join(' · ');
  if (d.items.length) {
    resumen += ': ' + d.items.map((i) => `${i.concepto} $${i.precio.toFixed(2)}`).join(' + ');
  }
  if (d.description) resumen += ` — ${d.description}`;
  return resumen.slice(0, 500);
}
const SQL_REPARACION_CON_FOLIO = `
  SELECT r.*, o.folio AS order_folio FROM reparaciones r
  LEFT JOIN orders o ON o.id = r.order_id`;
async function conTransaccion(fn) {
  if (demoMode()) throw new Error('Sin DATABASE_URL: corre en modo demo local sin base de datos.');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultado = await fn(client);
    await client.query('COMMIT');
    return resultado;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
app.get('/api/reparaciones', async (req, res) => {
  try {
    const r = await query(`${SQL_REPARACION_CON_FOLIO} ORDER BY r.id DESC LIMIT 200`);
    res.json(r.rows);
  } catch (e) { responderError(res, e); }
});
app.post('/api/reparaciones', async (req, res) => {
  try {
    const d = datosReparacion(req.body);
    const creada = await conTransaccion(async (client) => {
      const orden = await client.query(
        `INSERT INTO orders (type, customer_name, customer_phone, description, total, stage, payment_status)
         VALUES ('reparacion',$1,$2,$3,$4,$5,$6) RETURNING *`,
        [d.customer_name, d.customer_phone, descripcionOrdenServicio(d), d.total, d.stage, pagoEnOrden(d.payment_status)]);
      const r = await client.query(
        `INSERT INTO reparaciones (order_id, customer_name, customer_phone, service_type, service_other,
           equipment, description, items, total, stage, payment_status, received_at, promised_at, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14) RETURNING *`,
        [orden.rows[0].id, d.customer_name, d.customer_phone, d.service_type, d.service_other,
         d.equipment, d.description, JSON.stringify(d.items), d.total, d.stage, d.payment_status,
         d.received_at, d.promised_at, d.notes]);
      return { ...r.rows[0], order_folio: orden.rows[0].folio };
    });
    res.status(201).json(creada);
  } catch (e) { responderError(res, e); }
});
app.put('/api/reparaciones/:id', async (req, res) => {
  try {
    const id = idValido(req.params.id);
    const d = datosReparacion(req.body);
    const actualizada = await conTransaccion(async (client) => {
      const actual = await client.query(`SELECT * FROM reparaciones WHERE id=$1 FOR UPDATE`, [id]);
      if (!actual.rows.length) return null;
      let orderId = actual.rows[0].order_id;
      let folio = null;
      if (orderId) {
        const orden = await client.query(
          `UPDATE orders SET type='reparacion', customer_name=$1, customer_phone=$2, description=$3,
             total=$4, stage=$5, payment_status=$6, updated_at=now()
           WHERE id=$7 RETURNING folio`,
          [d.customer_name, d.customer_phone, descripcionOrdenServicio(d), d.total, d.stage, pagoEnOrden(d.payment_status), orderId]);
        if (!orden.rows.length) orderId = null; // la orden ya no existe: se crea una nueva abajo
        else folio = orden.rows[0].folio;
      }
      if (!orderId) {
        const orden = await client.query(
          `INSERT INTO orders (type, customer_name, customer_phone, description, total, stage, payment_status)
           VALUES ('reparacion',$1,$2,$3,$4,$5,$6) RETURNING id, folio`,
          [d.customer_name, d.customer_phone, descripcionOrdenServicio(d), d.total, d.stage, pagoEnOrden(d.payment_status)]);
        orderId = orden.rows[0].id;
        folio = orden.rows[0].folio;
      }
      const r = await client.query(
        `UPDATE reparaciones SET order_id=$1, customer_name=$2, customer_phone=$3, service_type=$4,
           service_other=$5, equipment=$6, description=$7, items=$8::jsonb, total=$9, stage=$10,
           payment_status=$11, received_at=$12, promised_at=$13, notes=$14, updated_at=now()
         WHERE id=$15 RETURNING *`,
        [orderId, d.customer_name, d.customer_phone, d.service_type, d.service_other, d.equipment,
         d.description, JSON.stringify(d.items), d.total, d.stage, d.payment_status,
         d.received_at, d.promised_at, d.notes, id]);
      return { ...r.rows[0], order_folio: folio };
    });
    if (!actualizada) return res.status(404).json({ error: 'Servicio no encontrado.' });
    res.json(actualizada);
  } catch (e) { responderError(res, e); }
});
app.delete('/api/reparaciones/:id', async (req, res) => {
  try {
    const id = idValido(req.params.id);
    const aviso = await conTransaccion(async (client) => {
      const actual = await client.query(
        `SELECT r.customer_name, r.order_id, o.folio FROM reparaciones r
         LEFT JOIN orders o ON o.id = r.order_id WHERE r.id=$1`, [id]);
      if (!actual.rows.length) return null;
      const { customer_name, order_id, folio } = actual.rows[0];
      if (order_id) {
        // Borrar la orden arrastra la tarjeta (FK CASCADE), sus pagos y envíos.
        await client.query(`DELETE FROM orders WHERE id=$1`, [order_id]);
      } else {
        await client.query(`DELETE FROM reparaciones WHERE id=$1`, [id]);
      }
      return `Servicio de ${customer_name} eliminado${folio ? `, junto con su orden ${folio}, sus pagos y envíos` : ''}.`;
    });
    if (!aviso) return res.status(404).json({ error: 'Servicio no encontrado.' });
    res.json({ ok: true, aviso });
  } catch (e) { responderError(res, e); }
});

// --- Inventario propio -----------------------------------------------------
function datosProducto(body) {
  const name = texto(body.name);
  if (!name) throw Object.assign(new Error('Falta el nombre del producto.'), { status: 400 });
  return [
    texto(body.sku), name, texto(body.category), texto(body.brand),
    numero(body.price, 'El precio'), numero(body.cost, 'El costo'),
    entero(body.stock, 'El stock'), entero(body.min_stock, 'El stock mínimo'),
    idOpcional(body.supplier_id),
  ];
}
app.get('/api/products', async (req, res) => {
  try {
    const r = await query(
      `SELECT p.*, s.name AS supplier_name FROM products p
       LEFT JOIN suppliers s ON s.id = p.supplier_id
       ORDER BY p.id DESC LIMIT 200`);
    res.json(r.rows);
  } catch (e) { responderError(res, e); }
});
app.post('/api/products', async (req, res) => {
  try {
    const r = await query(
      `INSERT INTO products (sku, name, category, brand, price, cost, stock, min_stock, supplier_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, datosProducto(req.body));
    res.status(201).json(r.rows[0]);
  } catch (e) { responderError(res, e); }
});
app.put('/api/products/:id', async (req, res) => {
  try {
    const r = await query(
      `UPDATE products SET sku=$1, name=$2, category=$3, brand=$4, price=$5, cost=$6,
         stock=$7, min_stock=$8, supplier_id=$9, updated_at=now()
       WHERE id=$10 RETURNING *`, [...datosProducto(req.body), idValido(req.params.id)]);
    if (!r.rows.length) return res.status(404).json({ error: 'Producto no encontrado.' });
    res.json(r.rows[0]);
  } catch (e) { responderError(res, e); }
});
// Ajuste rápido de stock: delta positivo agrega, negativo quita.
app.post('/api/products/:id/stock', async (req, res) => {
  try {
    const delta = Number(req.body.delta);
    if (!Number.isInteger(delta) || delta === 0) {
      return res.status(400).json({ error: 'Indica cuántas piezas agregar (positivo) o quitar (negativo).' });
    }
    const r = await query(
      `UPDATE products SET stock = stock + $1, updated_at=now()
       WHERE id=$2 AND stock + $1 >= 0 RETURNING *`, [delta, idValido(req.params.id)]);
    if (!r.rows.length) {
      const existe = await query(`SELECT stock FROM products WHERE id=$1`, [idValido(req.params.id)]);
      if (!existe.rows.length) return res.status(404).json({ error: 'Producto no encontrado.' });
      return res.status(400).json({ error: `No alcanza el stock: hay ${existe.rows[0].stock} y quieres quitar ${Math.abs(delta)}.` });
    }
    res.json(r.rows[0]);
  } catch (e) { responderError(res, e); }
});
app.delete('/api/products/:id', async (req, res) => {
  try {
    const r = await query(`DELETE FROM products WHERE id=$1 RETURNING name`, [idValido(req.params.id)]);
    if (!r.rows.length) return res.status(404).json({ error: 'Producto no encontrado.' });
    res.json({ ok: true, aviso: `Producto "${r.rows[0].name}" eliminado del inventario.` });
  } catch (e) { responderError(res, e); }
});

// --- Pagos (con folio de la orden, no el número interno) -------------------
const PAGO_PROVEEDORES = ['mercado_pago', 'stripe', 'tarjeta', 'transferencia', 'efectivo'];
const PAGO_ESTADOS = ['pendiente', 'pagado', 'fallido', 'reembolsado'];
function datosPago(body) {
  return [
    idValido(body.order_id),
    opcion(body.provider, PAGO_PROVEEDORES, 'El proveedor de pago', 'efectivo'),
    texto(body.method),
    numero(body.amount, 'El monto'),
    opcion(body.status, PAGO_ESTADOS, 'El estado del pago', 'pendiente'),
    texto(body.external_reference),
    texto(body.paid_at),
  ];
}
app.get('/api/payments', async (req, res) => {
  try {
    const r = await query(
      `SELECT p.*, o.folio AS order_folio, o.customer_name
       FROM payments p JOIN orders o ON o.id = p.order_id
       ORDER BY p.id DESC LIMIT 200`);
    res.json(r.rows);
  } catch (e) { responderError(res, e); }
});
app.post('/api/payments', async (req, res) => {
  try {
    const datos = datosPago(req.body);
    if (datos[4] === 'pagado' && !datos[6]) datos[6] = new Date().toISOString();
    const r = await query(
      `INSERT INTO payments (order_id, provider, method, amount, status, external_reference, paid_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`, datos);
    res.status(201).json(r.rows[0]);
  } catch (e) { responderError(res, e); }
});
app.put('/api/payments/:id', async (req, res) => {
  try {
    const datos = datosPago(req.body);
    if (datos[4] === 'pagado' && !datos[6]) datos[6] = new Date().toISOString();
    if (datos[4] !== 'pagado') datos[6] = datos[6] || null;
    const r = await query(
      `UPDATE payments SET order_id=$1, provider=$2, method=$3, amount=$4, status=$5,
         external_reference=$6, paid_at=$7
       WHERE id=$8 RETURNING *`, [...datos, idValido(req.params.id)]);
    if (!r.rows.length) return res.status(404).json({ error: 'Pago no encontrado.' });
    res.json(r.rows[0]);
  } catch (e) { responderError(res, e); }
});
app.delete('/api/payments/:id', async (req, res) => {
  try {
    const r = await query(`DELETE FROM payments WHERE id=$1 RETURNING id`, [idValido(req.params.id)]);
    if (!r.rows.length) return res.status(404).json({ error: 'Pago no encontrado.' });
    res.json({ ok: true, aviso: 'Pago eliminado.' });
  } catch (e) { responderError(res, e); }
});

// --- Facturas: registro manual (SAT) o automática vía PAC ------------------
// La app/portal gratuito del SAT no tiene API: no se puede conectar este
// dashboard para que emita solo desde ahí. Aquí se registra la factura ya
// emitida en el SAT (folio, UUID, receptor, total, fecha) para control.
// La emisión automática real requiere un PAC con API (ver README).
const FACTURA_ESTADOS = ['pendiente', 'emitida', 'cancelada', 'error'];
const FACTURA_ORIGENES = ['manual_sat', 'pac', 'manual'];
function datosFactura(body) {
  const folio = texto(body.folio);
  const customer_name = texto(body.customer_name);
  if (!folio) throw Object.assign(new Error('Falta el folio de la factura (el que te dio el SAT o el PAC).'), { status: 400 });
  if (!customer_name) throw Object.assign(new Error('Falta el nombre del receptor.'), { status: 400 });
  return [
    folio,
    idOpcional(body.order_id),
    customer_name,
    texto(body.customer_rfc) ? texto(body.customer_rfc).toUpperCase() : null,
    numero(body.total, 'El total'),
    opcion(body.status, FACTURA_ESTADOS, 'El estado de la factura', 'emitida'),
    texto(body.uuid) ? texto(body.uuid).toUpperCase() : null,
    opcion(body.source, FACTURA_ORIGENES, 'El origen de la factura', 'manual_sat'),
    texto(body.notes),
    texto(body.issued_at),
  ];
}
app.get('/api/invoices', async (req, res) => {
  try {
    const r = await query(
      `SELECT i.*, o.folio AS order_folio FROM invoices i
       LEFT JOIN orders o ON o.id = i.order_id
       ORDER BY i.id DESC LIMIT 200`);
    res.json(r.rows);
  } catch (e) { responderError(res, e); }
});
app.post('/api/invoices', async (req, res) => {
  try {
    const r = await query(
      `INSERT INTO invoices (folio, order_id, customer_name, customer_rfc, total, status, uuid, source, notes, issued_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`, datosFactura(req.body));
    res.status(201).json(r.rows[0]);
  } catch (e) { responderError(res, e); }
});
app.put('/api/invoices/:id', async (req, res) => {
  try {
    const r = await query(
      `UPDATE invoices SET folio=$1, order_id=$2, customer_name=$3, customer_rfc=$4, total=$5,
         status=$6, uuid=$7, source=$8, notes=$9, issued_at=$10
       WHERE id=$11 RETURNING *`, [...datosFactura(req.body), idValido(req.params.id)]);
    if (!r.rows.length) return res.status(404).json({ error: 'Factura no encontrada.' });
    res.json(r.rows[0]);
  } catch (e) { responderError(res, e); }
});
app.delete('/api/invoices/:id', async (req, res) => {
  try {
    const r = await query(`DELETE FROM invoices WHERE id=$1 RETURNING folio`, [idValido(req.params.id)]);
    if (!r.rows.length) return res.status(404).json({ error: 'Factura no encontrada.' });
    res.json({ ok: true, aviso: `Registro de factura ${r.rows[0].folio} eliminado del dashboard (esto no cancela nada en el SAT).` });
  } catch (e) { responderError(res, e); }
});

// --- Envíos ----------------------------------------------------------------
const ENVIO_PAQUETERIAS = ['estafeta', 'fedex', 'redpack', 'dhl', 'otra'];
const ENVIO_ESTADOS = ['pendiente', 'en_transito', 'entregado', 'cancelado', 'devuelto'];
function datosEnvio(body) {
  return [
    idValido(body.order_id),
    opcion(body.carrier, ENVIO_PAQUETERIAS, 'La paquetería', 'estafeta'),
    texto(body.tracking_number),
    texto(body.estimated_time),
    opcion(body.status, ENVIO_ESTADOS, 'El estado del envío', 'pendiente'),
    numero(body.cost, 'El costo del envío'),
    texto(body.destination),
    texto(body.recipient_name),
    texto(body.recipient_phone),
    texto(body.notes),
  ];
}
app.get('/api/shipments', async (req, res) => {
  try {
    const r = await query(
      `SELECT s.*, o.folio AS order_folio, o.customer_name
       FROM shipments s JOIN orders o ON o.id = s.order_id
       ORDER BY s.id DESC LIMIT 200`);
    res.json(r.rows);
  } catch (e) { responderError(res, e); }
});
app.post('/api/shipments', async (req, res) => {
  try {
    const r = await query(
      `INSERT INTO shipments (order_id, carrier, tracking_number, estimated_time, status, cost, destination, recipient_name, recipient_phone, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`, datosEnvio(req.body));
    res.status(201).json(r.rows[0]);
  } catch (e) { responderError(res, e); }
});
app.put('/api/shipments/:id', async (req, res) => {
  try {
    const r = await query(
      `UPDATE shipments SET order_id=$1, carrier=$2, tracking_number=$3, estimated_time=$4, status=$5,
         cost=$6, destination=$7, recipient_name=$8, recipient_phone=$9, notes=$10, updated_at=now()
       WHERE id=$11 RETURNING *`, [...datosEnvio(req.body), idValido(req.params.id)]);
    if (!r.rows.length) return res.status(404).json({ error: 'Envío no encontrado.' });
    res.json(r.rows[0]);
  } catch (e) { responderError(res, e); }
});
app.delete('/api/shipments/:id', async (req, res) => {
  try {
    const r = await query(`DELETE FROM shipments WHERE id=$1 RETURNING id`, [idValido(req.params.id)]);
    if (!r.rows.length) return res.status(404).json({ error: 'Envío no encontrado.' });
    res.json({ ok: true, aviso: 'Envío eliminado.' });
  } catch (e) { responderError(res, e); }
});

// Listas restantes de solo lectura (proveedores, conexiones, etc.)
app.get('/api/:resource', async (req, res) => {
  try {
    const r = await query(`SELECT * FROM ${table(req.params.resource)} ORDER BY id DESC LIMIT 100`);
    res.json(r.rows);
  } catch (e) { responderError(res, e); }
});

// Marcar un pago como pagado. En modo prueba NO genera un cargo real.
// La factura queda en "pendiente" si falta RFC del negocio o PAC.
app.post('/api/payments/:id/marcar-pagado', async (req, res) => {
  try {
    const pago = await query(`UPDATE payments SET status='pagado', paid_at=now() WHERE id=$1 RETURNING *`, [req.params.id]);
    if (!pago.rows.length) return res.status(404).json({ error: 'Pago no encontrado.' });
    const p = pago.rows[0];
    await query(`UPDATE orders SET payment_status='pagado' WHERE id=$1`, [p.order_id]);
    const order = await query(`SELECT * FROM orders WHERE id=$1`, [p.order_id]);
    const o = order.rows[0];
    const puedeFacturar = Boolean(process.env.BUSINESS_RFC && process.env.FACTURAMA_USER);
    // No duplicar: si este pago ya generó factura, se devuelve esa.
    let fac = await query(`SELECT * FROM invoices WHERE payment_id=$1 ORDER BY id DESC LIMIT 1`, [p.id]);
    if (!fac.rows.length) {
      const folio = `FAC-${String(p.id).padStart(4, '0')}`;
      fac = await query(
        `INSERT INTO invoices (folio, order_id, payment_id, customer_name, customer_rfc, total, status, source, issued_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
        [folio, p.order_id, p.id, o.customer_name, o.customer_rfc || null, p.amount,
         puedeFacturar ? 'emitida' : 'pendiente', puedeFacturar ? 'pac' : 'manual_sat',
         puedeFacturar ? new Date().toISOString() : null]);
    }
    res.json({
      pago: p,
      factura: fac.rows[0],
      aviso: puedeFacturar
        ? 'En producción, aquí se llamaría al PAC para timbrar. Con claves de prueba, queda registrada como emitida de prueba.'
        : 'Factura en pendiente: falta BUSINESS_RFC y/o claves del PAC. No se timbró nada.',
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Sincronización de proveedores: sin claves, devuelve el aviso y no inventa stock.
app.post('/api/suppliers/:id/sync', async (req, res) => {
  const map = { syscom: 'SYSCOM_API_KEY', cva: 'CVA_API_KEY', ingram: 'INGRAM_API_KEY', compusoluciones: 'COMPUSOLUCIONES_API_KEY' };
  try {
    const s = await query(`SELECT * FROM suppliers WHERE id=$1`, [req.params.id]);
    if (!s.rows.length) return res.status(404).json({ error: 'Proveedor no encontrado.' });
    const key = map[s.rows[0].code];
    if (!key || !process.env[key]) {
      return res.json({ ok: false, proveedor: s.rows[0].name, aviso: `Sin conectar: falta ${key || 'la clave del proveedor'} en las variables de entorno.` });
    }
    await query(`UPDATE suppliers SET status='conectado', last_sync_at=now() WHERE id=$1`, [req.params.id]);
    res.json({ ok: true, proveedor: s.rows[0].name, aviso: 'Conectado. Aquí se llamaría a la API real del proveedor para actualizar supplier_products.' });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
ensureSchema().finally(() => {
  app.listen(PORT, () => {
    warnAuthConfig();
    console.log(`Dashboard ARMA en puerto ${PORT} — modo ${demoMode() ? 'demo (sin base de datos)' : 'con base de datos'}`);
  });
});
