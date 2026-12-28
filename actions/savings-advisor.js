"use server";

import { auth } from "@clerk/nextjs/server";
import { request } from "@arcjet/next";
import { z } from "zod";
import aj from "@/lib/arcjet";
import {
  chatWithSarvam,
  extractJsonFromText,
  transcribeAudioWithSarvam,
} from "@/lib/sarvam";
import { buildSavingsAdvisoryPackage } from "@/lib/savings-advisor";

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

const advisorRequestSchema = z.object({
  item: z.string().trim().min(2, "Enter what you want to buy or order").max(160),
  amountRupees: z.coerce
    .number()
    .finite()
    .positive("Enter an amount greater than ₹0")
    .max(10000000)
    .optional()
    .nullable(),
  participantsCount: z.coerce.number().int().min(1).max(20).default(2),
  isSubscription: z.boolean().default(false),
  languageCode: z.string().trim().min(2).max(10).default("hi-IN"),
  city: z.string().trim().max(60).optional(),
});

function decodeHtmlEntities(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function unwrapDuckDuckGoUrl(rawHref) {
  try {
    if (!rawHref) return null;
    if (rawHref.startsWith("//")) rawHref = `https:${rawHref}`;
    const parsed = new URL(rawHref);
    const uddg = parsed.searchParams.get("uddg");
    const finalUrl = uddg ? decodeURIComponent(uddg) : parsed.toString();
    if (/^https?:\/\//i.test(finalUrl)) return finalUrl;
    return null;
  } catch {
    return /^https?:\/\//i.test(rawHref) ? rawHref : null;
  }
}

/**
 * Performs a lightweight live web search using DuckDuckGo HTML endpoint
 * to gather current Indian offer/deal pages and snippets.
 */
async function searchWebForDeals(query) {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      "Accept-Language": "en-IN,en;q=0.9",
    },
    signal: AbortSignal.timeout(9000),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Web search returned ${res.status}`);
  }

  const html = await res.text();
  const blocks = html.split(/class="result\s+/g).slice(1);
  const results = [];

  for (const block of blocks) {
    if (results.length >= 6) break;
    const linkMatch = block.match(
      /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i
    );
    const snippetMatch = block.match(
      /class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|div)>/i
    );
    if (!linkMatch) continue;

    const cleanUrl = unwrapDuckDuckGoUrl(linkMatch[1]);
    const title = decodeHtmlEntities(linkMatch[2]);
    const snippet = decodeHtmlEntities(snippetMatch?.[1] || "");
    if (!cleanUrl || !title) continue;

    let domain = "";
    try {
      domain = new URL(cleanUrl).hostname.replace(/^www\./, "");
    } catch {
      domain = "";
    }

    results.push({ title, url: cleanUrl, snippet, domain });
  }

  return results;
}

/**
 * Transcribes a spoken deal query (e.g. "mere ko 1 burger lena hai") via
 * Sarvam Saaras v4 in codemix mode.
 */
export async function transcribeDealQuery(formData) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return { success: false, error: "Unauthorized. Please sign in again." };
    }

    const req = await request();
    const decision = await aj.protect(req, { userId, requested: 1 });
    if (decision.isDenied()) {
      return {
        success: false,
        error: decision.reason.isRateLimit()
          ? "Too many requests. Please try again later."
          : "Request blocked.",
      };
    }

    const audioFile = formData.get("audio");
    const languageCode = String(formData.get("languageCode") || "unknown");
    if (!audioFile) {
      return { success: false, error: "No audio recording received." };
    }

    const { transcript, languageCode: detectedLang } =
      await transcribeAudioWithSarvam(audioFile, {
        languageCode,
        mode: "codemix",
        fileName: audioFile.name || "deal-query.webm",
      });

    if (!transcript) {
      return {
        success: false,
        error: "Could not hear clearly. Please try again.",
      };
    }

    return {
      success: true,
      transcript,
      detectedLanguage: detectedLang || languageCode,
    };
  } catch (error) {
    console.error("Deal voice transcription error:", error);
    return {
      success: false,
      error: error.message || "Failed to transcribe your voice request.",
    };
  }
}

/**
 * Parses natural spoken/typed queries (Hindi/Hinglish/English) into a clean
 * item, search query, and fallback estimate when the user didn't give a price.
 */
async function parseDealIntent(rawQuery, city = "India") {
  try {
    const reply = await chatWithSarvam(
      [
        {
          role: "system",
          content:
            "You extract shopping/food intent from English, Hindi, or Hinglish user text to search for the best online deals in India. Respond ONLY with valid JSON, no markdown.",
        },
        {
          role: "user",
          content: `User said: "${rawQuery}"
Location context: ${city}

Return JSON in this exact shape:
{
  "item": "clean short product/food name in English (e.g. 1 Burger)",
  "searchQuery": "concise Google/web search query to find best live offers/coupons/deals in India",
  "estimatedPriceRupees": number,
  "suggestedSplitPeople": number,
  "isSubscription": boolean
}`,
        },
      ],
      { temperature: 0.1, maxTokens: 512 }
    );
    const parsed = extractJsonFromText(reply);
    const est = Number(parsed?.estimatedPriceRupees);
    const splitPpl = Math.floor(Number(parsed?.suggestedSplitPeople) || 2);
    return {
      item: String(parsed?.item || rawQuery).trim().slice(0, 100),
      searchQuery: String(
        parsed?.searchQuery || `${rawQuery} best deal offer coupon India`
      )
        .trim()
        .slice(0, 140),
      estimatedPriceRupees: Number.isFinite(est) && est > 0 ? est : 250,
      suggestedSplitPeople: Math.max(1, Math.min(20, splitPpl)),
      isSubscription: Boolean(parsed?.isSubscription),
    };
  } catch {
    return {
      item: String(rawQuery).trim().slice(0, 100),
      searchQuery: `${rawQuery} best deal offer coupon India`,
      estimatedPriceRupees: 250,
      suggestedSplitPeople: 2,
      isSubscription: false,
    };
  }
}

/**
 * Generates live-researched deal options + deterministic split-savings math +
 * Sarvam-105B recommendation in the user's chosen Indian language.
 *
 * Security: Clerk auth + Arcjet rate limit + Zod validation.
 * Math invariant: All rupee/paise savings come from `buildSavingsAdvisoryPackage`;
 * the LLM never computes totals or shares.
 */
export async function getSmartSavingsAdvice(rawInput) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return { success: false, error: "Unauthorized. Please sign in again." };
    }

    const req = await request();
    const decision = await aj.protect(req, { userId, requested: 1 });
    if (decision.isDenied()) {
      return {
        success: false,
        error: decision.reason.isRateLimit()
          ? "Too many requests. Please try again later."
          : "Request blocked.",
      };
    }

    const parsed = advisorRequestSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues?.[0]?.message || "Invalid input.",
      };
    }

    const {
      item: rawItem,
      amountRupees: rawAmount,
      participantsCount,
      isSubscription: rawSub,
      languageCode,
      city = "India",
    } = parsed.data;

    // 1. Parse natural spoken/typed request into clean search intent
    const intent = await parseDealIntent(rawItem, city);
    const effectiveAmount =
      rawAmount && rawAmount > 0 ? rawAmount : intent.estimatedPriceRupees;
    const isEstimatedAmount = !(rawAmount && rawAmount > 0);
    const effectiveSub = rawSub || intent.isSubscription;

    // 2. Deterministic exact integer-paise split-savings math + platform playbook
    const advisory = buildSavingsAdvisoryPackage({
      item: intent.item || rawItem,
      amountRupees: effectiveAmount,
      participantsCount,
      isSubscription: effectiveSub,
    });

    // 3. Live web research for current Indian deals/offers
    let liveDeals = [];
    let researchStatus = "live";
    try {
      liveDeals = await searchWebForDeals(intent.searchQuery);
      if (liveDeals.length === 0) researchStatus = "fallback";
    } catch (searchError) {
      console.warn("Live web deal search unavailable:", searchError.message);
      researchStatus = "fallback";
    }

    const langName = LANGUAGE_LABELS[languageCode] || "English";
    let aiAdvice = "";

    try {
      const reply = await chatWithSarvam(
        [
          {
            role: "system",
            content: `You are SmartBachat Vani, an Indian money-saving research assistant.
The user wants to buy/order: "${advisory.item}".
Give 3–4 short, crisp, practical bullets:
1) Highlight the BEST deals or platforms found in the live web search snippets below (never invent fake coupon codes or fake live checkout prices; cite only what appears in the snippets or clearly say "check current offer at link").
2) Explain how splitting or ordering a combo helps using ONLY the EXACT pre-computed ₹ values below (never recalculate shares or totals).
3) Give one quick money-saving hack specifically for "${advisory.item}" (e.g., direct brand app pickup, combo meal, bank/UPI offer, or avoiding surge/platform fees).
Respond strictly in ${langName}. Use ₹ for rupees. Keep it under 110 words so it sounds natural when spoken by Bulbul TTS.`,
          },
          {
            role: "user",
            content: JSON.stringify(
              {
                userQuery: rawItem,
                searchQueryUsed: intent.searchQuery,
                liveWebResults: liveDeals.map((d) => ({
                  title: d.title,
                  source: d.domain,
                  snippet: d.snippet,
                })),
                estimatedPriceUsed: isEstimatedAmount,
                soloCost: advisory.totalFormatted,
                splitWithPeople: advisory.splitSavings.participantsCount,
                yourExactShare: advisory.yourShareFormatted,
                exactSavingsPerOrder: advisory.savingsFormatted,
                savingsPercent: `${advisory.splitSavings.savingsPercent}%`,
                annualSavingsIfSub: effectiveSub
                  ? advisory.annualSavingsFormatted
                  : null,
                fallbackPlatformPlaybook: advisory.platforms,
              },
              null,
              2
            ),
          },
        ],
        { temperature: 0.35, maxTokens: 1024 }
      );
      aiAdvice = reply.trim();
    } catch (llmError) {
      console.warn("Sarvam advisor LLM fallback:", llmError.message);
      const topLive =
        liveDeals.length > 0
          ? `Found live offer pages on ${liveDeals
              .slice(0, 3)
              .map((d) => d.domain || d.title)
              .join(", ")}.`
          : `Compare ${advisory.platforms.map((p) => p.name).join(" vs ")} on the final checkout screen.`;
      aiAdvice = `• ${topLive}\n• Solo cost ${advisory.totalFormatted}; splitting across ${advisory.splitSavings.participantsCount} makes your exact share ${advisory.yourShareFormatted} (saving ${advisory.savingsFormatted}).\n• ${advisory.splitTip}`;
    }

    return {
      success: true,
      advisory: {
        ...advisory,
        isEstimatedAmount,
        searchQuery: intent.searchQuery,
        liveDeals,
        researchStatus,
      },
      aiAdvice,
      languageCode,
    };
  } catch (error) {
    console.error("Smart savings advisor error:", error);
    return {
      success: false,
      error: error.message || "Failed to research deals right now.",
    };
  }
}
