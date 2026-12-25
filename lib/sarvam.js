/**
 * @file Minimal Sarvam AI starter configuration and Document AI client skeleton.
 * Day 1 starter only — not yet wired into UI or Server Actions.
 */

const DEFAULT_SARVAM_BASE_URL = "https://api.sarvam.ai";

/**
 * @typedef {Object} SarvamConfig
 * @property {string} apiKey - Sarvam API subscription key from `SARVAM_API_KEY`.
 * @property {string} baseUrl - Base URL for Sarvam REST API requests.
 */

/**
 * @typedef {Object} DocumentJobOptions
 * @property {string} [language="hi-IN"] - Primary BCP-47 language code for the document.
 * @property {"html" | "md" | "json"} [outputFormat="md"] - Requested extraction output format.
 */

/**
 * @typedef {Object} DocumentJobSkeletonResponse
 * @property {string} jobId - Identifier returned by the Document AI job creation endpoint.
 * @property {string} status - Initial job status reported by the API.
 * @property {unknown} [raw] - Raw parsed response payload.
 */

/**
 * Returns whether `SARVAM_API_KEY` is present in the server environment.
 * @returns {boolean}
 */
export function isSarvamConfigured() {
  return Boolean(process.env.SARVAM_API_KEY?.trim());
}

/**
 * Reads and validates the Sarvam API configuration from environment variables.
 * Throws a clear error if `SARVAM_API_KEY` is missing.
 *
 * @returns {SarvamConfig}
 */
export function getSarvamConfig() {
  const apiKey = process.env.SARVAM_API_KEY?.trim();

  if (!apiKey) {
    throw new Error(
      "Missing SARVAM_API_KEY environment variable. Add it to your .env file before calling Sarvam APIs."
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
 *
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
 * Minimal Document AI job creation skeleton.
 * Sends a single request without polling loops or file upload orchestration.
 * Wire full upload/status handling in Day 2+.
 *
 * @param {DocumentJobOptions} [options]
 * @returns {Promise<DocumentJobSkeletonResponse>}
 */
export async function createSarvamDocumentJob(options = {}) {
  const { baseUrl } = getSarvamConfig();
  const { language = "hi-IN", outputFormat = "md" } = options;

  const response = await fetch(`${baseUrl}/doc-digitization/job/v1`, {
    method: "POST",
    headers: getSarvamHeaders({
      "Content-Type": "application/json",
    }),
    body: JSON.stringify({
      job_parameters: {
        language,
        output_format: outputFormat,
      },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(
      `Sarvam Document AI job creation failed (${response.status}): ${errorText || response.statusText}`
    );
  }

  const data = await response.json();

  return {
    jobId: data.job_id ?? "",
    status: data.job_state ?? "pending",
    raw: data,
  };
}
