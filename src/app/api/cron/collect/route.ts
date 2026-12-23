import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { ensureFreshTrendsCache } from "@/trends/collector";
import { getSessionAuth } from "@/lib/auth";

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization") ?? "";

  let authorized = false;
  if (secret && secret.length >= 16 && safeCompare(authHeader, `Bearer ${secret}`)) {
    authorized = true;
  } else {
    const session = await getSessionAuth();
    if (session?.role === "admin") {
      authorized = true;
    }
  }

  if (!authorized) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const summary = await ensureFreshTrendsCache();
  return NextResponse.json({ ok: true, summary });
}
