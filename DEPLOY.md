# Despliegue de Dashboard ARMA

## Antes de empezar

- Repositorio GitHub privado recomendado: `dashboard-arma`.
- No subir archivos `.env` ni credenciales reales.
- `ADMIN_USER` y `ADMIN_PASSWORD` se capturan como variables privadas en Render.
- Esta versión protege el panel y todas las rutas `/api/*` mediante autenticación HTTP Basic sobre HTTPS.

## 1. GitHub

Sube el contenido de esta carpeta al nivel raíz del repositorio. Deben quedar `server.js`, `package.json`, `render.yaml`, `db/` y `public/` directamente en la raíz.

## 2. Render Blueprint

1. Entra a https://dashboard.render.com.
2. Selecciona **New + > Blueprint**.
3. Conecta GitHub y elige el repositorio `dashboard-arma`.
4. Render leerá `render.yaml` y propondrá el servicio web y PostgreSQL.
5. Cuando solicite `ADMIN_USER` y `ADMIN_PASSWORD`, captura un usuario y una contraseña larga, única y que no uses en otros sitios.
6. Confirma **Apply** y espera el despliegue.

El servidor aplica automáticamente `db/schema.sql` al iniciar. Si `SEED_DEMO=true`, también carga los registros de demostración de forma idempotente. No hace falta Shell ni ejecutar `psql` manualmente.

## 3. Verificación

1. Abre `https://dashboard-arma.onrender.com` (usa la URL exacta que Render asigne).
2. El navegador solicitará usuario y contraseña.
3. Confirma que aparece el panel con los registros de demostración.
4. Comprueba `https://TU-SERVICIO.onrender.com/api/health`; debe devolver `ok: true` y `db: conectada`.
5. Sin credenciales, las demás rutas y el panel deben responder `401`.

## 4. Datos de demostración

`SEED_DEMO=true` agrega clientes, órdenes y productos ficticios. Cuando quieras iniciar con datos vacíos, cambia `SEED_DEMO=false` en Render y elimina manualmente los registros demo existentes si ya fueron insertados. El esquema no borra tablas ni datos.

## 5. Límites del plan gratuito

Render Postgres gratuito tiene 1 GB y expira 30 días después de crearse; después existe una ventana de 14 días para actualizarlo antes de que Render elimine la base y sus datos. No tiene respaldos. El servicio web gratuito se suspende tras 15 minutos sin tráfico y tarda alrededor de un minuto en volver. Úsalo solo para pruebas, nunca como única copia de información real del negocio.

## 6. Integraciones

El dashboard todavía no procesa cobros, timbra CFDI, genera guías ni consulta catálogos reales. Configurar una API key por sí solo no implementa esas integraciones. Esos módulos requieren desarrollo y pruebas independientes.
