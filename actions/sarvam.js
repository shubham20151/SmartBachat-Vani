"use server";

import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/prisma";
import { isEssentialCategory, categoryNames } from "@/data/categories";
import {
  chatWithSarvam,
  extractJsonFromText,
  synthesizeSpeechWithSarvam,
  transcribeAudioWithSarvam,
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
 * Generates concise spending-leak insights and savings tips from the signed-in
 * user's real transactions and monthly budget using Sarvam-105B.
 *
 * @param {string} [languageCode="en-IN"]
 */
export async function getSavingsInsights(languageCode = "en-IN") {
  try {
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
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
        categoryTotals[tx.category] =
          (categoryTotals[tx.category] || 0) + amt;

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
    const langName = LANGUAGE_LABELS[languageCode] || "English";
    const nonEssentialPercent =
      totalExpenses > 0
        ? Math.round((nonEssentialSpend / totalExpenses) * 100)
        : 0;

    const summaryContext = {
      month: now.toLocaleString("en-IN", { month: "long", year: "numeric" }),
      totalIncome: Math.round(totalIncome),
      totalExpenses: Math.round(totalExpenses),
      essentialSpend: Math.round(essentialSpend),
      nonEssentialSpend: Math.round(nonEssentialSpend),
      nonEssentialPercentOfSpend: `${nonEssentialPercent}%`,
      monthlyBudget: monthlyBudget ? Math.round(monthlyBudget) : "Not set",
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
      transactionCount: transactions.length,
    };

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
