import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export interface User {
  id: string; name: string; email: string; passwordHash: string; avatar: string;
  locale: string; verified: number; createdAt: string;
}
export interface Company {
  id: string; ownerId: string; name: string; slug: string; logo: string; photo: string;
  plan: string; createdAt: string;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL, avatar TEXT NOT NULL DEFAULT '',
  locale TEXT NOT NULL DEFAULT 'pt-BR', verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
  logo TEXT NOT NULL DEFAULT '', photo TEXT NOT NULL DEFAULT '',
  plan TEXT NOT NULL DEFAULT 'starter', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS members (
  company_id TEXT NOT NULL, user_id TEXT NOT NULL, role TEXT NOT NULL,
  PRIMARY KEY (company_id, user_id));
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, company_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS auth_tokens (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL, used_at TEXT);
CREATE TABLE IF NOT EXISTS collections (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL, name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '', min_role TEXT NOT NULL DEFAULT 'viewer',
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL, collection_id TEXT,
  title TEXT NOT NULL, filename TEXT NOT NULL, mime TEXT NOT NULL,
  size_bytes INTEGER NOT NULL, pages INTEGER NOT NULL, raw_text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'indexed', uploaded_by TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS chunks (
  id TEXT PRIMARY KEY, document_id TEXT NOT NULL, company_id TEXT NOT NULL,
  collection_id TEXT, idx INTEGER NOT NULL, page INTEGER NOT NULL,
  section TEXT NOT NULL DEFAULT '', text TEXT NOT NULL, embedding TEXT);
CREATE INDEX IF NOT EXISTS idx_chunks_company ON chunks(company_id);
CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL, user_id TEXT NOT NULL,
  collection_id TEXT, question TEXT NOT NULL, answer TEXT, status TEXT NOT NULL,
  citations TEXT NOT NULL DEFAULT '[]', rating INTEGER, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL, user_id TEXT, action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY, company_id TEXT NOT NULL, plan TEXT NOT NULL, provider TEXT NOT NULL,
  status TEXT NOT NULL, amount_cents INTEGER NOT NULL, paid_cents INTEGER NOT NULL DEFAULT 0,
  installments INTEGER NOT NULL DEFAULT 1, checkout_url TEXT NOT NULL DEFAULT '',
  pix_code TEXT NOT NULL DEFAULT '', external_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY, provider TEXT NOT NULL, event_id TEXT NOT NULL,
  created_at TEXT NOT NULL, UNIQUE(provider, event_id));
`;

export class Db {
  private sqlite: DatabaseSync;
  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path) || ".", { recursive: true });
    this.sqlite = new DatabaseSync(path);
    this.sqlite.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    this.sqlite.exec(SCHEMA);
  }
  run(sql: string, ...params: (string | number | null)[]): void {
    this.sqlite.prepare(sql).run(...params);
  }
  get<T>(sql: string, ...params: (string | number | null)[]): T | undefined {
    return this.sqlite.prepare(sql).get(...params) as T | undefined;
  }
  all<T>(sql: string, ...params: (string | number | null)[]): T[] {
    return this.sqlite.prepare(sql).all(...params) as T[];
  }
  tx(fn: () => void): void {
    this.sqlite.exec("BEGIN");
    try { fn(); this.sqlite.exec("COMMIT"); }
    catch (err) { this.sqlite.exec("ROLLBACK"); throw err; }
  }
  close(): void { this.sqlite.close(); }
}
