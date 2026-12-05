const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
const db = require('./src/database');

function loadEnvironment() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;

  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([^#=]+)=(.*)$/);
    if (!match) continue;
    const key = match[1].trim();
    if (process.env[key] === undefined) {
      process.env[key] = match[2].trim();
    }
  }
}

loadEnvironment();

const app = express();
const port = Number(process.env.PORT || 3000);
const publicDirectory = path.join(__dirname, 'public');
const sessions = new Map();

app.use(express.json({ limit: '50kb' }));
app.use(express.static(publicDirectory));

function getSession(req) {
  const cookie = String(req.headers.cookie || '');
  const match = cookie.match(/(?:^|;\s*)atlantic_session=([^;]+)/);
  if (!match) return null;

  const token = decodeURIComponent(match[1]);
  const session = sessions.get(token);
  if (!session) return null;
  if (Date.now() - session.createdAt > 28800000) {
    sessions.delete(token);
    return null;
  }
  return session;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, storedHash) {
  const [salt, hash] = String(storedHash).split(':');
  if (!salt || !hash) return false;
  const computed = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return expected.length === computed.length && crypto.timingSafeEqual(computed, expected);
}

function envAdminConfigured() {
  const email = text(process.env.ADMIN_EMAIL);
  const password = text(process.env.ADMIN_PASSWORD);
  return Boolean(email && password.length >= 8);
}

function syncEnvironmentAdmin() {
  if (!envAdminConfigured()) return;

  const name = text(process.env.ADMIN_NAME) || 'Administrador';
  const email = text(process.env.ADMIN_EMAIL).toLowerCase();
  const password = text(process.env.ADMIN_PASSWORD);
  const firstUser = db.prepare('SELECT id, name, email, password_hash FROM users ORDER BY id LIMIT 1').get();

  if (!firstUser) {
    db.prepare('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)')
      .run(name, email, hashPassword(password));
    return;
  }

  const passwordHash = verifyPassword(password, firstUser.password_hash)
    ? firstUser.password_hash
    : hashPassword(password);

  db.prepare(
    'UPDATE users SET name = ?, email = ?, password_hash = ? WHERE id = ?'
  ).run(name, email, passwordHash, firstUser.id);
}

function requireAuth(req, res, next) {
  if (!getSession(req)) return res.status(401).json({ error: 'Inicia sesión para continuar.' });
  next();
}

app.post('/api/setup', (req, res) => {
  const userCount = db.prepare('SELECT COUNT(*) AS total FROM users').get().total;
  if (userCount > 0) return res.status(403).json({ error: 'La configuración inicial ya fue completada.' });

  const name = text(process.env.ADMIN_NAME) || 'Administrador';
  const email = text(req.body.email).toLowerCase();
  const password = text(req.body.password);
  if (!email || password.length < 8) {
    return res.status(400).json({ error: 'Ingresa un correo válido y una contraseña de al menos 8 caracteres.' });
  }

  const result = db.prepare(
    'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)'
  ).run(name, email, hashPassword(password));
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { id: Number(result.lastInsertRowid), name, email, createdAt: Date.now() });
  res.setHeader('Set-Cookie',
    `atlantic_session=${token}; HttpOnly; Path=/; SameSite=Strict; Max-Age=28800`);
  res.json({ success: true, name, email });
});

app.post('/api/login', (req, res) => {
  const email = text(req.body.email).toLowerCase();
  const password = text(req.body.password);
  const user = db.prepare(
    'SELECT id, name, email, password_hash FROM users WHERE email = ?'
  ).get(email);

  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
  }

  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { id: user.id, name: user.name, email: user.email, createdAt: Date.now() });
  res.setHeader('Set-Cookie',
    `atlantic_session=${token}; HttpOnly; Path=/; SameSite=Strict; Max-Age=28800`);
  res.json({ success: true, name: user.name, email: user.email });
});

app.post('/api/logout', (req, res) => {
  const cookie = String(req.headers.cookie || '');
  const match = cookie.match(/(?:^|;\s*)atlantic_session=([^;]+)/);
  if (match) sessions.delete(decodeURIComponent(match[1]));
  res.setHeader('Set-Cookie', 'atlantic_session=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0');
  res.json({ success: true });
});

app.get('/api/status', (req, res) => {
  const userCount = db.prepare('SELECT COUNT(*) AS total FROM users').get().total;
  res.json({ setupRequired: userCount === 0 && !envAdminConfigured() });
});

app.get('/api/session', (req, res) => {
  const session = getSession(req);
  if (!session) {
    const userCount = db.prepare('SELECT COUNT(*) AS total FROM users').get().total;
    return res.status(401).json({
      authenticated: false,
      setupRequired: userCount === 0 && !envAdminConfigured()
    });
  }
  res.json({
    authenticated: true,
    name: session.name,
    email: session.email
  });
});

app.use('/api', (req, res, next) => {
  if (['/login', '/setup', '/status', '/session', '/logout'].includes(req.path)) return next();
  requireAuth(req, res, next);
});

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

syncEnvironmentAdmin();

function recalculateSegment(customerId) {
  const visits = db.prepare(`
    SELECT COUNT(*) AS count, COALESCE(SUM(amount), 0) AS spent
    FROM customer_visits
    WHERE customer_id = ? AND visit_date >= datetime('now', '-12 months')
  `).get(customerId);

  let segment = 'nuevo';
  if (visits.count >= 10 && visits.spent >= 1000) segment = 'preferente';
  else if (visits.count >= 5 && visits.spent >= 500) segment = 'frecuente';
  else if (visits.count >= 2) segment = 'ocasional';

  db.prepare('UPDATE customers SET segment = ? WHERE id = ?').run(segment, customerId);
}

function recalculateAllSegments() {
  const customers = db.prepare('SELECT id FROM customers').all();
  customers.forEach((customer) => recalculateSegment(customer.id));
}

function validPromotion(body) {
  const segments = ['todos', 'nuevo', 'ocasional', 'frecuente', 'preferente'];
  const discount = Number(body.discount);
  if (!text(body.title) || !text(body.start_date) || !text(body.end_date)) {
    return 'Completa el nombre y las fechas de la promoción.';
  }
  if (!segments.includes(body.segment) || !Number.isFinite(discount) || discount < 0 || discount > 100) {
    return 'Revisa el segmento y el descuento de la promoción.';
  }
  if (body.end_date < body.start_date) return 'La fecha de término debe ser posterior al inicio.';
  return null;
}

app.get('/api/dashboard', (req, res) => {
  recalculateAllSegments();
  const customers = db.prepare('SELECT COUNT(*) AS total FROM customers').get().total;
  const promotions = db.prepare(`
    SELECT COUNT(*) AS total FROM promotions
    WHERE status = 'activa' AND start_date <= date('now') AND end_date >= date('now')
  `).get().total;
  const visits = db.prepare(`
    SELECT COUNT(*) AS count, COALESCE(SUM(amount), 0) AS spent
    FROM customer_visits WHERE visit_date >= datetime('now', '-12 months')
  `).get();
  const segments = db.prepare(`
    SELECT segment, COUNT(*) AS total FROM customers GROUP BY segment
  `).all();
  const recentCustomers = db.prepare(`
    SELECT id, full_name, document_number, segment, created_at
    FROM customers ORDER BY created_at DESC LIMIT 5
  `).all();

  res.json({ customers, promotions, visits: visits.count, spent: visits.spent, segments, recentCustomers });
});

app.get('/api/customers', (req, res) => {
  recalculateAllSegments();
  const search = `%${text(req.query.search)}%`;
  const segment = text(req.query.segment);
  const customers = db.prepare(`
    SELECT c.id, c.document_number, c.full_name, c.email, c.phone, c.birth_date,
           c.segment, c.notes, c.created_at,
           COUNT(v.id) AS visit_count, COALESCE(SUM(v.amount), 0) AS total_spent
    FROM customers c
    LEFT JOIN customer_visits v
      ON v.customer_id = c.id AND v.visit_date >= datetime('now', '-12 months')
    WHERE (c.full_name LIKE ? OR c.document_number LIKE ? OR COALESCE(c.email, '') LIKE ?)
      AND (? = '' OR c.segment = ?)
    GROUP BY c.id
    ORDER BY c.full_name
  `).all(search, search, search, segment, segment);
  res.json(customers);
});

app.get('/api/customers/:id', (req, res) => {
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id);
  if (!customer) return res.status(404).json({ error: 'No se encontró el cliente.' });

  const visits = db.prepare(`
    SELECT id, visit_date, amount, channel, notes
    FROM customer_visits WHERE customer_id = ?
    ORDER BY visit_date DESC LIMIT 50
  `).all(req.params.id);
  res.json({ customer, visits });
});

app.post('/api/customers', (req, res) => {
  const documentNumber = text(req.body.document_number);
  const fullName = text(req.body.full_name);
  if (!documentNumber || !fullName) {
    return res.status(400).json({ error: 'El nombre y el documento son obligatorios.' });
  }

  const result = db.prepare(`
    INSERT INTO customers (document_number, full_name, email, phone, birth_date, notes)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    documentNumber,
    fullName,
    text(req.body.email) || null,
    text(req.body.phone) || null,
    text(req.body.birth_date) || null,
    text(req.body.notes) || null
  );
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

app.put('/api/customers/:id', (req, res) => {
  const documentNumber = text(req.body.document_number);
  const fullName = text(req.body.full_name);
  if (!documentNumber || !fullName) {
    return res.status(400).json({ error: 'El nombre y el documento son obligatorios.' });
  }

  const result = db.prepare(`
    UPDATE customers
    SET document_number = ?, full_name = ?, email = ?, phone = ?, birth_date = ?, notes = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(
    documentNumber,
    fullName,
    text(req.body.email) || null,
    text(req.body.phone) || null,
    text(req.body.birth_date) || null,
    text(req.body.notes) || null,
    req.params.id
  );
  if (!result.changes) return res.status(404).json({ error: 'No se encontró el cliente.' });
  res.json({ success: true });
});

app.delete('/api/customers/:id', (req, res) => {
  const result = db.prepare('DELETE FROM customers WHERE id = ?').run(req.params.id);
  if (!result.changes) return res.status(404).json({ error: 'No se encontró el cliente.' });
  res.json({ success: true });
});

app.post('/api/customers/:id/visits', (req, res) => {
  const customer = db.prepare('SELECT id FROM customers WHERE id = ?').get(req.params.id);
  if (!customer) return res.status(404).json({ error: 'No se encontró el cliente.' });

  const amount = Number(req.body.amount);
  const visitDate = text(req.body.visit_date).replace('T', ' ');
  const channels = ['presencial', 'telefonico', 'en_linea'];
  const promotionId = req.body.promotion_id ? Number(req.body.promotion_id) : null;
  if (!visitDate || !Number.isFinite(amount) || amount < 0 || !channels.includes(req.body.channel)
    || (promotionId !== null && (!Number.isInteger(promotionId)
      || !db.prepare('SELECT id FROM promotions WHERE id = ?').get(promotionId)))) {
    return res.status(400).json({ error: 'Revisa la fecha, el monto, el canal y la promoción de la visita.' });
  }

  const result = db.prepare(`
    INSERT INTO customer_visits (customer_id, visit_date, amount, channel, notes, promotion_id)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(req.params.id, visitDate, amount, req.body.channel, text(req.body.notes) || null, promotionId);
  recalculateSegment(req.params.id);
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

app.get('/api/interactions', (req, res) => {
  const interactions = db.prepare(`
    SELECT i.id, i.customer_id, c.full_name AS customer_name, i.type, i.description,
           i.status, i.created_at
    FROM customer_interactions i
    JOIN customers c ON c.id = i.customer_id
    ORDER BY i.created_at DESC, i.id DESC
  `).all();
  res.json(interactions);
});

app.post('/api/interactions', (req, res) => {
  const customerId = Number(req.body.customer_id);
  const type = text(req.body.type);
  const description = text(req.body.description);
  if (!Number.isInteger(customerId) || !db.prepare('SELECT id FROM customers WHERE id = ?').get(customerId)) {
    return res.status(400).json({ error: 'Selecciona un cliente válido.' });
  }
  if (!['reclamo', 'observacion'].includes(type) || !description) {
    return res.status(400).json({ error: 'Selecciona el tipo y escribe el detalle.' });
  }

  const result = db.prepare(`
    INSERT INTO customer_interactions (customer_id, type, description)
    VALUES (?, ?, ?)
  `).run(customerId, type, description);
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

app.put('/api/interactions/:id', (req, res) => {
  const status = text(req.body.status);
  if (!['pendiente', 'seguimiento', 'resuelto'].includes(status)) {
    return res.status(400).json({ error: 'Selecciona un estado válido.' });
  }
  const result = db.prepare('UPDATE customer_interactions SET status = ? WHERE id = ?')
    .run(status, req.params.id);
  if (!result.changes) return res.status(404).json({ error: 'No se encontró el reclamo u observación.' });
  res.json({ success: true });
});

app.get('/api/promotions', (req, res) => {
  const promotions = db.prepare(`
    SELECT p.*,
      (SELECT COUNT(*) FROM customers c
       WHERE p.segment = 'todos' OR c.segment = p.segment) AS eligible_customers
    FROM promotions p ORDER BY p.created_at DESC
  `).all();
  res.json(promotions);
});

app.post('/api/promotions', (req, res) => {
  const error = validPromotion(req.body);
  if (error) return res.status(400).json({ error });

  const result = db.prepare(`
    INSERT INTO promotions (title, description, segment, discount, start_date, end_date, status)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    text(req.body.title),
    text(req.body.description) || null,
    req.body.segment,
    Number(req.body.discount),
    req.body.start_date,
    req.body.end_date,
    req.body.status === 'activa' || req.body.status === 'finalizada' ? req.body.status : 'borrador'
  );
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

app.put('/api/promotions/:id', (req, res) => {
  const error = validPromotion(req.body);
  if (error) return res.status(400).json({ error });

  const result = db.prepare(`
    UPDATE promotions
    SET title = ?, description = ?, segment = ?, discount = ?, start_date = ?, end_date = ?, status = ?
    WHERE id = ?
  `).run(
    text(req.body.title),
    text(req.body.description) || null,
    req.body.segment,
    Number(req.body.discount),
    req.body.start_date,
    req.body.end_date,
    ['borrador', 'activa', 'finalizada'].includes(req.body.status) ? req.body.status : 'borrador',
    req.params.id
  );
  if (!result.changes) return res.status(404).json({ error: 'No se encontró la promoción.' });
  res.json({ success: true });
});

app.delete('/api/promotions/:id', (req, res) => {
  const result = db.prepare('DELETE FROM promotions WHERE id = ?').run(req.params.id);
  if (!result.changes) return res.status(404).json({ error: 'No se encontró la promoción.' });
  res.json({ success: true });
});

app.get('/api/reports', (req, res) => {
  recalculateAllSegments();
  const segments = db.prepare(`
    SELECT segment, COUNT(*) AS total FROM customers GROUP BY segment ORDER BY segment
  `).all();
  const monthly = db.prepare(`
    SELECT strftime('%Y-%m', created_at) AS month, COUNT(*) AS total
    FROM customers WHERE created_at >= datetime('now', '-12 months')
    GROUP BY month ORDER BY month
  `).all();
  const visits = db.prepare(`
    SELECT COUNT(*) AS count, COALESCE(SUM(amount), 0) AS spent
    FROM customer_visits WHERE visit_date >= datetime('now', '-12 months')
  `).get();
  const promotions = db.prepare(`
    SELECT status, COUNT(*) AS total FROM promotions GROUP BY status ORDER BY status
  `).all();
  const promotionUsage = db.prepare(`
    SELECT p.id, p.title, COUNT(v.id) AS uses
    FROM promotions p
    LEFT JOIN customer_visits v
      ON v.promotion_id = p.id AND v.visit_date >= datetime('now', '-12 months')
    GROUP BY p.id
    ORDER BY uses DESC, p.title
  `).all();
  res.json({ segments, monthly, visits: visits.count, spent: visits.spent, promotions, promotionUsage });
});

app.use((error, req, res, next) => {
  if (error.message && error.message.includes('UNIQUE constraint failed')) {
    return res.status(409).json({ error: 'Ya existe un cliente con ese documento.' });
  }
  console.error(error);
  res.status(500).json({ error: 'Ocurrió un error. Revisa la consola del servidor.' });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'No se encontró esa opción.' }));

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`Atlantic City listo en el puerto${port}`);
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`No se pudo iniciar: el puerto ${port} ya está en uso.`);
    console.error(`Cierra el servidor anterior o inicia otro puerto con $env:PORT=3001; node server.js`);
  } else {
    console.error('No se pudo iniciar el servidor:', error.message);
  }
  process.exitCode = 1;
});
