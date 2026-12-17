# Checklist final — Dashboard ARMA en Render

Marca cada punto antes de decir que está en producción.

## Antes de subirlo

- [ ] Respaldé mi repo actual `dashboard` antes de reemplazar archivos (el código en Render pudo cambiar fuera de este paquete; ej. captura “En vivo” vs paquete “Prototipo”).
- [ ] Subí a GitHub, repo `dashboard`: `server.js`, `db/schema.sql`, `README.md`, `DEPLOY.md` y, **dentro de la carpeta `public/`**, `index.html`, `app.js` y `styles.css` (actualización Reparaciones, 16 dic 2026; `public/login.html` y `public/arma-logo.jpg` no cambiaron). Si es instalación nueva, subí todo el contenido de esta carpeta.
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
- [ ] Base nueva: apliqué `db/schema.sql` una sola vez. Base que ya existía: no corrí SQL a mano, el servidor aplica solo la migración de envíos/facturas y crea la tabla `reparaciones` al arrancar (correr `db/schema.sql` otra vez también es seguro, es idempotente).
- [ ] Apliqué `db/seed.sql` solo si quiero los datos de ejemplo. Si ya tengo datos reales, no lo aplico.
- [ ] El panel muestra el resumen y las órdenes demo.
- [ ] La pestaña **Conexiones** muestra todo en `sin_conectar` (esperado sin claves) y se ve la guía de conexiones.
- [ ] Como admin probé: editar/eliminar una orden (estado de pago visible), editar un producto y ajustar stock +/−, ver pagos con folio de orden, agregar/editar/eliminar un envío y registrar una factura manual del SAT.
- [ ] Como invitado probé: se ve todo en español sin columna ID, sin botones de escritura.
- [ ] (Reparaciones) Como admin probé **+ Nuevo servicio**: cliente, servicio, equipo y conceptos con precio (ej. 150+500+100+100) suman el total solos ($850.00); la tarjeta muestra etapa, estado de pago y folio, y en Órdenes apareció su orden vinculada con el mismo total. Editar la tarjeta actualiza la orden sin duplicarla; eliminar avisa y borra también la orden con sus pagos y envíos.
- [ ] (Reparaciones) Como invitado probé: veo las tarjetas de Reparaciones pero no el botón + Nuevo servicio ni Editar/Eliminar.

## Seguridad

- [ ] `ADMIN_USER`, `ADMIN_PASSWORD` y `SESSION_SECRET` están solo en Render > Environment, no son los de ejemplo y no están en GitHub. Si faltan, revisé Logs: el panel queda bloqueado sin contraseña por defecto.
- [ ] Nadie más tiene las claves de producción.
- [ ] No compartí la contraseña admin con invitados o clientes; quien solo debe ver usa el usuario invitado de solo lectura.

## Para cobrar de verdad (uno por uno, en prueba primero)

- [ ] Mercado Pago: Access Token + Public Key en Render. Cobro de prueba OK.
- [ ] Stripe (si se usa): Secret + Publishable en Render. Cobro de prueba OK.
- [ ] Facturación: sin PAC, registro manual de facturas del SAT en la pestaña Facturas. Automática: `BUSINESS_RFC` + CSD cargado en el PAC + usuario/contraseña del PAC en Render. Factura de prueba con UUID OK. (La app del SAT no tiene API.)
- [ ] Envíos: registro manual ya funciona sin API. Automático: API key de Estafeta / FedEx / DHL / Redpack en Render. Guía de prueba OK.
- [ ] Proveedores: API key de Syscom / CVA / Ingram / CompuSoluciones en Render. Sincronización OK.

## Limpieza final

- [ ] Borré o edité los datos de ejemplo que no quiero (órdenes, productos y clientes demo).
- [ ] Probé crear una orden nueva, marcarla pagada y revisar que la factura quede en `pendiente` (sin PAC) o emitida (con PAC).
- [ ] Guardé en un lugar seguro la URL de Render y la External Database URL (solo yo, no en el repo).

Si algo falla, revisa primero: `Render > dashboard-arma > Logs` y `Render > dashboard-arma > Environment`.
