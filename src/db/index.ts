import Database from "better-sqlite3";
import LibsqlDatabase from "libsql";
import { drizzle, BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import { ADD_COLUMN_SQL, MIGRATION_SQL } from "./migration-sql";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type AppDatabase = BetterSQLite3Database<typeof schema>;

let cachedDb: AppDatabase | null = null;
let cachedSqlite: Database.Database | null = null;
let cachedPath: string | null = null;
let cachedKey: string | null = null;
let usingFallbackTempDb = false;
let lastReplicaSyncAt = 0;

/** Persistent cloud SQLite (Turso/libSQL) is configured via env vars. */
export function hasPersistentDb(): boolean {
  return Boolean(process.env.TURSO_DATABASE_URL?.trim());
}

export function isEphemeralDb(): boolean {
  if (hasPersistentDb()) return false;
  if (usingFallbackTempDb) return true;
  return Boolean(process.env.VERCEL) && !process.env.DATABASE_URL;
}

export function getDbPath(): string {
  if (hasPersistentDb()) {
    // Embedded replica file: local reads, writes forwarded to Turso primary.
    if (process.env.DATABASE_URL && !process.env.DATABASE_URL.includes("://")) {
      return process.env.DATABASE_URL;
    }
    return path.join(os.tmpdir(), "trend-video-app", "replica.db");
  }
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  // Serverless hosts (e.g. Vercel) mount the app read-only; only the temp
  // directory is writable, so the SQLite file must live there.
  if (process.env.VERCEL) return path.join(os.tmpdir(), "trend-video-app", "app.db");
  return "./data/app.db";
}

function ensureDir(dir: string): void {
  // Create segments one by one: mkdirSync({recursive:true}) can spin on
  // exotic read-only mounts instead of failing fast.
  const missing: string[] = [];
  let current = dir;
  while (!fs.existsSync(current)) {
    missing.unshift(current);
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  for (const segment of missing) {
    fs.mkdirSync(segment);
  }
}

function openSqlite(targetPath: string): Database.Database {
  if (targetPath !== ":memory:") {
    const dir = path.dirname(path.resolve(/*turbopackIgnore: true*/ targetPath));
    ensureDir(dir);
  }
  const sqlite = (
    hasPersistentDb()
      ? new LibsqlDatabase(targetPath, {
          syncUrl: process.env.TURSO_DATABASE_URL!.trim(),
          // Runtime supports authToken; the bundled types lag behind.
          authToken: process.env.TURSO_AUTH_TOKEN?.trim() || undefined,
        } as ConstructorParameters<typeof LibsqlDatabase>[1])
      : new Database(targetPath)
  ) as Database.Database;
  if (hasPersistentDb()) {
    // Pull the latest state from the Turso primary before serving.
    (sqlite as unknown as { sync: () => void }).sync();
    lastReplicaSyncAt = Date.now();
  } else {
    sqlite.pragma("journal_mode = WAL");
  }
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  // Idempotent (CREATE TABLE IF NOT EXISTS): a fresh file on an ephemeral
  // filesystem gets its schema on first use, no separate migrate step needed.
  sqlite.exec(MIGRATION_SQL);
  for (const add of ADD_COLUMN_SQL) {
    try {
      sqlite.exec(add.ddl);
    } catch {
      // Column already exists on databases created before this release.
    }
  }
  return sqlite;
}

export function getDb(): AppDatabase {
  const targetPath = getDbPath();
  if (cachedDb && cachedKey === targetPath) {
    if (hasPersistentDb() && cachedSqlite && Date.now() - lastReplicaSyncAt > 10_000) {
      try {
        (cachedSqlite as unknown as { sync: () => void }).sync();
        lastReplicaSyncAt = Date.now();
      } catch (err) {
        console.warn("[db] Turso replica sync failed:", (err as Error).message);
      }
    }
    return cachedDb;
  }

  if (cachedSqlite) {
    try {
      cachedSqlite.close();
    } catch {
      // ignore close errors during re-init
    }
    cachedSqlite = null;
    cachedDb = null;
    cachedPath = null;
    cachedKey = null;
    usingFallbackTempDb = false;
  }

  let sqlite: Database.Database;
  try {
    sqlite = openSqlite(targetPath);
  } catch (err) {
    // Read-only app directory (serverless): fall back to the temp dir
    // instead of failing every request with "unable to open database file".
    const fallbackPath = path.join(os.tmpdir(), "trend-video-app", "app.db");
    if (targetPath === ":memory:" || targetPath === fallbackPath) throw err;
    console.warn(
      `Database at ${targetPath} is not writable (${(err as Error).message}); falling back to ${fallbackPath}`
    );
    sqlite = openSqlite(fallbackPath);
    usingFallbackTempDb = true;
    cachedPath = fallbackPath;
    cachedKey = targetPath;
    cachedSqlite = sqlite;
    cachedDb = drizzle(sqlite, { schema });
    return cachedDb;
  }

  cachedSqlite = sqlite;
  cachedPath = targetPath;
  cachedKey = targetPath;
  cachedDb = drizzle(sqlite, { schema });
  return cachedDb;
}

export function getRawSqlite(): Database.Database {
  getDb();
  return cachedSqlite!;
}

export function resetDbConnectionForTests(): void {
  if (cachedSqlite) {
    try {
      cachedSqlite.close();
    } catch {
      // ignore
    }
  }
  cachedSqlite = null;
  cachedDb = null;
  cachedPath = null;
  cachedKey = null;
  usingFallbackTempDb = false;
}
