# CineVault — Gestión de Colecciones Cinematográficas

Aplicación web desarrollada con **Node.js**, **Express**, **EJS** y **express-session** para catalogar películas y las copias que posee cada usuario (DVD, Blu-Ray, VHS y Digital).

Esta entrega evoluciona el prototipo estático de la Entrega 1 e incorpora:

- Renderizado dinámico en servidor con plantillas **EJS**.
- Persistencia de datos en archivos **JSON** mediante un módulo encapsulado (`lib/data.js`).
- Rutas parametrizadas (`/pelicula/:id`, `/copia/:id`).
- Autenticación real contra `data/users.json`.
- Control de acceso mediante sesiones y middleware de protección de rutas.

## Historias de Usuario (Metodología DCU)

- **HU-01: Exploración inicial de la plataforma.** Como usuario visitante, quiero ver una página de inicio clara con la descripción de la web y un listado de películas destacadas, para entender qué ofrece la aplicación antes de iniciar sesión.
- **HU-02: Inicio de sesión.** Como usuario registrado, quiero acceder con usuario y contraseña, para entrar a mi espacio personal y gestionar mi colección.
- **HU-03: Visualización de la colección propia.** Como usuario autenticado, quiero visualizar un listado exclusivo con mis copias, para saber qué títulos tengo de un vistazo.
- **HU-04: Consulta de detalles de una copia.** Como usuario autenticado, quiero hacer clic en una de mis copias para ver su ficha detallada, para consultar la sinopsis, el director, el género y el estado exacto de mi formato.
- **HU-05: Contacto y soporte.** Como usuario de la web, quiero disponer de un formulario de contacto para enviar dudas o sugerencias.
- **HU-06: Cierre de sesión.** Como usuario autenticado, quiero tener un botón visible para cerrar sesión, para proteger mi cuenta cuando termine de usar la aplicación.

## Requisitos

- Node.js 18 o superior.
- npm.

## Instalación y ejecución

```bash
npm install
npm start
```

Abrir en el navegador: <http://localhost:3000>

Para desarrollo con recarga automática del servidor:

```bash
npm run dev
```

La variable de entorno `PORT` permite cambiar el puerto (por defecto `3000`). La variable `SESSION_SECRET` permite definir el secreto de las sesiones; si no se define, se utiliza uno de desarrollo.

## Credenciales de prueba

| Usuario | Contraseña | Nombre | Copias |
| --- | --- | --- | --- |
| `usuario123` | `cine123` | Carlos Vera | 10 |
| `maria_lopez` | `cine123` | María López | 5 |
| `admin` | `admin123` | Administrador CineVault | 5 |

> Las credenciales se almacenan en texto plano en `data/users.json` con fines exclusivamente académicos. En un entorno real deben guardarse con un hash seguro (por ejemplo, `bcrypt`) y nunca en el repositorio.

## Estructura del proyecto

```
cinevault/
├── data/
│   ├── movies.json          # Catálogo de películas y metadatos
│   └── users.json           # Usuarios, credenciales y copias
├── legacy/                  # Vistas HTML estáticas de la Entrega 1 (referencia)
├── lib/
│   └── data.js              # Módulo encapsulado de acceso a datos JSON
├── public/
│   └── css/styles.css
├── views/
│   ├── partials/
│   │   ├── header.ejs
│   │   └── footer.ejs
│   ├── index.ejs
│   ├── login.ejs
│   ├── coleccion.ejs
│   ├── catalogo.ejs
│   ├── pelicula.ejs
│   ├── detalle.ejs
│   ├── contacto.ejs
│   └── error.ejs
├── package.json
└── server.js
```

## Modelo de datos

### `data/movies.json`

Cada película contiene:

```json
{
  "id": 1,
  "title": "Interstellar",
  "originalTitle": "Interstellar",
  "year": 2014,
  "genre": "Ciencia Ficción",
  "director": "Christopher Nolan",
  "synopsis": "...",
  "duration": 169,
  "rating": 8.7,
  "country": "Estados Unidos",
  "language": "Inglés"
}
```

### `data/users.json`

Cada usuario contiene sus credenciales y su catálogo de copias:

```json
{
  "id": 1,
  "username": "usuario123",
  "password": "cine123",
  "name": "Carlos Vera",
  "email": "usuario123@cinevault.test",
  "memberSince": "2024-01-15",
  "collection": [
    {
      "id": 1,
      "movieId": 1,
      "format": "DVD",
      "status": "fine",
      "edition": "Edición Especial 2 discos",
      "acquiredAt": "2021-03-14",
      "notes": "..."
    }
  ]
}
```

- **Formatos admitidos:** `DVD`, `Blu-Ray`, `Digital`, `VHS`.
- **Estados de conservación:** `fine` (Bueno), `worn` (Desgastado), `damaged` (Dañado), `lost` (Perdido).

## Rutas principales

| Método | Ruta | Acceso | Descripción |
| --- | --- | --- | --- |
| GET | `/` | Público | Inicio con películas destacadas y estadísticas |
| GET | `/login` | Público | Formulario de inicio de sesión |
| POST | `/login` | Público | Valida credenciales contra `users.json` y crea la sesión |
| POST | `/logout` | Autenticado | Destruye la sesión y redirige al inicio |
| GET | `/contacto` | Público | Formulario de contacto |
| POST | `/contacto` | Público | Confirma el mensaje mediante un aviso de sesión |
| GET | `/coleccion` | Protegido | Listado dinámico de las copias del usuario |
| GET | `/peliculas` | Protegido | Catálogo completo desde `movies.json` con búsqueda |
| GET | `/pelicula/:id` | Protegido | Detalle de una película y copias del usuario |
| GET | `/copia/:id` | Protegido | Detalle de una copia concreta |
| POST | `/copia/:id/estado` | Protegido | Actualiza y persiste el estado de conservación |

Si un usuario no autenticado intenta entrar en una ruta protegida, el middleware `requireAuth` guarda la URL solicitada y lo redirige a `/login`. Tras autenticarse, se le devuelve a esa URL.

## Implementación destacada

- **`lib/data.js`** centraliza la lectura/escritura de JSON: `getMovies`, `getMovieById`, `findUserByCredentials`, `getUserCollection`, `getCopyById`, `getCopiesByMovieForUser`, `updateCopyStatus` y utilidades de estado.
- **`server.js`** configura EJS, archivos estáticos, `express-session`, locales compartidos y los middlewares `requireAuth` / `requireGuest`.
- **Sesiones:** `express-session` con cookie `httpOnly`, `sameSite: 'lax'`, expiración de 2 horas y regeneración del ID de sesión tras el login para evitar fijación de sesión.
- **Autorización:** además de exigir autenticación, un usuario solo puede consultar y modificar sus propias copias.
- **Persistencia real:** el formulario de estado de la página de detalle escribe el cambio en `data/users.json` y se refleja en las siguientes peticiones.

## Vistas de la Entrega 1

Las vistas estáticas originales se conservan en `legacy/` únicamente como referencia histórica. Ya no se sirven desde `public/`, de modo que todas las páginas pasan por el renderizado EJS.
