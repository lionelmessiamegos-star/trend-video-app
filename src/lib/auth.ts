import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { getDb, isEphemeralDb } from "@/db";
import { seedDatabase } from "@/db/seed";
import { profiles, userAiSettings, users } from "@/db/schema";
import {
  sanitizeProfileSnapshot,
  toProfileSnapshot,
  type ProfileSnapshot,
} from "./profile-snapshot";

export {
  sanitizeProfileSnapshot,
  toProfileSnapshot,
  type ProfileSnapshot,
} from "./profile-snapshot";
import { eq } from "drizzle-orm";

export { hashPassword, verifyPassword } from "./password";

export const SESSION_COOKIE_NAME = "trendshot_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

export interface AiSettingsSnapshot {
  /** AES-GCM encrypted Gemini key (never plaintext), or null when cleared. */
  keyEnc: string | null;
  model: string | null;
  hint?: string | null;
}

export interface AuthContext {
  userId: string;
  role: "user" | "admin";
  email: string;
  displayName: string;
  profileSnapshot?: ProfileSnapshot | null;
  aiSnapshot?: AiSettingsSnapshot | null;
}

let cachedAutoSecret: string | null = null;
let warnedMissingSecret = false;

function shouldUseSecureCookie(): boolean {
  if (process.env.COOKIE_SECURE === "true") return true;
  if (process.env.COOKIE_SECURE === "false") return false;
  return Boolean(process.env.VERCEL);
}

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (cachedAutoSecret) return cachedAutoSecret;

  // On serverless hosts (e.g. Vercel), the app directory is read-only and each
  // container is isolated; never generate a per-container random secret.
  if (process.env.VERCEL) {
    // Fail closed: a known fallback secret would let anyone forge sessions (incl. admin).
    throw new Error("إعدادات الخادم غير مكتملة: SESSION_SECRET غير مضبوط على Vercel.");
  }

  // Persist a locally generated random secret in ./data/.session_secret so one-command startup works out of the box
  try {
    const secretFile = path.join(process.cwd(), "data", ".session_secret");
    if (fs.existsSync(secretFile)) {
      const saved = fs.readFileSync(secretFile, "utf8").trim();
      if (saved.length >= 32) {
        cachedAutoSecret = saved;
        return saved;
      }
    }
    fs.mkdirSync(path.dirname(secretFile), { recursive: true });
    const generated = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    cachedAutoSecret = generated;
    return generated;
  } catch {
    cachedAutoSecret = "dev-session-secret-local-only-not-for-prod";
    return cachedAutoSecret;
  }
}

export interface SessionPayload {
  userId: string;
  role: "user" | "admin";
  email?: string;
  displayName?: string;
  profile?: ProfileSnapshot | null;
  ai?: AiSettingsSnapshot | null;
  exp: number;
}

export function signSessionToken(payload: Omit<SessionPayload, "exp">): string {
  const full: SessionPayload = {
    ...payload,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(body)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload;
    if (!parsed.userId || !parsed.role || typeof parsed.exp !== "number") return null;
    if (parsed.role !== "user" && parsed.role !== "admin") return null;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getSessionAuth(): Promise<AuthContext | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const verified = verifySessionToken(token);
    if (!verified) return null;

    const db = getDb();
    const ephemeral = isEphemeralDb();
    if (ephemeral) {
      seedDatabase();
    }

    let user = db
      .select({
        id: users.id,
        role: users.role,
        email: users.email,
        displayName: users.displayName,
      })
      .from(users)
      .where(eq(users.id, verified.userId))
      .get();

    if (
      !user &&
      ephemeral &&
      typeof verified.email === "string" &&
      verified.email.trim().length > 0 &&
      typeof verified.displayName === "string" &&
      verified.displayName.trim().length > 0
    ) {
      // On ephemeral serverless SQLite (/tmp), each function container starts with
      // its own DB file. Hydrate the user row from the HMAC-verified session token
      // so navigating across routes/containers never logs the user out.
      const now = Date.now();
      db.insert(users)
        .values({
          id: verified.userId,
          email: verified.email.trim().toLowerCase(),
          passwordHash: `ephemeral-session$${crypto.randomBytes(32).toString("hex")}`,
          displayName: verified.displayName.trim().slice(0, 60),
          role: verified.role,
          theme: "system",
          uiLanguage: "ar",
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing()
        .run();

      user = db
        .select({
          id: users.id,
          role: users.role,
          email: users.email,
          displayName: users.displayName,
        })
        .from(users)
        .where(eq(users.id, verified.userId))
        .get();
    }

    if (!user) return null;

    const profileSnapshot = sanitizeProfileSnapshot(verified.profile);
    if (ephemeral && profileSnapshot) {
      // Fresh container: restore the active profile (same id) from the
      // signed token so generation/calendar never hit "profile not found".
      // Never hijack an id that already belongs to another user.
      const existing = db
        .select({ id: profiles.id, userId: profiles.userId })
        .from(profiles)
        .where(eq(profiles.id, profileSnapshot.id))
        .get();
      if (!existing) {
        db.update(profiles)
          .set({ isActive: 0, updatedAt: Date.now() })
          .where(eq(profiles.userId, user.id))
          .run();
        db.insert(profiles)
          .values({ ...profileSnapshot, userId: user.id, isActive: 1 })
          .onConflictDoNothing()
          .run();
      }
    }

    const aiSnapshot =
      verified.ai && typeof verified.ai === "object"
        ? {
            keyEnc: typeof verified.ai.keyEnc === "string" ? verified.ai.keyEnc : null,
            model: typeof verified.ai.model === "string" ? verified.ai.model : null,
            hint: typeof verified.ai.hint === "string" ? verified.ai.hint : null,
          }
        : null;
    if (ephemeral && aiSnapshot?.keyEnc) {
      // Fresh container: restore the encrypted Gemini key from the signed
      // cookie so generation does not silently fall back to mock.
      const existingAi = db
        .select({ geminiApiKeyEnc: userAiSettings.geminiApiKeyEnc })
        .from(userAiSettings)
        .where(eq(userAiSettings.userId, user.id))
        .get();
      if (!existingAi?.geminiApiKeyEnc) {
        db.insert(userAiSettings)
          .values({
            userId: user.id,
            provider: "gemini",
            geminiApiKeyEnc: aiSnapshot.keyEnc,
            geminiKeyHint: aiSnapshot.hint ?? null,
            geminiModel: aiSnapshot.model,
            updatedAt: Date.now(),
          })
          .onConflictDoUpdate({
            target: userAiSettings.userId,
            set: {
              geminiApiKeyEnc: aiSnapshot.keyEnc,
              geminiModel: aiSnapshot.model,
              updatedAt: Date.now(),
            },
          })
          .run();
      }
    }

    return {
      userId: user.id,
      role: user.role,
      email: user.email,
      displayName: user.displayName,
      profileSnapshot,
      aiSnapshot,
    };
  } catch (err) {
    console.error("[auth] getSessionAuth failed:", err);
    return null;
  }
}

export async function setSessionCookie(user: {
  id: string;
  role: "user" | "admin";
  email?: string;
  displayName?: string;
  profile?: ProfileSnapshot | typeof profiles.$inferSelect | null;
  ai?: AiSettingsSnapshot | null;
}): Promise<void> {
  const token = signSessionToken({
    userId: user.id,
    role: user.role,
    email: user.email,
    displayName: user.displayName,
    profile: user.profile
      ? sanitizeProfileSnapshot(
          "userId" in user.profile
            ? toProfileSnapshot(user.profile as typeof profiles.$inferSelect)
            : user.profile
        )
      : null,
    ai: user.ai ?? null,
  });
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(),
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
}

/** Re-issue the session cookie carrying the (new) active profile snapshot. */
export async function refreshSessionProfile(
  auth: AuthContext,
  profile: ProfileSnapshot | typeof profiles.$inferSelect | null
): Promise<void> {
  await setSessionCookie({
    id: auth.userId,
    role: auth.role,
    email: auth.email,
    displayName: auth.displayName,
    profile,
    ai: auth.aiSnapshot ?? null,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookie(),
    path: "/",
    maxAge: 0,
  });
}

/** Re-issue the session cookie carrying the encrypted Gemini settings. */
export async function refreshSessionAi(
  auth: AuthContext,
  ai: AiSettingsSnapshot | null
): Promise<void> {
  await setSessionCookie({
    id: auth.userId,
    role: auth.role,
    email: auth.email,
    displayName: auth.displayName,
    profile: auth.profileSnapshot ?? null,
    ai,
  });
}
