// Basis data lokal Order Service: SQLite (relasional), memakai modul bawaan node:sqlite
const { DatabaseSync } = require("node:sqlite");
const path = require("node:path");

const lokasi = process.env.DB_PATH || path.join(__dirname, "..", "pesanan.db");
const db = new DatabaseSync(lokasi);

db.exec(`
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS pesanan (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    nama_pemesan  TEXT    NOT NULL,
    nim           TEXT,
    catatan       TEXT,
    status        TEXT    NOT NULL DEFAULT 'menunggu'
                  CHECK (status IN ('menunggu','diproses',
                         'siap','selesai','dibatalkan')),
    total         INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS item_pesanan (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    pesanan_id  INTEGER NOT NULL
                REFERENCES pesanan(id) ON DELETE CASCADE,
    -- menu_id merujuk menu.id di Menu Service (cloud)
    menu_id     INTEGER NOT NULL,
    -- salinan nama & harga menu saat dipesan
    nama_menu   TEXT    NOT NULL,
    harga       INTEGER NOT NULL,
    jumlah      INTEGER NOT NULL CHECK (jumlah > 0),
    subtotal    INTEGER NOT NULL
  );
`);

module.exports = db;
