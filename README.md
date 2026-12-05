# Atlantic City

Aplicación sencilla para registrar clientes, guardar sus visitas y organizar promociones.

## Iniciar el sistema

1. Instala Node.js 22.5 o superior.
2. En la carpeta del proyecto ejecuta `npm install`.
3. Configura `ADMIN_EMAIL` y `ADMIN_PASSWORD` en el archivo `.env`. `ADMIN_PASSWORD` debe tener al menos 8 caracteres.
4. Ejecuta `npm start`.
5. Abre `http://localhost:3001`.

La base SQLite se crea automáticamente en `database/atlantic_city.sqlite`. El proyecto inicia con una base vacía y usa `.env` para configurar el administrador.

El servidor solicita correo y contraseña antes de mostrar el panel. En el primer inicio se crea el administrador directamente en la base SQLite; la contraseña se guarda cifrada y la sesión dura hasta 8 horas. El servidor solo acepta conexiones desde esta computadora.

## Módulos

- **Inicio:** muestra clientes, promociones activas, visitas, consumo y segmentos.
- **Clientes:** registra, busca, edita y elimina clientes; cada ficha muestra sus visitas.
- **Promociones:** crea ofertas, define el descuento y las asigna a un segmento.
- **Reclamos y observaciones:** registra comentarios por cliente y actualiza su estado.
- **Reportes:** resume visitas, consumo, segmentos y promociones más utilizadas; permite exportar CSV.

Los segmentos se calculan automáticamente usando las visitas y el consumo de los últimos 12 meses: nuevo (menos de 2 visitas), ocasional (2 o más), frecuente (5 o más y al menos S/ 500 de consumo), preferente (10 o más y al menos S/ 1,000 de consumo). El consumo se registra y muestra en soles (S/).

Para medir el uso de promociones, selecciona la promoción utilizada al registrar una visita. Las visitas ya existentes no se asignan a promociones retroactivamente.

## Tecnologías y archivos

| Tecnología | Para qué sirve |
| --- | --- |
| Node.js | Ejecuta el sistema y SQLite. |
| Express | Conecta las pantallas con las operaciones. |
| SQLite | Guarda clientes, visitas y promociones en un archivo. |
| HTML | Crea las pantallas. |
| CSS | Da diseño al sistema. |
| JavaScript | Realiza las operaciones y actualiza las pantallas. |

- `server.js`: rutas para consultar, registrar, editar y eliminar.
- `src/database.js`: crea las tablas de SQLite al iniciar.
- `public/index.html`: estructura de la pantalla.
- `public/styles.css`: colores y diseño.
- `public/app.js`: navegación, formularios y acciones de la interfaz.
