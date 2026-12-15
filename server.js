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

// Listas genéricas (solo lectura / alta simple)
app.get('/api/:resource', async (req, res) => {
  try {
    const r = await query(`SELECT * FROM ${table(req.params.resource)} ORDER BY id DESC LIMIT 100`);
    res.json(r.rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/orders', async (req, res) => {
  const { type = 'venta', customer_name, customer_phone, customer_email, customer_rfc, description, total = 0 } = req.body;
  if (!customer_name) return res.status(400).json({ error: 'Falta el nombre del cliente.' });
  try {
    const r = await query(
      `INSERT INTO orders (type, customer_name, customer_phone, customer_email, customer_rfc, description, total)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [type, customer_name, customer_phone, customer_email, customer_rfc, description, total]);
    res.status(201).json(r.rows[0]);
  } catch (e) { res.status(500).json({ error: e.message }); }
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
    const folio = `FAC-${String(p.id).padStart(4, '0')}`;
    const fac = await query(
      `INSERT INTO invoices (folio, order_id, payment_id, customer_name, customer_rfc, total, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [folio, p.order_id, p.id, o.customer_name, o.customer_rfc || null, p.amount, puedeFacturar ? 'emitida' : 'pendiente']);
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
app.listen(PORT, () => {
  warnAuthConfig();
  console.log(`Dashboard ARMA en puerto ${PORT} — modo ${demoMode() ? 'demo (sin base de datos)' : 'con base de datos'}`);
});
