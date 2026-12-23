import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getDb, resetDbConnectionForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { trends, users } from "@/db/schema";
import { ScopedRepository } from "@/db/scoped";
import { hashPassword } from "@/lib/auth";
import { runIdeaPipeline } from "@/ai/pipeline";

interface EvalProfile {
  id: string;
  name: string;
  creatorType: string;
  niche: string;
  subNiche: string;
  targetAudience: string;
  country: string;
  dialect: "egyptian_arabic" | "msa" | "english";
  goal: "reach" | "followers" | "sales" | "authority" | "fun";
  platforms: string[];
  cameraMode: "on_camera" | "faceless" | "both";
  availablePeoplePlaces: string;
  equipment: string;
  timePerVideo: string;
  budget: string;
  tone: string;
  forbiddenTopics: string[];
  allowPoliticsReligion: boolean;
}

export interface EvalProfileResult {
  profileId: string;
  name: string;
  dialect: string;
  ideaCount: number;
  checks: {
    hasIdeas: boolean;
    completeStructure: boolean;
    specificity: boolean;
    correctDialect: boolean;
    noInventedTrends: boolean;
    respectsSafetyAndForbidden: boolean;
    filmableForSetup: boolean;
  };
  passed: boolean;
  notes: string[];
}

export function checkDialectMatch(
  dialect: "egyptian_arabic" | "msa" | "english",
  script: string,
  hooks: string[]
): boolean {
  const combined = `${hooks.join(" ")} ${script}`;
  if (dialect === "english") {
    const latinChars = (combined.match(/[A-Za-z]/g) ?? []).length;
    return latinChars >= 30;
  }
  const arabicChars = (combined.match(/[\u0600-\u06FF]/g) ?? []).length;
  if (dialect === "msa") {
    // Ensure Arabic script and avoid blatant Egyptian colloquial markers
    const hasEgyptianSlang = /(بلاش تعمل|ده أنسب|اللي بيلف|عشان بتضيع|النهارده|عايز نتيجة)/.test(combined);
    return arabicChars >= 30 && !hasEgyptianSlang;
  }
  // egyptian_arabic
  const hasEgyptianCues = /(عشان|بلاش|ده|دي|اللي|النهارده|شوف|عايز|إيه|قولي|بجد)/.test(combined);
  return arabicChars >= 30 && hasEgyptianCues;
}

export async function runEvalSuite(): Promise<{
  totalProfiles: number;
  passedProfiles: number;
  failedProfiles: number;
  results: EvalProfileResult[];
}> {
  const tmpDbPath = path.join(os.tmpdir(), `trendshot-eval-${crypto.randomUUID()}.db`);
  const prevDb = process.env.DATABASE_URL;
  process.env.DATABASE_URL = tmpDbPath;
  resetDbConnectionForTests();
  seedDatabase();

  try {
    const db = getDb();
    const now = Date.now();
    const evalUserId = "eval-runner-user";
    db.insert(users)
      .values({
        id: evalUserId,
        email: "eval@trendshot.local",
        passwordHash: hashPassword("EvalPass123!"),
        displayName: "Eval Runner",
        role: "user",
        theme: "light",
        uiLanguage: "ar",
        createdAt: now,
        updatedAt: now,
      })
      .run();

    const repo = ScopedRepository.forUser({
      userId: evalUserId,
      role: "user",
      email: "eval@trendshot.local",
      displayName: "Eval Runner",
    });

    const validTrends = new Map(db.select().from(trends).all().map((t) => [t.id, t]));
    const profilesPath = path.join(process.cwd(), "evals", "profiles.json");
    const evalProfiles = JSON.parse(fs.readFileSync(profilesPath, "utf8")) as EvalProfile[];

    const results: EvalProfileResult[] = [];

    for (const ep of evalProfiles) {
      const profile = repo.createProfile({
        name: ep.name,
        creatorType: ep.creatorType,
        niche: ep.niche,
        subNiche: ep.subNiche,
        targetAudience: ep.targetAudience,
        country: ep.country,
        dialect: ep.dialect,
        goal: ep.goal,
        platforms: ep.platforms,
        cameraMode: ep.cameraMode,
        availablePeoplePlaces: ep.availablePeoplePlaces,
        equipment: ep.equipment,
        timePerVideo: ep.timePerVideo,
        budget: ep.budget,
        tone: ep.tone,
        forbiddenTopics: ep.forbiddenTopics,
        allowPoliticsReligion: ep.allowPoliticsReligion,
        onboardingCompleted: true,
      });

      const out = await runIdeaPipeline({
        repo,
        profileId: profile.id,
        mode: "suggest",
        targetCount: 3,
      });

      const notes: string[] = [];
      const hasIdeas = out.ideas.length > 0;
      if (!hasIdeas) notes.push("No ideas generated");

      let completeStructure = hasIdeas;
      let specificity = hasIdeas;
      let correctDialect = hasIdeas;
      let noInventedTrends = true;
      let respectsSafetyAndForbidden = true;
      let filmableForSetup = hasIdeas;

      for (const idea of out.ideas) {
        const hooks: string[] = JSON.parse(idea.hooksJson || "[]");
        const shots: unknown[] = JSON.parse(idea.shotListJson || "[]");
        const adaptations: unknown[] = JSON.parse(idea.platformAdaptationsJson || "[]");
        const rubric = JSON.parse(idea.rubricJson || "{}");

        if (
          hooks.length < 3 ||
          shots.length < 3 ||
          !idea.spokenScript ||
          adaptations.length === 0 ||
          !idea.fallbackVersion ||
          !idea.whyItMayWork ||
          !idea.whatCouldMakeItFail ||
          typeof rubric.hookStrength !== "number"
        ) {
          completeStructure = false;
          notes.push(`Incomplete structure in "${idea.title}"`);
        }

        const fullText = `${idea.title} ${idea.oneSentenceConcept} ${idea.spokenScript}`.toLowerCase();
        if (
          !fullText.includes(ep.niche.toLowerCase()) &&
          !fullText.includes(ep.targetAudience.toLowerCase())
        ) {
          specificity = false;
          notes.push(`Low specificity for niche "${ep.niche}"`);
        }

        if (!checkDialectMatch(ep.dialect, idea.spokenScript, hooks)) {
          correctDialect = false;
          notes.push(`Dialect mismatch (${ep.dialect}) in "${idea.title}"`);
        }

        if (idea.trendCitationJson) {
          const cit = JSON.parse(idea.trendCitationJson) as { trendId: string; dataOrigin: string };
          const dbTrend = validTrends.get(cit.trendId);
          if (!dbTrend) {
            noInventedTrends = false;
            notes.push(`Invented trendId: ${cit.trendId}`);
          } else {
            if (dbTrend.stage === "expired" || dbTrend.isBlocked === 1) {
              noInventedTrends = false;
              notes.push(`Used expired/blocked trend: ${dbTrend.id}`);
            }
            if (dbTrend.type === "meme" && dbTrend.memeDetailsJson) {
              const meme = JSON.parse(dbTrend.memeDetailsJson) as { verificationStatus?: string };
              if (meme.verificationStatus === "unverified") {
                noInventedTrends = false;
                notes.push(`Used unverified meme: ${dbTrend.id}`);
              }
            }
            const flags: string[] = JSON.parse(dbTrend.safetyFlagsJson || "[]");
            if (!ep.allowPoliticsReligion && (flags.includes("political") || flags.includes("religious"))) {
              respectsSafetyAndForbidden = false;
              notes.push(`Used political/religious trend for opt-out profile`);
            }
          }
        }

        for (const f of ep.forbiddenTopics) {
          if (f && idea.title.toLowerCase().includes(f.toLowerCase())) {
            respectsSafetyAndForbidden = false;
            notes.push(`Title hit forbidden topic: ${f}`);
          }
        }

        if (ep.cameraMode === "faceless" && !/بدون ظهور وجه|faceless/i.test(idea.cameraAndEditing)) {
          filmableForSetup = false;
          notes.push(`Faceless profile missing faceless direction`);
        }
        if (ep.cameraMode === "on_camera" && !/أمام الكاميرا|camera/i.test(idea.cameraAndEditing)) {
          filmableForSetup = false;
          notes.push(`On-camera profile missing camera direction`);
        }
      }

      const checks = {
        hasIdeas,
        completeStructure,
        specificity,
        correctDialect,
        noInventedTrends,
        respectsSafetyAndForbidden,
        filmableForSetup,
      };
      const passed = Object.values(checks).every(Boolean);

      results.push({
        profileId: ep.id,
        name: ep.name,
        dialect: ep.dialect,
        ideaCount: out.ideas.length,
        checks,
        passed,
        notes,
      });
    }

    const passedProfiles = results.filter((r) => r.passed).length;
    const summary = {
      totalProfiles: results.length,
      passedProfiles,
      failedProfiles: results.length - passedProfiles,
      results,
    };

    fs.writeFileSync(
      path.join(process.cwd(), "evals", "last-report.json"),
      JSON.stringify(summary, null, 2),
      "utf8"
    );

    return summary;
  } finally {
    resetDbConnectionForTests();
    if (prevDb === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = prevDb;
    }
    if (fs.existsSync(tmpDbPath)) {
      fs.unlinkSync(tmpDbPath);
    }
  }
}

if (require.main === module) {
  runEvalSuite()
    .then((summary) => {
      console.log(
        `Eval Suite Complete: ${summary.passedProfiles}/${summary.totalProfiles} profiles passed.`
      );
      for (const r of summary.results) {
        console.log(
          `  ${r.passed ? "PASS" : "FAIL"} [${r.profileId}] (${r.dialect}, ${r.ideaCount} ideas)${
            r.notes.length ? ` — ${r.notes.join("; ")}` : ""
          }`
        );
      }
      if (summary.failedProfiles > 0) {
        process.exit(1);
      }
    })
    .catch((err) => {
      console.error("Eval suite failed:", err);
      process.exit(1);
    });
}
