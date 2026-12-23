import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { hashPassword, setSessionCookie } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { handleApiError } from "@/lib/api-utils";
import { seedDatabase } from "@/db/seed";

const SignupSchema = z.object({
  email: z.string().email("البريد الإلكتروني غير صحيح").transform((s) => s.trim().toLowerCase()),
  password: z.string().min(8, "كلمة المرور يجب أن تكون 8 أحرف على الأقل"),
  displayName: z.string().min(2, "الاسم مطلوب").max(60),
});

export async function POST(req: NextRequest) {
  try {
    seedDatabase();
    const ip = req.headers.get("x-forwarded-for") || "local";
    const rl = checkRateLimit(`signup:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `محاولات كثيرة جداً. جرب بعد ${rl.retryAfterSec} ثانية.` },
        { status: 429 }
      );
    }

    const body = await req.json();
    const data = SignupSchema.parse(body);

    const db = getDb();
    const existing = db.select().from(users).where(eq(users.email, data.email)).get();
    if (existing) {
      return NextResponse.json(
        { error: "هذا البريد الإلكتروني مسجل بالفعل" },
        { status: 409 }
      );
    }

    const now = Date.now();
    const id = crypto.randomUUID();
    const passwordHash = hashPassword(data.password);

    db.insert(users)
      .values({
        id,
        email: data.email,
        passwordHash,
        displayName: data.displayName.trim(),
        role: "user",
        theme: "system",
        uiLanguage: "ar",
        createdAt: now,
        updatedAt: now,
      })
      .run();

    await setSessionCookie({
      id,
      role: "user",
      email: data.email,
      displayName: data.displayName.trim(),
    });

    return NextResponse.json(
      {
        user: {
          id,
          email: data.email,
          displayName: data.displayName.trim(),
          role: "user",
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
