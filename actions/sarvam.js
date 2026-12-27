"use server";

import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/prisma";
import { isEssentialCategory, categoryNames } from "@/data/categories";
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
 * Builds the signed-in user's current-month financial snapshot from Postgres.
 * Shared across one-click insights and interactive Q&A coach actions.
 *
 * @param {string} clerkUserId
 */
async function buildUserFinancialSnapshot(clerkUserId) {
  const user = await db.user.findUnique({
    where: { clerkUserId },
  });
  if (!user) throw new Error("User not found");

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const [transactions, budget] = await Promise.all([
    db.transaction.findMany({
      where: {
        userId: user.id,
        date: { gte: startOfMonth },
      },
      orderBy: { date: "desc" },
      take: 100,
    }),
    db.budget.findUnique({
      where: { userId: user.id },
    }),
  ]);

  const categoryTotals = {};
  const nonEssentialTotals = {};
  let totalExpenses = 0;
  let totalIncome = 0;
  let essentialSpend = 0;
  let nonEssentialSpend = 0;
  const recurringList = [];

  for (const tx of transactions) {
    const amt = tx.amount.toNumber();
    if (tx.type === "EXPENSE") {
      totalExpenses += amt;
      categoryTotals[tx.category] = (categoryTotals[tx.category] || 0) + amt;

      if (isEssentialCategory(tx.category)) {
        essentialSpend += amt;
      } else {
        nonEssentialSpend += amt;
        nonEssentialTotals[tx.category] =
          (nonEssentialTotals[tx.category] || 0) + amt;
      }
    } else {
      totalIncome += amt;
    }
    if (tx.isRecurring) {
      recurringList.push(
        `${tx.description || categoryNames[tx.category] || tx.category}: ₹${amt.toFixed(0)} (${tx.recurringInterval})`
      );
    }
  }

  const monthlyBudget = budget ? budget.amount.toNumber() : null;
  const nonEssentialPercent =
    totalExpenses > 0
      ? Math.round((nonEssentialSpend / totalExpenses) * 100)
      : 0;
  const recentExpenses = transactions
    .filter((tx) => tx.type === "EXPENSE")
    .slice(0, 8)
    .map((tx) => ({
      description: tx.description || categoryNames[tx.category] || tx.category,
      category: categoryNames[tx.category] || tx.category,
      amount: Math.round(tx.amount.toNumber()),
      type: isEssentialCategory(tx.category) ? "essential" : "non-essential",
      date: tx.date.toISOString().split("T")[0],
    }));

  return {
    month: now.toLocaleString("en-IN", { month: "long", year: "numeric" }),
    totalIncome: Math.round(totalIncome),
    totalExpenses: Math.round(totalExpenses),
    netBalanceThisMonth: Math.round(totalIncome - totalExpenses),
    essentialSpend: Math.round(essentialSpend),
    nonEssentialSpend: Math.round(nonEssentialSpend),
    nonEssentialPercentOfSpend: `${nonEssentialPercent}%`,
    monthlyBudget: monthlyBudget ? Math.round(monthlyBudget) : "Not set",
    budgetRemaining:
      monthlyBudget !== null
        ? Math.round(monthlyBudget - totalExpenses)
        : "Not set",
    topNonEssentialCategories: Object.entries(nonEssentialTotals)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([cat, amt]) => ({
        category: categoryNames[cat] || cat,
        amount: Math.round(amt),
      })),
    topCategories: Object.entries(categoryTotals)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([cat, amt]) => ({
        category: categoryNames[cat] || cat,
        amount: Math.round(amt),
        type: isEssentialCategory(cat) ? "essential" : "non-essential",
      })),
    recurringPayments: recurringList.slice(0, 10),
    recentExpenses,
    transactionCount: transactions.length,
  };
}

/**
 * Generates concise spending-leak insights and savings tips from the signed-in
 * user's real transactions and monthly budget using Sarvam-105B.
 *
 * @param {string} [languageCode="en-IN"]
 */
export async function getSavingsInsights(languageCode = "en-IN") {
  try {
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const summaryContext = await buildUserFinancialSnapshot(userId);
    const langName = LANGUAGE_LABELS[languageCode] || "English";

    const reply = await chatWithSarvam(
      [
        {
          role: "system",
          content: `You are SmartBachat Vani, a friendly Indian personal finance coach. Write 3 short, clear bullet points based ONLY on the user's real numbers:
1) Clearly state how much (₹ and %) they spent on non-essential wants vs essential needs this month (and budget status if set).
2) Point out their biggest non-essential spending leak (and any recurring payment to review).
3) Give one concrete, practical way to cut non-essential spend and save more next month.
Respond strictly in ${langName}. Use ₹ for rupees. Keep it under 100 words so it sounds natural when read aloud. Do not use markdown tables.`,
        },
        {
          role: "user",
          content: `Here is the user's financial snapshot for this month:\n${JSON.stringify(summaryContext, null, 2)}`,
        },
      ],
      { temperature: 0.4, maxTokens: 1024 }
    );

    return {
      success: true,
      insights: reply.trim(),
      languageCode,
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
}) {
  try {
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const cleanQuestion = String(question || "").trim().slice(0, 500);
    if (!cleanQuestion) {
      throw new Error("Please enter or speak a question first.");
    }

    const summaryContext = await buildUserFinancialSnapshot(userId);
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
Answer the user's question based ONLY on their real financial snapshot below.
Rules:
- Respond strictly in ${langName}.
- Use ₹ for Indian rupees.
- Be concise, warm, and actionable (under 90 words so it sounds natural when read aloud by Bulbul TTS).
- Do not use markdown tables or heavy formatting.
- If the user has no transactions yet for a category they ask about, say so clearly and suggest logging an expense by voice or receipt scan.

User's current-month snapshot:
${JSON.stringify(summaryContext, null, 2)}`,
        },
        ...safeHistory,
        { role: "user", content: cleanQuestion },
      ],
      { temperature: 0.35, maxTokens: 1024 }
    );

    return {
      success: true,
      answer: reply.trim(),
      languageCode,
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
export async function analyzeSpendRiskWithPrism() {
  try {
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const snapshot = await buildUserFinancialSnapshot(userId);

    const { answers } = await decideWithSarvamPrism({
      model: "sarvam-prism",
      state: snapshot,
      questions: {
        overspend_risk: {
          type: "noul",
          instructions:
            "Is this user at risk of overspending their monthly budget or leaking too much on non-essential wants?",
        },
        primary_leak: {
          type: "choice",
          instructions: "Which area needs the most attention this month?",
          criteria: {
            non_essential: "Discretionary wants like food delivery, shopping, or entertainment",
            recurring: "Recurring subscriptions or repeated monthly charges",
            budget: "Total spending approaching or exceeding the monthly budget",
            healthy: "Spending is well-balanced with low leak risk",
          },
        },
        savings_health: {
          type: "score",
          instructions: "Rate the user's overall monthly savings health.",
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
