const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const databasePath = process.env.ATLANTIC_DB_PATH
  || path.join(__dirname, '..', 'database', 'atlantic_city.sqlite');

if (databasePath !== ':memory:') {
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
}

const db = new DatabaseSync(databasePath);

db.exec(`
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    document_number TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    birth_date TEXT,
    segment TEXT NOT NULL DEFAULT 'nuevo',
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS customer_visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    visit_date TEXT NOT NULL,
    amount REAL NOT NULL DEFAULT 0,
    channel TEXT NOT NULL,
    notes TEXT,
    promotion_id INTEGER REFERENCES promotions(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS promotions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT,
    segment TEXT NOT NULL DEFAULT 'todos',
    discount REAL NOT NULL DEFAULT 0,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'borrador',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS customer_interactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('reclamo', 'observacion')),
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pendiente'
      CHECK (status IN ('pendiente', 'seguimiento', 'resuelto')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

const visitColumns = db.prepare('PRAGMA table_info(customer_visits)').all();
if (!visitColumns.some((column) => column.name === 'promotion_id')) {
  db.exec('ALTER TABLE customer_visits ADD COLUMN promotion_id INTEGER REFERENCES promotions(id) ON DELETE SET NULL');
}

module.exports = db;
