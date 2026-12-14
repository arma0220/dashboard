# Dashboard ARMA — versión para hosting

Dashboard para **ARMA Soluciones Informáticas** (venta, mantenimiento y reparación de equipo de cómputo, Veracruz Puerto).
Contacto: WhatsApp 2291506400 · ranulfto@gmail.com · Infonavit Buena Vista, Veracruz Puerto.
Eslogan: *Tu equipo en buenas manos*.

Reproduce los módulos del prototipo de Muse, ya fuera de Muse:

- **Resumen:** ventas pagadas, órdenes abiertas, listas para entregar y stock bajo.
- **Órdenes:** venta, reparación y cotización, con cliente, etapa y estado de pago.
- **Inventario propio:** productos, precio, costo, stock y stock mínimo.
- **Proveedores:** Syscom, Grupo CVA, Ingram Micro y CompuSoluciones, con su catálogo (`supplier_products`) y botón de sincronizar.
- **Pagos:** Mercado Pago, Stripe, tarjeta, transferencia y efectivo.
- **Envíos:** Estafeta, DHL y FedEx, con guía y rastreo.
- **Facturación automática:** al marcar un pago como pagado se crea la factura; queda en `pendiente` si falta el RFC o el PAC.
- **Conexiones:** estado de cada integración (`sin_conectar` / `conectado` / `error`).

> **Importante:** este paquete no cobra ni factura de verdad por sí solo. Los pagos, envíos y el timbrado solo se activan cuando configures tus claves reales. Sin claves, todo queda en modo prueba con datos de ejemplo.

## Qué hay en esta carpeta

| Archivo | Para qué sirve |
|---|---|
| `render.yaml` | Crea en Render el servicio web + la base de datos Postgres. |
| `db/schema.sql` | Tablas: `settings`, `suppliers`, `products`, `supplier_products`, `orders`, `payments`, `invoices`, `shipments`, `integrations`. |
| `db/seed.sql` | Datos de ejemplo (demo, editables y borrables). |
| `server.js` | API mínima en Node + Express + Postgres. |
| `public/` | Panel web en español (`index.html`, `styles.css`, `app.js`). |
| `.env.example` | Todas las variables, con placeholders. Nunca subas el `.env` real. |
| `DEPLOY.md` | Checklist corto antes de subirlo. |

## Desplegar en Render (recomendado)

Render ofrece un nivel gratuito para pruebas. El servicio web se suspende tras 15 minutos sin tráfico y la base PostgreSQL gratuita expira a los 30 días; no tiene respaldos. No guardes datos reales ni uses este plan como única base del negocio. Consulta los límites vigentes en https://render.com/docs/free.

### 1. Sube el código a GitHub

1. En GitHub crea un repositorio, por ejemplo `dashboard-arma`.
2. Sube todo el contenido de esta carpeta (no subas `.env`, solo `.env.example`).
3. No incluyas claves reales en ningún archivo.

### 2. Crea el Blueprint en Render

1. Entra a [dashboard.render.com](https://dashboard.render.com) y crea una cuenta si no tienes.
2. Pulsa **New + > Blueprint**.
3. Conecta tu GitHub y elige el repositorio `dashboard-arma`.
4. Render lee `render.yaml` y crea dos cosas: el servicio web `dashboard-arma` y la base `dashboard-arma-db`.
5. Cuando Render solicite `ADMIN_USER` y `ADMIN_PASSWORD`, define tu usuario y una contraseña larga, única y privada.
6. Pulsa **Apply**. Espera a que el despliegue termine en verde.

### 3. Inicialización automática de PostgreSQL

Al iniciar, el servidor aplica automáticamente `db/schema.sql`. Si `SEED_DEMO=true` (como viene en `render.yaml`), también inserta datos de demostración sin duplicarlos en reinicios. No necesitas Shell ni instalar `psql`.

Para iniciar sin registros ficticios, cambia `SEED_DEMO=false` en Render antes del primer despliegue. Si ya se cargaron, cambiarlo después no elimina los registros existentes.

### 4. Abre el panel

Render te da una dirección como `https://dashboard-arma.onrender.com`.
Ábrela y verifica:

- Se ve el resumen con los datos de ejemplo.
- La pestaña **Órdenes** muestra las órdenes demo.
- **Conexiones** muestra todo en `sin_conectar` (eso es lo esperado antes de poner claves).

Si ves un error de base de datos, revisa que el esquema se haya aplicado y que el servicio web tenga la variable `DATABASE_URL` (Render la pone sola con el Blueprint).

## Integraciones externas

Las pantallas de pagos, envíos, facturación y proveedores son actualmente demostrativas. No ingreses claves reales esperando que eso active los servicios: primero debe desarrollarse y probarse cada integración. Cuando corresponda, las claves se guardarán en Render > `dashboard-arma` > **Environment**, nunca en GitHub.

Antes de conectar cualquier proveedor, implementaremos el flujo de autenticación, llamadas, validación y manejo de errores de su API. Las variables de ejemplo permanecen en `.env.example` como referencia; no configures credenciales de producción todavía.

## Probar en local (opcional)

```bash
cp .env.example .env
# Edita .env con tu DATABASE_URL local (o deja el modo demo)
npm install
npm start
# Abre http://localhost:3000
```

Sin `DATABASE_URL`, el servidor arranca en modo demo local. En producción, `DATABASE_URL`, `ADMIN_USER` y `ADMIN_PASSWORD` son obligatorios.

## Costos que sí existen (fuera de este paquete)

- **Render:** plan gratuito para empezar; el plan de pago y la base de pago se cobran según la tarifa vigente de Render.
- **Dominio (opcional):** si quieres `dashboard.tudominio.com`, se configura en Render > `dashboard-arma` > **Settings > Custom Domain**.
- **Terceros:** comisiones de Mercado Pago / Stripe, guías de paquetería y folios del PAC. Ninguno está incluido aquí.

## Seguridad mínima antes de usarlo con clientes

- El panel y las API requieren `ADMIN_USER` y `ADMIN_PASSWORD`, definidos en Render. El navegador los solicita al entrar. Usa una contraseña larga y única.
- No subas `.env` a GitHub. Solo `.env.example`.
- No compartas las claves de producción por WhatsApp o correo sin cifrar.
- Haz un respaldo de la base antes de borrar los datos de ejemplo (`seed.sql`).
