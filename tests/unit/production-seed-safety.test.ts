import { describe, expect, it, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { getDb, resetDbConnectionForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { users } from "@/db/schema";

describe("production seed safety", () => {
  const prev = { ...process.env };
  afterEach(() => {
    resetDbConnectionForTests();
    process.env = { ...prev };
  });

  it("does not create known-password demo/admin accounts in production", () => {
    const dbPath = path.join(os.tmpdir(), `trendshot-prod-seed-${Date.now()}.db`);
    (process.env as Record<string,string>).NODE_ENV = "production";
    delete process.env.SEED_DEMO_ACCOUNTS;
    process.env.DATABASE_URL = `file:${dbPath}`;
    resetDbConnectionForTests();
    seedDatabase();
    const db = getDb();
    expect(db.select().from(users).where(eq(users.email, "demo@trendshot.local")).get()).toBeUndefined();
    expect(db.select().from(users).where(eq(users.email, "admin@trendshot.local")).get()).toBeUndefined();
    resetDbConnectionForTests();
    for (const s of ["", "-wal", "-shm"]) fs.rmSync(`${dbPath}${s}`, { force: true });
  });
});
