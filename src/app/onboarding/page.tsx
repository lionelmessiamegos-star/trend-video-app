"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { useSessionData } from "@/lib/use-session";

const PLATFORM_OPTIONS = [
  { id: "tiktok", label: "تيك توك (TikTok)" },
  { id: "instagram_reels", label: "إنستجرام ريلز" },
  { id: "youtube_shorts", label: "يوتيوب شورتس" },
  { id: "facebook_reels", label: "فيسبوك ريلز" },
] as const;

export default function OnboardingPage() {
  const router = useRouter();
  const { user, profiles, loading: sessionLoading, error: sessionError, reload: reloadSession } = useSessionData();

  const [step, setStep] = useState(1);
  const [name, setName] = useState("حسابي الأساسي");
  const [creatorType, setCreatorType] = useState("صانع محتوى فردي");
  const [niche, setNiche] = useState("");
  const [subNiche, setSubNiche] = useState("");
  const [targetAudience, setTargetAudience] = useState("");

  const [country, setCountry] = useState("EG");
  const [dialect, setDialect] = useState<"egyptian_arabic" | "msa" | "english">("egyptian_arabic");
  const [goal, setGoal] = useState<"reach" | "followers" | "sales" | "authority" | "fun">("reach");
  const [platforms, setPlatforms] = useState<string[]>([
    "tiktok",
    "instagram_reels",
    "youtube_shorts",
  ]);

  const [cameraMode, setCameraMode] = useState<"on_camera" | "faceless" | "both">("on_camera");
  const [availablePeoplePlaces, setAvailablePeoplePlaces] = useState("البيت أو المكتب");
  const [equipment, setEquipment] = useState("موبايل فقط وإضاءة طبيعية");
  const [timePerVideo, setTimePerVideo] = useState("30 دقيقة");
  const [budget, setBudget] = useState("مجاني");

  const [tone, setTone] = useState("طبيعي، عملي، ودمه خفيف");
  const [forbiddenRaw, setForbiddenRaw] = useState("");
  const [allowPoliticsReligion, setAllowPoliticsReligion] = useState(false);
  const [referenceRaw, setReferenceRaw] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function togglePlatform(id: string) {
    setPlatforms((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((p) => p !== id)
          : prev
        : [...prev, id]
    );
  }

  async function finishOnboarding() {
    if (!niche.trim() || !targetAudience.trim()) {
      setError("من فضلك اكتب التخصص والجمهور المستهدف على الأقل في الخطوة الأولى.");
      setStep(1);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || "حسابي الأساسي",
          creatorType,
          niche: niche.trim(),
          subNiche: subNiche.trim(),
          targetAudience: targetAudience.trim(),
          country,
          dialect,
          goal,
          platforms,
          cameraMode,
          availablePeoplePlaces,
          equipment,
          timePerVideo,
          budget,
          tone,
          forbiddenTopics: forbiddenRaw
            .split(/[,،\n]/)
            .map((s) => s.trim())
            .filter(Boolean),
          allowPoliticsReligion,
          referenceLinks: referenceRaw
            .split(/\n/)
            .map((s) => s.trim())
            .filter(Boolean),
          onboardingCompleted: true,
          setActive: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "تعذر حفظ الملف");
      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في الحفظ");
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!sessionLoading && !sessionError && !user) {
      router.replace("/login");
    }
  }, [sessionLoading, sessionError, user, router]);

  if (sessionLoading) {
    return (
      <AppShell user={null}>
        <div className="max-w-xl mx-auto card p-6 text-center">جاري التحميل...</div>
      </AppShell>
    );
  }

  if (sessionError) {
    return (
      <AppShell user={null}>
        <div className="max-w-xl mx-auto card p-6 text-center space-y-3">
          <p className="text-red-600">{sessionError}</p>
          <button
            type="button"
            onClick={reloadSession}
            className="px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-sm font-bold"
          >
            إعادة المحاولة
          </button>
        </div>
      </AppShell>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <AppShell user={user} profiles={profiles}>
      <div className="max-w-xl mx-auto space-y-4">
        <div className="card p-5 sm:p-6 space-y-5">
          {/* Progress */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>خطوة {step} من ٤ (تقدر تخلص في أقل من دقيقتين)</span>
              <span>{step * 25}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-[var(--surface-muted)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] transition-all"
                style={{ width: `${step * 25}%` }}
              />
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 text-red-700 dark:text-red-300 text-sm">
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <h1 className="text-xl font-extrabold">١. مين إنت وتخصصك إيه؟</h1>
              <div>
                <label className="block text-sm font-semibold mb-1" htmlFor="ob-profile-name">
                  اسم القناة أو الحساب
                </label>
                <input
                  id="ob-profile-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1" htmlFor="ob-creator-type">
                  طبيعة الحساب
                </label>
                <select
                  id="ob-creator-type"
                  value={creatorType}
                  onChange={(e) => setCreatorType(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]"
                >
                  <option value="صانع محتوى فردي">صانع محتوى فردي</option>
                  <option value="محل أو مطعم محلي">محل أو مطعم محلي</option>
                  <option value="متجر إلكتروني / براند">متجر إلكتروني / براند</option>
                  <option value="مدرب أو مدرس / تعليم">مدرب أو مدرس / تعليم</option>
                  <option value="علامة شخصية (Personal Brand)">علامة شخصية (Personal Brand)</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1" htmlFor="ob-niche">
                  المجال الأساسي (Niche) *
                </label>
                <input
                  id="ob-niche"
                  required
                  value={niche}
                  onChange={(e) => setNiche(e.target.value)}
                  placeholder="مثال: وصفات أكل سريعة، مراجعات موبايلات، كوميديا، كورة، متجر ملابس"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1" htmlFor="ob-subniche">
                  التخصص الدقيق (اختياري)
                </label>
                <input
                  id="ob-subniche"
                  value={subNiche}
                  onChange={(e) => setSubNiche(e.target.value)}
                  placeholder="مثال: أكلات بـ 50 جنيه، ملابس مقاسات خاصة"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1" htmlFor="ob-audience">
                  بتكلم مين بالظبط؟ (الجمهور المستهدف) *
                </label>
                <input
                  id="ob-audience"
                  required
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                  placeholder="مثال: شباب الجامعة والموظفين الجدد في مصر"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h1 className="text-xl font-extrabold">٢. البلد، اللهجة، والهدف</h1>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold mb-1" htmlFor="ob-country">
                    البلد المستهدفة
                  </label>
                  <select
                    id="ob-country"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]"
                  >
                    <option value="EG">مصر (EG)</option>
                    <option value="SA">السعودية (SA)</option>
                    <option value="AE">الإمارات (AE)</option>
                    <option value="GLOBAL">عام / عالمي</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1" htmlFor="ob-dialect">
                    لغة السكريبت
                  </label>
                  <select
                    id="ob-dialect"
                    value={dialect}
                    onChange={(e) =>
                      setDialect(e.target.value as "egyptian_arabic" | "msa" | "english")
                    }
                    className="w-full px-3 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]"
                  >
                    <option value="egyptian_arabic">عامية مصرية</option>
                    <option value="msa">عربية فصحى سلسة</option>
                    <option value="english">English</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1" htmlFor="ob-goal">
                  هدفك الأساسي حالياً
                </label>
                <select
                  id="ob-goal"
                  value={goal}
                  onChange={(e) =>
                    setGoal(
                      e.target.value as "reach" | "followers" | "sales" | "authority" | "fun"
                    )
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]"
                >
                  <option value="reach">انتشار ومشاهدات (Reach)</option>
                  <option value="followers">زيادة متابعين حقيقيين</option>
                  <option value="sales">مبيعات وطلبات للمنتج/الخدمة</option>
                  <option value="authority">بناء ثقة وخبرة في المجال</option>
                  <option value="fun">تسلية وبناء مجتمع</option>
                </select>
              </div>

              <div>
                <span className="block text-sm font-semibold mb-2">المنصات اللي هتنشر عليها:</span>
                <div className="grid grid-cols-2 gap-2">
                  {PLATFORM_OPTIONS.map((p) => {
                    const selected = platforms.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => togglePlatform(p.id)}
                        className={`p-2.5 rounded-xl text-xs sm:text-sm font-semibold border text-start transition ${
                          selected
                            ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                            : "border-[var(--border)] bg-[var(--surface-muted)]"
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="text-xl font-extrabold">٣. إمكانيات التصوير الحقيقية</h1>
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="text-xs text-[var(--accent)] font-bold hover:underline"
                >
                  تخطي هذه الخطوة
                </button>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1" htmlFor="ob-camera">
                  أسلوب الظهور
                </label>
                <select
                  id="ob-camera"
                  value={cameraMode}
                  onChange={(e) =>
                    setCameraMode(e.target.value as "on_camera" | "faceless" | "both")
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]"
                >
                  <option value="on_camera">بطلع قدام الكاميرا</option>
                  <option value="faceless">بدون ظهور وجه (Faceless / يدين / شاشة)</option>
                  <option value="both">الاثنين عادي</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1" htmlFor="ob-places">
                  الأماكن والأشخاص المتاحين للتصوير
                </label>
                <input
                  id="ob-places"
                  value={availablePeoplePlaces}
                  onChange={(e) => setAvailablePeoplePlaces(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold mb-1" htmlFor="ob-equip">
                    المعدات المتاحة
                  </label>
                  <input
                    id="ob-equip"
                    value={equipment}
                    onChange={(e) => setEquipment(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1" htmlFor="ob-time">
                    الوقت المتاح للفيديو
                  </label>
                  <input
                    id="ob-time"
                    value={timePerVideo}
                    onChange={(e) => setTimePerVideo(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1" htmlFor="ob-budget">
                  الميزانية لكل فيديو
                </label>
                <input
                  id="ob-budget"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]"
                />
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="text-xl font-extrabold">٤. النبرة والخطوط الحمراء</h1>
                <button
                  type="button"
                  onClick={finishOnboarding}
                  className="text-xs text-[var(--accent)] font-bold hover:underline"
                >
                  تخطي وحفظ الآن
                </button>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1" htmlFor="ob-tone">
                  نبرة الكلام المفضلة
                </label>
                <input
                  id="ob-tone"
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1" htmlFor="ob-forbidden">
                  مواضيع ترفض تتكلم فيها (افصل بفاصلة)
                </label>
                <input
                  id="ob-forbidden"
                  value={forbiddenRaw}
                  onChange={(e) => setForbiddenRaw(e.target.value)}
                  placeholder="مثال: مقالب، أخبار حوادث، منتجات مقاطعة"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]"
                />
              </div>

              <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowPoliticsReligion}
                  onChange={(e) => setAllowPoliticsReligion(e.target.checked)}
                  className="mt-1"
                />
                <span>
                  اسمح بتريندات سياسية أو دينية تمت مراجعتها (مغلقة افتراضياً لحماية الحساب)
                </span>
              </label>

              <div>
                <label className="block text-sm font-semibold mb-1" htmlFor="ob-refs">
                  روابط فيديوهات بتحب أسلوبها (اختياري — رابط في كل سطر)
                </label>
                <textarea
                  id="ob-refs"
                  rows={2}
                  dir="ltr"
                  value={referenceRaw}
                  onChange={(e) => setReferenceRaw(e.target.value)}
                  placeholder="https://www.youtube.com/shorts/..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-start"
                />
              </div>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="flex items-center justify-between pt-2">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                className="px-4 py-2.5 rounded-xl border border-[var(--border)] font-semibold text-sm"
              >
                السابق
              </button>
            ) : (
              <div />
            )}

            {step < 4 ? (
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="px-6 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white font-bold text-sm"
              >
                التالي
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={finishOnboarding}
                className="px-6 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white font-bold text-sm disabled:opacity-60"
              >
                {saving ? "جاري الحفظ..." : "احفظ وروح لأفكار اليوم"}
              </button>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
