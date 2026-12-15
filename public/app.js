// Dashboard ARMA — frontend mínimo. Lee la API del mismo servidor.
let tab = 'orders';
let currentRole = null;
const titles = { orders: 'Órdenes', products: 'Inventario propio', payments: 'Pagos', invoices: 'Facturas', shipments: 'Envíos', suppliers: 'Proveedores', integrations: 'Conexiones' };
function requireLogin(r) { if (r.status === 401) { location.href = '/login'; throw new Error('Sesión vencida. Inicia sesión otra vez.'); } return r; }

async function loadMe() {
  try {
    const r = requireLogin(await fetch('/api/me'));
    const me = await r.json();
    currentRole = me.role;
    const badge = document.getElementById('role-badge');
    if (me.role === 'guest') {
      badge.textContent = 'Invitado · solo lectura';
      badge.classList.add('guest');
      document.getElementById('readonly-notice').hidden = false;
      // Ocultar acciones de escritura; el servidor además rechaza con 403.
      const panel = document.getElementById('new-order-panel');
      if (panel) panel.hidden = true;
    } else {
      badge.textContent = 'Admin';
      badge.classList.remove('guest');
    }
  } catch (e) { /* requireLogin ya redirige si la sesión venció */ }
}
const money = (n) => '$' + Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2 });

async function loadSummary() {
  try {
    const r = requireLogin(await fetch('/api/summary'));
    const d = await r.json();
    if (d.error) throw new Error(d.error);
    document.getElementById('ventas').textContent = money(d.ventas_pagadas);
    document.getElementById('abiertas').textContent = d.ordenes_abiertas;
    document.getElementById('listas').textContent = d.listas_para_entregar;
    document.getElementById('stock').textContent = d.stock_bajo;
    document.getElementById('notice').textContent = 'Conectado a la base de datos. Los pagos y la facturación siguen en prueba hasta configurar las claves reales.';
    document.getElementById('mode').textContent = 'En vivo';
  } catch (e) {
    document.getElementById('panel').innerHTML = '<p>Sin base de datos todavía. Sigue el README: crea la base en Render y aplica db/schema.sql + db/seed.sql.</p>';
  }
}

async function loadTab() {
  document.getElementById('panel-title').textContent = titles[tab];
  const el = document.getElementById('panel');
  try {
    const r = requireLogin(await fetch('/api/' + tab));
    const rows = await r.json();
    if (!rows.length) { el.innerHTML = '<p>Sin registros.</p>'; return; }
    const keys = Object.keys(rows[0]).filter((k) => !['created_at', 'updated_at'].includes(k));
    el.innerHTML = '<table><thead><tr>' + keys.map((k) => `<th>${k}</th>`).join('') + '</tr></thead><tbody>' +
      rows.map((row) => '<tr>' + keys.map((k) => `<td>${row[k] == null ? '—' : row[k]}</td>`).join('') + '</tr>').join('') + '</tbody></table>';
  } catch (e) { el.innerHTML = '<p>Error al cargar: ' + e.message + '</p>'; }
}

document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.tabs button').forEach((x) => x.classList.remove('active'));
  b.classList.add('active'); tab = b.dataset.tab; loadTab();
}));

document.getElementById('order-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  data.total = Number(data.total || 0);
  const r = requireLogin(await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }));
  const out = await r.json();
  if (r.status === 403) { alert(out.error || 'Usuario invitado: solo lectura.'); return; }
  if (out.error) { alert(out.error); return; }
  e.target.reset(); loadMe(); loadSummary(); loadTab();
});

loadMe(); loadSummary(); loadTab();
