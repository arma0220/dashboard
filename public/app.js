// Dashboard ARMA — frontend mínimo. Lee la API del mismo servidor.
let tab = 'orders';
const titles = { orders: 'Órdenes', products: 'Inventario propio', payments: 'Pagos', invoices: 'Facturas', shipments: 'Envíos', suppliers: 'Proveedores', integrations: 'Conexiones' };
const money = (n) => '$' + Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2 });
function escapeHtml(value) { return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\"', '&quot;').replaceAll("'", '&#39;'); }

async function loadSummary() {
  try {
    const r = await fetch('/api/summary');
    const d = await r.json();
    if (d.error) throw new Error(d.error);
    document.getElementById('ventas').textContent = money(d.ventas_pagadas);
    document.getElementById('abiertas').textContent = d.ordenes_abiertas;
    document.getElementById('listas').textContent = d.listas_para_entregar;
    document.getElementById('stock').textContent = d.stock_bajo;
    document.getElementById('notice').textContent = 'Conectado a PostgreSQL. Pagos, envíos y facturación requieren integrar sus servicios antes de operar.';
    document.getElementById('mode').textContent = 'En vivo';
  } catch (e) {
    document.getElementById('panel').innerHTML = '<p>No se pudo conectar con PostgreSQL. Revisa el estado del servicio y los registros de Render.</p>';
  }
}

async function loadTab() {
  document.getElementById('panel-title').textContent = titles[tab];
  const el = document.getElementById('panel');
  try {
    const r = await fetch('/api/' + tab);
    const rows = await r.json();
    if (!rows.length) { el.innerHTML = '<p>Sin registros.</p>'; return; }
    const keys = Object.keys(rows[0]).filter((k) => !['created_at', 'updated_at'].includes(k));
    el.innerHTML = '<table><thead><tr>' + keys.map((k) => `<th>${escapeHtml(k)}</th>`).join('') + '</tr></thead><tbody>' +
      rows.map((row) => '<tr>' + keys.map((k) => `<td>${row[k] == null ? '—' : escapeHtml(row[k])}</td>`).join('') + '</tr>').join('') + '</tbody></table>';
  } catch (e) { el.textContent = 'Error al cargar: ' + e.message; }
}

document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.tabs button').forEach((x) => x.classList.remove('active'));
  b.classList.add('active'); tab = b.dataset.tab; loadTab();
}));

document.getElementById('order-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  data.total = Number(data.total || 0);
  const r = await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const out = await r.json();
  if (out.error) { alert(out.error); return; }
  e.target.reset(); loadSummary(); loadTab();
});

loadSummary(); loadTab();
