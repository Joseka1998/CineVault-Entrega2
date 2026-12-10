/**
 * Módulo de acceso a datos de CineVault.
 *
 * Encapsula la lectura y escritura de los archivos JSON que actúan como
 * persistencia de la aplicación:
 *   - data/movies.json: catálogo de películas y sus metadatos.
 *   - data/users.json:  usuarios, credenciales y copias que poseen.
 *
 * El resto de la aplicación (server.js y las vistas) solo consume las
 * funciones públicas exportadas al final del archivo.
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const MOVIES_FILE = path.join(DATA_DIR, 'movies.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

const COPY_FORMATS = ['DVD', 'Blu-Ray', 'Digital', 'VHS'];
const COPY_STATUSES = ['fine', 'worn', 'damaged', 'lost'];

const STATUS_META = {
  fine: { label: 'Bueno', className: 'status-fine', textClass: 'text-fine' },
  worn: { label: 'Desgastado', className: 'status-worn', textClass: 'text-worn' },
  damaged: { label: 'Dañado', className: 'status-damaged', textClass: 'text-damaged' },
  lost: { label: 'Perdido', className: 'status-lost', textClass: 'text-lost' }
};

/**
 * Lee y parsea un archivo JSON. Lanza un error descriptivo si el archivo
 * no existe o contiene JSON inválido.
 */
function readJSON(filePath) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (error) {
    throw new Error(
      `No se pudo leer el archivo de datos "${path.basename(filePath)}": ${error.message}`
    );
  }
}

/**
 * Escribe un archivo JSON con formato legible (2 espacios de indentación).
 */
function writeJSON(filePath, data) {
  try {
    fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  } catch (error) {
    throw new Error(
      `No se pudo escribir el archivo de datos "${path.basename(filePath)}": ${error.message}`
    );
  }
}

function toNumber(value) {
  const number = Number(value);
  return Number.isInteger(number) ? number : null;
}

/* --------------------------------------------------------------------------
 * Películas
 * ------------------------------------------------------------------------ */

function getMovies() {
  const movies = readJSON(MOVIES_FILE);
  return Array.isArray(movies) ? movies : [];
}

function getMovieById(id) {
  const movieId = toNumber(id);
  if (movieId === null) return null;
  return getMovies().find((movie) => movie.id === movieId) || null;
}

/* --------------------------------------------------------------------------
 * Usuarios y autenticación
 * ------------------------------------------------------------------------ */

function getUsers() {
  const users = readJSON(USERS_FILE);
  return Array.isArray(users) ? users : [];
}

function getUserById(id) {
  const userId = toNumber(id);
  if (userId === null) return null;
  return getUsers().find((user) => user.id === userId) || null;
}

/**
 * Comprueba las credenciales contra users.json. El nombre de usuario no
 * distingue mayúsculas/minúsculas; la contraseña sí.
 */
function findUserByCredentials(username, password) {
  const normalizedUsername = String(username || '').trim().toLowerCase();
  const normalizedPassword = String(password || '');

  const user = getUsers().find(
    (candidate) =>
      String(candidate.username || '').toLowerCase() === normalizedUsername &&
      String(candidate.password || '') === normalizedPassword
  );

  return user || null;
}

/**
 * Devuelve una versión segura del usuario (sin contraseña) para guardarla
 * en la sesión o pasarla a las vistas.
 */
function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    email: user.email,
    memberSince: user.memberSince
  };
}

/* --------------------------------------------------------------------------
 * Copias de la colección
 * ------------------------------------------------------------------------ */

/**
 * Devuelve la colección de un usuario con los metadatos de cada película
 * ya combinados en la propiedad `movie`.
 */
function getUserCollection(userId) {
  const user = getUserById(userId);
  if (!user || !Array.isArray(user.collection)) return [];

  const moviesById = new Map(getMovies().map((movie) => [movie.id, movie]));

  return user.collection
    .filter((copy) => moviesById.has(copy.movieId))
    .map((copy) => ({
      ...copy,
      movie: moviesById.get(copy.movieId)
    }));
}

/**
 * Busca una copia por su ID en todas las colecciones y devuelve la copia,
 * su película y el propietario. Devuelve null si no existe.
 */
function getCopyById(copyId) {
  const numericId = toNumber(copyId);
  if (numericId === null) return null;

  const moviesById = new Map(getMovies().map((movie) => [movie.id, movie]));

  for (const user of getUsers()) {
    const collection = Array.isArray(user.collection) ? user.collection : [];
    const copy = collection.find((candidate) => candidate.id === numericId);
    if (!copy) continue;

    const movie = moviesById.get(copy.movieId);
    if (!movie) return null;

    return {
      copy,
      movie,
      owner: {
        id: user.id,
        username: user.username,
        name: user.name
      }
    };
  }

  return null;
}

/**
 * Copias de una película concreta dentro de la colección de un usuario.
 */
function getCopiesByMovieForUser(movieId, userId) {
  const numericMovieId = toNumber(movieId);
  if (numericMovieId === null) return [];
  return getUserCollection(userId).filter((copy) => copy.movieId === numericMovieId);
}

/**
 * Actualiza el estado de conservación de una copia y persiste el cambio en
 * users.json. Devuelve true si la copia existía y pertenecía al usuario.
 */
function updateCopyStatus(userId, copyId, status) {
  const numericUserId = toNumber(userId);
  const numericCopyId = toNumber(copyId);

  if (numericUserId === null || numericCopyId === null) return false;
  if (!COPY_STATUSES.includes(status)) return false;

  const users = getUsers();
  const user = users.find((candidate) => candidate.id === numericUserId);
  if (!user || !Array.isArray(user.collection)) return false;

  const copy = user.collection.find((candidate) => candidate.id === numericCopyId);
  if (!copy) return false;

  copy.status = status;
  copy.updatedAt = new Date().toISOString();
  writeJSON(USERS_FILE, users);
  return true;
}

/* --------------------------------------------------------------------------
 * Utilidades de presentación y estadísticas
 * ------------------------------------------------------------------------ */

function statusLabel(status) {
  return STATUS_META[status] ? STATUS_META[status].label : status;
}

function statusClass(status) {
  return STATUS_META[status] ? STATUS_META[status].className : 'status-unknown';
}

function statusTextClass(status) {
  return STATUS_META[status] ? STATUS_META[status].textClass : '';
}

function getStats() {
  const users = getUsers();
  const copies = users.reduce(
    (total, user) => total + (Array.isArray(user.collection) ? user.collection.length : 0),
    0
  );

  return {
    movies: getMovies().length,
    users: users.length,
    copies
  };
}

module.exports = {
  COPY_FORMATS,
  COPY_STATUSES,
  STATUS_META,
  getMovies,
  getMovieById,
  getUsers,
  getUserById,
  findUserByCredentials,
  sanitizeUser,
  getUserCollection,
  getCopyById,
  getCopiesByMovieForUser,
  updateCopyStatus,
  statusLabel,
  statusClass,
  statusTextClass,
  getStats
};
