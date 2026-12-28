/**
 * @file Sarvam AI REST client helpers for SmartBachat Vani.
 * Covers Document AI (/doc-ai/v1), Chat Completions (/v2/chat/completions),
 * Speech-to-Text (Saaras /speech-to-text), Text-to-Speech (Bulbul /text-to-speech),
 * Translation (Mayura /translate), and Decisions API (Sarvam Prism /v2/systemone).
 */

const DEFAULT_SARVAM_BASE_URL = "https://api.sarvam.ai";

export const SARVAM_LANGUAGES = [
  { code: "en-IN", label: "English (India)" },
  { code: "hi-IN", label: "हिन्दी (Hindi)" },
  { code: "mr-IN", label: "मराठी (Marathi)" },
  { code: "bn-IN", label: "বাংলা (Bengali)" },
  { code: "ta-IN", label: "தமிழ் (Tamil)" },
  { code: "te-IN", label: "తెలుగు (Telugu)" },
  { code: "gu-IN", label: "ગુજરાતી (Gujarati)" },
  { code: "kn-IN", label: "ಕನ್ನಡ (Kannada)" },
  { code: "ml-IN", label: "മലയാളം (Malayalam)" },
  { code: "pa-IN", label: "ਪੰਜਾਬੀ (Punjabi)" },
  { code: "od-IN", label: "ଓଡ଼ିଆ (Odia)" },
];

/**
 * Returns whether `SARVAM_API_KEY` is present in the server environment.
 * @returns {boolean}
 */
export function isSarvamConfigured() {
  return Boolean(process.env.SARVAM_API_KEY?.trim());
}

/**
 * Reads and validates Sarvam API configuration from environment variables.
 * @returns {{ apiKey: string, baseUrl: string }}
 */
export function getSarvamConfig() {
  const apiKey = process.env.SARVAM_API_KEY?.trim();

  if (!apiKey) {
    throw new Error(
      "Missing SARVAM_API_KEY environment variable. Add it to your .env or Vercel settings."
    );
  }

  return {
    apiKey,
    baseUrl: (process.env.SARVAM_API_BASE_URL || DEFAULT_SARVAM_BASE_URL).replace(
      /\/+$/,
      ""
    ),
  };
}

/**
 * Builds standard authentication headers for Sarvam REST API calls.
 * @param {Record<string, string>} [extraHeaders]
 * @returns {Record<string, string>}
 */
export function getSarvamHeaders(extraHeaders = {}) {
  const { apiKey } = getSarvamConfig();

  return {
    "api-subscription-key": apiKey,
    ...extraHeaders,
  };
}

/**
 * Calls Sarvam Chat Completions (/v2/chat/completions).
 * Uses `sarvam-105b-conversations` by default because reasoning is disabled on it
 * (fast, direct JSON/text responses without exhausting max_tokens on thinking).
 * @param {Array<{ role: string, content: string }>} messages
 * @param {{ model?: string, temperature?: number, maxTokens?: number, reasoningEffort?: "low" | "medium" | "high" | null }} [options]
 * @returns {Promise<string>}
 */
export async function chatWithSarvam(messages, options = {}) {
  const { baseUrl } = getSarvamConfig();
  const {
    model = process.env.SARVAM_CHAT_MODEL || "sarvam-105b-conversations",
    temperature = 0.2,
    maxTokens = 2048,
    reasoningEffort,
  } = options;

  const payload = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens,
  };

  // Only pass reasoning_effort on models that support it (not sarvam-105b-conversations)
  if (model === "sarvam-105b" && reasoningEffort) {
    payload.reasoning_effort = reasoningEffort;
  }

  const response = await fetch(`${baseUrl}/v2/chat/completions`, {
    method: "POST",
    headers: getSarvamHeaders({
      "Content-Type": "application/json",
    }),
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(
      `Sarvam Chat API failed (${response.status}): ${errorText || response.statusText}`
    );
  }

  const data = await response.json();
  const choice = data?.choices?.[0];
  const content = choice?.message?.content;

  if (!content) {
    const reason = choice?.finish_reason || "unknown";
    throw new Error(
      `Sarvam Chat API returned an empty response (model: ${model}, finish_reason: ${reason}).`
    );
  }

  return typeof content === "string" ? content : JSON.stringify(content);
}

/**
 * Polls an asynchronous Sarvam Document AI job until completion and returns its results.
 * @param {string} jobId
 * @param {{ timeoutMs?: number, intervalMs?: number }} [options]
 * @returns {Promise<unknown>}
 */
async function pollSarvamDocumentJob(jobId, options = {}) {
  const { baseUrl } = getSarvamConfig();
  const { timeoutMs = 45000, intervalMs = 1200 } = options;
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const statusRes = await fetch(`${baseUrl}/doc-ai/v1/job/${jobId}/status`, {
      method: "GET",
      headers: getSarvamHeaders(),
      cache: "no-store",
    });

    if (!statusRes.ok) {
      const errorText = await statusRes.text().catch(() => "");
      throw new Error(
        `Sarvam Document AI status check failed (${statusRes.status}): ${errorText || statusRes.statusText}`
      );
    }

    const statusData = await statusRes.json();
    const state = String(statusData?.status || statusData?.state || "").toLowerCase();

    if (state === "completed" || state === "partially_completed" || state === "succeeded") {
      const resultRes = await fetch(`${baseUrl}/doc-ai/v1/job/${jobId}/results`, {
        method: "GET",
        headers: getSarvamHeaders(),
        cache: "no-store",
      });
      if (!resultRes.ok) {
        const errorText = await resultRes.text().catch(() => "");
        throw new Error(
          `Sarvam Document AI results fetch failed (${resultRes.status}): ${errorText || resultRes.statusText}`
        );
      }
      return resultRes.json();
    }

    if (state === "failed" || state === "error" || state === "cancelled") {
      throw new Error(
        statusData?.error ||
          statusData?.message ||
          `Sarvam Document AI job failed (status: ${state}).`
      );
    }

    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  throw new Error(
    "Sarvam Document AI timed out while reading this receipt. Please try a clearer image."
  );
}

/**
 * Parses a receipt/bill PDF or image into text/markdown using Sarvam Document AI.
 * Handles both immediate responses and async job_id polling.
 * @param {Blob | File} file
 * @param {{ language?: string, outputFormat?: "md" | "html" | "json", fileName?: string }} [options]
 * @returns {Promise<unknown>}
 */
export async function parseDocumentWithSarvam(file, options = {}) {
  const { baseUrl } = getSarvamConfig();
  const {
    language = "en-IN",
    outputFormat = "md",
    fileName = file?.name || "receipt.jpg",
  } = options;

  const formData = new FormData();
  formData.append("file", file, fileName);
  formData.append("language", language);
  formData.append("output_format", outputFormat);

  const response = await fetch(`${baseUrl}/doc-ai/v1/job/parse`, {
    method: "POST",
    headers: getSarvamHeaders(),
    body: formData,
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(
      `Sarvam Document AI parse failed (${response.status}): ${errorText || response.statusText}`
    );
  }

  const data = await response.json();
  if (data?.job_id && !data?.result && !data?.markdown && !data?.text) {
    return pollSarvamDocumentJob(data.job_id);
  }
  return data;
}

/**
 * Extracts structured fields from a receipt/bill using Sarvam Document AI.
 * Handles both immediate responses and async job_id polling.
 * @param {Blob | File} file
 * @param {Record<string, unknown>} schema
 * @param {{ fileName?: string }} [options]
 * @returns {Promise<unknown>}
 */
export async function extractDocumentWithSarvam(file, schema, options = {}) {
  const { baseUrl } = getSarvamConfig();
  const { fileName = file?.name || "receipt.jpg" } = options;

  const formData = new FormData();
  formData.append("file", file, fileName);
  formData.append("schema", JSON.stringify(schema));

  const response = await fetch(`${baseUrl}/doc-ai/v1/job/extract`, {
    method: "POST",
    headers: getSarvamHeaders(),
    body: formData,
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(
      `Sarvam Document AI extract failed (${response.status}): ${errorText || response.statusText}`
    );
  }

  const data = await response.json();
  if (data?.job_id && !data?.result && !data?.data) {
    return pollSarvamDocumentJob(data.job_id);
  }
  return data;
}

/**
 * Transcribes short voice clips (<= 30s) using Sarvam Speech-to-Text (Saaras).
 * @param {Blob | File} audioFile
 * @param {{ languageCode?: string, model?: string, mode?: "transcribe" | "translate" | "verbatim" | "translit" | "codemix", fileName?: string }} [options]
 * @returns {Promise<{ transcript: string, languageCode: string | null }>}
 */
export async function transcribeAudioWithSarvam(audioFile, options = {}) {
  const { baseUrl } = getSarvamConfig();
  const {
    languageCode = "unknown",
    model = "saaras:v4",
    mode = "codemix",
    fileName = audioFile?.name || "expense.webm",
  } = options;

  const formData = new FormData();
  formData.append("file", audioFile, fileName);
  formData.append("model", model);
  formData.append("mode", mode);
  if (languageCode && languageCode !== "unknown") {
    formData.append("language_code", languageCode);
  }

  const response = await fetch(`${baseUrl}/speech-to-text`, {
    method: "POST",
    headers: getSarvamHeaders(),
    body: formData,
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(
      `Sarvam Speech-to-Text failed (${response.status}): ${errorText || response.statusText}`
    );
  }

  const data = await response.json();
  return {
    transcript: data?.transcript?.trim() || "",
    languageCode: data?.language_code || null,
  };
}

/**
 * Converts text to speech using Sarvam Bulbul v3.
 * Returns a base64-encoded WAV audio string.
 * @param {string} text
 * @param {{ languageCode?: string, speaker?: string, model?: string, pace?: number }} [options]
 * @returns {Promise<{ audioBase64: string, mimeType: string }>}
 */
export async function synthesizeSpeechWithSarvam(text, options = {}) {
  const { baseUrl } = getSarvamConfig();
  const {
    languageCode = "en-IN",
    speaker = "shubh",
    model = "bulbul:v3",
    pace = 1.0,
  } = options;

  const cleanText = String(text || "").trim().slice(0, 2400);
  if (!cleanText) {
    throw new Error("No text provided for speech synthesis.");
  }

  const response = await fetch(`${baseUrl}/text-to-speech`, {
    method: "POST",
    headers: getSarvamHeaders({
      "Content-Type": "application/json",
    }),
    body: JSON.stringify({
      text: cleanText,
      target_language_code: languageCode,
      model,
      speaker,
      pace,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(
      `Sarvam Text-to-Speech failed (${response.status}): ${errorText || response.statusText}`
    );
  }

  const data = await response.json();
  const audioBase64 = data?.audios?.[0];

  if (!audioBase64) {
    throw new Error("Sarvam Text-to-Speech returned no audio.");
  }

  return {
    audioBase64,
    mimeType: "audio/wav",
  };
}

/**
 * Translates text across English and Indian languages using Sarvam Mayura (`mayura:v1`).
 * Automatically chunks texts over 950 characters to stay within Mayura's 1,000-char limit.
 * @param {string} text
 * @param {{ sourceLanguageCode?: string, targetLanguageCode?: string, mode?: "formal" | "modern-colloquial" | "classic-colloquial" | "code-mixed", model?: string }} [options]
 * @returns {Promise<{ translatedText: string, sourceLanguageCode: string | null }>}
 */
export async function translateTextWithSarvam(text, options = {}) {
  const { baseUrl } = getSarvamConfig();
  const {
    sourceLanguageCode = "auto",
    targetLanguageCode = "hi-IN",
    mode = "formal",
    model = "mayura:v1",
  } = options;

  const cleanText = String(text || "").trim();
  if (!cleanText) {
    throw new Error("No text provided for translation.");
  }

  // Split safely under 950 chars per Mayura API request
  const maxChunk = 950;
  const chunks = [];
  if (cleanText.length <= maxChunk) {
    chunks.push(cleanText);
  } else {
    let remaining = cleanText;
    while (remaining.length > maxChunk) {
      let splitAt = remaining.lastIndexOf("\n", maxChunk);
      if (splitAt < 200) splitAt = remaining.lastIndexOf(". ", maxChunk);
      if (splitAt < 200) splitAt = remaining.lastIndexOf(" ", maxChunk);
      if (splitAt < 1) splitAt = maxChunk;
      chunks.push(remaining.slice(0, splitAt).trim());
      remaining = remaining.slice(splitAt).trim();
    }
    if (remaining) chunks.push(remaining);
  }

  const translatedParts = [];
  let detectedSource = null;

  for (const chunk of chunks) {
    const response = await fetch(`${baseUrl}/translate`, {
      method: "POST",
      headers: getSarvamHeaders({
        "Content-Type": "application/json",
      }),
      body: JSON.stringify({
        input: chunk,
        source_language_code: sourceLanguageCode,
        target_language_code: targetLanguageCode,
        model,
        mode,
        enable_preprocessing: true,
        numerals_format: "international",
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new Error(
        `Sarvam Mayura translation failed (${response.status}): ${errorText || response.statusText}`
      );
    }

    const data = await response.json();
    if (!detectedSource && data?.source_language_code) {
      detectedSource = data.source_language_code;
    }
    translatedParts.push(data?.translated_text || chunk);
  }

  return {
    translatedText: translatedParts.join("\n").trim(),
    sourceLanguageCode: detectedSource,
  };
}

/**
 * Runs a single-pass System-1 structured decision request via Sarvam Prism (`sarvam-prism`).
 * Official endpoint: POST /v2/systemone
 * Supports typed questions: `noul` (yes/no probability), `choice`, and `score`.
 * @param {{ state: string | Record<string, unknown>, questions: Record<string, any>, model?: string }} params
 * @returns {Promise<{ answers: Record<string, any>, raw: unknown }>}
 */
export async function decideWithSarvamPrism({
  state,
  questions,
  model = "sarvam-prism",
}) {
  const { baseUrl } = getSarvamConfig();

  const statePayload =
    typeof state === "string" ? state : JSON.stringify(state, null, 2);

  const response = await fetch(`${baseUrl}/v2/systemone`, {
    method: "POST",
    headers: getSarvamHeaders({
      "Content-Type": "application/json",
    }),
    body: JSON.stringify({
      model,
      state: statePayload,
      questions,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(
      `Sarvam Prism decision failed (${response.status}): ${errorText || response.statusText}`
    );
  }

  const data = await response.json();
  return {
    answers: data?.answers || {},
    raw: data,
  };
}

/**
 * Helper to extract a JSON object from an LLM text response that may include markdown fences.
 * @param {string} text
 * @returns {Record<string, any>}
 */
export function extractJsonFromText(text) {
  const cleaned = String(text || "")
    .replace(/```(?:json)?\s*/gi, "")
    .replace(/```/g, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      return JSON.parse(match[0]);
    }
    throw new Error("Could not parse valid JSON from Sarvam response.");
  }
}
