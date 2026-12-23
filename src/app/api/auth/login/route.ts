import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { profiles, userAiSettings, users } from "@/db/schema";
import { setSessionCookie, verifyPassword } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { handleApiError } from "@/lib/api-utils";
import { seedDatabase } from "@/db/seed";

const LoginSchema = z.object({
  email: z.string().email().transform((s) => s.trim().toLowerCase()),
  password: z.string().min(1),
});

export async function POST(req: NextRequest) {
  try {
    seedDatabase();
    const ip = req.headers.get("x-forwarded-for") || "local";
    const rl = checkRateLimit(`login:${ip}`, 15, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `محاولات تسجيل دخول كثيرة. انتظر ${rl.retryAfterSec} ثانية.` },
        { status: 429 }
      );
    }

    const body = await req.json();
    const { email, password } = LoginSchema.parse(body);

    const db = getDb();
    const user = db.select().from(users).where(eq(users.email, email)).get();
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return NextResponse.json(
        { error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" },
        { status: 401 }
      );
    }

    const activeProfile = db
      .select()
      .from(profiles)
      .where(and(eq(profiles.userId, user.id), eq(profiles.isActive, 1)))
      .get();
    const aiRow = db
      .select({
        geminiApiKeyEnc: userAiSettings.geminiApiKeyEnc,
        geminiModel: userAiSettings.geminiModel,
        geminiKeyHint: userAiSettings.geminiKeyHint,
      })
      .from(userAiSettings)
      .where(eq(userAiSettings.userId, user.id))
      .get();
    await setSessionCookie({
      id: user.id,
      role: user.role,
      email: user.email,
      displayName: user.displayName,
      profile: activeProfile ?? null,
      ai: aiRow?.geminiApiKeyEnc
        ? { keyEnc: aiRow.geminiApiKeyEnc, model: aiRow.geminiModel, hint: aiRow.geminiKeyHint }
        : null,
    });

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        theme: user.theme,
        uiLanguage: user.uiLanguage,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
