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

## Inicio de sesión obligatorio

Para entrar al dashboard público (por ejemplo `https://dashboard-arma.onrender.com/`) ahora se pide **usuario y contraseña**:

- Sin sesión, la raíz y el panel redirigen a `/login`.
- Sin sesión, `/api/*` responde `401`, excepto `/api/health` (solo dice si el servicio y la configuración están listos).
- La sesión dura 12 horas, va en una cookie `httpOnly` firmada y se cierra con el botón **Cerrar sesión** del encabezado.
- Las credenciales vienen solo de variables de entorno. **Nunca** pongas la contraseña real en el código, en `.env.example` ni en GitHub.

Configúralas en **Render > `dashboard-arma` > Environment > Add Environment Variable**:

| Variable | Qué poner |
|---|---|
| `ADMIN_USER` | Tu usuario de acceso, por ejemplo `admin`. |
| `ADMIN_PASSWORD` | Una contraseña fuerte, única y de al menos 10 caracteres. |
| `SESSION_SECRET` | Un secreto largo y único, de al menos 32 caracteres. Puedes generarlo con `openssl rand -hex 32`. |
| `GUEST_USER` | Opcional. Usuario invitado de solo lectura, por ejemplo `invitado`. Déjala vacía si no quieres invitado. |
| `GUEST_PASSWORD` | Opcional. Contraseña del invitado, fuerte y de al menos 10 caracteres, distinta de la del admin. |

Después pulsa **Save Changes** y redespliega (**Manual Deploy > Deploy latest commit**, si Render no lo hace solo). Si falta `ADMIN_PASSWORD` o `SESSION_SECRET`, si siguen los valores de ejemplo o si son demasiado cortos, el servidor lo avisa en **Logs** y el panel queda bloqueado: **no hay contraseña por defecto**.

### Usuario invitado (solo lectura)

Si quieres que otra persona vea el dashboard sin poder cambiar nada, crea un usuario invitado. **Nunca compartas tu contraseña admin con invitados o clientes**: para ellos es este usuario.

- El **admin** tiene acceso completo. El **invitado** solo puede ver: resumen, órdenes, inventario, pagos, facturas, envíos, proveedores y conexiones. Ojo, eso incluye ver datos de clientes que estén en esas listas, así que dale el acceso solo a gente de confianza.
- El servidor impone el solo lectura, no solo la pantalla: si un invitado intenta crear una orden, marcar un pago como pagado, sincronizar un proveedor o cualquier otra escritura (`POST`/`PUT`/`PATCH`/`DELETE`), el servidor responde `403`. En el panel se ve la etiqueta **Invitado · solo lectura** y no aparece el formulario de nueva orden.
- Es opcional: si `GUEST_USER` y `GUEST_PASSWORD` no están configuradas, si falta una, si la contraseña tiene menos de 10 caracteres o si el usuario es igual al admin, el invitado queda **deshabilitado** y el acceso admin sigue funcionando igual.

Para crearlo en un dashboard que ya está en Render:

1. **Respalda primero** tu repo actual `dashboard` (el código desplegado pudo modificarse fuera de este paquete).
2. Sube el código nuevo al repo **`dashboard`** en GitHub: `server.js` y todo `public/*` (`index.html`, `login.html`, `arma-logo.jpg`, `styles.css`, `app.js`). Opcional: `README.md`, `DEPLOY.md`, `.env.example` y `render.yaml`. No subas ninguna contraseña.
3. En **Render > `dashboard-arma` > Environment > Add Environment Variable**, agrega:
   - `GUEST_USER` = el usuario invitado que quieras, por ejemplo `invitado`
   - `GUEST_PASSWORD` = una contraseña fuerte, única, de al menos 10 caracteres y distinta de la del admin
4. Pulsa **Save Changes** (o **Save, rebuild, and deploy**) y redespliega si Render no lo hace solo.
5. Prueba en incógnito: entra como invitado, confirma que se ve **Invitado · solo lectura**, que no aparece el formulario de nueva orden y que **Cerrar sesión** vuelve al login. Entra también como admin para confirmar que tu acceso completo sigue igual.

Para **desactivar** el invitado: en **Render > `dashboard-arma` > Environment** borra `GUEST_USER` y `GUEST_PASSWORD` (o déjalas vacías), guarda y redespliega. El admin sigue entrando igual y las sesiones de invitado dejan de valer.

### Actualizar un dashboard que ya está en Render

Si tu dashboard ya vive en Render y solo quieres agregarle el login:

1. **Respalda primero** tu repo actual de GitHub (`dashboard`). El código desplegado pudo haber sido modificado fuera de este paquete —por ejemplo, si tu captura dice **“En vivo”** y este paquete dice **“Prototipo”**—, así que subir `server.js` y `public/` completos podría revertir cambios externos.
2. En GitHub, repo **`dashboard`**, sube/reemplaza:
   - `server.js` (en la raíz del repo)
   - todo `public/*`: `index.html`, `login.html`, `arma-logo.jpg`, `styles.css` y `app.js`
   - opcional, para dejar la documentación al día: `README.md`, `DEPLOY.md`, `.env.example` y `render.yaml`
3. En **Render > `dashboard-arma` > Environment**, agrega `ADMIN_USER`, `ADMIN_PASSWORD` y `SESSION_SECRET` con valores reales (nunca en GitHub). Si quieres invitado de solo lectura, agrega también `GUEST_USER` y `GUEST_PASSWORD` (ver **Usuario invitado**).
4. Redespliega en Render y prueba en una ventana de incógnito: debe pedir usuario y contraseña, una contraseña incorrecta debe fallar, la correcta debe entrar y **Cerrar sesión** debe volver al login.

> El repo de la página principal (`arma` / `arma0220.github.io`) no se toca para esto. El login va en el repo **`dashboard`**, que es el que Render despliega.

## Qué hay en esta carpeta

| Archivo | Para qué sirve |
|---|---|
| `render.yaml` | Crea en Render el servicio web + la base de datos Postgres. |
| `db/schema.sql` | Tablas: `settings`, `suppliers`, `products`, `supplier_products`, `orders`, `payments`, `invoices`, `shipments`, `integrations`. |
| `db/seed.sql` | Datos de ejemplo (demo, editables y borrables). |
| `server.js` | API mínima en Node + Express + Postgres. |
| `public/` | Panel web en español (`index.html`, `login.html`, `arma-logo.jpg`, `styles.css`, `app.js`). |
| `.env.example` | Todas las variables, con placeholders. Nunca subas el `.env` real. |
| `DEPLOY.md` | Checklist corto antes de subirlo. |

## Desplegar en Render (recomendado)

Render tiene plan gratuito para empezar. El plan gratuito se duerme si nadie lo usa y la base gratuita tiene límite; para un negocio en uso diario conviene después pasar al plan de pago.

### 1. Sube el código a GitHub

1. En GitHub crea un repositorio, por ejemplo `dashboard` (si ya tienes el dashboard en Render, usa ese mismo repo `dashboard`).
2. Sube todo el contenido de esta carpeta (no subas `.env`, solo `.env.example`). Para actualizar solo el login en un despliegue existente, sigue la sección **Actualizar un dashboard que ya está en Render**.
3. No incluyas claves reales en ningún archivo.

### 2. Crea el Blueprint en Render

1. Entra a [dashboard.render.com](https://dashboard.render.com) y crea una cuenta si no tienes.
2. Pulsa **New + > Blueprint**.
3. Conecta tu GitHub y elige el repositorio `dashboard`.
4. Render lee `render.yaml` y crea dos cosas: el servicio web `dashboard-arma` y la base `dashboard-arma-db`.
5. Pulsa **Apply**. Espera a que el despliegue termine en verde.
6. Antes de abrir el panel, configura el login en **Render > `dashboard-arma` > Environment**: `ADMIN_USER`, `ADMIN_PASSWORD` y `SESSION_SECRET` (ver **Inicio de sesión obligatorio**) y redespliega.

### 3. Crea las tablas y los datos de ejemplo

La base se crea vacía. Aplícale el esquema una sola vez:

**Opción A — desde tu computadora** (necesitas `psql` instalado):

```bash
# Copia la "External Database URL" desde Render > dashboard-arma-db > Info
export DATABASE_URL="postgres://usuario:password@host:5432/dashboard_arma"
psql "$DATABASE_URL" -f db/schema.sql
psql "$DATABASE_URL" -f db/seed.sql
```

**Opción B — desde la Shell de Render:**

Render > `dashboard-arma` > **Shell**, y ahí:

```bash
npm run db:setup
npm run db:seed
```

> `db:setup` y `db:seed` usan la `DATABASE_URL` que Render ya inyecta en el servicio. El seed es opcional: si ya tienes datos reales, no lo apliques.

### 4. Abre el panel

Render te da una dirección como `https://dashboard-arma.onrender.com`.
Ábrela y verifica:

- Primero te pide usuario y contraseña; entra con `ADMIN_USER` y `ADMIN_PASSWORD`.
- Se ve el resumen con los datos de ejemplo.
- La pestaña **Órdenes** muestra las órdenes demo.
- **Conexiones** muestra todo en `sin_conectar` (eso es lo esperado antes de poner claves).

Si ves un error de base de datos, revisa que el esquema se haya aplicado y que el servicio web tenga la variable `DATABASE_URL` (Render la pone sola con el Blueprint).

## Conectar Mercado Pago / Stripe

Ninguna clave va en el código. Se configuran en Render > `dashboard-arma` > **Environment** > **Add Environment Variable**, y luego se redepliega el servicio.

### Mercado Pago

1. Entra a [developers.mercadopago.com](https://www.mercadopago.com/developers/es) con tu cuenta.
2. Ve a **Tus credenciales** y copia el **Access Token de producción** y la **Public Key**.
3. En Render agrega:
   - `MERCADO_PAGO_ACCESS_TOKEN` = tu Access Token de producción
   - `MERCADO_PAGO_PUBLIC_KEY` = tu Public Key
4. Empieza en modo prueba (`MERCADO_PAGO_ACCESS_TOKEN` de prueba, que empieza distinto) y cambia a producción solo cuando el cobro de prueba funcione.

### Stripe

1. Entra a [dashboard.stripe.com](https://dashboard.stripe.com) > **Developers > API keys**.
2. Copia la **Secret key** y la **Publishable key**.
3. En Render agrega:
   - `STRIPE_SECRET_KEY` = `sk_live_...`
   - `STRIPE_PUBLISHABLE_KEY` = `pk_live_...`
4. Prueba primero con las claves `sk_test_` / `pk_test_`.

> Las comisiones las cobra la pasarela por cada cobro (Mercado Pago y Stripe publican su comisión vigente en su sitio). Este paquete no las inventa ni las incluye en el precio.

## Conectar paqueterías (Estafeta / DHL / FedEx)

Cada paquetería entrega sus credenciales en su propio portal de desarrollador / cuenta de negocio. El flujo es el mismo para las tres:

1. Crea tu cuenta de negocio en la paquetería y pide acceso a su API.
2. Copia la API key / usuario / secreto que te den.
3. En Render agrega las variables de esa paquetería (ver `.env.example`): `ESTAFETA_API_KEY`, `DHL_API_KEY` o `FEDEX_API_KEY` (más usuario, secreto y número de cuenta en FedEx).
4. Con la clave puesta, el módulo de Envíos ya puede cotizar y generar la guía; sin clave, el envío queda en `pendiente` y no se genera guía.

Las guías las cobra la paquetería según peso, destino y servicio; no van incluidas en este paquete.

## Conectar facturación automática SAT (PAC)

El ejemplo usa Facturama como PAC, pero puedes usar otro PAC cambiando estas variables por las suyas.

1. Contrata tu cuenta en el PAC y tu RFC debe estar activo para facturar.
2. En el PAC, consigue tu usuario y contraseña de API.
3. En Render agrega:
   - `BUSINESS_RFC` = tu RFC
   - `FACTURAMA_USER` = tu usuario del PAC
   - `FACTURAMA_PASSWORD` = tu contraseña del PAC
   - `FACTURAMA_API_URL` = la URL de producción del PAC (en `.env.example` viene la de pruebas)
4. Prueba con una orden de prueba: marca su pago como pagado y verifica que la factura se genere con UUID. Si falta el RFC o el PAC, la factura queda en `pendiente` y no se timbra nada.

Los folios / timbres los cobra el PAC; no van incluidos.

## Conectar inventario de proveedores por API

Cada proveedor (Syscom, Grupo CVA, Ingram Micro, CompuSoluciones) tiene su propio portal y credenciales. El flujo es el mismo:

1. Pide a tu proveedor acceso a su API / catálogo (usuario y API key).
2. En Render agrega la variable de ese proveedor, por ejemplo `SYSCOM_API_KEY` y `SYSCOM_API_USER` (ver `.env.example` para cada uno).
3. En el panel, pestaña **Proveedores**, pulsa **Sincronizar** en ese proveedor. Sin clave, el botón responde `Sin conectar` y no inventa stock.
4. Con la clave puesta, el catálogo del proveedor se guarda en `supplier_products` (precio y stock del proveedor, no es tu stock propio).

## Probar en local (opcional)

```bash
cp .env.example .env
# Edita .env: define explícitamente ADMIN_USER, una ADMIN_PASSWORD de prueba larga
# y un SESSION_SECRET de al menos 32 caracteres. Sin eso, el login queda bloqueado.
# Edita también tu DATABASE_URL local (o deja el modo demo)
npm install
npm start
# Abre http://localhost:3000
```

Sin `DATABASE_URL`, el servidor arranca en modo demo y la API responde que falta la base de datos. Es normal: es solo para ver el panel, no para trabajar. El login se exige igual: en local solo entra con el usuario y la contraseña de prueba que definiste explícitamente en tu `.env`.

## Costos que sí existen (fuera de este paquete)

- **Render:** plan gratuito para empezar; el plan de pago y la base de pago se cobran según la tarifa vigente de Render.
- **Dominio (opcional):** si quieres `dashboard.tudominio.com`, se configura en Render > `dashboard-arma` > **Settings > Custom Domain**.
- **Terceros:** comisiones de Mercado Pago / Stripe, guías de paquetería y folios del PAC. Ninguno está incluido aquí.

## Seguridad mínima antes de usarlo con clientes

- Configura `ADMIN_USER`, `ADMIN_PASSWORD` y `SESSION_SECRET` solo en Render > Environment (no dejes los de ejemplo y nunca los subas a GitHub). Si faltan, el panel queda bloqueado a propósito.
- Nunca compartas la contraseña admin con invitados o clientes. Si alguien solo debe ver, créale el usuario invitado de solo lectura (`GUEST_USER` / `GUEST_PASSWORD`) y desactívalo borrando esas variables cuando ya no lo necesite.
- No subas `.env` a GitHub. Solo `.env.example`.
- No compartas las claves de producción por WhatsApp o correo sin cifrar.
- Haz un respaldo de la base antes de borrar los datos de ejemplo (`seed.sql`).
