import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { POST as cronPost } from "@/app/api/cron/collect/route";

describe("Phase 5: Security Hardening & PWA Assets", () => {
  it("provides valid Arabic RTL PWA manifest, icons, offline page, and safe service worker", () => {
    const manifestPath = path.join(process.cwd(), "public", "manifest.webmanifest");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    expect(manifest.lang).toBe("ar");
    expect(manifest.dir).toBe("rtl");
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons.some((i: { sizes: string }) => i.sizes === "192x192")).toBe(true);
    expect(manifest.icons.some((i: { sizes: string }) => i.sizes === "512x512")).toBe(true);

    expect(fs.existsSync(path.join(process.cwd(), "public", "icon-192.png"))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "public", "icon-512.png"))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "public", "icon.svg"))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "public", "offline.html"))).toBe(true);

    const sw = fs.readFileSync(path.join(process.cwd(), "public", "sw.js"), "utf8");
    expect(sw).toContain('"/api/"');
  });

  it("fails closed on /api/cron/collect without valid CRON_SECRET or admin session", async () => {
    const prev = process.env.CRON_SECRET;
    try {
      delete process.env.CRON_SECRET;
      const reqNoSecret = new NextRequest("http://localhost:3000/api/cron/collect", {
        method: "POST",
      });
      const res1 = await cronPost(reqNoSecret);
      expect(res1.status).toBe(401);

      process.env.CRON_SECRET = "super-strong-cron-secret-value-123456";
      const reqBadHeader = new NextRequest("http://localhost:3000/api/cron/collect", {
        method: "POST",
        headers: { authorization: "Bearer wrong-secret" },
      });
      const res2 = await cronPost(reqBadHeader);
      expect(res2.status).toBe(401);
    } finally {
      if (prev === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prev;
    }
  });
});
