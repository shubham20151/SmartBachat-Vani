"use server";

import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/prisma";
import { isEssentialCategory, categoryNames } from "@/data/categories";
import { insightScopeEnum } from "@/app/lib/schema";
import {
  detectSubscriptionLeaks,
  formatPaiseINR,
  rupeesToPaise,
  summarizeSettlements,
} from "@/lib/split-math";
import {
  chatWithSarvam,
  decideWithSarvamPrism,
  extractJsonFromText,
  synthesizeSpeechWithSarvam,
  transcribeAudioWithSarvam,
  translateTextWithSarvam,
} from "@/lib/sarvam";

const EXPENSE_CATEGORIES = [
  "housing",
  "transportation",
  "groceries",
  "utilities",
  "entertainment",
  "food",
  "shopping",
  "healthcare",
  "education",
  "personal",
  "travel",
  "insurance",
  "gifts",
  "bills",
  "other-expense",
];

const INCOME_CATEGORIES = [
  "salary",
  "freelance",
  "investments",
  "business",
  "rental",
  "other-income",
];

const LANGUAGE_LABELS = {
  "en-IN": "English",
  "hi-IN": "Hindi",
  "mr-IN": "Marathi",
  "bn-IN": "Bengali",
  "ta-IN": "Tamil",
  "te-IN": "Telugu",
  "gu-IN": "Gujarati",
  "kn-IN": "Kannada",
  "ml-IN": "Malayalam",
  "pa-IN": "Punjabi",
  "od-IN": "Odia",
};

/**
 * Transcribes a voice clip via Sarvam Saaras v4 and parses it into a structured
 * transaction object via Sarvam-105B.
 *
 * @param {FormData} formData - Must contain `audio` File/Blob and optional `languageCode`.
 */
export async function parseVoiceTransaction(formData) {
  try {
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const audioFile = formData.get("audio");
    const languageCode = String(formData.get("languageCode") || "unknown");

    if (!audioFile) {
      throw new Error("No audio recording received.");
    }

    const { transcript, languageCode: detectedLang } =
      await transcribeAudioWithSarvam(audioFile, {
        languageCode,
        mode: "codemix",
        fileName: audioFile.name || "voice-expense.webm",
      });

    if (!transcript) {
      throw new Error("Could not hear any speech. Please try again.");
    }

    const todayIso = new Date().toISOString().split("T")[0];

    const llmReply = await chatWithSarvam(
      [
        {
          role: "system",
          content:
            "You extract personal finance transactions from spoken Indian-language or Hinglish/code-mixed transcripts. Respond ONLY with valid JSON, no extra text.",
        },
        {
          role: "user",
          content: `Today's date is ${todayIso}.
Transcript: "${transcript}"

Return JSON in this exact shape:
{
  "type": "EXPENSE" or "INCOME",
  "amount": number,
  "date": "YYYY-MM-DD",
  "description": "short clean summary in English",
  "category": "one of expense [${EXPENSE_CATEGORIES.join(", ")}] or income [${INCOME_CATEGORIES.join(", ")}]"
}`,
        },
      ],
      { temperature: 0.1, maxTokens: 1024 }
    );

    const parsed = extractJsonFromText(llmReply);
    const amount = Number(parsed.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error(`Could not detect a valid amount from: "${transcript}"`);
    }

    const type = parsed.type === "INCOME" ? "INCOME" : "EXPENSE";
    const allowedCategories =
      type === "INCOME" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    const category = allowedCategories.includes(parsed.category)
      ? parsed.category
      : type === "INCOME"
        ? "other-income"
        : "other-expense";

    const parsedDate = parsed.date ? new Date(parsed.date) : new Date();
    const safeDate = Number.isNaN(parsedDate.getTime())
      ? new Date()
      : parsedDate;

    return {
      success: true,
      transcript,
      detectedLanguage: detectedLang || languageCode,
      transaction: {
        type,
        amount,
        date: safeDate.toISOString(),
        description: String(parsed.description || transcript).slice(0, 120),
        category,
      },
    };
  } catch (error) {
    console.error("Voice transaction error:", error);
    return {
      success: false,
      error: error.message || "Failed to process voice note.",
    };
  }
}

/**
 * Normalizes and validates an insight scope via Zod.
 * Defaults safely to "ALL".
 */
function normalizeScope(rawScope) {
  const parsed = insightScopeEnum.safeParse(rawScope || "ALL");
  return parsed.success ? parsed.data : "ALL";
}

const SCOPE_LABELS = {
  ALL: "All finances (personal, splits, and leaks)",
  PERSONAL: "Personal spending only (excluding shared/split bills)",
  SPLITS: "Shared bills & settlements (who owes whom)",
  LEAKS: "Spending leaks, recurring renewals, price hikes & duplicate charges",
};

/**
 * Builds the signed-in user's current-month financial snapshot from Postgres.
 * ALL arithmetic (totals, shares, balances, leak deltas) is performed
 * deterministically in integer paise — never by the LLM.
 *
 * @param {string} clerkUserId
 * @param {"ALL" | "PERSONAL" | "SPLITS" | "LEAKS"} [rawScope="ALL"]
 */
async function buildUserFinancialSnapshot(clerkUserId, rawScope = "ALL") {
  const scope = normalizeScope(rawScope);
  const user = await db.user.findUnique({
    where: { clerkUserId },
  });
  if (!user) throw new Error("User not found");

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const [transactions, budget, sharedExpenses] = await Promise.all([
    db.transaction.findMany({
      where: { userId: user.id },
      include: { sharedExpense: { select: { id: true } } },
      orderBy: { date: "desc" },
      take: 200,
    }),
    db.budget.findUnique({
      where: { userId: user.id },
    }),
    db.sharedExpense.findMany({
      where: { userId: user.id },
      include: {
        participants: true,
        settlements: true,
      },
      orderBy: { expenseDate: "desc" },
      take: 50,
    }),
  ]);

  const monthTransactions = transactions.filter(
    (tx) => new Date(tx.date) >= startOfMonth
  );
  const scopedMonthTransactions =
    scope === "PERSONAL"
      ? monthTransactions.filter((tx) => !tx.sharedExpense)
      : monthTransactions;

  const categoryTotalsPaise = {};
  const nonEssentialTotalsPaise = {};
  let totalExpensesPaise = 0;
  let totalIncomePaise = 0;
  let essentialSpendPaise = 0;
  let nonEssentialSpendPaise = 0;
  const recurringList = [];

  for (const tx of scopedMonthTransactions) {
    const amtPaise = rupeesToPaise(tx.amount.toNumber());
    if (tx.type === "EXPENSE") {
      totalExpensesPaise += amtPaise;
      categoryTotalsPaise[tx.category] =
        (categoryTotalsPaise[tx.category] || 0) + amtPaise;

      if (isEssentialCategory(tx.category)) {
        essentialSpendPaise += amtPaise;
      } else {
        nonEssentialSpendPaise += amtPaise;
        nonEssentialTotalsPaise[tx.category] =
          (nonEssentialTotalsPaise[tx.category] || 0) + amtPaise;
      }
    } else {
      totalIncomePaise += amtPaise;
    }
    if (tx.isRecurring) {
      recurringList.push(
        `${tx.description || categoryNames[tx.category] || tx.category}: ${formatPaiseINR(amtPaise)} (${tx.recurringInterval})`
      );
    }
  }

  const allSettlements = sharedExpenses.flatMap((exp) => exp.settlements || []);
  const settlementSummary = summarizeSettlements(allSettlements, "You");
  const leakReport = detectSubscriptionLeaks(
    transactions.map((tx) => ({
      ...tx,
      amount: tx.amount.toNumber(),
      date: tx.date.toISOString(),
      nextRecurringDate: tx.nextRecurringDate
        ? tx.nextRecurringDate.toISOString()
        : null,
    })),
    sharedExpenses.map((exp) => ({
      ...exp,
      renewalDate: exp.renewalDate ? exp.renewalDate.toISOString() : null,
    }))
  );

  const monthlyBudgetPaise = budget ? rupeesToPaise(budget.amount.toNumber()) : null;
  const nonEssentialPercent =
    totalExpensesPaise > 0
      ? Math.round((nonEssentialSpendPaise * 100) / totalExpensesPaise)
      : 0;

  const baseSnapshot = {
    scope,
    scopeDescription: SCOPE_LABELS[scope],
    month: now.toLocaleString("en-IN", { month: "long", year: "numeric" }),
  };

  if (scope === "SPLITS") {
    return {
      ...baseSnapshot,
      sharedExpenseCount: sharedExpenses.length,
      owedToYouPending: formatPaiseINR(settlementSummary.pendingOwedToYouPaise),
      youOwePending: formatPaiseINR(settlementSummary.pendingYouOwePaise),
      netPendingBalance: formatPaiseINR(settlementSummary.netPendingPaise),
      settledTotal: formatPaiseINR(settlementSummary.settledTotalPaise),
      pendingCount: settlementSummary.pendingCount,
      settledCount: settlementSummary.settledCount,
      pendingSettlements: allSettlements
        .filter((s) => s.status === "PENDING")
        .slice(0, 12)
        .map((s) => ({
          from: s.fromName,
          to: s.toName,
          amount: formatPaiseINR(s.amountPaise),
        })),
      recentSharedBills: sharedExpenses.slice(0, 6).map((exp) => ({
        title: exp.title,
        total: formatPaiseINR(exp.totalPaise),
        mode: exp.splitMode,
        paidBy: exp.paidByName,
      })),
    };
  }

  if (scope === "LEAKS") {
    return {
      ...baseSnapshot,
      nonEssentialSpend: formatPaiseINR(nonEssentialSpendPaise),
      nonEssentialPercentOfSpend: `${nonEssentialPercent}%`,
      totalLeakFlags: leakReport.totalLeakFlags,
      topNonEssentialCategories: Object.entries(nonEssentialTotalsPaise)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([cat, amtPaise]) => ({
          category: categoryNames[cat] || cat,
          amount: formatPaiseINR(amtPaise),
        })),
      upcomingRenewals: leakReport.upcomingRenewals.slice(0, 8).map((r) => ({
        title: r.title,
        amount: formatPaiseINR(r.amountPaise),
        dueInDays: r.daysUntil,
      })),
      priceHikes: leakReport.priceHikes.slice(0, 8).map((h) => ({
        title: h.title,
        previous: formatPaiseINR(h.previousPaise),
        current: formatPaiseINR(h.currentPaise),
        increase: `+${formatPaiseINR(h.deltaPaise)} (+${h.pctIncrease}%)`,
      })),
      duplicateCharges: leakReport.duplicateCharges.slice(0, 6).map((d) => ({
        title: d.title,
        amount: formatPaiseINR(d.amountPaise),
      })),
      recurringPayments: recurringList.slice(0, 10),
    };
  }

  const snapshot = {
    ...baseSnapshot,
    totalIncome: formatPaiseINR(totalIncomePaise),
    totalExpenses: formatPaiseINR(totalExpensesPaise),
    netBalanceThisMonth: formatPaiseINR(totalIncomePaise - totalExpensesPaise),
    essentialSpend: formatPaiseINR(essentialSpendPaise),
    nonEssentialSpend: formatPaiseINR(nonEssentialSpendPaise),
    nonEssentialPercentOfSpend: `${nonEssentialPercent}%`,
    monthlyBudget:
      monthlyBudgetPaise !== null ? formatPaiseINR(monthlyBudgetPaise) : "Not set",
    budgetRemaining:
      monthlyBudgetPaise !== null
        ? formatPaiseINR(monthlyBudgetPaise - totalExpensesPaise)
        : "Not set",
    topNonEssentialCategories: Object.entries(nonEssentialTotalsPaise)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([cat, amtPaise]) => ({
        category: categoryNames[cat] || cat,
        amount: formatPaiseINR(amtPaise),
      })),
    topCategories: Object.entries(categoryTotalsPaise)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([cat, amtPaise]) => ({
        category: categoryNames[cat] || cat,
        amount: formatPaiseINR(amtPaise),
        type: isEssentialCategory(cat) ? "essential" : "non-essential",
      })),
    recurringPayments: recurringList.slice(0, 10),
    transactionCount: scopedMonthTransactions.length,
  };

  if (scope === "ALL") {
    snapshot.splitsSummary = {
      owedToYouPending: formatPaiseINR(settlementSummary.pendingOwedToYouPaise),
      youOwePending: formatPaiseINR(settlementSummary.pendingYouOwePaise),
      pendingCount: settlementSummary.pendingCount,
    };
    snapshot.leakFlagsCount = leakReport.totalLeakFlags;
  }

  return snapshot;
}

/**
 * Generates concise spending-leak insights and savings tips from the signed-in
 * user's real transactions and monthly budget using Sarvam-105B.
 *
 * @param {string} [languageCode="en-IN"]
 * @param {"ALL" | "PERSONAL" | "SPLITS" | "LEAKS"} [rawScope="ALL"]
 */
export async function getSavingsInsights(
  languageCode = "en-IN",
  rawScope = "ALL"
) {
  try {
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const scope = normalizeScope(rawScope);
    const summaryContext = await buildUserFinancialSnapshot(userId, scope);
    const langName = LANGUAGE_LABELS[languageCode] || "English";

    const reply = await chatWithSarvam(
      [
        {
          role: "system",
          content: `You are SmartBachat Vani, a friendly Indian personal finance coach.
Active filter scope: ${SCOPE_LABELS[scope]}.
Write 3 short, clear bullet points based ONLY on the pre-computed snapshot values below.
STRICT MATH RULE: Never compute, estimate, or alter any shares, balances, or totals — quote the exact ₹ values given in the snapshot.
Respond strictly in ${langName}. Use ₹ for rupees. Keep it under 100 words so it sounds natural when read aloud. Do not use markdown tables.`,
        },
        {
          role: "user",
          content: `Here is the user's pre-computed financial snapshot (${scope}):\n${JSON.stringify(summaryContext, null, 2)}`,
        },
      ],
      { temperature: 0.3, maxTokens: 1024 }
    );

    return {
      success: true,
      insights: reply.trim(),
      languageCode,
      scope,
      snapshot: summaryContext,
    };
  } catch (error) {
    console.error("Sarvam insights error:", error);
    return {
      success: false,
      error: error.message || "Failed to generate insights.",
    };
  }
}

/**
 * Transcribes a spoken question for the interactive SmartBachat Vani coach
 * using Sarvam Saaras v4 in codemix mode.
 *
 * @param {FormData} formData - Must contain `audio` File/Blob and optional `languageCode`.
 */
export async function transcribeCoachQuestion(formData) {
  try {
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const audioFile = formData.get("audio");
    const languageCode = String(formData.get("languageCode") || "unknown");
    if (!audioFile) {
      throw new Error("No audio recording received.");
    }

    const { transcript, languageCode: detectedLang } =
      await transcribeAudioWithSarvam(audioFile, {
        languageCode,
        mode: "codemix",
        fileName: audioFile.name || "coach-question.webm",
      });

    if (!transcript) {
      throw new Error("Could not hear a question. Please try again.");
    }

    return {
      success: true,
      transcript,
      detectedLanguage: detectedLang || languageCode,
    };
  } catch (error) {
    console.error("Coach voice transcription error:", error);
    return {
      success: false,
      error: error.message || "Failed to transcribe your question.",
    };
  }
}

/**
 * Interactive Q&A savings coach powered by Sarvam-105B-Conversations.
 * Grounded strictly in the signed-in user's real current-month financial data.
 *
 * @param {{ question: string, languageCode?: string, history?: Array<{ role: "user" | "assistant", content: string }> }} params
 */
export async function askSavingsCoach({
  question,
  languageCode = "en-IN",
  history = [],
  scope: rawScope = "ALL",
}) {
  try {
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const cleanQuestion = String(question || "").trim().slice(0, 500);
    if (!cleanQuestion) {
      throw new Error("Please enter or speak a question first.");
    }

    const scope = normalizeScope(rawScope);
    const summaryContext = await buildUserFinancialSnapshot(userId, scope);
    const langName = LANGUAGE_LABELS[languageCode] || "English";

    const safeHistory = Array.isArray(history)
      ? history
          .filter(
            (m) =>
              m &&
              (m.role === "user" || m.role === "assistant") &&
              typeof m.content === "string" &&
              m.content.trim()
          )
          .slice(-6)
          .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 600) }))
      : [];

    const reply = await chatWithSarvam(
      [
        {
          role: "system",
          content: `You are SmartBachat Vani, a friendly, practical Indian personal finance coach.
Active filter scope: ${SCOPE_LABELS[scope]}.
Answer the user's question based ONLY on their pre-computed financial snapshot below.
STRICT MATH RULE: Never compute, recalculate, or invent shares, balances, or totals. Quote the exact ₹ figures from the snapshot.
Rules:
- Respond strictly in ${langName}.
- Use ₹ for Indian rupees.
- Be concise, warm, and actionable (under 90 words so it sounds natural when read aloud by Bulbul TTS).
- Do not use markdown tables or heavy formatting.
- If the snapshot has no records for what they ask, say so clearly and suggest logging an expense or bill split.

User's pre-computed snapshot (${scope}):
${JSON.stringify(summaryContext, null, 2)}`,
        },
        ...safeHistory,
        { role: "user", content: cleanQuestion },
      ],
      { temperature: 0.3, maxTokens: 1024 }
    );

    return {
      success: true,
      answer: reply.trim(),
      languageCode,
      scope,
    };
  } catch (error) {
    console.error("Sarvam coach Q&A error:", error);
    return {
      success: false,
      error: error.message || "Failed to answer your question.",
    };
  }
}

/**
 * Converts text into speech using Sarvam Bulbul v3.
 *
 * @param {string} text
 * @param {string} [languageCode="en-IN"]
 */
export async function speakInsights(text, languageCode = "en-IN") {
  try {
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const { audioBase64, mimeType } = await synthesizeSpeechWithSarvam(text, {
      languageCode,
      speaker: "shubh",
      model: "bulbul:v3",
    });

    return {
      success: true,
      audioBase64,
      mimeType,
    };
  } catch (error) {
    console.error("Sarvam TTS error:", error);
    return {
      success: false,
      error: error.message || "Failed to generate audio.",
    };
  }
}

/**
 * Translates any insight or coach reply into the user's selected Indian language
 * using Sarvam Mayura (`mayura:v1`).
 *
 * @param {{ text: string, targetLanguageCode: string, sourceLanguageCode?: string }} params
 */
export async function translateWithMayura({
  text,
  targetLanguageCode = "hi-IN",
  sourceLanguageCode = "auto",
}) {
  try {
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const { translatedText, sourceLanguageCode: detectedSource } =
      await translateTextWithSarvam(text, {
        sourceLanguageCode,
        targetLanguageCode,
        model: "mayura:v1",
        mode: "formal",
      });

    return {
      success: true,
      translatedText,
      sourceLanguageCode: detectedSource,
      targetLanguageCode,
    };
  } catch (error) {
    console.error("Sarvam Mayura translation error:", error);
    return {
      success: false,
      error: error.message || "Failed to translate text.",
    };
  }
}

/**
 * Runs a fast single-pass financial risk & savings health check using
 * Sarvam Prism (`sarvam-prism` Decisions API at POST /v2/systemone).
 * Returns calibrated probability (`overspendRisk`), top leak focus (`primaryLeak`),
 * and ordered health rating (`savingsHealth`).
 */
export async function analyzeSpendRiskWithPrism(rawScope = "ALL") {
  try {
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const scope = normalizeScope(rawScope);
    const snapshot = await buildUserFinancialSnapshot(userId, scope);

    const { answers } = await decideWithSarvamPrism({
      model: "sarvam-prism",
      state: snapshot,
      questions: {
        overspend_risk: {
          type: "noul",
          instructions:
            scope === "SPLITS"
              ? "Is this user exposed to significant unsettled shared-bill balances?"
              : "Is this user at risk of overspending their monthly budget or leaking too much on non-essential wants?",
        },
        primary_leak: {
          type: "choice",
          instructions: "Which area needs the most attention in this view?",
          criteria: {
            non_essential: "Discretionary wants like food delivery, shopping, or entertainment",
            recurring: "Recurring subscriptions, renewals, or price hikes",
            budget: "Total spending approaching or exceeding the monthly budget",
            healthy: "Spending and settlements are well-balanced with low risk",
          },
        },
        savings_health: {
          type: "score",
          instructions: "Rate the user's overall health in this active view.",
          criteria: ["critical", "weak", "fair", "good", "excellent"],
        },
      },
    });

    const riskProb = Number(answers?.overspend_risk?.noul);
    const healthScore =
      answers?.savings_health?.score !== undefined
        ? answers.savings_health.score
        : answers?.savings_health?.choice || null;

    return {
      success: true,
      model: "sarvam-prism",
      scope,
      riskProbability: Number.isFinite(riskProb)
        ? Math.round(riskProb * 100)
        : null,
      primaryLeak: answers?.primary_leak?.choice || null,
      savingsHealth: healthScore,
      snapshot,
    };
  } catch (error) {
    console.error("Sarvam Prism error:", error);
    return {
      success: false,
      error: error.message || "Failed to run Sarvam Prism health check.",
    };
  }
}
