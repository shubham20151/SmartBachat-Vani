"use client";

import { CheckCircle2 } from "lucide-react";

/**
 * Renders inline bold (**text**) cleanly without leaving raw markdown stars.
 */
function renderInlineText(line) {
  const parts = String(line || "").split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part.replace(/\*/g, "")}</span>;
  });
}

/**
 * Cleans up raw LLM text (bullets, numbered lines, stray markdown) into
 * crisp, easy-to-scan cards/rows that anyone can read at a glance.
 */
export function AiResponseText({ text, accent = "blue" }) {
  const rawLines = String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (rawLines.length === 0) return null;

  const iconColor =
    accent === "emerald" ? "text-emerald-600" : "text-blue-600";

  const items = rawLines.map((line) => {
    const cleaned = line
      .replace(/^#{1,6}\s*/, "")
      .replace(/^[-•*]\s+/, "")
      .replace(/^\d+[.)]\s+/, "")
      .trim();
    const isBullet =
      /^[-•*]\s+/.test(line) || /^\d+[.)]\s+/.test(line) || rawLines.length > 1;
    return { cleaned, isBullet };
  });

  return (
    <div className="space-y-2.5">
      {items.map((item, idx) =>
        item.isBullet ? (
          <div
            key={idx}
            className="flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-sm leading-relaxed text-slate-700"
          >
            <CheckCircle2
              className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`}
            />
            <p className="flex-1">{renderInlineText(item.cleaned)}</p>
          </div>
        ) : (
          <p
            key={idx}
            className="text-sm leading-relaxed text-slate-700"
          >
            {renderInlineText(item.cleaned)}
          </p>
        )
      )}
    </div>
  );
}
