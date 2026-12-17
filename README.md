# Dashboard ARMA — versión para hosting

Dashboard para **ARMA Soluciones Informáticas** (venta, mantenimiento y reparación de equipo de cómputo, Veracruz Puerto).
Contacto: WhatsApp 2291506400 · ranulfto@gmail.com · Infonavit Buena Vista, Veracruz Puerto.
Eslogan: *Tu equipo en buenas manos*.

Reproduce los módulos del prototipo de Muse, ya fuera de Muse:

- **Resumen:** ventas pagadas, órdenes abiertas, listas para entregar y stock bajo.
- **Órdenes:** venta, reparación y cotización, con cliente, etapa y estado de pago visible. El admin puede **agregar, editar y eliminar**; la tabla va en español y sin columna ID.
- **Inventario propio:** productos, precio, costo, stock y stock mínimo, con proveedor por nombre. El admin puede **agregar, editar, eliminar y ajustar stock** con botones +/−.
- **Proveedores:** Syscom, Grupo CVA, Ingram Micro y CompuSoluciones, con su catálogo (`supplier_products`), botón de sincronizar y guía de conexión.
- **Pagos:** Mercado Pago, Stripe, tarjeta, transferencia y efectivo, mostrando el **folio de la orden** (no el número interno). El admin puede registrar, editar, eliminar y marcar pagado.
- **Envíos:** Estafeta, FedEx, Redpack, DHL u otra, con **agregar/editar/eliminar**, número de guía, tiempo estimado, estado, destino y orden relacionada.
- **Facturas:** registro manual de facturas emitidas en la app/portal del SAT (folio, UUID, receptor, total, fecha) y, si contratas un PAC, facturación automática al marcar un pago como pagado.
- **Conexiones:** estado de cada integración y **guía de qué necesitas** para conectar cada servicio.

Todo en español. El usuario **invitado** solo ve: no tiene botones de escritura y el servidor rechaza sus escrituras con `403`.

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

## Actualización 16 dic 2026 (tablas en español y CRUD completo)

Qué cambió: encabezados y valores en español sin columna ID; Órdenes con
editar/eliminar y estado de pago visible; Inventario con editar/eliminar y
ajuste de stock +/−; Pagos con folio de orden y editar/eliminar; Envíos con
agregar/editar/eliminar (Estafeta, FedEx, Redpack, DHL, otra; guía y tiempo
estimado); Facturas con registro manual SAT; guías de conexión dentro de
Proveedores y Conexiones. El invitado sigue en solo lectura.

Para subirla a un dashboard que ya está en Render:

1. **Respalda** tu repo `dashboard` (el código desplegado pudo cambiar fuera
   de este paquete; subir archivos completos puede revertir cambios externos).
2. En GitHub, repo **`dashboard`** (no `arma` ni `arma0220.github.io`), sube/reemplaza:
   `server.js`, `public/index.html`, `public/app.js`, `public/styles.css`,
   `db/schema.sql`, `db/seed.sql`, `README.md`, `DEPLOY.md`, `.env.example`,
   `render.yaml`. (`public/login.html` y `public/arma-logo.jpg` no cambiaron,
   pero subirlos igual no hace daño.) Sin `.env` ni claves reales. Haz commit.
3. **SQL: no tienes que correr nada a mano.** Al arrancar, el servidor aplica
   solo la migración idempotente (columnas nuevas de envíos/facturas y
   Redpack). Si quieres aplicarla tú, es el mismo `db/schema.sql` de siempre
   (`npm run db:setup` en la Shell de Render, o `psql "$DATABASE_URL" -f db/schema.sql`);
   se puede correr las veces que sea sin borrar datos. **No** vuelvas a correr
   `db/seed.sql` si ya tienes datos reales.
4. En Render, redespliega (**Manual Deploy > Deploy latest commit** si no lo
   hace solo) y espera **Live**.
5. Prueba en incógnito como admin (editar una orden, ajustar stock, agregar
   un envío y registrar una factura) y como invitado (sin botones de
   escritura; solo ver).

## Actualización 16 dic 2026 (Reparaciones: tarjetas de control)

Nueva pestaña **Reparaciones** con botón **+ Nuevo servicio**. Cada servicio
es una tarjeta: cliente, servicio (Mantenimiento, Reparación, Diagnóstico,
Instalación u Otro), equipo, descripción, **conceptos con precio por
renglón** y **total que se suma solo**. Ejemplo: Oneida · Mantenimiento ·
laptop — Limpieza $150 + Cambio de batería $500 + Antivirus $100 +
Paquetería $100 = **$850.00**. La tarjeta muestra etapa, estado de pago
(Pendiente, Anticipo, Pagado), teléfono/WhatsApp, fecha de ingreso y fecha
promesa de entrega, notas y el folio de su orden.

Al guardar un servicio se crea también su **orden vinculada** tipo
Reparación (mismo cliente, descripción resumida y total), así pagos,
facturas y envíos siguen conectados por folio. Editar la tarjeta actualiza
esa misma orden sin duplicarla; eliminar la tarjeta borra también su orden
con sus pagos y envíos (la confirmación lo avisa). El invitado solo ve las
tarjetas, sin botones de escritura. El total siempre se recalcula en el
servidor desde los conceptos.

Para subirla a un dashboard que ya está en Render:

1. **Respalda** tu repo `dashboard`.
2. En GitHub, repo **`dashboard`** (no `arma` ni `arma0220.github.io`),
   sube/reemplaza: `server.js` y `db/schema.sql` en la raíz/carpetas que ya
   tienen, y **`public/index.html`, `public/app.js` y `public/styles.css`
   dentro de la carpeta `public/`** (no en la raíz del repo), más
   `README.md` y `DEPLOY.md`. Sin `.env` ni claves reales. Haz commit.
3. **SQL: no tienes que correr nada a mano.** Al arrancar, el servidor crea
   solo la tabla `reparaciones` si no existe (migración idempotente; no
   borra datos). Correr `db/schema.sql` otra vez también es seguro.
   **No** vuelvas a correr `db/seed.sql` si ya tienes datos reales.
4. En Render, **Manual Deploy > Deploy latest commit** (si no despliega
   solo) y espera **Live**. Si la pantalla se ve como antes, recarga sin
   caché con **Ctrl + Shift + R**.
5. Prueba como admin: + Nuevo servicio con un cliente de prueba, conceptos
   que sumen el total, guardar, ver la tarjeta y su orden en Órdenes,
   editar y eliminar. Como invitado: solo ver las tarjetas.

## Qué hay en esta carpeta

| Archivo | Para qué sirve |
|---|---|
| `render.yaml` | Crea en Render el servicio web + la base de datos Postgres. |
| `db/schema.sql` | Tablas: `settings`, `suppliers`, `products`, `supplier_products`, `orders`, `reparaciones`, `payments`, `invoices`, `shipments`, `integrations`. |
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

## Conectar paqueterías (Estafeta / FedEx / DHL / Redpack)

Sin API ya puedes **registrar envíos a mano** en la pestaña Envíos (paquetería,
guía, tiempo estimado, estado, destino). La API sirve para cotizar y generar
la guía automáticamente. Cada paquetería entrega sus credenciales en su propio
portal de desarrollador / cuenta de negocio. El flujo es el mismo para las cuatro:

1. Crea tu cuenta de negocio/convenio en la paquetería y pide acceso a su API.
2. Copia la API key / usuario / secreto / número de cuenta que te den.
3. En Render agrega las variables de esa paquetería (ver `.env.example`):
   `ESTAFETA_API_KEY`, `DHL_API_KEY`, `REDPACK_API_KEY` o `FEDEX_API_KEY`
   (más `FEDEX_API_SECRET` y `FEDEX_ACCOUNT_NUMBER` en FedEx, y el usuario si te lo piden).
4. Con la clave puesta se puede conectar la cotización/guía automática; sin
   clave, el envío se registra a mano y no se genera guía sola.

Las guías las cobra la paquetería según peso, destino y servicio; no van incluidas en este paquete.

## Facturas: app del SAT vs. facturación automática (PAC)

**La app / portal gratuito del SAT no tiene API**, así que este dashboard no
se puede conectar a ella para emitir solo. Hay dos caminos reales:

- **Hoy, con tu app del SAT:** emite como ya lo haces y registra la factura
  en la pestaña **Facturas** con *Registrar factura* (folio, UUID/folio
  fiscal, RFC y nombre del receptor, total, fecha, orden relacionada,
  estado). Es tu control en un solo lugar; borrar un registro aquí no
  cancela nada en el SAT.
- **Automática de verdad:** vía un **PAC con API** (Facturama, SW sapien,
  Finkok, etc.). El ejemplo usa Facturama; con otro PAC se usan sus variables.

Para la automática:

1. Contrata tu cuenta en el PAC; tu RFC debe estar activo para facturar y
   debes cargar tu **CSD** (certificado y llave, con su contraseña) en el PAC,
   además de comprar folios/timbres y definir serie/folios.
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

1. Ten tu **cuenta de distribuidor vigente** con ese proveedor y pide acceso
   a su API / catálogo (usuario y API key/token; a veces también URL base).
2. En Render agrega las variables de ese proveedor, por ejemplo `SYSCOM_API_KEY`
   y `SYSCOM_API_USER` (ver `.env.example` para cada uno). Nunca en GitHub.
3. En el panel, pestaña **Proveedores**, pulsa **Sincronizar** en ese proveedor. Sin clave, el botón responde `Sin conectar` y no inventa stock.
4. Con la clave puesta, el catálogo del proveedor se guarda en `supplier_products` (precio y stock del proveedor, no es tu stock propio).

## Guía rápida de conexiones (resumen)

La misma guía vive dentro del dashboard, en la pestaña **Conexiones**.
Todas las llaves van en **Render > `dashboard-arma` > Environment**, nunca en
GitHub, y se prueba primero en modo prueba.

| Servicio | Qué necesitas tener | Llaves que te dan | Variables en Render |
|---|---|---|---|
| Mercado Pago | Cuenta verificada | Access Token + Public Key (prueba primero) | `MERCADO_PAGO_ACCESS_TOKEN`, `MERCADO_PAGO_PUBLIC_KEY` |
| Stripe | Cuenta activada (RFC, banco) | Secret + Publishable key (`sk_test_/pk_test_`) | `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY` |
| Estafeta / FedEx / DHL / Redpack | Cuenta de negocio/convenio | API key (+ usuario/secreto/cuenta según la paquetería) | `ESTAFETA_API_KEY`, `FEDEX_API_KEY`+`FEDEX_API_SECRET`+`FEDEX_ACCOUNT_NUMBER`, `DHL_API_KEY`, `REDPACK_API_KEY` |
| Facturación (PAC) | RFC activo, CSD en el PAC, folios | Usuario/contraseña de API del PAC | `BUSINESS_RFC`, `FACTURAMA_USER`, `FACTURAMA_PASSWORD`, `FACTURAMA_API_URL` |
| Syscom / CVA / Ingram / CompuSoluciones | Cuenta de distribuidor + acceso API | Usuario + API key/token | `SYSCOM_API_KEY`, `CVA_API_KEY`, `INGRAM_API_KEY`, `COMPUSOLUCIONES_API_KEY` (+ su `_API_USER`) |

Qué **no** compartir: tu contraseña admin (para ver, el usuario invitado),
llaves de producción, tu `.env`, tu CSD y su contraseña, ni datos de clientes
con gente que no sea de confianza.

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
