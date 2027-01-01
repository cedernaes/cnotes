import path from "node:path"
import Database from "better-sqlite3"

export type DB = Database.Database

/**
 * Schema migrations, applied in order. Never edit a released migration;
 * add a new one. The applied count is kept in PRAGMA user_version.
 */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    totp_secret_enc TEXT,
    totp_last_step INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE recovery_codes (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL,
    used_at INTEGER,
    PRIMARY KEY (user_id, code_hash)
  );

  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_name TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX sessions_user ON sessions(user_id);

  CREATE TABLE documents (
    name TEXT PRIMARY KEY,
    state BLOB NOT NULL,
    updated_at INTEGER NOT NULL,
    updated_by TEXT
  );

  CREATE TABLE pages (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    parent_id TEXT,
    archived INTEGER NOT NULL DEFAULT 0,
    body TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL,
    updated_by TEXT
  );

  CREATE TABLE attachments (
    id TEXT PRIMARY KEY,
    page_id TEXT NOT NULL,
    sha256 TEXT NOT NULL,
    filename TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    width INTEGER,
    height INTEGER,
    uploaded_by TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX attachments_page ON attachments(page_id);

  -- Trigram tokenizer: substring matches (Swedish compound words) and
  -- diacritic-insensitive matching (kylskap finds kylskåp).
  CREATE VIRTUAL TABLE search_fts USING fts5(
    page_id UNINDEXED,
    title,
    body,
    tokenize = 'trigram remove_diacritics 1'
  );
  `,
  `
  -- Permanently deleted pages. Devices may still send content for them, which is ignored.
  CREATE TABLE deleted_pages (
    id TEXT PRIMARY KEY,
    deleted_at INTEGER NOT NULL
  );
  `,
]

export function openDb(dataDir: string | ":memory:"): DB {
  const file = dataDir === ":memory:" ? ":memory:" : path.join(dataDir, "cnotes.sqlite")
  const db = new Database(file)
  db.pragma("journal_mode = WAL")
  db.pragma("synchronous = NORMAL")
  db.pragma("foreign_keys = ON")
  db.pragma("busy_timeout = 5000")
  migrate(db)
  return db
}

export function migrate(db: DB): void {
  const current = db.pragma("user_version", { simple: true }) as number
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[v]!)
      db.pragma(`user_version = ${v + 1}`)
    })()
  }
}
