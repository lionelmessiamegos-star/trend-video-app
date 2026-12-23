"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";

interface GeminiModelOption {
  id: string;
  displayName: string;
  description: string;
  badge?: string;
  category: "latest" | "reasoning" | "balanced" | "lite" | "legacy";
  source: "curated" | "live";
}

interface AiSettingsResponse {
  settings: {
    provider: string;
    hasGeminiKey: boolean;
    geminiKeyHint: string | null;
    geminiModel: string;
    updatedAt: number | null;
  };
  effectiveSource: "user" | "server" | "mock";
  serverFallbackProvider: string;
  defaultModel: string;
  models: GeminiModelOption[];
}

export function GeminiSettingsCard() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [savedKeyHint, setSavedKeyHint] = useState<string | null>(null);
  const [effectiveSource, setEffectiveSource] = useState<"user" | "server" | "mock">("mock");
  const [models, setModels] = useState<GeminiModelOption[]>([]);
  const [modelsSource, setModelsSource] = useState<"curated" | "live">("curated");

  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [selectedModel, setSelectedModel] = useState("gemini-2.5-flash");
  const [customModelMode, setCustomModelMode] = useState(false);
  const [customModelInput, setCustomModelInput] = useState("");

  const [feedbackMsg, setFeedbackMsg] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  const loadSettings = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/account/ai-settings", { cache: "no-store" });
      if (!res.ok) throw new Error("تعذر تحميل إعدادات الذكاء الاصطناعي");
      const json = (await res.json()) as AiSettingsResponse;

      setHasSavedKey(json.settings.hasGeminiKey);
      setSavedKeyHint(json.settings.geminiKeyHint);
      setEffectiveSource(json.effectiveSource);
      setModels(json.models);
      setModelsSource("curated");

      const currentModel = json.settings.geminiModel || json.defaultModel;
      const inList = json.models.some((m) => m.id === currentModel);
      if (inList) {
        setSelectedModel(currentModel);
        setCustomModelMode(false);
        setCustomModelInput("");
      } else {
        setSelectedModel(currentModel);
        setCustomModelMode(true);
        setCustomModelInput(currentModel);
      }
    } catch (err) {
      setFeedbackMsg({
        type: "error",
        text: err instanceof Error ? err.message : "خطأ غير متوقع",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const activeModelId = (customModelMode ? customModelInput : selectedModel).trim();
  const activeModelOption = models.find((m) => m.id === activeModelId);

  async function handleFetchModels() {
    setRefreshingModels(true);
    setFeedbackMsg(null);
    try {
      const res = await fetch("/api/account/ai-settings/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          geminiApiKey: apiKeyInput.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "تعذر جلب قائمة الموديلات");

      if (Array.isArray(json.models) && json.models.length > 0) {
        setModels(json.models);
        setModelsSource(json.source === "live" ? "live" : "curated");
        if (!customModelMode && !json.models.some((m: GeminiModelOption) => m.id === selectedModel)) {
          setSelectedModel(json.models[0].id);
        }
      }

      setFeedbackMsg({
        type: json.keyValid ? "success" : "error",
        text:
          json.message ||
          (json.source === "live"
            ? "تم تحديث قائمة الموديلات بنجاح من Google API."
            : "تم عرض القائمة المحدثة الافتراضية."),
      });
    } catch (err) {
      setFeedbackMsg({
        type: "error",
        text: err instanceof Error ? err.message : "خطأ أثناء الاتصال بخدمة Google",
      });
    } finally {
      setRefreshingModels(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedbackMsg(null);

    try {
      const payload: { geminiApiKey?: string; geminiModel?: string } = {
        geminiModel: activeModelId || undefined,
      };
      if (apiKeyInput.trim().length > 0) {
        payload.geminiApiKey = apiKeyInput.trim();
      }

      const res = await fetch("/api/account/ai-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "تعذر حفظ الإعدادات");

      setHasSavedKey(json.settings.hasGeminiKey);
      setSavedKeyHint(json.settings.geminiKeyHint);
      setEffectiveSource(json.effectiveSource);
      setApiKeyInput("");
      setShowKey(false);
      setFeedbackMsg({
        type: "success",
        text: payload.geminiApiKey
          ? `تم حفظ مفتاح Gemini API والموديل (${json.settings.geminiModel}) بتشفير آمن!`
          : `تم تحديث الموديل المختار إلى (${json.settings.geminiModel}).`,
      });
    } catch (err) {
      setFeedbackMsg({
        type: "error",
        text: err instanceof Error ? err.message : "تعذر حفظ الإعدادات",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteKey() {
    setDeleting(true);
    setFeedbackMsg(null);
    try {
      const res = await fetch("/api/account/ai-settings", { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "تعذر حذف المفتاح");

      setHasSavedKey(false);
      setSavedKeyHint(null);
      setEffectiveSource(json.effectiveSource);
      setApiKeyInput("");
      setModelsSource("curated");
      setModels(json.models);
      setSelectedModel(json.defaultModel);
      setCustomModelMode(false);
      setCustomModelInput("");
      setConfirmDelete(false);
      setFeedbackMsg({
        type: "info",
        text: "تم حذف مفتاح Gemini API المحفوظ وإعادة الموديل للافتراضي.",
      });
    } catch (err) {
      setFeedbackMsg({
        type: "error",
        text: err instanceof Error ? err.message : "تعذر حذف المفتاح",
      });
    } finally {
      setDeleting(false);
    }
  }

  const statusBadge =
    effectiveSource === "user"
      ? {
          label: "مفعّل بمفتاحك الخاص",
          cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
        }
      : effectiveSource === "server"
        ? {
            label: "يعمل بمفتاح السيرفر",
            cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
          }
        : {
            label: "وضع المحاكاة (Mock AI)",
            cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
          };

  return (
    <section className="card p-5 space-y-4" id="gemini-settings">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="font-bold text-base flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[var(--accent)]" />
            <span>إعدادات الذكاء الاصطناعي (Gemini API)</span>
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            أضف مفتاح Gemini API الخاص بك لتوليد أفكار وسكريبتات حية واختر الموديل من قائمة أحدث
            التحديثات.
          </p>
        </div>
        <span
          data-testid="gemini-status-badge"
          className={`text-xs font-bold px-3 py-1 rounded-full border ${statusBadge.cls}`}
        >
          {statusBadge.label}
        </span>
      </div>

      {loading ? (
        <div className="space-y-3 animate-pulse">
          <div className="h-10 rounded-xl bg-[var(--surface-muted)]" />
          <div className="h-10 rounded-xl bg-[var(--surface-muted)]" />
        </div>
      ) : (
        <form onSubmit={handleSave} className="space-y-4">
          {/* API Key Input */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="gemini-api-key-input"
                className="text-sm font-bold flex items-center gap-1.5"
              >
                <KeyRound className="w-4 h-4 text-[var(--accent)]" />
                <span>مفتاح Gemini API</span>
              </label>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline"
              >
                <span>احصل على مفتاح من Google AI Studio</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            {hasSavedKey && savedKeyHint && (
              <div
                data-testid="saved-key-hint"
                className="flex items-center gap-2 text-xs px-3 py-2 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  المفتاح المحفوظ حالياً:{" "}
                  <code dir="ltr" className="font-mono font-bold">
                    {savedKeyHint}
                  </code>
                </span>
              </div>
            )}

            <div className="relative flex items-center">
              <input
                id="gemini-api-key-input"
                type={showKey ? "text" : "password"}
                dir="ltr"
                autoComplete="off"
                spellCheck={false}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  hasSavedKey
                    ? "اتركه فارغاً للاحتفاظ بالمفتاح الحالي أو الصق مفتاحاً جديداً"
                    : "AIzaSy..."
                }
                className="w-full ps-3.5 pe-11 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm font-mono text-start"
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                aria-label={showKey ? "إخفاء المفتاح" : "إظهار المفتاح"}
                className="absolute end-2.5 p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface)]"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>المفتاح يُشفّر على السيرفر ولا يُعرض مجدداً في المتصفح أو ملفات التصدير.</span>
              </p>

              <button
                type="button"
                onClick={handleFetchModels}
                disabled={refreshingModels}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] hover:bg-[var(--surface)] text-xs font-bold disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingModels ? "animate-spin" : ""}`} />
                <span>
                  {refreshingModels ? "جاري الفحص..." : "فحص المفتاح وجلب أحدث الموديلات"}
                </span>
              </button>
            </div>
          </div>

          {/* Model Selection */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="gemini-model-select" className="text-sm font-bold">
                اختر موديل Gemini
              </label>
              <span
                data-testid="models-source-badge"
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                  modelsSource === "live"
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "bg-[var(--surface-muted)] text-[var(--text-muted)]"
                }`}
              >
                {modelsSource === "live"
                  ? "قائمة مباشرة من Google API"
                  : "قائمة محدّثة (2026)"}
              </span>
            </div>

            {!customModelMode ? (
              <select
                id="gemini-model-select"
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm font-medium"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                    {m.badge ? ` — ${m.badge}` : ""} ({m.id})
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="gemini-model-custom"
                type="text"
                dir="ltr"
                value={customModelInput}
                onChange={(e) => setCustomModelInput(e.target.value)}
                placeholder="مثال: gemini-2.5-flash"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm font-mono text-start"
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-[var(--text-muted)]">
                {customModelMode
                  ? "أدخل اسم الموديل كما يظهر في Google AI Studio."
                  : activeModelOption?.description || "اختر الموديل المناسب لسرعة وجودة التوليد."}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (!customModelMode) {
                    setCustomModelInput(selectedModel);
                    setCustomModelMode(true);
                  } else {
                    if (models.some((m) => m.id === customModelInput.trim())) {
                      setSelectedModel(customModelInput.trim());
                    }
                    setCustomModelMode(false);
                  }
                }}
                className="text-xs font-semibold text-[var(--accent)] hover:underline shrink-0"
              >
                {customModelMode ? "العودة للقائمة المحدثة" : "إدخال اسم موديل يدوياً"}
              </button>
            </div>
          </div>

          {feedbackMsg && (
            <div
              data-testid="gemini-feedback"
              className={`p-3 rounded-xl text-xs sm:text-sm ${
                feedbackMsg.type === "success"
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25"
                  : feedbackMsg.type === "error"
                    ? "bg-red-500/10 text-red-700 dark:text-red-300 border border-red-500/25"
                    : "bg-[var(--surface-muted)] text-[var(--text)] border border-[var(--border)]"
              }`}
            >
              {feedbackMsg.text}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={saving || (customModelMode && !customModelInput.trim())}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white text-sm font-bold disabled:opacity-60"
            >
              {saving && <RefreshCw className="w-4 h-4 animate-spin" />}
              <span>حفظ إعدادات Gemini</span>
            </button>

            {hasSavedKey && !confirmDelete && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-red-500/40 text-red-600 text-xs font-bold hover:bg-red-500/10"
              >
                <Trash2 className="w-4 h-4" />
                <span>حذف المفتاح</span>
              </button>
            )}

            {hasSavedKey && confirmDelete && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeleteKey}
                  className="px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-bold disabled:opacity-60"
                >
                  {deleting ? "جاري الحذف..." : "تأكيد حذف المفتاح"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-2 rounded-xl border border-[var(--border)] text-xs"
                >
                  إلغاء
                </button>
              </div>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
