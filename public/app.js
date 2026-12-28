// Dashboard ARMA — frontend en español.
// Tablas sin columna ID, con editar/eliminar para el admin.
// El invitado solo ve: no se le muestran botones de escritura y el
// servidor además rechaza cualquier escritura suya con 403.
let tab = 'orders';
let currentRole = null;
let rowsCache = [];
let ordersCache = [];
let suppliersCache = [];
let editingId = null;

const titles = {
  orders: 'Órdenes', reparaciones: 'Reparaciones', products: 'Inventario propio', payments: 'Pagos',
  invoices: 'Facturas', shipments: 'Envíos', suppliers: 'Proveedores',
  integrations: 'Conexiones',
};
const esAdmin = () => currentRole === 'admin';
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '$' + Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2 });
const fecha = (v) => {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? esc(v) : d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });
};
const fechaDia = (v) => {
  if (!v) return '—';
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return fecha(v);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    .toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });
};
const fechaHora = (v) => {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? esc(v) : d.toLocaleString('es-MX', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

// Valores en español legible (en la base van en código).
const VALORES = {
  type: { venta: 'Venta', reparacion: 'Reparación', cotizacion: 'Cotización' },
  stage: { nueva: 'Nueva', diagnostico: 'Diagnóstico', en_reparacion: 'En reparación', lista: 'Lista para entregar', entregada: 'Entregada', cancelada: 'Cancelada' },
  payment_status: { pendiente: 'Pendiente', pagado: 'Pagado', parcial: 'Parcial', anticipo: 'Anticipo', cancelado: 'Cancelado' },
  service_type: { mantenimiento: 'Mantenimiento', reparacion: 'Reparación', diagnostico: 'Diagnóstico', instalacion: 'Instalación', otro: 'Otro' },
  provider: { mercado_pago: 'Mercado Pago', stripe: 'Stripe', tarjeta: 'Tarjeta', transferencia: 'Transferencia', efectivo: 'Efectivo', estafeta: 'Estafeta', fedex: 'FedEx', redpack: 'Redpack', dhl: 'DHL', facturama: 'Facturama (PAC)', syscom: 'Syscom', cva: 'Grupo CVA', ingram: 'Ingram Micro', compusoluciones: 'CompuSoluciones' },
  status: { pendiente: 'Pendiente', pagado: 'Pagado', fallido: 'Fallido', reembolsado: 'Reembolsado', emitida: 'Emitida', cancelada: 'Cancelada', error: 'Error', en_transito: 'En tránsito', entregado: 'Entregado', cancelado: 'Cancelado', devuelto: 'Devuelto', sin_conectar: 'Sin conectar', conectado: 'Conectado' },
  carrier: { estafeta: 'Estafeta', fedex: 'FedEx', redpack: 'Redpack', dhl: 'DHL', otra: 'Otra' },
  source: { manual_sat: 'Manual (app/portal SAT)', pac: 'Automática (PAC)', manual: 'Manual' },
  kind: { pago: 'Pagos', envio: 'Envíos', facturacion: 'Facturación', proveedor: 'Proveedor' },
  mode: { prueba: 'Prueba', produccion: 'Producción' },
};
const valor = (campo, v) => (v == null || v === '' ? '—' : esc((VALORES[campo] && VALORES[campo][v]) || v));
const badge = (campo, v) => `<span class="status status-${esc(v || '')}">${valor(campo, v)}</span>`;

// Descripción en forma de lista (solo vista; el texto guardado no cambia).
// Separa conceptos cuando vienen con " + " (órdenes vinculadas de
// Reparaciones: "Mantenimiento · laptop: antivirus $100.00 + office
// $100.00 + limpieza $100.00"), por saltos de línea, o por comas si hay
// 3 o más conceptos ("limpieza, cambio de batería, antivirus,
// paquetería"). Sin separadores claros devuelve un solo renglón, para
// no partir texto normal ni montos como $1,248.00.
function descripcionEnLista(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return [];
  let partes;
  if (/\s\+\s/.test(t)) partes = t.split(/\s\+\s/);
  else if (/\n/.test(t)) partes = t.split(/\n+/);
  else if ((t.match(/,\s+(?=[A-Za-zÁÉÍÓÚÜÑáéíóúüñ])/g) || []).length >= 2) {
    partes = t.split(/,\s+(?=[A-Za-zÁÉÍÓÚÜÑáéíóúüñ])/);
  } else partes = [t];
  partes = partes.map((p) => p.trim().replace(/[.;]+$/, '')).filter(Boolean);
  // "Mantenimiento · laptop: antivirus $100.00" -> encabezado y concepto
  // en renglones separados, para que cada concepto se vea en su línea.
  if (partes.length > 1) {
    const m = partes[0].match(/^(.+?):\s+(.+)$/);
    if (m && m[1].length <= 60) partes = [m[1].trim(), m[2].trim(), ...partes.slice(1)];
  }
  return partes;
}
function descripcionListaHtml(texto, clase) {
  const items = descripcionEnLista(texto);
  if (!items.length) return '—';
  if (items.length === 1) return esc(items[0]);
  return `<ul class="${clase || 'desc-lista'}">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
}
// Vista previa en lista debajo del recuadro grande de descripción.
function descripcionPreviewHtml(texto) {
  const items = descripcionEnLista(texto);
  if (items.length < 2) {
    return '<span class="desc-preview-ayuda">Escribe un concepto por renglón, o sepáralos con + , para verlos aquí en lista.</span>';
  }
  return '<span class="desc-preview-titulo">Vista en lista</span>'
    + `<ul class="desc-lista">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
}
function actualizarVistaDescripcion(textarea) {
  const contenedor = textarea.closest('label');
  const preview = contenedor && contenedor.querySelector('[data-desc-preview]');
  if (preview) preview.innerHTML = descripcionPreviewHtml(textarea.value);
}

// --- Órdenes: descripción por renglones Servicio | Costo ------------------
// El control principal al agregar/editar una orden es por renglones,
// como los conceptos de Reparaciones: servicio en una columna y costo
// en otra, con el total sumado en vivo. Al guardar se reconstruye la
// descripción en el formato de siempre ("Encabezado: servicio $costo +
// servicio $costo — nota"), así no se rompen los datos existentes ni
// la orden vinculada de Reparaciones.
const SERVICIOS_COMUNES = [
  'Limpieza', 'Cambio de batería', 'Antivirus', 'Paquetería', 'Office',
  'Memoria RAM', 'Diagnóstico', 'Mantenimiento', 'Formateo',
  'Instalación de Windows', 'Disco SSD', 'Pantalla', 'Teclado',
  'Fuente de poder', 'Respaldo de archivos',
];
const datalistServicios = () => '<datalist id="servicios-comunes">'
  + SERVICIOS_COMUNES.map((s) => `<option value="${esc(s)}"></option>`).join('') + '</datalist>';

// Separa una descripción guardada en encabezado, renglones
// servicio/costo y nota libre, sin perder texto:
// "Mantenimiento · laptop: antivirus $100.00 + office $100.00 — trae
// cargador" -> encabezado "Mantenimiento · laptop", renglones
// antivirus/100 y office/100, nota "trae cargador". Una descripción
// sin precios (ej. venta o texto corrido) queda como nota libre y el
// total se sigue editando a mano.
function parseDescripcionConceptos(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return { encabezado: '', conceptos: [], nota: '' };
  let cuerpo = t;
  let nota = '';
  const corteNota = cuerpo.lastIndexOf(' — ');
  if (corteNota > 0 && /\$\s*[\d,]+(?:\.\d{1,2})?\s*$/.test(cuerpo.slice(0, corteNota))) {
    nota = cuerpo.slice(corteNota + 3).trim();
    cuerpo = cuerpo.slice(0, corteNota).trim();
  }
  let segmentos;
  let separador = 'ninguno';
  if (/\s\+\s/.test(cuerpo)) { segmentos = cuerpo.split(/\s\+\s/); separador = 'mas'; }
  else if (/\n/.test(cuerpo)) { segmentos = cuerpo.split(/\n+/); separador = 'lineas'; }
  else if ((cuerpo.match(/,\s+(?=[A-Za-zÁÉÍÓÚÜÑáéíóúüñ])/g) || []).length >= 2
    || ((cuerpo.match(/,\s+(?=[A-Za-zÁÉÍÓÚÜÑáéíóúüñ][^,]*\$\s*[\d,]+)/g) || []).length >= 1
      && /\$\s*[\d,]+(?:\.\d{1,2})?/.test(cuerpo))) {
    segmentos = cuerpo.split(/,\s+(?=[A-Za-zÁÉÍÓÚÜÑáéíóúüñ])/);
    separador = 'comas';
  } else segmentos = [cuerpo];
  segmentos = segmentos.map((s) => s.trim()).filter(Boolean);

  let encabezado = '';
  const mEncabezado = segmentos[0] && segmentos[0].match(/^(.+?):\s+(.+)$/);
  if (mEncabezado && mEncabezado[1].length <= 60
    && (segmentos.length > 1 || /\$\s*[\d,]+(?:\.\d{1,2})?\s*$/.test(mEncabezado[2]))) {
    encabezado = mEncabezado[1].trim();
    segmentos = [mEncabezado[2].trim(), ...segmentos.slice(1)];
  }
  const conceptos = segmentos.map((seg) => {
    const m = seg.match(/^(.*?)\s*\$\s*([\d,]+(?:\.\d{1,2})?)$/);
    if (m && m[1].trim()) {
      return { servicio: m[1].trim(), costo: m[2].replace(/,/g, '') };
    }
    return { servicio: seg, costo: '' };
  });
  const conCosto = conceptos.filter((c) => c.costo !== '');
  // Sin encabezado se exigen 2+ renglones con costo para tratarlo como
  // conceptos; un solo texto con precio (ej. una venta) queda como nota.
  if (!encabezado && conCosto.length < 2
    && !(conCosto.length === 0 && conceptos.length >= 2 && separador !== 'mas')) {
    return { encabezado: '', conceptos: [], nota: t };
  }
  if (!conCosto.length && conceptos.length < 2) return { encabezado: '', conceptos: [], nota: t };
  return { encabezado, conceptos, nota };
}
function construirDescripcionOrden(encabezado, conceptos, nota) {
  const segmentos = conceptos.map((c) => (c.costo === '' || c.costo == null
    ? c.servicio : `${c.servicio} $${Number(c.costo).toFixed(2)}`));
  let descripcion = encabezado && segmentos.length
    ? `${encabezado}: ${segmentos.join(' + ')}`
    : (segmentos.join(' + ') || encabezado || '');
  if (nota) descripcion = descripcion ? `${descripcion} — ${nota}` : nota;
  return descripcion;
}
function renglonServicioCosto(concepto) {
  return `<div class="orden-item-row">
    <input class="orden-servicio" type="text" list="servicios-comunes"
      placeholder="Servicio (ej. Limpieza)" value="${esc(concepto ? concepto.servicio : '')}">
    <input class="orden-costo" type="number" step="0.01" min="0"
      placeholder="0.00" value="${concepto ? esc(concepto.costo) : ''}">
    <button type="button" class="btn-mini btn-peligro" data-action="orden-item-quitar" title="Quitar renglón">✕</button>
  </div>`;
}
function conceptosOrdenEnFormulario(form) {
  return [...form.querySelectorAll('.orden-item-row')].map((renglon) => ({
    servicio: renglon.querySelector('.orden-servicio').value.trim(),
    costo: renglon.querySelector('.orden-costo').value.trim(),
  })).filter((c) => c.servicio || c.costo !== '');
}
// Suma en vivo de los costos. Si hay costos capturados, el Total MXN
// se actualiza solo y queda bloqueado; sin costos (ej. una venta) el
// total se edita a mano como antes. Al precargar una orden cuyo total
// guardado no coincide con la suma, no se pisa ese total hasta que el
// usuario toque un costo o quite un renglón.
function actualizarTotalOrden(forzarAuto) {
  const form = document.getElementById('crud-form');
  if (!form) return;
  const sumaEl = form.querySelector('#orden-suma');
  const totalInput = form.querySelector('[data-total-orden]');
  if (!sumaEl || !totalInput) return;
  let suma = 0;
  let hayCosto = false;
  form.querySelectorAll('.orden-costo').forEach((input) => {
    if (input.value.trim() === '') return;
    hayCosto = true;
    const n = Number(input.value);
    if (Number.isFinite(n) && n > 0) suma += n;
  });
  suma = Math.round(suma * 100) / 100;
  sumaEl.textContent = money(suma);
  const ayuda = form.querySelector('#total-ayuda');
  if (hayCosto && (forzarAuto || totalInput.dataset.autoTotal === '1')) {
    totalInput.value = suma.toFixed(2);
    totalInput.readOnly = true;
    totalInput.dataset.autoTotal = '1';
    if (ayuda) ayuda.textContent = 'Se calcula solo sumando los costos de arriba.';
  } else if (!hayCosto) {
    totalInput.readOnly = false;
    totalInput.dataset.autoTotal = '0';
    if (ayuda) ayuda.textContent = 'Sin costos por servicio, escribe el total a mano.';
  } else {
    totalInput.readOnly = false;
    if (ayuda) ayuda.textContent = `La suma de servicios es ${money(suma)}; el total guardado se conserva hasta que edites un costo.`;
  }
}

// Columnas visibles por pestaña (sin ID; el estado de pago va temprano
// en Órdenes para que no se pierda de vista).
const COLUMNAS = {
  orders: [
    ['folio', 'Folio'], ['customer_name', 'Cliente'],
    ['type', 'Tipo', (r) => valor('type', r.type)],
    ['description', 'Descripción', (r) => descripcionListaHtml(r.description, 'desc-lista desc-lista-tabla'), 'col-descripcion'],
    ['total', 'Total', (r) => money(r.total)],
    ['stage', 'Etapa', (r) => badge('stage', r.stage)],
    ['payment_status', 'Estado de pago', (r) => badge('payment_status', r.payment_status)],
    ['customer_phone', 'Teléfono / WhatsApp'], ['customer_email', 'Correo'],
    ['customer_rfc', 'RFC del cliente'],
  ],
  products: [
    ['sku', 'SKU'], ['name', 'Producto'], ['category', 'Categoría'], ['brand', 'Marca'],
    ['price', 'Precio', (r) => money(r.price)], ['cost', 'Costo', (r) => money(r.cost)],
    ['stock', 'Stock', (r) => (Number(r.stock) <= Number(r.min_stock) ? `<strong class="stock-bajo">${esc(r.stock)} ⚠</strong>` : esc(r.stock))],
    ['min_stock', 'Stock mínimo'], ['supplier_name', 'Proveedor'],
  ],
  payments: [
    ['order_folio', 'Folio de la orden'], ['customer_name', 'Cliente'],
    ['provider', 'Proveedor', (r) => valor('provider', r.provider)],
    ['method', 'Método'], ['amount', 'Monto', (r) => money(r.amount)],
    ['status', 'Estado', (r) => badge('status', r.status)],
    ['external_reference', 'Referencia externa'],
    ['paid_at', 'Fecha de pago', (r) => fechaHora(r.paid_at)],
  ],
  invoices: [
    ['folio', 'Folio'], ['uuid', 'UUID / folio fiscal'], ['order_folio', 'Orden'],
    ['customer_name', 'Receptor'], ['customer_rfc', 'RFC del receptor'],
    ['total', 'Total', (r) => money(r.total)],
    ['status', 'Estado', (r) => badge('status', r.status)],
    ['source', 'Origen', (r) => valor('source', r.source)],
    ['issued_at', 'Fecha de emisión', (r) => fecha(r.issued_at)],
    ['notes', 'Notas'],
  ],
  shipments: [
    ['order_folio', 'Folio de la orden'], ['customer_name', 'Cliente'],
    ['carrier', 'Paquetería', (r) => valor('carrier', r.carrier)],
    ['tracking_number', 'Número de guía'], ['estimated_time', 'Tiempo estimado'],
    ['status', 'Estado', (r) => badge('status', r.status)],
    ['cost', 'Costo', (r) => money(r.cost)],
    ['destination', 'Destino'], ['recipient_name', 'Recibe'], ['recipient_phone', 'Teléfono'],
  ],
  suppliers: [
    ['name', 'Proveedor'], ['code', 'Código'],
    ['status', 'Estado', (r) => badge('status', r.status)],
    ['last_sync_at', 'Última sincronización', (r) => fechaHora(r.last_sync_at)],
  ],
  integrations: [
    ['name', 'Servicio'],
    ['provider', 'Proveedor', (r) => valor('provider', r.provider)],
    ['kind', 'Tipo', (r) => valor('kind', r.kind)],
    ['status', 'Estado', (r) => badge('status', r.status)],
    ['mode', 'Modo', (r) => valor('mode', r.mode)],
    ['last_checked_at', 'Última revisión', (r) => fechaHora(r.last_checked_at)],
  ],
};

// Formularios de alta/edición por módulo (solo admin).
const opcionesDe = (mapa) => Object.entries(mapa).map(([v, t]) => [v, t]);
const CAMPOS = {
  orders: {
    agregar: 'Agregar orden', singular: 'la orden',
    campos: [
      ['type', 'Tipo', 'select', opcionesDe(VALORES.type)],
      ['customer_name', 'Nombre del cliente', 'text', null, true],
      ['customer_phone', 'Teléfono / WhatsApp', 'tel'],
      ['customer_email', 'Correo', 'email'],
      ['customer_rfc', 'RFC del cliente', 'text'],
      ['description', 'Descripción por servicios', 'conceptos-orden'],
      ['total', 'Total MXN', 'number'],
      ['stage', 'Etapa', 'select', opcionesDe(VALORES.stage)],
      ['payment_status', 'Estado de pago', 'select', opcionesDe(VALORES.payment_status)],
    ],
  },
  products: {
    agregar: 'Agregar producto', singular: 'el producto',
    campos: [
      ['sku', 'SKU', 'text'], ['name', 'Producto', 'text', null, true],
      ['category', 'Categoría', 'text'], ['brand', 'Marca', 'text'],
      ['price', 'Precio MXN', 'number'], ['cost', 'Costo MXN', 'number'],
      ['stock', 'Stock (piezas)', 'number'], ['min_stock', 'Stock mínimo', 'number'],
      ['supplier_id', 'Proveedor', 'select-proveedor'],
    ],
  },
  payments: {
    agregar: 'Registrar pago', singular: 'el pago',
    campos: [
      ['order_id', 'Orden', 'select-orden', null, true],
      ['provider', 'Proveedor', 'select', opcionesDe({ mercado_pago: 'Mercado Pago', stripe: 'Stripe', tarjeta: 'Tarjeta', transferencia: 'Transferencia', efectivo: 'Efectivo' })],
      ['method', 'Método (ej. Link de pago, SPEI, efectivo en tienda)', 'text'],
      ['amount', 'Monto MXN', 'number', null, true],
      ['status', 'Estado', 'select', opcionesDe({ pendiente: 'Pendiente', pagado: 'Pagado', fallido: 'Fallido', reembolsado: 'Reembolsado' })],
      ['external_reference', 'Referencia externa', 'text'],
      ['paid_at', 'Fecha de pago', 'datetime-local'],
    ],
  },
  invoices: {
    agregar: 'Registrar factura', singular: 'el registro de factura',
    campos: [
      ['folio', 'Folio de la factura', 'text', null, true],
      ['uuid', 'UUID / folio fiscal (del SAT o del PAC)', 'text'],
      ['order_id', 'Orden relacionada', 'select-orden'],
      ['customer_name', 'Nombre del receptor', 'text', null, true],
      ['customer_rfc', 'RFC del receptor', 'text'],
      ['total', 'Total MXN', 'number', null, true],
      ['issued_at', 'Fecha de emisión', 'date'],
      ['status', 'Estado', 'select', opcionesDe({ emitida: 'Emitida', pendiente: 'Pendiente', cancelada: 'Cancelada', error: 'Error' })],
      ['source', 'Origen', 'select', opcionesDe(VALORES.source)],
      ['notes', 'Notas', 'text'],
    ],
  },
  shipments: {
    agregar: 'Agregar envío', singular: 'el envío',
    campos: [
      ['order_id', 'Orden', 'select-orden', null, true],
      ['carrier', 'Paquetería', 'select', opcionesDe(VALORES.carrier)],
      ['tracking_number', 'Número de guía', 'text'],
      ['estimated_time', 'Tiempo estimado (ej. 2 a 3 días hábiles)', 'text'],
      ['status', 'Estado', 'select', opcionesDe({ pendiente: 'Pendiente', en_transito: 'En tránsito', entregado: 'Entregado', cancelado: 'Cancelado', devuelto: 'Devuelto' })],
      ['cost', 'Costo del envío MXN', 'number'],
      ['destination', 'Destino (ciudad / dirección)', 'text'],
      ['recipient_name', 'Nombre de quien recibe', 'text'],
      ['recipient_phone', 'Teléfono de quien recibe', 'tel'],
      ['notes', 'Notas', 'text'],
    ],
  },
};

// --- Guías dentro del dashboard -------------------------------------------
const GUIA_FACTURAS = `
<div class="guide">
  <h3>Cómo facturar: app del SAT vs. facturación automática</h3>
  <p><strong>La app / portal gratuito del SAT no tiene API</strong>, así que este dashboard
  <strong>no se puede conectar a ella para emitir solo</strong>. Ningún sistema puede hacerlo por esa vía.</p>
  <div class="guide-grid">
    <div class="guide-card">
      <h4>Opción A — Hoy, con tu app del SAT (registro manual)</h4>
      <ol>
        <li>Emite la factura como ya lo haces, en la app o portal del SAT.</li>
        <li>Aquí pulsa <strong>Registrar factura</strong> y captura folio, UUID/folio fiscal,
        RFC y nombre del receptor, total, fecha y la orden relacionada.</li>
        <li>Queda tu control en un solo lugar. Borrar un registro aquí <em>no</em> cancela nada en el SAT.</li>
      </ol>
    </div>
    <div class="guide-card">
      <h4>Opción B — Automática de verdad, vía un PAC con API</h4>
      <p>Contrata un PAC (por ejemplo Facturama, SW sapien o Finkok). Necesitas:</p>
      <ul>
        <li>Tu <strong>RFC</strong> activo para facturar y tu <strong>CSD</strong> (certificado y llave, con su contraseña) cargado en el PAC.</li>
        <li>Cuenta del PAC con <strong>usuario y contraseña de API</strong> y folios/timbres comprados.</li>
        <li>Serie y folios que vas a usar, y régimen fiscal y código postal del emisor.</li>
      </ul>
      <p>Esas llaves van en <strong>Render &gt; dashboard-arma &gt; Environment</strong>
      (<code>BUSINESS_RFC</code>, <code>FACTURAMA_USER</code>, <code>FACTURAMA_PASSWORD</code>,
      <code>FACTURAMA_API_URL</code>), nunca en GitHub. Primero en modo prueba; ya conectado,
      al marcar un pago como pagado se timbra la factura con su UUID.</p>
    </div>
  </div>
</div>`;

const GUIA_PROVEEDORES = `
<div class="guide">
  <h3>Cómo conectar un proveedor</h3>
  <p>Para Syscom, Grupo CVA, Ingram Micro y CompuSoluciones el camino es el mismo.
  Sin sus llaves, el botón <strong>Sincronizar</strong> solo avisa “Sin conectar” y no inventa stock.</p>
  <ol>
    <li><strong>Cuenta de distribuidor vigente</strong> con ese proveedor (alta como cliente/mayorista, con tu RFC).</li>
    <li>Pide a tu ejecutivo o en su portal acceso a la <strong>API / catálogo en línea</strong>:
    normalmente te dan un <strong>usuario</strong> y una <strong>API key / token</strong> (a veces también URL base).</li>
    <li>Pega esas llaves en <strong>Render &gt; dashboard-arma &gt; Environment</strong>, nunca en GitHub:
      <code>SYSCOM_API_KEY</code> + <code>SYSCOM_API_USER</code>,
      <code>CVA_API_KEY</code> + <code>CVA_API_USER</code>,
      <code>INGRAM_API_KEY</code> + <code>INGRAM_API_USER</code>,
      <code>COMPUSOLUCIONES_API_KEY</code> + <code>COMPUSOLUCIONES_API_USER</code>.</li>
    <li>Redespliega y pulsa <strong>Sincronizar</strong> aquí. El catálogo del proveedor
    (precio y stock <em>de ellos</em>) se guarda aparte; no es tu stock propio.</li>
  </ol>
  <p>No compartas esas llaves por WhatsApp ni correo sin cifrar, y no subas tu <code>.env</code> a GitHub.</p>
</div>`;

const GUIA_CONEXIONES = `
<div class="guide">
  <h3>Guía de conexiones: qué necesitas para cada una</h3>
  <p>Regla general: <strong>todas las llaves van en Render &gt; dashboard-arma &gt; Environment</strong>
  (Add Environment Variable), <strong>nunca en GitHub ni en el código</strong>. Después de pegarlas,
  redespliega. Empieza siempre en <strong>modo prueba</strong> y pasa a producción cuando la prueba funcione.
  Nada de esto está conectado hasta que pongas tus llaves reales.</p>
  <div class="guide-grid">
    <div class="guide-card"><h4>Mercado Pago (cobros)</h4>
      <p><strong>Necesitas:</strong> cuenta de Mercado Pago a tu nombre/negocio, verificada.</p>
      <p><strong>Datos:</strong> en developers.mercadopago.com &gt; Tus credenciales:
      <strong>Access Token</strong> y <strong>Public Key</strong> (primero los de prueba).</p>
      <p><strong>En Render:</strong> <code>MERCADO_PAGO_ACCESS_TOKEN</code>, <code>MERCADO_PAGO_PUBLIC_KEY</code>.</p></div>
    <div class="guide-card"><h4>Stripe (cobros con tarjeta)</h4>
      <p><strong>Necesitas:</strong> cuenta de Stripe activada para México (RFC, cuenta bancaria para depósitos).</p>
      <p><strong>Datos:</strong> en dashboard.stripe.com &gt; Developers &gt; API keys:
      <strong>Secret key</strong> y <strong>Publishable key</strong> (<code>sk_test_/pk_test_</code> para probar).</p>
      <p><strong>En Render:</strong> <code>STRIPE_SECRET_KEY</code>, <code>STRIPE_PUBLISHABLE_KEY</code>.</p></div>
    <div class="guide-card"><h4>Paqueterías: Estafeta, FedEx, DHL, Redpack</h4>
      <p><strong>Necesitas:</strong> cuenta de negocio / convenio con cada paquetería que uses
      (para cotizar y generar guías por API; el registro manual de envíos ya funciona sin esto).</p>
      <p><strong>Datos:</strong> en su portal de desarrolladores: <strong>API key</strong> y, según la paquetería,
      usuario, secreto y número de cuenta.</p>
      <p><strong>En Render:</strong> <code>ESTAFETA_API_KEY</code>, <code>FEDEX_API_KEY</code> + <code>FEDEX_API_SECRET</code> + <code>FEDEX_ACCOUNT_NUMBER</code>,
      <code>DHL_API_KEY</code>, <code>REDPACK_API_KEY</code> (con su usuario si te lo piden).</p></div>
    <div class="guide-card"><h4>Facturación automática (PAC)</h4>
      <p><strong>La app del SAT no tiene API</strong>: no se puede automatizar por ahí.
      Para timbrar solo se necesita un <strong>PAC</strong> (Facturama, SW sapien, Finkok…).</p>
      <p><strong>Necesitas:</strong> RFC activo, <strong>CSD</strong> cargado en el PAC, cuenta del PAC
      con usuario/contraseña de API y folios comprados.</p>
      <p><strong>En Render:</strong> <code>BUSINESS_RFC</code>, <code>FACTURAMA_USER</code>,
      <code>FACTURAMA_PASSWORD</code>, <code>FACTURAMA_API_URL</code> (pruebas primero).</p></div>
    <div class="guide-card"><h4>Proveedores: Syscom, CVA, Ingram, CompuSoluciones</h4>
      <p><strong>Necesitas:</strong> cuenta de distribuidor vigente y acceso a su API/catálogo.</p>
      <p><strong>Datos:</strong> usuario + API key/token que te da cada proveedor.</p>
      <p><strong>En Render:</strong> <code>SYSCOM_API_KEY</code>, <code>CVA_API_KEY</code>,
      <code>INGRAM_API_KEY</code>, <code>COMPUSOLUCIONES_API_KEY</code> (con su <code>_API_USER</code>).
      Luego, en Proveedores, pulsa Sincronizar.</p></div>
    <div class="guide-card"><h4>Qué NO compartir nunca</h4>
      <ul>
        <li>Tu contraseña de admin del dashboard (para ver, crea el usuario invitado).</li>
        <li>Llaves de producción, tu <code>.env</code>, tu CSD y su contraseña, por WhatsApp/correo sin cifrar.</li>
        <li>Datos de clientes con gente que no sea de confianza: el invitado sí ve las listas.</li>
      </ul></div>
  </div>
</div>`;

const GUIAS = { invoices: GUIA_FACTURAS, suppliers: GUIA_PROVEEDORES, integrations: GUIA_CONEXIONES };

// --- API -------------------------------------------------------------------
function requireLogin(r) {
  if (r.status === 401) { location.href = '/login'; throw new Error('Sesión vencida. Inicia sesión otra vez.'); }
  return r;
}
async function api(ruta, opciones) {
  const r = requireLogin(await fetch(ruta, opciones));
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(datos.error || 'Algo salió mal. Inténtalo otra vez.');
  return datos;
}
const apiJson = (ruta, metodo, cuerpo) => api(ruta, {
  method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo || {}),
});

async function loadMe() {
  try {
    const me = await api('/api/me');
    currentRole = me.role;
    const badgeEl = document.getElementById('role-badge');
    if (me.role === 'guest') {
      badgeEl.textContent = 'Invitado · solo lectura';
      badgeEl.classList.add('guest');
      document.getElementById('readonly-notice').hidden = false;
    } else {
      badgeEl.textContent = 'Admin';
      badgeEl.classList.remove('guest');
    }
  } catch (e) { /* requireLogin ya redirige si la sesión venció */ }
}

async function loadSummary() {
  try {
    const d = await api('/api/summary');
    document.getElementById('ventas').textContent = money(d.ventas_pagadas);
    document.getElementById('abiertas').textContent = d.ordenes_abiertas;
    document.getElementById('listas').textContent = d.listas_para_entregar;
    document.getElementById('stock').textContent = d.stock_bajo;
    document.getElementById('notice').textContent = 'Conectado a la base de datos. Pagos, envíos y facturación automática siguen en prueba hasta configurar las llaves reales (ver Conexiones).';
    document.getElementById('mode').textContent = 'En vivo';
  } catch (e) {
    document.getElementById('panel').innerHTML = '<p>Sin base de datos todavía. Sigue el README: crea la base en Render y aplica db/schema.sql + db/seed.sql.</p>';
  }
}

// --- Formulario de alta/edición ---------------------------------------------
function campoHtml([nombre, etiqueta, tipo, opciones, requerido], fila) {
  let v = fila ? fila[nombre] : '';
  if (v == null) v = '';
  if ((tipo === 'date' || tipo === 'datetime-local') && v) v = String(v).slice(0, tipo === 'date' ? 10 : 16);
  const req = requerido ? ' required' : '';
  if (tipo === 'select' || tipo === 'select-orden' || tipo === 'select-proveedor') {
    let opts = opciones || [];
    if (tipo === 'select-orden') {
      opts = [['', requerido ? '— Elige la orden —' : '— Sin orden —'],
        ...ordersCache.map((o) => [o.id, `${o.folio} · ${o.customer_name}`])];
    }
    if (tipo === 'select-proveedor') {
      opts = [['', '— Sin proveedor —'], ...suppliersCache.map((s) => [s.id, s.name])];
    }
    const html = opts.map(([val, txt]) =>
      `<option value="${esc(val)}"${String(val) === String(v) ? ' selected' : ''}>${esc(txt)}</option>`).join('');
    return `<label>${esc(etiqueta)}<select name="${nombre}"${req}>${html}</select></label>`;
  }
  if (tipo === 'conceptos-orden') {
    const parsed = parseDescripcionConceptos(v);
    const renglones = parsed.conceptos.length ? parsed.conceptos : [{}, {}, {}];
    return `<div class="campo-ancho orden-conceptos">
      <span class="orden-conceptos-titulo">${esc(etiqueta)}</span>
      <label>Encabezado (servicio · equipo)
        <input name="_encabezado" type="text" placeholder="Ej. Mantenimiento · laptop" value="${esc(parsed.encabezado)}">
      </label>
      <div class="orden-items-head" aria-hidden="true"><span>Servicio</span><span class="orden-col-costo">Costo</span><span></span></div>
      <div id="orden-item-rows">${renglones.map(renglonServicioCosto).join('')}</div>
      ${datalistServicios()}
      <div class="orden-conceptos-pie">
        <button type="button" class="btn-mini" data-action="orden-item-agregar">+ Agregar servicio</button>
        <div class="orden-suma"><span>Suma de servicios</span><strong id="orden-suma">${money(0)}</strong></div>
      </div>
      <label>Nota / descripción general
        <textarea name="_nota" rows="3" placeholder="Texto libre: falla reportada, accesorios que trae, etc.">${esc(parsed.nota)}</textarea>
      </label>
    </div>`;
  }
  if (tipo === 'textarea-lista' || tipo === 'textarea') {
    // Recuadro grande de varias líneas, ancho completo, con vista en
    // lista en vivo. El texto se guarda tal cual se escribe.
    return `<label class="campo-ancho">${esc(etiqueta)}`
      + `<textarea name="${nombre}" rows="5"${req} placeholder="Ej. Mantenimiento · laptop: limpieza $100.00 + antivirus $100.00 + office $100.00">${esc(v)}</textarea>`
      + `<span class="desc-preview" data-desc-preview>${descripcionPreviewHtml(v)}</span></label>`;
  }
  const step = tipo === 'number' ? ' step="0.01" min="0"' : '';
  if (tab === 'orders' && nombre === 'total') {
    return `<label>${esc(etiqueta)}<input name="${nombre}" type="${tipo}" value="${esc(v)}"${step}${req} data-total-orden>`
      + '<span class="total-ayuda" id="total-ayuda"></span></label>';
  }
  return `<label>${esc(etiqueta)}<input name="${nombre}" type="${tipo}" value="${esc(v)}"${step}${req}></label>`;
}

// Al abrir alta/edición se oculta la lista completa: solo se ve la
// ficha enfocada. Al guardar o cancelar, la lista vuelve a aparecer.
function enfocarFormulario() {
  const lista = document.getElementById('list-slot');
  if (lista) lista.hidden = true;
  document.querySelectorAll('#panel .toolbar').forEach((t) => { t.hidden = true; });
}
function desenfocarFormulario() {
  const lista = document.getElementById('list-slot');
  if (lista) lista.hidden = false;
  document.querySelectorAll('#panel .toolbar').forEach((t) => { t.hidden = false; });
}
function tituloEdicion(fila) {
  if (!fila) return '';
  const partes = {
    orders: [fila.folio, fila.customer_name],
    products: [fila.name, fila.sku],
    payments: [fila.order_folio, fila.customer_name],
    invoices: [fila.folio, fila.customer_name],
    shipments: [fila.order_folio, fila.tracking_number],
  }[tab] || [];
  const texto = partes.filter(Boolean).join(' · ');
  return texto ? ' · ' + esc(texto) : '';
}

function mostrarFormulario(fila) {
  const cfg = CAMPOS[tab];
  if (!cfg || !esAdmin()) return;
  editingId = fila ? fila.id : null;
  const slot = document.getElementById('form-slot');
  slot.innerHTML = `
    <form id="crud-form" class="crud-form">
      <h3>${fila ? 'Editar' + tituloEdicion(fila) : cfg.agregar}</h3>
      <div class="form-grid">${cfg.campos.map((c) => campoHtml(c, fila)).join('')}</div>
      <div class="form-actions">
        <button type="submit">${fila ? 'Guardar cambios' : cfg.agregar}</button>
        <button type="button" class="btn-secundario" data-action="cancelar">Cancelar</button>
      </div>
    </form>`;
  if (tab === 'orders') {
    const totalInput = slot.querySelector('[data-total-orden]');
    const conceptos = fila ? parseDescripcionConceptos(fila.description).conceptos : [];
    const suma = Math.round(conceptos.reduce((acc, c) => acc + (Number(c.costo) || 0), 0) * 100) / 100;
    const totalGuardado = fila ? Number(fila.total) || 0 : 0;
    // Automático si es orden nueva, si el total guardado ya es la suma
    // o si todavía no tenía total; si difiere, se conserva el guardado.
    if (totalInput) {
      totalInput.dataset.autoTotal = (!fila || totalGuardado === 0 || totalGuardado === suma) ? '1' : '0';
    }
    actualizarTotalOrden(false);
  }
  enfocarFormulario();
  slot.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const primero = slot.querySelector('input, select');
  if (primero) primero.focus({ preventScroll: true });
}
function ocultarFormulario() {
  editingId = null;
  const slot = document.getElementById('form-slot');
  if (slot) slot.innerHTML = '';
  desenfocarFormulario();
}

// --- Reparaciones: tarjetas de control de servicios -------------------------
// Cada tarjeta: cliente, servicio, equipo, conceptos con precio por
// renglón y total. Ej. Oneida · Mantenimiento · laptop:
// Limpieza $150 + Cambio de batería $500 + Antivirus $100 +
// Paquetería $100 = Total $850.00. Al guardar se crea/actualiza su
// orden vinculada (folio visible en la tarjeta).
const servicioEtiqueta = (r) => (r.service_type === 'otro' && r.service_other)
  ? esc(r.service_other) : valor('service_type', r.service_type);
const itemsDe = (r) => (Array.isArray(r.items) ? r.items : []);

function tarjetaReparacion(r) {
  const items = itemsDe(r);
  const digitos = String(r.customer_phone || '').replace(/\D/g, '');
  const wa = digitos.length === 10 ? '52' + digitos : digitos;
  return `
  <article class="rep-card">
    <div class="rep-head">
      <div>
        <h3>${esc(r.customer_name)}</h3>
        <p class="rep-sub">${servicioEtiqueta(r)}${r.equipment ? ' · ' + esc(r.equipment) : ''}</p>
      </div>
      <div class="rep-badges">${badge('stage', r.stage)} ${badge('payment_status', r.payment_status)}</div>
    </div>
    ${r.order_folio ? `<p class="rep-folio">Orden <strong>${esc(r.order_folio)}</strong></p>` : ''}
    ${r.customer_phone ? `<p class="rep-linea">📱 <a href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">${esc(r.customer_phone)}</a></p>` : ''}
    ${r.description ? `<p class="rep-linea">${esc(r.description)}</p>` : ''}
    ${items.length ? `<ul class="rep-items">${items.map((i) => `
      <li><span>${esc(i.concepto)}</span><strong>${money(i.precio)}</strong></li>`).join('')}
    </ul>` : ''}
    <div class="rep-total"><span>Total</span><strong>${money(r.total)}</strong></div>
    <p class="rep-fechas">
      ${r.received_at ? `Ingreso: <strong>${fechaDia(r.received_at)}</strong>` : ''}
      ${r.received_at && r.promised_at ? ' · ' : ''}
      ${r.promised_at ? `Entrega promesa: <strong>${fechaDia(r.promised_at)}</strong>` : ''}
    </p>
    ${r.notes ? `<p class="rep-linea rep-notas">Notas: ${esc(r.notes)}</p>` : ''}
    ${esAdmin() ? `<div class="rep-acciones">
      <button class="btn-mini" data-action="editar" data-id="${r.id}">Editar</button>
      <button class="btn-mini btn-peligro" data-action="eliminar" data-id="${r.id}">Eliminar</button>
    </div>` : ''}
  </article>`;
}

function renderReparaciones() {
  const el = document.getElementById('panel');
  let html = '';
  if (esAdmin()) {
    html += '<div class="toolbar"><button class="btn-agregar" data-action="agregar">+ Nuevo servicio</button></div>';
  }
  html += '<div id="form-slot"></div><div id="list-slot">';
  if (!rowsCache.length) {
    html += `<p>Sin servicios todavía.${esAdmin()
      ? ' Pulsa <strong>+ Nuevo servicio</strong> y captura cliente, equipo y conceptos con su precio; el total se suma solo.'
      : ''}</p>`;
  } else {
    html += `<div class="rep-grid">${rowsCache.map(tarjetaReparacion).join('')}</div>`;
  }
  html += '</div>';
  el.innerHTML = html;
}

function renglonConcepto(item) {
  return `<div class="item-row">
    <input class="item-concepto" type="text" list="servicios-comunes" placeholder="Concepto (ej. Limpieza)" value="${esc(item ? item.concepto : '')}">
    <input class="item-precio" type="number" step="0.01" min="0" placeholder="Precio" value="${item ? esc(item.precio) : ''}">
    <button type="button" class="btn-mini btn-peligro" data-action="item-quitar" title="Quitar renglón">✕</button>
  </div>`;
}
function totalConceptosEnVivo() {
  const slot = document.getElementById('rep-total');
  if (!slot) return;
  let suma = 0;
  document.querySelectorAll('#reparacion-form .item-precio').forEach((input) => {
    const n = Number(input.value);
    if (Number.isFinite(n) && n > 0) suma += n;
  });
  slot.textContent = money(Math.round(suma * 100) / 100);
}

function mostrarFormularioReparacion(fila) {
  if (!esAdmin()) return;
  editingId = fila ? fila.id : null;
  const r = fila || {};
  const items = itemsDe(r);
  const renglones = items.length ? items : [{}, {}, {}, {}];
  const opciones = (mapa, actual) => Object.entries(mapa).map(([v, t]) =>
    `<option value="${esc(v)}"${v === actual ? ' selected' : ''}>${esc(t)}</option>`).join('');
  const hoy = new Date().toISOString().slice(0, 10);
  const slot = document.getElementById('form-slot');
  slot.innerHTML = `
  <form id="reparacion-form" class="crud-form">
    <h3>${fila ? 'Editar servicio · ' + esc(r.customer_name || '') + (r.order_folio ? ' · ' + esc(r.order_folio) : '') : 'Nuevo servicio'}</h3>
    <div class="form-grid">
      <label>Cliente<input name="customer_name" type="text" required placeholder="Ej. Oneida" value="${esc(r.customer_name || '')}"></label>
      <label>Teléfono / WhatsApp<input name="customer_phone" type="tel" value="${esc(r.customer_phone || '')}"></label>
      <label>Servicio<select name="service_type">${opciones(VALORES.service_type, r.service_type || 'mantenimiento')}</select></label>
      <label>Si es Otro, ¿cuál?<input name="service_other" type="text" value="${esc(r.service_other || '')}"></label>
      <label>Equipo<input name="equipment" type="text" placeholder="Ej. laptop" value="${esc(r.equipment || '')}"></label>
      <label>Etapa<select name="stage">${opciones(VALORES.stage, r.stage || 'nueva')}</select></label>
      <label>Estado de pago<select name="payment_status">${opciones({ pendiente: 'Pendiente', anticipo: 'Anticipo', pagado: 'Pagado' }, r.payment_status || 'pendiente')}</select></label>
      <label>Fecha de ingreso<input name="received_at" type="date" value="${esc(r.received_at ? String(r.received_at).slice(0, 10) : hoy)}"></label>
      <label>Fecha promesa de entrega<input name="promised_at" type="date" value="${esc(r.promised_at ? String(r.promised_at).slice(0, 10) : '')}"></label>
    </div>
    <label class="rep-campo-ancho">Descripción general
      <textarea name="description" rows="4" placeholder="Ej. limpieza, cambio de batería, antivirus, paquetería">${esc(r.description || '')}</textarea>
      <span class="desc-preview" data-desc-preview>${descripcionPreviewHtml(r.description || '')}</span>
    </label>
    <div class="rep-conceptos">
      <h4>Cotización por conceptos</h4>
      <div id="item-rows">${renglones.map(renglonConcepto).join('')}</div>
      ${datalistServicios()}
      <button type="button" class="btn-mini" data-action="item-agregar">+ Agregar concepto</button>
      <div class="rep-total rep-total-form"><span>Total</span><strong id="rep-total">${money(r.total || 0)}</strong></div>
    </div>
    <label class="rep-campo-ancho">Notas
      <textarea name="notes" rows="2" placeholder="Ej. trae cargador, contraseña anotada en recepción…">${esc(r.notes || '')}</textarea>
    </label>
    <div class="form-actions">
      <button type="submit">${fila ? 'Guardar cambios' : 'Guardar servicio'}</button>
      <button type="button" class="btn-secundario" data-action="cancelar">Cancelar</button>
    </div>
  </form>`;
  totalConceptosEnVivo();
  enfocarFormulario();
  slot.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const primero = slot.querySelector('input[name="customer_name"]');
  if (primero) primero.focus({ preventScroll: true });
}

// --- Tabla ------------------------------------------------------------------
function accionesHtml(r) {
  if (!esAdmin()) return '';
  const botones = [];
  if (tab === 'products') {
    botones.push(`<button class="btn-mini" data-action="stock-mas" data-id="${r.id}" title="Agregar piezas">+ Stock</button>`);
    botones.push(`<button class="btn-mini" data-action="stock-menos" data-id="${r.id}" title="Quitar piezas">− Stock</button>`);
  }
  if (tab === 'payments' && r.status !== 'pagado') {
    botones.push(`<button class="btn-mini" data-action="marcar-pagado" data-id="${r.id}">Marcar pagado</button>`);
  }
  if (tab === 'suppliers') {
    botones.push(`<button class="btn-mini" data-action="sincronizar" data-id="${r.id}">Sincronizar</button>`);
  }
  if (CAMPOS[tab]) {
    botones.push(`<button class="btn-mini" data-action="editar" data-id="${r.id}">Editar</button>`);
    botones.push(`<button class="btn-mini btn-peligro" data-action="eliminar" data-id="${r.id}">Eliminar</button>`);
  }
  return botones.length ? `<td class="acciones" data-label="Acciones">${botones.join(' ')}</td>` : '';
}

function renderPanel() {
  if (tab === 'reparaciones') { renderReparaciones(); return; }
  const el = document.getElementById('panel');
  const cfg = CAMPOS[tab];
  const columnas = COLUMNAS[tab] || [];
  const conAcciones = esAdmin() && (cfg || tab === 'suppliers');
  let html = '';
  if (esAdmin() && cfg) {
    html += `<div class="toolbar"><button class="btn-agregar" data-action="agregar">+ ${esc(cfg.agregar)}</button></div>`;
  }
  html += '<div id="form-slot"></div><div id="list-slot">';
  if (!rowsCache.length) {
    html += '<p>Sin registros todavía.</p>';
  } else {
    html += `<div class="table-wrap"><table class="tabla-${esc(tab)}"><thead><tr>`
      + columnas.map(([, etiqueta, , clase]) => `<th${clase ? ` class="${clase}"` : ''}>${esc(etiqueta)}</th>`).join('')
      + (conAcciones ? '<th class="acciones">Acciones</th>' : '')
      + '</tr></thead><tbody>'
      // data-label/data-campo: en celular cada fila se vuelve tarjeta
      // con etiqueta y valor (ver styles.css, "tarjetas en celular"),
      // para que la columna Acciones no tape los datos.
      + rowsCache.map((r) => '<tr>'
        + columnas.map(([campo, etiqueta, formato, clase]) => `<td data-campo="${esc(campo)}" data-label="${esc(etiqueta)}"${clase ? ` class="${clase}"` : ''}>${formato ? formato(r) : (r[campo] == null || r[campo] === '' ? '—' : esc(r[campo]))}</td>`).join('')
        + accionesHtml(r) + '</tr>').join('')
      + '</tbody></table></div>';
  }
  if (GUIAS[tab]) html += GUIAS[tab];
  html += '</div>';
  el.innerHTML = html;
}

async function loadTab() {
  document.getElementById('panel-title').textContent = titles[tab];
  const el = document.getElementById('panel');
  el.innerHTML = '<p>Cargando…</p>';
  try {
    // Listas para los selectores del formulario.
    if (['payments', 'invoices', 'shipments'].includes(tab)) ordersCache = await api('/api/orders');
    if (tab === 'products') suppliersCache = await api('/api/suppliers');
    rowsCache = await api('/api/' + tab);
    if (!Array.isArray(rowsCache)) rowsCache = [];
    renderPanel();
  } catch (e) {
    el.innerHTML = '<p>Error al cargar: ' + esc(e.message) + '</p>' + (GUIAS[tab] || '');
  }
}

async function refrescar() { await loadSummary(); await loadTab(); }

// --- Acciones (delegación de clics y del formulario) -------------------------
document.getElementById('panel').addEventListener('click', async (e) => {
  const boton = e.target.closest('[data-action]');
  if (!boton) return;
  const accion = boton.dataset.action;
  const id = Number(boton.dataset.id);
  const fila = rowsCache.find((r) => Number(r.id) === id);
  try {
    if (accion === 'orden-item-agregar') {
      document.getElementById('orden-item-rows').insertAdjacentHTML('beforeend', renglonServicioCosto(null));
      const filas = document.querySelectorAll('#orden-item-rows .orden-servicio');
      if (filas.length) filas[filas.length - 1].focus();
      return;
    }
    if (accion === 'orden-item-quitar') {
      const renglon = boton.closest('.orden-item-row');
      if (renglon) renglon.remove();
      actualizarTotalOrden(true); return;
    }
    if (accion === 'item-agregar') {
      document.getElementById('item-rows').insertAdjacentHTML('beforeend', renglonConcepto(null));
      totalConceptosEnVivo(); return;
    }
    if (accion === 'item-quitar') {
      const renglon = boton.closest('.item-row');
      if (renglon) renglon.remove();
      totalConceptosEnVivo(); return;
    }
    if (accion === 'agregar') {
      if (tab === 'reparaciones') mostrarFormularioReparacion(null); else mostrarFormulario(null);
      return;
    }
    if (accion === 'cancelar') { ocultarFormulario(); return; }
    if (accion === 'editar') {
      if (tab === 'reparaciones') mostrarFormularioReparacion(fila); else mostrarFormulario(fila);
      return;
    }
    if (accion === 'eliminar') {
      if (tab === 'reparaciones') {
        const quien = fila ? fila.customer_name : '';
        const folio = fila && fila.order_folio ? ` y su orden ${fila.order_folio} con sus pagos y envíos` : '';
        if (!confirm(`¿Seguro que quieres eliminar el servicio de "${quien}"${folio}? Esto no se puede deshacer.`)) return;
        const out = await apiJson(`/api/reparaciones/${id}`, 'DELETE');
        if (out.aviso) alert(out.aviso);
        await refrescar(); return;
      }
      const cfg = CAMPOS[tab];
      const nombre = fila ? (fila.folio || fila.name || fila.order_folio || '') : '';
      if (!confirm(`¿Seguro que quieres eliminar ${cfg.singular}${nombre ? ' "' + nombre + '"' : ''}? Esto no se puede deshacer.`)) return;
      const out = await apiJson(`/api/${tab}/${id}`, 'DELETE');
      if (out.aviso) alert(out.aviso);
      await refrescar(); return;
    }
    if (accion === 'stock-mas' || accion === 'stock-menos') {
      const agrega = accion === 'stock-mas';
      const respuesta = prompt(`¿Cuántas piezas quieres ${agrega ? 'agregar al' : 'quitar del'} stock de "${fila ? fila.name : ''}"? (hay ${fila ? fila.stock : 0})`, '1');
      if (respuesta == null) return;
      const cantidad = Number(respuesta);
      if (!Number.isInteger(cantidad) || cantidad <= 0) { alert('Escribe un número entero mayor a 0.'); return; }
      await apiJson(`/api/products/${id}/stock`, 'POST', { delta: agrega ? cantidad : -cantidad });
      await refrescar(); return;
    }
    if (accion === 'marcar-pagado') {
      if (!confirm('¿Marcar este pago como pagado? La orden quedará como pagada y se registrará su factura.')) return;
      const out = await apiJson(`/api/payments/${id}/marcar-pagado`, 'POST', {});
      alert(out.aviso || 'Pago marcado como pagado.');
      await refrescar(); return;
    }
    if (accion === 'sincronizar') {
      const out = await apiJson(`/api/suppliers/${id}/sync`, 'POST', {});
      alert(out.aviso || 'Listo.');
      await loadTab(); return;
    }
  } catch (err) { alert(err.message); }
});

document.getElementById('panel').addEventListener('input', (e) => {
  if (e.target.classList && e.target.classList.contains('item-precio')) totalConceptosEnVivo();
  if (e.target.classList && e.target.classList.contains('orden-costo')) actualizarTotalOrden(true);
  if (e.target.tagName === 'TEXTAREA' && e.target.name === 'description') actualizarVistaDescripcion(e.target);
});

document.getElementById('panel').addEventListener('submit', async (e) => {
  if (e.target.id === 'reparacion-form') {
    e.preventDefault();
    const datos = Object.fromEntries(new FormData(e.target));
    datos.items = [...e.target.querySelectorAll('.item-row')].map((renglon) => ({
      concepto: renglon.querySelector('.item-concepto').value.trim(),
      precio: renglon.querySelector('.item-precio').value,
    })).filter((i) => i.concepto || i.precio);
    if (!datos.customer_name.trim()) { alert('Falta el nombre del cliente.'); return; }
    if (!datos.items.length && !datos.description.trim()) {
      alert('Agrega al menos un concepto con su precio, o escribe la descripción del servicio.');
      return;
    }
    try {
      if (editingId) await apiJson(`/api/reparaciones/${editingId}`, 'PUT', datos);
      else await apiJson('/api/reparaciones', 'POST', datos);
      ocultarFormulario();
      await refrescar();
    } catch (err) { alert(err.message); }
    return;
  }
  if (e.target.id !== 'crud-form') return;
  e.preventDefault();
  const datos = Object.fromEntries(new FormData(e.target));
  if (tab === 'orders') {
    const conceptos = conceptosOrdenEnFormulario(e.target);
    const sinServicio = conceptos.find((c) => !c.servicio && c.costo !== '');
    if (sinServicio) { alert('Escribe el servicio de cada renglón con costo (ej. Limpieza).'); return; }
    const costoInvalido = conceptos.find((c) => c.costo !== ''
      && (!Number.isFinite(Number(c.costo)) || Number(c.costo) < 0));
    if (costoInvalido) { alert('Los costos no pueden ser negativos.'); return; }
    datos.description = construirDescripcionOrden(
      String(datos._encabezado || '').trim(), conceptos, String(datos._nota || '').trim());
    delete datos._encabezado;
    delete datos._nota;
    const hayCosto = conceptos.some((c) => c.costo !== '');
    const totalInput = e.target.querySelector('[data-total-orden]');
    if (hayCosto && totalInput && totalInput.dataset.autoTotal === '1') {
      const suma = Math.round(conceptos.reduce((acc, c) => acc + (Number(c.costo) || 0), 0) * 100) / 100;
      datos.total = suma.toFixed(2);
    }
  }
  try {
    if (editingId) await apiJson(`/api/${tab}/${editingId}`, 'PUT', datos);
    else await apiJson(`/api/${tab}`, 'POST', datos);
    ocultarFormulario();
    await refrescar();
  } catch (err) { alert(err.message); }
});

document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.tabs button').forEach((x) => x.classList.remove('active'));
  b.classList.add('active'); tab = b.dataset.tab; editingId = null; loadTab();
}));

// Primero el rol (para no mostrar botones de escritura al invitado).
(async () => { await loadMe(); await loadSummary(); await loadTab(); })();
