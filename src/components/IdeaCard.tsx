"use client";

import React from "react";
import Link from "next/link";
import { AlertTriangle, Clock, ExternalLink, Sparkles } from "lucide-react";
import { BidiText } from "./BidiText";

export interface IdeaRow {
  id: string;
  title: string;
  oneSentenceConcept: string;
  targetViewer: string;
  trendCitationJson: string | null;
  hooksJson: string;
  effortLevel: "low" | "medium" | "high";
  urgencyWindow: string;
  status: "new" | "saved" | "filmed" | "rejected";
  dataOrigin: "real_ai" | "mock_ai";
  providerName: string;
  modelName: string;
  rubricJson: string;
  createdAt: number;
}

export function IdeaCard({ idea }: { idea: IdeaRow }) {
  const citation = idea.trendCitationJson ? JSON.parse(idea.trendCitationJson) : null;
  const hooks: string[] = JSON.parse(idea.hooksJson || "[]");
  const rubric = JSON.parse(idea.rubricJson || "{}");

  const effortLabel: Record<string, string> = {
    low: "مجهود بسيط",
    medium: "مجهود متوسط",
    high: "مجهود عالي",
  };

  return (
    <article className="card p-4 sm:p-5 flex flex-col gap-3 hover:border-[var(--accent)] transition">
      {/* Top badges: Provenance & Data Origin */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {idea.dataOrigin === "mock_ai" ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--amber-soft)] text-[var(--amber-text)] font-semibold">
            <AlertTriangle className="w-3.5 h-3.5" />
            أفكار تجريبية (Mock AI)
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent-strong)] font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <BidiText>{idea.providerName}</BidiText>
          </span>
        )}

        <span className="px-2.5 py-1 rounded-full bg-[var(--surface-muted)] text-[var(--text-muted)]">
          {effortLabel[idea.effortLevel] ?? idea.effortLevel}
        </span>

        {citation ? (
          <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium">
            مبنية على تريند ({citation.dataOrigin === "real" ? "رصد حي" : "تحرير يدوي"})
          </span>
        ) : (
          <span className="px-2.5 py-1 rounded-full bg-slate-500/10 text-[var(--text-muted)]">
            فكرة دائمة الصلاحية
          </span>
        )}
      </div>

      {/* Title & Concept */}
      <div>
        <h3 className="text-lg font-bold leading-snug">
          <Link href={`/ideas/${idea.id}`} className="hover:text-[var(--accent)]">
            <BidiText>{idea.title}</BidiText>
          </Link>
        </h3>
        <p className="text-sm text-[var(--text-muted)] mt-1 leading-relaxed">
          <BidiText>{idea.oneSentenceConcept}</BidiText>
        </p>
      </div>

      {/* First hook preview */}
      {hooks[0] && (
        <div className="card-muted p-3 text-sm">
          <div className="text-xs font-bold text-[var(--accent)] mb-1">الخطاف الأول (أول ثانيتين):</div>
          <p className="font-medium">
            «<BidiText>{hooks[0]}</BidiText>»
          </p>
        </div>
      )}

      {/* Observed Trend Source vs Editorial Judgement */}
      {citation && (
        <div className="text-xs border-t border-[var(--border)] pt-2.5 flex flex-wrap items-center justify-between gap-2 text-[var(--text-muted)]">
          <div>
            <span className="font-semibold text-[var(--text)]">التريند المرصود: </span>
            <BidiText>{citation.title}</BidiText> • المصدر: <BidiText>{citation.sourceName}</BidiText> • ثقة{" "}
            {Math.round((citation.confidence ?? 0.5) * 100)}%
          </div>
          {citation.sourceUrl && (
            <a
              href={citation.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline"
            >
              <span>المصدر</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}

      {/* Footer CTA */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
          <Clock className="w-3.5 h-3.5" />
          <span>{idea.urgencyWindow}</span>
          {rubric.hookStrength && (
            <span className="ms-2">• تقدير الخطاف: {rubric.hookStrength}/10</span>
          )}
        </div>

        <Link
          href={`/ideas/${idea.id}`}
          className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white text-sm font-semibold transition shrink-0"
        >
          افتح خطة التصوير
        </Link>
      </div>
    </article>
  );
}
