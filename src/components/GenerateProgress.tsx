"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

const STAGES = [
  "جاري تحميل ملفك والقواعد المعتمدة...",
  "اختيار التريندات النشطة المناسبة لتخصصك...",
  "توليد زوايا مرشحة...",
  "نقد المرشحات واستبعاد الأفكار الضعيفة...",
  "كتابة السيناريو الكامل لكل فكرة بالتوازي...",
  "التحقق من صحة البيانات والمصادر...",
];

/** Arabic per-stage progress while the synchronous generate call runs. */
export function GenerateProgress() {
  const [stage, setStage] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), 12000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="card p-4 flex items-center gap-3 text-sm" role="status" aria-live="polite">
      <RefreshCw className="w-4 h-4 animate-spin text-[var(--accent)] shrink-0" />
      <span>{STAGES[stage]}</span>
      <span className="text-xs text-[var(--text-muted)]">
        مرحلة {stage + 1} من {STAGES.length}
      </span>
    </div>
  );
}
