const express = require('express');
const path = require('path');
const session = require('express-session');

const data = require('./lib/data');

const app = express();
const PORT = process.env.PORT || 3000;
const SESSION_NAME = 'cinevault.sid';
const SESSION_SECRET =
  process.env.SESSION_SECRET || 'cinevault-dev-secret-cambiar-en-produccion';

/* --------------------------------------------------------------------------
 * Configuración general
 * ------------------------------------------------------------------------ */

app.disable('x-powered-by');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Los archivos estáticos solo contienen CSS. Se desactiva el index automático
// para que la ruta "/" siempre pase por el renderizado dinámico de EJS.
app.use(express.static(path.join(__dirname, 'public'), { index: false }));
app.use(express.urlencoded({ extended: false }));

app.use(
  session({
    name: SESSION_NAME,
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 2 // 2 horas
    }
  })
);

// Locales disponibles en todas las vistas EJS.
app.use((req, res, next) => {
  res.locals.currentUser = req.session.user || null;
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;

  res.locals.statusLabel = data.statusLabel;
  res.locals.statusClass = data.statusClass;
  res.locals.statusTextClass = data.statusTextClass;
  res.locals.copyFormats = data.COPY_FORMATS;
  res.locals.copyStatuses = data.COPY_STATUSES;

  next();
});

/* --------------------------------------------------------------------------
 * Helpers
 * ------------------------------------------------------------------------ */

/**
 * Solo permite redirecciones internas ("/ruta") para evitar open redirects.
 */
function safeRedirect(target, fallback = '/coleccion') {
  if (typeof target !== 'string') return fallback;
  if (!target.startsWith('/') || target.startsWith('//')) return fallback;
  return target;
}

function queryString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function bodyString(value) {
  return typeof value === 'string' ? value : '';
}

function setFlash(req, type, message) {
  req.session.flash = { type, message };
}

function renderError(res, statusCode, message, title) {
  return res.status(statusCode).render('error', {
    title,
    active: '',
    statusCode,
    message
  });
}

/**
 * Middleware de protección: exige una sesión autenticada. Si no existe,
 * guarda la URL solicitada y redirige al login.
 */
function requireAuth(req, res, next) {
  if (req.session.user) return next();

  if (req.method === 'GET') {
    req.session.returnTo = req.originalUrl;
  }
  setFlash(req, 'warning', 'Debes iniciar sesión para acceder a esa sección.');
  return res.redirect('/login');
}

/**
 * Evita que un usuario ya autenticado vuelva a ver el formulario de login.
 */
function requireGuest(req, res, next) {
  if (req.session.user) return res.redirect('/coleccion');
  return next();
}

/* --------------------------------------------------------------------------
 * Rutas públicas
 * ------------------------------------------------------------------------ */

app.get('/', (req, res) => {
  const movies = data.getMovies();
  const featuredMovies = [...movies]
    .sort((a, b) => (b.rating || 0) - (a.rating || 0))
    .slice(0, 3);

  if (req.query.logout === '1') {
    res.locals.flash = { type: 'success', message: 'Has cerrado sesión correctamente.' };
  }

  res.render('index', {
    title: 'Inicio',
    active: 'inicio',
    featuredMovies,
    stats: data.getStats()
  });
});

app.get('/login', requireGuest, (req, res) => {
  if (req.query.logout === '1') {
    res.locals.flash = { type: 'success', message: 'Has cerrado sesión correctamente.' };
  }

  res.render('login', {
    title: 'Iniciar sesión',
    active: 'login',
    error: null,
    username: '',
    next: safeRedirect(queryString(req.query.next), '')
  });
});

app.post('/login', (req, res, next) => {
  const username = bodyString(req.body.username);
  const password = bodyString(req.body.password);
  const nextUrl = bodyString(req.body.next);

  const user = data.findUserByCredentials(username, password);

  if (!user) {
    return res.status(401).render('login', {
      title: 'Iniciar sesión',
      active: 'login',
      error: 'Usuario o contraseña incorrectos. Inténtalo de nuevo.',
      username: username.trim(),
      next: safeRedirect(nextUrl, '')
    });
  }

  const destination = safeRedirect(req.session.returnTo || nextUrl, '/coleccion');

  // Regenerar la sesión evita la fijación de sesión tras el login.
  return req.session.regenerate((error) => {
    if (error) return next(error);

    req.session.user = data.sanitizeUser(user);
    req.session.flash = {
      type: 'success',
      message: `Bienvenido de nuevo, ${user.name}.`
    };

    return res.redirect(destination);
  });
});

app.post('/logout', (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie(SESSION_NAME);
    return res.redirect('/?logout=1');
  });
});

app.get('/contacto', (req, res) => {
  res.render('contacto', {
    title: 'Contacto',
    active: 'contacto'
  });
});

app.post('/contacto', (req, res) => {
  setFlash(req, 'success', 'Mensaje enviado correctamente. Gracias por escribirnos.');
  res.redirect('/contacto');
});

/* --------------------------------------------------------------------------
 * Rutas protegidas
 * ------------------------------------------------------------------------ */

// Listado de la colección personal del usuario autenticado.
app.get('/coleccion', requireAuth, (req, res) => {
  const allCopies = data.getUserCollection(req.session.user.id);

  const selectedFormat = queryString(req.query.formato);
  const selectedStatus = queryString(req.query.estado);

  const format = data.COPY_FORMATS.includes(selectedFormat) ? selectedFormat : '';
  const status = data.COPY_STATUSES.includes(selectedStatus) ? selectedStatus : '';

  const copies = allCopies.filter(
    (copy) =>
      (!format || copy.format === format) && (!status || copy.status === status)
  );

  res.render('coleccion', {
    title: 'Mi colección',
    active: 'coleccion',
    copies,
    totalCopies: allCopies.length,
    filters: { format, status }
  });
});

// Catálogo completo de películas (requiere autenticación).
app.get('/peliculas', requireAuth, (req, res) => {
  const query = queryString(req.query.q);
  const movies = data.getMovies();
  const userCopies = data.getUserCollection(req.session.user.id);

  const copiesByMovie = userCopies.reduce((accumulator, copy) => {
    accumulator[copy.movieId] = (accumulator[copy.movieId] || 0) + 1;
    return accumulator;
  }, {});

  let results = movies.map((movie) => ({
    ...movie,
    copyCount: copiesByMovie[movie.id] || 0
  }));

  if (query) {
    const needle = query.toLowerCase();
    results = results.filter(
      (movie) =>
        movie.title.toLowerCase().includes(needle) ||
        movie.director.toLowerCase().includes(needle) ||
        movie.genre.toLowerCase().includes(needle)
    );
  }

  res.render('catalogo', {
    title: 'Catálogo',
    active: 'catalogo',
    movies: results,
    totalMovies: movies.length,
    query
  });
});

// Detalle de una película por ID (ruta parametrizada).
app.get('/pelicula/:id', requireAuth, (req, res) => {
  const movie = data.getMovieById(req.params.id);

  if (!movie) {
    return renderError(
      res,
      404,
      'La película solicitada no existe en el catálogo.',
      'Película no encontrada'
    );
  }

  const copies = data.getCopiesByMovieForUser(movie.id, req.session.user.id);

  return res.render('pelicula', {
    title: movie.title,
    active: 'catalogo',
    movie,
    copies
  });
});

// Detalle de una copia concreta por ID (ruta parametrizada).
app.get('/copia/:id', requireAuth, (req, res) => {
  const result = data.getCopyById(req.params.id);

  if (!result) {
    return renderError(
      res,
      404,
      'La copia solicitada no existe en la colección.',
      'Copia no encontrada'
    );
  }

  // Control de acceso: cada usuario solo puede consultar sus propias copias.
  if (result.owner.id !== req.session.user.id) {
    return renderError(
      res,
      403,
      'Esta copia no pertenece a tu colección. Solo puedes consultar tus propias copias.',
      'Acceso denegado'
    );
  }

  const relatedCopies = data.getCopiesByMovieForUser(
    result.movie.id,
    req.session.user.id
  );

  return res.render('detalle', {
    title: `${result.movie.title} · Copia #${result.copy.id}`,
    active: 'coleccion',
    copy: result.copy,
    movie: result.movie,
    relatedCopies
  });
});

// Actualización del estado de conservación (escritura en users.json).
app.post('/copia/:id/estado', requireAuth, (req, res) => {
  const result = data.getCopyById(req.params.id);

  if (!result) {
    return renderError(
      res,
      404,
      'La copia solicitada no existe en la colección.',
      'Copia no encontrada'
    );
  }

  if (result.owner.id !== req.session.user.id) {
    return renderError(
      res,
      403,
      'No puedes modificar una copia que no pertenece a tu colección.',
      'Acceso denegado'
    );
  }

  const status = bodyString(req.body.status);

  if (!data.COPY_STATUSES.includes(status)) {
    setFlash(req, 'error', 'El estado de conservación indicado no es válido.');
    return res.redirect(`/copia/${result.copy.id}`);
  }

  data.updateCopyStatus(req.session.user.id, result.copy.id, status);

  setFlash(
    req,
    'success',
    `Estado de la copia #${result.copy.id} actualizado a "${data.statusLabel(status)}".`
  );

  return res.redirect(`/copia/${result.copy.id}`);
});

/* --------------------------------------------------------------------------
 * 404 y manejo de errores
 * ------------------------------------------------------------------------ */

app.use((req, res) => {
  renderError(
    res,
    404,
    'La página que buscas no existe o ha sido movida.',
    'Página no encontrada'
  );
});

app.use((error, req, res, next) => {
  console.error('[CineVault] Error inesperado:', error);

  if (res.headersSent) return next(error);

  return renderError(
    res,
    500,
    'Ha ocurrido un error inesperado en el servidor. Inténtalo de nuevo más tarde.',
    'Error interno'
  );
});

/* --------------------------------------------------------------------------
 * Arranque
 * ------------------------------------------------------------------------ */

if (require.main === module) {
  app.listen(PORT, () => {
    const stats = data.getStats();
    console.log(`Servidor CineVault corriendo en http://localhost:${PORT}`);
    console.log(
      `Datos cargados: ${stats.movies} películas, ${stats.users} usuarios, ${stats.copies} copias.`
    );
  });
}

module.exports = app;
