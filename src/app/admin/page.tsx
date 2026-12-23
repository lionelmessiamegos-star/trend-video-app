"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Database,
  DollarSign,
  FileText,
  Flame,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Trash2,
  Users,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { BidiText } from "@/components/BidiText";
import { useSessionData } from "@/lib/use-session";

type AdminTab =
  | "overview"
  | "trends"
  | "sources"
  | "knowledge"
  | "rules"
  | "costs"
  | "users"
  | "logs";

interface OverviewData {
  stats: {
    userCount: number;
    profileCount: number;
    trendCount: number;
    blockedTrendCount: number;
    reviewTrendCount: number;
    pendingKbCount: number;
    approvedKbCount: number;
    ideaCount: number;
    enabledSourcesCount: number;
    totalSourcesCount: number;
  };
  spending: {
    dailySpentUsd: number;
    monthlySpentUsd: number;
    dailyLimitUsd: number;
    monthlyLimitUsd: number;
    dailyExceeded: boolean;
    monthlyExceeded: boolean;
    blocked: boolean;
  };
  settings: Record<string, string>;
  aiProvider: string;
  youtubeApiConfigured: boolean;
}

interface AdminTrend {
  id: string;
  type: string;
  title: string;
  description: string;
  stage: "emerging" | "rising" | "peak" | "fading" | "expired";
  score: number;
  confidence: number;
  dataOrigin: "real" | "manual" | "mock";
  safetyFlagsJson: string;
  requiresHumanReview: number;
  isBlocked: number;
  memeDetailsJson: string | null;
  lastSeenAt: number;
}

interface AdminSource {
  id: string;
  name: string;
  kind: string;
  enabled: number;
  requiresKey: number;
  keyEnvVar: string | null;
  costPerRunUsd: number;
  lastRunAt: number | null;
  lastStatus: string;
  lastError: string | null;
  tosWarning: string | null;
}

interface SourceRun {
  id: string;
  sourceId: string;
  status: string;
  itemsFetched: number;
  itemsCreated: number;
  itemsMerged: number;
  costUsd: number;
  durationMs: number;
  errorMessage: string | null;
  startedAt: number;
}

interface KnowledgeEntry {
  id: string;
  platform: string;
  statement: string;
  source: string;
  sourceUrl: string | null;
  sourceType: string;
  dateVerified: string;
  confidence: string;
  status: "approved" | "pending" | "rejected";
  reviewedBy: string | null;
}

interface PlatformRule {
  id: string;
  platform: "tiktok" | "instagram_reels" | "youtube_shorts" | "facebook_reels";
  displayNameAr: string;
  suggestedLengthSec: string;
  maxHashtags: number;
  captionGuidance: string;
  soundGuidance: string;
  watermarkWarning: string;
  businessAudioWarning: string;
  coverTextGuidance: string;
  postingNotes: string;
  source: string;
  lastVerifiedAt: string;
}

interface UsageRecord {
  id: string;
  operation: string;
  provider: string;
  model: string;
  tier: string;
  promptVersion: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  success: number;
  createdAt: number;
}

interface AdminUser {
  id: string;
  email: string;
  displayName: string;
  role: string;
  profilesCount: number;
  ideasCount: number;
  createdAt: number;
}

interface AuditLog {
  id: string;
  actorUserId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  metadataJson: string | null;
  createdAt: number;
}

const STAGE_LABELS: Record<string, string> = {
  emerging: "ناشئ",
  rising: "صاعد",
  peak: "ذروة",
  fading: "يتراجع",
  expired: "منتهي",
};

const PLATFORM_OPTIONS = [
  { id: "tiktok", label: "تيك توك" },
  { id: "instagram_reels", label: "إنستجرام ريلز" },
  { id: "youtube_shorts", label: "يوتيوب شورتس" },
  { id: "facebook_reels", label: "فيسبوك ريلز" },
];

export default function AdminPage() {
  const { user, profiles, loading: sessionLoading, error: sessionError, reload: reloadSession } = useSessionData();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [trends, setTrends] = useState<AdminTrend[]>([]);
  const [sources, setSources] = useState<AdminSource[]>([]);
  const [sourceRuns, setSourceRuns] = useState<SourceRun[]>([]);
  const [kbEntries, setKbEntries] = useState<KnowledgeEntry[]>([]);
  const [rules, setRules] = useState<PlatformRule[]>([]);
  const [usageRecords, setUsageRecords] = useState<UsageRecord[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Manual trend/meme form state
  const [showAddTrend, setShowAddTrend] = useState(false);
  const [newTrendType, setNewTrendType] = useState<"topic" | "meme" | "format" | "sound" | "hashtag">("format");
  const [newTrendTitle, setNewTrendTitle] = useState("");
  const [newTrendDesc, setNewTrendDesc] = useState("");
  const [newTrendSourceUrl, setNewTrendSourceUrl] = useState("");
  const [newTrendNiches, setNewTrendNiches] = useState("عام، بزنس، كوميديا");
  const [newTrendPlatforms, setNewTrendPlatforms] = useState<string[]>(["tiktok", "instagram_reels"]);
  const [memeWhere, setMemeWhere] = useState("");
  const [memeTone, setMemeTone] = useState("");
  const [memeStructure, setMemeStructure] = useState("");
  const [memeGood, setMemeGood] = useState("");
  const [memeBad, setMemeBad] = useState("");
  const [memeStatus, setMemeStatus] = useState<"verified" | "unverified">("verified");

  // Manual KB form state
  const [showAddKb, setShowAddKb] = useState(false);
  const [newKbPlatform, setNewKbPlatform] = useState<"tiktok" | "instagram_reels" | "youtube_shorts" | "facebook_reels" | "all">("all");
  const [newKbStatement, setNewKbStatement] = useState("");
  const [newKbSource, setNewKbSource] = useState("");
  const [newKbSourceUrl, setNewKbSourceUrl] = useState("");
  const [newKbSourceType, setNewKbSourceType] = useState<"official" | "reputable_analysis" | "community_observation">("official");
  const [newKbConfidence, setNewKbConfidence] = useState<"high" | "medium" | "low">("medium");

  // Cost limits state
  const [dailyLimit, setDailyLimit] = useState("2");
  const [monthlyLimit, setMonthlyLimit] = useState("25");
  const [collectInterval, setCollectInterval] = useState("180");
  const [refreshMaxCost, setRefreshMaxCost] = useState("0.25");

  // Rules editing state
  const [editingRule, setEditingRule] = useState<PlatformRule | null>(null);

  const loadTabData = useCallback(async (activeTab: AdminTab) => {
    setDataLoading(true);
    setLoadError(null);
    try {
      if (activeTab === "overview") {
        const res = await fetch("/api/admin/overview", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "تعذر تحميل الملخص");
        setOverview(json);
        setDailyLimit(String(json.spending.dailyLimitUsd));
        setMonthlyLimit(String(json.spending.monthlyLimitUsd));
        setCollectInterval(String(json.settings.trend_collect_interval_minutes ?? "180"));
      } else if (activeTab === "trends") {
        const res = await fetch("/api/admin/trends", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "تعذر تحميل التريندات");
        setTrends(json.trends ?? []);
      } else if (activeTab === "sources") {
        const res = await fetch("/api/admin/sources", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "تعذر تحميل المصادر");
        setSources(json.sources ?? []);
        setSourceRuns(json.runs ?? []);
      } else if (activeTab === "knowledge") {
        const res = await fetch("/api/admin/knowledge", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "تعذر تحميل قاعدة المعرفة");
        setKbEntries(json.entries ?? []);
      } else if (activeTab === "rules") {
        const res = await fetch("/api/admin/platform-rules", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "تعذر تحميل قواعد المنصات");
        setRules(json.rules ?? []);
      } else if (activeTab === "costs") {
        const res = await fetch("/api/admin/costs", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "تعذر تحميل بيانات التكاليف");
        setOverview((prev) =>
          prev
            ? { ...prev, spending: json.spending, settings: json.settings, aiProvider: json.aiProvider }
            : prev
        );
        setUsageRecords(json.usageRecords ?? []);
        setDailyLimit(String(json.spending.dailyLimitUsd));
        setMonthlyLimit(String(json.spending.monthlyLimitUsd));
        setCollectInterval(String(json.settings.trend_collect_interval_minutes ?? "180"));
      } else if (activeTab === "users") {
        const res = await fetch("/api/admin/users", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "تعذر تحميل المستخدمين");
        setAdminUsers(json.users ?? []);
      } else if (activeTab === "logs") {
        const res = await fetch("/api/admin/audit-logs", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "تعذر تحميل سجل التدقيق");
        setLogs(json.logs ?? []);
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "خطأ في التحميل");
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user?.role === "admin") {
      loadTabData(tab);
    }
  }, [user, tab, loadTabData]);

  function flash(type: "ok" | "err", text: string) {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  }

  async function handleCreateTrend(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        type: newTrendType,
        title: newTrendTitle,
        description: newTrendDesc,
        sourceUrl: newTrendSourceUrl || null,
        platforms: newTrendPlatforms,
        niches: newTrendNiches
          .split(/[،,]/)
          .map((s) => s.trim())
          .filter(Boolean),
        memeDetails:
          newTrendType === "meme"
            ? {
                whereUsed: memeWhere || "غير محدد",
                tone: memeTone || "غير محدد",
                jokeStructure: memeStructure || "غير محدد",
                suitableUse: memeGood || "غير محدد",
                badUse: memeBad || "غير محدد",
                verificationStatus: memeStatus,
              }
            : null,
      };
      const res = await fetch("/api/admin/trends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "تعذر إضافة التريند");
      flash("ok", "تمت إضافة العنصر وحفظه في سجل التدقيق");
      setNewTrendTitle("");
      setNewTrendDesc("");
      setNewTrendSourceUrl("");
      setShowAddTrend(false);
      await loadTabData("trends");
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setBusy(false);
    }
  }

  async function moderateTrend(
    id: string,
    patch: { isBlocked?: boolean; requiresHumanReview?: boolean; stage?: string; memeDetails?: Record<string, string> }
  ) {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/trends/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "فشل التحديث");
      flash("ok", "تم تحديث حالة التريند");
      await loadTabData("trends");
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "خطأ");
    } finally {
      setBusy(false);
    }
  }

  async function deleteTrend(id: string) {
    if (!confirm("هل تريد حذف هذا التريند نهائياً؟")) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/trends/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("فشل الحذف");
      flash("ok", "تم حذف التريند");
      await loadTabData("trends");
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "خطأ");
    } finally {
      setBusy(false);
    }
  }

  async function toggleSource(sourceId: string, enabled: boolean) {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/sources", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceId, enabled }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "فشل التحديث");
      flash("ok", enabled ? "تم تفعيل المصدر" : "تم تعطيل المصدر");
      await loadTabData("sources");
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "خطأ");
    } finally {
      setBusy(false);
    }
  }

  async function handleManualRefresh() {
    setBusy(true);
    try {
      const res = await fetch("/api/trends/collect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ maxCostUsd: Number(refreshMaxCost) || 0.25 }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "فشل التحديث");
      const s = json.summary;
      flash(
        "ok",
        `تم تشغيل ${s.ranSources} مصدر — نجح ${s.succeededSources}، جديد: ${s.totalCreated}، دمج: ${s.totalMerged}`
      );
      await loadTabData("sources");
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "خطأ أثناء جمع التريندات");
    } finally {
      setBusy(false);
    }
  }

  async function reviewKb(id: string, status: "approved" | "rejected") {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/knowledge/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error("فشل تحديث القاعدة");
      flash("ok", status === "approved" ? "تمت الموافقة — صارت متاحة لمحرك الأفكار" : "تم رفض القاعدة");
      await loadTabData("knowledge");
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "خطأ");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateKb(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/admin/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: newKbPlatform,
          statement: newKbStatement,
          source: newKbSource,
          sourceUrl: newKbSourceUrl || null,
          sourceType: newKbSourceType,
          confidence: newKbConfidence,
          status: "pending",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "تعذر الحفظ");
      flash("ok", "تمت الإضافة كـ «قيد المراجعة» (Pending)");
      setNewKbStatement("");
      setNewKbSource("");
      setNewKbSourceUrl("");
      setShowAddKb(false);
      await loadTabData("knowledge");
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "خطأ");
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckKbUpdates() {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check_updates" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "فشل فحص التحديثات");
      const r = json.report;
      flash(
        "ok",
        `تم فحص ${r.targetsChecked} مصادر رسمية (متاح: ${r.reachable}، تغييرات مرصودة: ${r.changesDetected}، عناصر جديدة قيد المراجعة: ${r.pendingCreated})`
      );
      await loadTabData("knowledge");
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "خطأ");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveRule(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRule) return;
    setBusy(true);
    try {
      const res = await fetch("/api/admin/platform-rules", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: editingRule.platform,
          suggestedLengthSec: editingRule.suggestedLengthSec,
          maxHashtags: Number(editingRule.maxHashtags),
          captionGuidance: editingRule.captionGuidance,
          soundGuidance: editingRule.soundGuidance,
          watermarkWarning: editingRule.watermarkWarning,
          businessAudioWarning: editingRule.businessAudioWarning,
          coverTextGuidance: editingRule.coverTextGuidance,
          postingNotes: editingRule.postingNotes,
          source: editingRule.source,
          lastVerifiedAt: editingRule.lastVerifiedAt,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "تعذر حفظ القاعدة");
      flash("ok", `تم حفظ قواعد ${editingRule.displayNameAr}`);
      setEditingRule(null);
      await loadTabData("rules");
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "خطأ");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveLimits(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/admin/costs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aiDailyLimitUsd: Number(dailyLimit),
          aiMonthlyLimitUsd: Number(monthlyLimit),
          trendCollectIntervalMinutes: Number(collectInterval),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "تعذر حفظ الحدود");
      flash("ok", "تم تحديث حدود الإنفاق وفترة الجمع التلقائي");
      await loadTabData("costs");
    } catch (err) {
      flash("err", err instanceof Error ? err.message : "خطأ");
    } finally {
      setBusy(false);
    }
  }

  if (sessionLoading) {
    return (
      <AppShell user={user} profiles={profiles}>
        <div className="flex justify-center py-20">
          <Loader2 className="w-7 h-7 animate-spin text-[var(--accent)]" />
        </div>
      </AppShell>
    );
  }

  if (sessionError) {
    return (
      <AppShell user={user} profiles={profiles}>
        <div className="card p-6 max-w-md mx-auto text-center space-y-3 my-8">
          <p className="text-red-600 text-sm">{sessionError}</p>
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

  if (!user || user.role !== "admin") {
    return (
      <AppShell user={user} profiles={profiles}>
        <div className="card p-6 max-w-md mx-auto text-center space-y-3 my-8">
          <ShieldCheck className="w-10 h-10 mx-auto text-amber-600" />
          <h1 className="text-lg font-bold">لوحة الإدارة للمشرفين فقط</h1>
          <p className="text-sm text-[var(--text-muted)]">
            {user
              ? "حسابك الحالي مستخدم عادي ولا يملك صلاحية الوصول لإعدادات الإدارة."
              : "سجل دخول بحساب مشرف للوصول إلى إدارة التريندات والمصادر والتكاليف."}
          </p>
          <Link
            href={user ? "/" : "/login"}
            className="inline-block px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-sm font-semibold"
          >
            {user ? "العودة للرئيسية" : "تسجيل الدخول"}
          </Link>
        </div>
      </AppShell>
    );
  }

  const tabs: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "overview", label: "الملخص", icon: ShieldCheck },
    { id: "trends", label: "التريندات والميمز", icon: Flame },
    { id: "sources", label: "المصادر", icon: Database },
    { id: "knowledge", label: "قاعدة المعرفة", icon: BookOpen },
    { id: "rules", label: "قواعد المنصات", icon: Sliders },
    { id: "costs", label: "التكاليف والحدود", icon: DollarSign },
    { id: "users", label: "المستخدمون", icon: Users },
    { id: "logs", label: "سجل التدقيق", icon: FileText },
  ];

  return (
    <AppShell user={user} profiles={profiles} onProfileSwitched={reloadSession}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold flex items-center gap-2">
              <ShieldCheck className="w-6 h-6 text-[var(--accent)]" />
              لوحة الإدارة والتحكم
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-muted)]">
              مراجعة التريندات والميمز، صحة المصادر، اعتماد معرفة الخوارزميات، وحدود تكلفة الذكاء الاصطناعي.
            </p>
          </div>
        </div>

        {notice && (
          <div
            role="status"
            className={`p-3 rounded-xl text-sm font-medium flex items-center gap-2 border ${
              notice.type === "ok"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                : "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300"
            }`}
          >
            {notice.type === "ok" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        {/* Scrollable Tabs */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition ${
                  active
                    ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                    : "bg-[var(--surface)] border-[var(--border)] hover:bg-[var(--surface-muted)]"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {loadError && (
          <div className="card p-4 border-red-500/40 text-red-600 dark:text-red-300 text-sm flex items-center justify-between gap-2">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => loadTabData(tab)}
              className="px-3 py-1 rounded-lg border border-current text-xs font-semibold"
            >
              إعادة المحاولة
            </button>
          </div>
        )}

        {dataLoading ? (
          <div className="card p-10 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--accent)]" />
          </div>
        ) : null}

        {/* OVERVIEW TAB */}
        {!dataLoading && tab === "overview" && overview && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <StatCard label="المستخدمون" value={overview.stats.userCount} sub={`${overview.stats.profileCount} ملف`} />
              <StatCard label="التريندات المرصودة" value={overview.stats.trendCount} sub={`${overview.stats.blockedTrendCount} محجوب`} />
              <StatCard label="بانتظار المراجعة" value={overview.stats.pendingKbCount} sub={`${overview.stats.approvedKbCount} قاعدة معتمدة`} />
              <StatCard label="الأفكار المولدة" value={overview.stats.ideaCount} sub={`${overview.stats.enabledSourcesCount}/${overview.stats.totalSourcesCount} مصدر مفعل`} />
            </div>

            <div className="card p-4 space-y-2">
              <h2 className="font-bold text-base">حالة محرك الذكاء الاصطناعي والإنفاق</h2>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-full bg-[var(--surface-muted)] border border-[var(--border)]">
                  المزوّد النشط: <BidiText>{overview.aiProvider === "mock" ? "Mock Studio (محلي)" : overview.aiProvider}</BidiText>
                </span>
                <span className="px-2.5 py-1 rounded-full bg-[var(--surface-muted)] border border-[var(--border)]">
                  YouTube Data API: {overview.youtubeApiConfigured ? "مفعّل" : "غير مضبوط (بدون مفتاح)"}
                </span>
                <span
                  className={`px-2.5 py-1 rounded-full border ${
                    overview.spending.blocked
                      ? "bg-red-500/15 border-red-500/40 text-red-700 dark:text-red-300"
                      : "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                  }`}
                >
                  حارس الإنفاق: {overview.spending.blocked ? "موقوف لوصول الحد" : "يعمل بشكل طبيعي"}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[var(--text-muted)]">
                إنفاق اليوم: <BidiText>${overview.spending.dailySpentUsd}</BidiText> / ${overview.spending.dailyLimitUsd} — إنفاق الشهر:{" "}
                <BidiText>${overview.spending.monthlySpentUsd}</BidiText> / ${overview.spending.monthlyLimitUsd}
              </p>
            </div>
          </div>
        )}

        {/* TRENDS & MEMES TAB */}
        {!dataLoading && tab === "trends" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs sm:text-sm text-[var(--text-muted)]">
                إجمالي العناصر: {trends.length} (التريندات المنتهية والميمز غير المؤكدة محجوبة تلقائياً عن محرك الأفكار).
              </p>
              <button
                type="button"
                onClick={() => setShowAddTrend((v) => !v)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--accent)] text-white text-xs sm:text-sm font-semibold shrink-0"
              >
                <Plus className="w-4 h-4" />
                إضافة تريند / ميم
              </button>
            </div>

            {showAddTrend && (
              <form onSubmit={handleCreateTrend} className="card p-4 space-y-3">
                <h2 className="font-bold text-sm">إضافة تريند أو ميم موثّق يدوياً</h2>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">النوع</label>
                    <select
                      value={newTrendType}
                      onChange={(e) => setNewTrendType(e.target.value as typeof newTrendType)}
                      className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                    >
                      <option value="format">فورمات (Format)</option>
                      <option value="meme">ميم (Meme)</option>
                      <option value="topic">موضوع (Topic)</option>
                      <option value="sound">صوت (Sound)</option>
                      <option value="hashtag">هاشتاج (Hashtag)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">رابط مصدر (اختياري)</label>
                    <input
                      type="url"
                      value={newTrendSourceUrl}
                      onChange={(e) => setNewTrendSourceUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">العنوان</label>
                  <input
                    required
                    minLength={3}
                    value={newTrendTitle}
                    onChange={(e) => setNewTrendTitle(e.target.value)}
                    placeholder="مثال: ميم لما العميل يقول السعر غالي"
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">الوصف المبسط</label>
                  <textarea
                    required
                    minLength={5}
                    rows={2}
                    value={newTrendDesc}
                    onChange={(e) => setNewTrendDesc(e.target.value)}
                    placeholder="إزاي الناس بتستخدمه في الفيديو القصير..."
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                  />
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">المجالات (مفصولة بفاصلة)</label>
                    <input
                      value={newTrendNiches}
                      onChange={(e) => setNewTrendNiches(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">المنصات</label>
                    <div className="flex flex-wrap gap-1.5">
                      {PLATFORM_OPTIONS.map((p) => {
                        const checked = newTrendPlatforms.includes(p.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() =>
                              setNewTrendPlatforms((prev) =>
                                checked ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg text-xs border ${
                              checked
                                ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                                : "border-[var(--border)]"
                            }`}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {newTrendType === "meme" && (
                  <div className="card-muted p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">تفاصيل الميم الثقافية (مصر/العالم العربي)</span>
                      <select
                        value={memeStatus}
                        onChange={(e) => setMemeStatus(e.target.value as "verified" | "unverified")}
                        className="text-xs px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface)]"
                      >
                        <option value="verified">موثّق (Verified)</option>
                        <option value="unverified">غير مؤكد (يُمنع التوليد عليه)</option>
                      </select>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2 text-xs">
                      <input
                        value={memeWhere}
                        onChange={(e) => setMemeWhere(e.target.value)}
                        placeholder="أين يُستخدم؟"
                        className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)]"
                      />
                      <input
                        value={memeTone}
                        onChange={(e) => setMemeTone(e.target.value)}
                        placeholder="النبرة (مثلاً: ساخرة خفيفة)"
                        className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)]"
                      />
                      <input
                        value={memeStructure}
                        onChange={(e) => setMemeStructure(e.target.value)}
                        placeholder="بنية النكتة"
                        className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)]"
                      />
                      <input
                        value={memeGood}
                        onChange={(e) => setMemeGood(e.target.value)}
                        placeholder="الاستخدام المناسب"
                        className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)]"
                      />
                      <input
                        value={memeBad}
                        onChange={(e) => setMemeBad(e.target.value)}
                        placeholder="الاستخدام السيئ الذي يُتجنب"
                        className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] sm:col-span-2"
                      />
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddTrend(false)}
                    className="px-3 py-1.5 rounded-xl border border-[var(--border)] text-xs"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={busy || newTrendPlatforms.length === 0}
                    className="px-4 py-1.5 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold disabled:opacity-50"
                  >
                    حفظ العنصر
                  </button>
                </div>
              </form>
            )}

            {trends.length === 0 ? (
              <div className="card p-6 text-center text-sm text-[var(--text-muted)]">
                لا توجد تريندات مسجلة بعد.
              </div>
            ) : (
              <div className="space-y-2.5">
                {trends.map((t) => {
                  const meme = t.memeDetailsJson ? JSON.parse(t.memeDetailsJson) : null;
                  const flags: string[] = JSON.parse(t.safetyFlagsJson || "[]");
                  return (
                    <div key={t.id} className="card p-3.5 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="px-2 py-0.5 rounded-full bg-[var(--surface-muted)] border border-[var(--border)] font-semibold">
                              {t.type}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-strong)] font-semibold">
                              {STAGE_LABELS[t.stage] ?? t.stage}
                            </span>
                            <span className="px-2 py-0.5 rounded-full border border-[var(--border)]">
                              {t.dataOrigin === "manual" ? "يدوي" : t.dataOrigin === "real" ? "مصدر فعلي" : "تجريبي"}
                            </span>
                            <span className="text-[var(--text-muted)]">نقاط: {Math.round(t.score)}</span>
                            {t.isBlocked === 1 && (
                              <span className="px-2 py-0.5 rounded-full bg-red-500/15 text-red-700 dark:text-red-300 font-semibold">
                                محجوب
                              </span>
                            )}
                            {t.requiresHumanReview === 1 && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold">
                                يحتاج مراجعة
                              </span>
                            )}
                            {meme?.verificationStatus === "unverified" && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-200 font-semibold">
                                ميم غير مؤكد
                              </span>
                            )}
                            {flags.length > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-red-500/10 text-red-600 dark:text-red-300">
                                أعلام: {flags.join(", ")}
                              </span>
                            )}
                          </div>
                          <h3 className="font-bold text-sm">
                            <BidiText>{t.title}</BidiText>
                          </h3>
                          <p className="text-xs text-[var(--text-muted)] line-clamp-2">{t.description}</p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <select
                            aria-label="مرحلة التريند"
                            value={t.stage}
                            onChange={(e) => moderateTrend(t.id, { stage: e.target.value })}
                            className="text-xs px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]"
                          >
                            {Object.entries(STAGE_LABELS).map(([k, lbl]) => (
                              <option key={k} value={k}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                          {meme && (
                            <button
                              type="button"
                              onClick={() =>
                                moderateTrend(t.id, {
                                  memeDetails: {
                                    ...meme,
                                    verificationStatus:
                                      meme.verificationStatus === "verified" ? "unverified" : "verified",
                                  },
                                })
                              }
                              className="text-xs px-2.5 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-muted)]"
                            >
                              {meme.verificationStatus === "verified" ? "وسم كغير مؤكد" : "توثيق الميم"}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => moderateTrend(t.id, { isBlocked: t.isBlocked !== 1 })}
                            className={`text-xs px-2.5 py-1 rounded-lg border ${
                              t.isBlocked === 1
                                ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                                : "border-amber-500/40 text-amber-700 dark:text-amber-300"
                            }`}
                          >
                            {t.isBlocked === 1 ? "فك الحجب" : "حجب"}
                          </button>
                          {t.requiresHumanReview === 1 && (
                            <button
                              type="button"
                              onClick={() => moderateTrend(t.id, { requiresHumanReview: false })}
                              className="text-xs px-2.5 py-1 rounded-lg border border-[var(--accent)] text-[var(--accent)]"
                            >
                              اعتماد المراجعة
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label="حذف"
                            onClick={() => deleteTrend(t.id)}
                            className="p-1.5 rounded-lg border border-red-500/30 text-red-600 hover:bg-red-500/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* SOURCES TAB */}
        {!dataLoading && tab === "sources" && (
          <div className="space-y-4">
            <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-sm">تشغيل جمع التريندات يدوياً (مع حارس التكلفة)</h2>
                <p className="text-xs text-[var(--text-muted)]">
                  المصادر المجانية تكلفتها $0. الحد الأقصى يحمي من تشغيل أي مزود مدفوع فوق الميزانية.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs flex items-center gap-1">
                  الحد ($):
                  <input
                    type="number"
                    step="0.05"
                    min="0"
                    max="5"
                    value={refreshMaxCost}
                    onChange={(e) => setRefreshMaxCost(e.target.value)}
                    className="w-20 px-2 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] text-xs"
                  />
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleManualRefresh}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${busy ? "animate-spin" : ""}`} />
                  تحديث الآن
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {sources.map((s) => (
                <div key={s.id} className="card p-3.5 flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-bold text-sm">{s.name}</span>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--surface-muted)] border border-[var(--border)]">
                        {s.kind}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full ${
                          s.lastStatus === "ok"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : s.lastStatus === "error"
                              ? "bg-red-500/15 text-red-700 dark:text-red-300"
                              : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
                        }`}
                      >
                        {s.lastStatus}
                      </span>
                      <span className="text-[var(--text-muted)]">تكلفة/تشغيل: ${s.costPerRunUsd}</span>
                    </div>
                    {s.keyEnvVar && (
                      <p className="text-xs text-[var(--text-muted)]">
                        مفتاح البيئة المطلوب: <BidiText>{s.keyEnvVar}</BidiText>
                      </p>
                    )}
                    {s.tosWarning && (
                      <p className="text-xs text-amber-700 dark:text-amber-300">{s.tosWarning}</p>
                    )}
                    {s.lastError && (
                      <p className="text-xs text-red-600 dark:text-red-300">آخر خطأ: {s.lastError}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => toggleSource(s.id, s.enabled !== 1)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                      s.enabled === 1
                        ? "border-amber-500/40 text-amber-700 dark:text-amber-300"
                        : "bg-[var(--accent)] text-white border-[var(--accent)]"
                    }`}
                  >
                    {s.enabled === 1 ? "تعطيل" : "تفعيل"}
                  </button>
                </div>
              ))}
            </div>

            {sourceRuns.length > 0 && (
              <div className="card p-4 space-y-2 overflow-x-auto">
                <h3 className="font-bold text-sm">آخر عمليات الجمع</h3>
                <table className="w-full text-xs text-start">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
                      <th className="py-2 text-start">المصدر</th>
                      <th className="py-2 text-start">الحالة</th>
                      <th className="py-2 text-start">جلب</th>
                      <th className="py-2 text-start">جديد</th>
                      <th className="py-2 text-start">دمج</th>
                      <th className="py-2 text-start">المدة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sourceRuns.slice(0, 15).map((r) => (
                      <tr key={r.id} className="border-b border-[var(--border)]/50">
                        <td className="py-1.5 font-medium"><BidiText>{r.sourceId}</BidiText></td>
                        <td className="py-1.5">{r.status}</td>
                        <td className="py-1.5">{r.itemsFetched}</td>
                        <td className="py-1.5">{r.itemsCreated}</td>
                        <td className="py-1.5">{r.itemsMerged}</td>
                        <td className="py-1.5">{r.durationMs}ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* KNOWLEDGE BASE TAB */}
        {!dataLoading && tab === "knowledge" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs sm:text-sm text-[var(--text-muted)]">
                محرك الأفكار يقرأ العناصر <strong>المعتمدة (approved)</strong> فقط. أي تحديث جديد يبقى قيد المراجعة.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCheckKbUpdates}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold hover:bg-[var(--surface-muted)]"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
                  فحص المصادر الرسمية
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddKb((v) => !v)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  إضافة معلومة
                </button>
              </div>
            </div>

            {showAddKb && (
              <form onSubmit={handleCreateKb} className="card p-4 space-y-3">
                <div className="grid sm:grid-cols-3 gap-2">
                  <select
                    value={newKbPlatform}
                    onChange={(e) => setNewKbPlatform(e.target.value as typeof newKbPlatform)}
                    className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-xs"
                  >
                    <option value="all">كل المنصات</option>
                    <option value="tiktok">تيك توك</option>
                    <option value="instagram_reels">إنستجرام ريلز</option>
                    <option value="youtube_shorts">يوتيوب شورتس</option>
                    <option value="facebook_reels">فيسبوك ريلز</option>
                  </select>
                  <select
                    value={newKbSourceType}
                    onChange={(e) => setNewKbSourceType(e.target.value as typeof newKbSourceType)}
                    className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-xs"
                  >
                    <option value="official">مصدر رسمي</option>
                    <option value="reputable_analysis">تحليل موثوق</option>
                    <option value="community_observation">ملاحظة مجتمع</option>
                  </select>
                  <select
                    value={newKbConfidence}
                    onChange={(e) => setNewKbConfidence(e.target.value as typeof newKbConfidence)}
                    className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-xs"
                  >
                    <option value="high">ثقة عالية</option>
                    <option value="medium">ثقة متوسطة</option>
                    <option value="low">ثقة منخفضة</option>
                  </select>
                </div>
                <textarea
                  required
                  minLength={10}
                  rows={2}
                  value={newKbStatement}
                  onChange={(e) => setNewKbStatement(e.target.value)}
                  placeholder="القاعدة أو الملاحظة عن الخوارزمية..."
                  className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                />
                <div className="grid sm:grid-cols-2 gap-2">
                  <input
                    required
                    minLength={3}
                    value={newKbSource}
                    onChange={(e) => setNewKbSource(e.target.value)}
                    placeholder="اسم المصدر"
                    className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-xs"
                  />
                  <input
                    type="url"
                    value={newKbSourceUrl}
                    onChange={(e) => setNewKbSourceUrl(e.target.value)}
                    placeholder="رابط المصدر (اختياري)"
                    className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-xs"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddKb(false)}
                    className="px-3 py-1.5 rounded-xl border border-[var(--border)] text-xs"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-1.5 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold"
                  >
                    حفظ كـ قيد المراجعة
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2.5">
              {kbEntries.map((k) => (
                <div key={k.id} className="card p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-full font-semibold ${
                          k.status === "approved"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : k.status === "pending"
                              ? "bg-amber-500/20 text-amber-800 dark:text-amber-200"
                              : "bg-red-500/15 text-red-700 dark:text-red-300"
                        }`}
                      >
                        {k.status === "approved" ? "معتمد" : k.status === "pending" ? "قيد المراجعة" : "مرفوض"}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--surface-muted)] border border-[var(--border)]">
                        {k.platform}
                      </span>
                      <span className="px-2 py-0.5 rounded-full border border-[var(--border)]">{k.sourceType}</span>
                      <span className="text-[var(--text-muted)]">ثقة: {k.confidence} • {k.dateVerified}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {k.status !== "approved" && (
                        <button
                          type="button"
                          onClick={() => reviewKb(k.id, "approved")}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          اعتماد
                        </button>
                      )}
                      {k.status !== "rejected" && (
                        <button
                          type="button"
                          onClick={() => reviewKb(k.id, "rejected")}
                          className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-500/40 text-red-600 dark:text-red-300 text-xs"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          رفض
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-sm leading-relaxed">{k.statement}</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    المصدر: <BidiText>{k.source}</BidiText>
                    {k.sourceUrl && (
                      <>
                        {" — "}
                        <a
                          href={k.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline text-[var(--accent)]"
                        >
                          فتح الرابط
                        </a>
                      </>
                    )}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* PLATFORM RULES TAB */}
        {!dataLoading && tab === "rules" && (
          <div className="space-y-3">
            {rules.map((r) => {
              const isEditing = editingRule?.platform === r.platform;
              return (
                <div key={r.platform} className="card p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-base">{r.displayNameAr}</h3>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        آخر تحقق: {r.lastVerifiedAt} • المصدر: <BidiText>{r.source}</BidiText>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingRule(isEditing ? null : { ...r })}
                      className="px-3 py-1.5 rounded-xl border border-[var(--border)] text-xs font-semibold hover:bg-[var(--surface-muted)]"
                    >
                      {isEditing ? "إلغاء" : "تعديل"}
                    </button>
                  </div>

                  {!isEditing ? (
                    <div className="grid sm:grid-cols-2 gap-2 text-xs text-[var(--text-muted)]">
                      <p><strong>المدة:</strong> {r.suggestedLengthSec}</p>
                      <p><strong>أقصى هاشتاجات:</strong> {r.maxHashtags}</p>
                      <p className="sm:col-span-2"><strong>الكابشن:</strong> {r.captionGuidance}</p>
                      <p className="sm:col-span-2 text-amber-700 dark:text-amber-300">{r.watermarkWarning}</p>
                    </div>
                  ) : (
                    <form onSubmit={handleSaveRule} className="space-y-2.5 text-xs">
                      <div className="grid sm:grid-cols-3 gap-2">
                        <label className="block">
                          المدة المقترحة
                          <input
                            value={editingRule.suggestedLengthSec}
                            onChange={(e) => setEditingRule({ ...editingRule, suggestedLengthSec: e.target.value })}
                            className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]"
                          />
                        </label>
                        <label className="block">
                          أقصى عدد هاشتاجات
                          <input
                            type="number"
                            min={0}
                            max={30}
                            value={editingRule.maxHashtags}
                            onChange={(e) => setEditingRule({ ...editingRule, maxHashtags: Number(e.target.value) })}
                            className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]"
                          />
                        </label>
                        <label className="block">
                          تاريخ آخر تحقق
                          <input
                            type="date"
                            value={editingRule.lastVerifiedAt}
                            onChange={(e) => setEditingRule({ ...editingRule, lastVerifiedAt: e.target.value })}
                            className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]"
                          />
                        </label>
                      </div>
                      <label className="block">
                        إرشاد الكابشن
                        <textarea
                          rows={2}
                          value={editingRule.captionGuidance}
                          onChange={(e) => setEditingRule({ ...editingRule, captionGuidance: e.target.value })}
                          className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]"
                        />
                      </label>
                      <label className="block">
                        تحذير العلامة المائية
                        <textarea
                          rows={2}
                          value={editingRule.watermarkWarning}
                          onChange={(e) => setEditingRule({ ...editingRule, watermarkWarning: e.target.value })}
                          className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]"
                        />
                      </label>
                      <label className="block">
                        المصدر
                        <input
                          value={editingRule.source}
                          onChange={(e) => setEditingRule({ ...editingRule, source: e.target.value })}
                          className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]"
                        />
                      </label>
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={busy}
                          className="px-4 py-1.5 rounded-xl bg-[var(--accent)] text-white font-semibold"
                        >
                          حفظ التعديلات
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* COSTS & LIMITS TAB */}
        {!dataLoading && tab === "costs" && (
          <div className="space-y-4">
            <form onSubmit={handleSaveLimits} className="card p-4 space-y-3">
              <h2 className="font-bold text-sm">حدود إنفاق الذكاء الاصطناعي والجدول الزمني</h2>
              <div className="grid sm:grid-cols-3 gap-3 text-xs">
                <label className="block font-semibold">
                  الحد اليومي (USD)
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={dailyLimit}
                    onChange={(e) => setDailyLimit(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                  />
                </label>
                <label className="block font-semibold">
                  الحد الشهري (USD)
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={monthlyLimit}
                    onChange={(e) => setMonthlyLimit(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                  />
                </label>
                <label className="block font-semibold">
                  دورة جمع التريندات (دقيقة)
                  <input
                    type="number"
                    min="15"
                    value={collectInterval}
                    onChange={(e) => setCollectInterval(e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-semibold"
              >
                حفظ الحدود
              </button>
            </form>

            <div className="card p-4 overflow-x-auto space-y-2">
              <h3 className="font-bold text-sm">سجل استدعاءات النماذج ({usageRecords.length})</h3>
              {usageRecords.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">لم يتم تسجيل استدعاءات بعد.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
                      <th className="py-2 text-start">العملية</th>
                      <th className="py-2 text-start">المزوّد</th>
                      <th className="py-2 text-start">الموديل</th>
                      <th className="py-2 text-start">توكنز</th>
                      <th className="py-2 text-start">التكلفة</th>
                      <th className="py-2 text-start">الزمن</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usageRecords.slice(0, 40).map((u) => (
                      <tr key={u.id} className="border-b border-[var(--border)]/50">
                        <td className="py-1.5"><BidiText>{u.operation}</BidiText></td>
                        <td className="py-1.5">{u.provider}</td>
                        <td className="py-1.5"><BidiText>{u.model}</BidiText></td>
                        <td className="py-1.5">{u.inputTokens + u.outputTokens}</td>
                        <td className="py-1.5">${u.costUsd.toFixed(4)}</td>
                        <td className="py-1.5">{u.latencyMs}ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* USERS TAB */}
        {!dataLoading && tab === "users" && (
          <div className="card p-4 overflow-x-auto">
            <h2 className="font-bold text-sm mb-3">المستخدمون ({adminUsers.length})</h2>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--text-muted)]">
                  <th className="py-2 text-start">الاسم</th>
                  <th className="py-2 text-start">البريد</th>
                  <th className="py-2 text-start">الدور</th>
                  <th className="py-2 text-start">الملفات</th>
                  <th className="py-2 text-start">الأفكار</th>
                </tr>
              </thead>
              <tbody>
                {adminUsers.map((u) => (
                  <tr key={u.id} className="border-b border-[var(--border)]/50">
                    <td className="py-2 font-semibold">{u.displayName}</td>
                    <td className="py-2"><BidiText>{u.email}</BidiText></td>
                    <td className="py-2">{u.role === "admin" ? "مشرف" : "مستخدم"}</td>
                    <td className="py-2">{u.profilesCount}</td>
                    <td className="py-2">{u.ideasCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* AUDIT LOGS TAB */}
        {!dataLoading && tab === "logs" && (
          <div className="card p-4 space-y-2">
            <h2 className="font-bold text-sm">سجل التدقيق ({logs.length})</h2>
            {logs.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">لا توجد أحداث مسجلة بعد.</p>
            ) : (
              <div className="space-y-2">
                {logs.map((l) => (
                  <div key={l.id} className="card-muted p-2.5 text-xs space-y-1">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="font-bold"><BidiText>{l.action}</BidiText></span>
                      <span className="text-[var(--text-muted)]">
                        {new Date(l.createdAt).toLocaleString("ar-EG")}
                      </span>
                    </div>
                    <p className="text-[var(--text-muted)]">
                      الهدف: <BidiText>{l.targetType}</BidiText> {l.targetId ? `(${l.targetId})` : ""}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}

function StatCard({ label, value, sub }: { label: string; value: number; sub: string }) {
  return (
    <div className="card p-3.5 space-y-1">
      <p className="text-xs text-[var(--text-muted)]">{label}</p>
      <p className="text-2xl font-extrabold text-[var(--accent)]">{value}</p>
      <p className="text-[11px] text-[var(--text-muted)]">{sub}</p>
    </div>
  );
}
