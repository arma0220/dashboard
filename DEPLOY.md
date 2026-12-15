# Checklist final — Dashboard ARMA en Render

Marca cada punto antes de decir que está en producción.

## Antes de subirlo

- [ ] Respaldé mi repo actual `dashboard` antes de reemplazar archivos (el código en Render pudo cambiar fuera de este paquete; ej. captura “En vivo” vs paquete “Prototipo”).
- [ ] Subí a GitHub, repo `dashboard`: `server.js` y todo `public/*` (`index.html`, `login.html`, `arma-logo.jpg`, `styles.css`, `app.js`). Si es instalación nueva, subí todo el contenido de esta carpeta.
- [ ] Revisé que NO subí el archivo `.env` ni ninguna clave real.
- [ ] El archivo `.env.example` sí está subido, con placeholders, no con claves.

## En Render

- [ ] Creé el Blueprint (`New + > Blueprint`) y se crearon `dashboard-arma` y `dashboard-arma-db`.
- [ ] En Render > `dashboard-arma` > Environment puse `ADMIN_USER`, `ADMIN_PASSWORD` (fuerte, 10+ caracteres) y `SESSION_SECRET` (32+ caracteres), nunca en GitHub.
- [ ] Redesplegué después de poner las variables y el despliegue terminó en verde.
- [ ] En incógnito, `https://dashboard-arma.onrender.com` redirige al login y pide usuario y contraseña.
- [ ] Una contraseña incorrecta falla, la correcta entra y **Cerrar sesión** vuelve al login.
- [ ] Sin sesión, `/api/orders` responde `401` y solo `/api/health` es público.
- [ ] (Opcional, invitado) En Render > Environment puse `GUEST_USER` y `GUEST_PASSWORD` (fuerte, 10+ caracteres, distinta de la del admin), nunca en GitHub. Sin esas variables, el invitado queda deshabilitado y el admin entra igual.
- [ ] (Opcional, invitado) En incógnito entré como invitado: se ve **Invitado · solo lectura**, no aparece el formulario de nueva orden, un intento de escritura responde `403` y **Cerrar sesión** vuelve al login. Como admin, el acceso completo sigue igual.
- [ ] (Opcional, invitado) Sé cómo desactivarlo: borrar `GUEST_USER` y `GUEST_PASSWORD` en Render > Environment, guardar y redesplegar.
- [ ] Apliqué `db/schema.sql` (una sola vez).
- [ ] Apliqué `db/seed.sql` solo si quiero los datos de ejemplo. Si ya tengo datos reales, no lo aplico.
- [ ] El panel muestra el resumen y las órdenes demo.
- [ ] La pestaña **Conexiones** muestra todo en `sin_conectar` (esperado sin claves).

## Seguridad

- [ ] `ADMIN_USER`, `ADMIN_PASSWORD` y `SESSION_SECRET` están solo en Render > Environment, no son los de ejemplo y no están en GitHub. Si faltan, revisé Logs: el panel queda bloqueado sin contraseña por defecto.
- [ ] Nadie más tiene las claves de producción.
- [ ] No compartí la contraseña admin con invitados o clientes; quien solo debe ver usa el usuario invitado de solo lectura.

## Para cobrar de verdad (uno por uno, en prueba primero)

- [ ] Mercado Pago: Access Token + Public Key en Render. Cobro de prueba OK.
- [ ] Stripe (si se usa): Secret + Publishable en Render. Cobro de prueba OK.
- [ ] Facturación: `BUSINESS_RFC` + usuario/contraseña del PAC en Render. Factura de prueba con UUID OK.
- [ ] Envíos: API key de Estafeta / DHL / FedEx en Render. Guía de prueba OK.
- [ ] Proveedores: API key de Syscom / CVA / Ingram / CompuSoluciones en Render. Sincronización OK.

## Limpieza final

- [ ] Borré o edité los datos de ejemplo que no quiero (órdenes, productos y clientes demo).
- [ ] Probé crear una orden nueva, marcarla pagada y revisar que la factura quede en `pendiente` (sin PAC) o emitida (con PAC).
- [ ] Guardé en un lugar seguro la URL de Render y la External Database URL (solo yo, no en el repo).

Si algo falla, revisa primero: `Render > dashboard-arma > Logs` y `Render > dashboard-arma > Environment`.
