"use server";

import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import {
  chatWithSarvam,
  extractDocumentWithSarvam,
  extractJsonFromText,
  parseDocumentWithSarvam,
} from "@/lib/sarvam";
import aj from "@/lib/arcjet";
import { request } from "@arcjet/next";

const serializeAmount = (obj) => ({
  ...obj,
  amount: obj.amount.toNumber(),
});

// Create Transaction
export async function createTransaction(data) {
  try {
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    // Get request data for ArcJet
    const req = await request();

    // Check rate limit
    const decision = await aj.protect(req, {
      userId,
      requested: 1, // Specify how many tokens to consume
    });

    if (decision.isDenied()) {
      if (decision.reason.isRateLimit()) {
        const { remaining, reset } = decision.reason;
        console.error({
          code: "RATE_LIMIT_EXCEEDED",
          details: {
            remaining,
            resetInSeconds: reset,
          },
        });

        throw new Error("Too many requests. Please try again later.");
      }

      throw new Error("Request blocked");
    }

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    if (!user) {
      throw new Error("User not found");
    }

    // Auto-resolve a hidden default wallet so users never have to manage accounts
    let account = null;
    if (data.accountId) {
      account = await db.account.findUnique({
        where: {
          id: data.accountId,
          userId: user.id,
        },
      });
    }
    if (!account) {
      account =
        (await db.account.findFirst({
          where: { userId: user.id, isDefault: true },
        })) ||
        (await db.account.findFirst({
          where: { userId: user.id },
        }));
    }
    if (!account) {
      account = await db.account.create({
        data: {
          name: "Main Wallet",
          type: "CURRENT",
          balance: 0,
          isDefault: true,
          userId: user.id,
        },
      });
    }

    // Calculate new balance
    const balanceChange = data.type === "EXPENSE" ? -data.amount : data.amount;
    const newBalance = account.balance.toNumber() + balanceChange;

    // Create transaction and update wallet balance
    const transaction = await db.$transaction(async (tx) => {
      const newTransaction = await tx.transaction.create({
        data: {
          ...data,
          accountId: account.id,
          userId: user.id,
          nextRecurringDate:
            data.isRecurring && data.recurringInterval
              ? calculateNextRecurringDate(data.date, data.recurringInterval)
              : null,
        },
      });

      await tx.account.update({
        where: { id: account.id },
        data: { balance: newBalance },
      });

      return newTransaction;
    });

    revalidatePath("/dashboard");
    revalidatePath(`/account/${transaction.accountId}`);

    return { success: true, data: serializeAmount(transaction) };
  } catch (error) {
    throw new Error(error.message);
  }
}

export async function getTransaction(id) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  const user = await db.user.findUnique({
    where: { clerkUserId: userId },
  });

  if (!user) throw new Error("User not found");

  const transaction = await db.transaction.findUnique({
    where: {
      id,
      userId: user.id,
    },
  });

  if (!transaction) throw new Error("Transaction not found");

  return serializeAmount(transaction);
}

export async function updateTransaction(id, data) {
  try {
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    if (!user) throw new Error("User not found");

    // Get original transaction to calculate balance change
    const originalTransaction = await db.transaction.findUnique({
      where: {
        id,
        userId: user.id,
      },
      include: {
        account: true,
      },
    });

    if (!originalTransaction) throw new Error("Transaction not found");

    // Calculate balance changes
    const oldBalanceChange =
      originalTransaction.type === "EXPENSE"
        ? -originalTransaction.amount.toNumber()
        : originalTransaction.amount.toNumber();

    const newBalanceChange =
      data.type === "EXPENSE" ? -data.amount : data.amount;

    const netBalanceChange = newBalanceChange - oldBalanceChange;

    const targetAccountId = data.accountId || originalTransaction.accountId;

    // Update transaction and wallet balance in a transaction
    const transaction = await db.$transaction(async (tx) => {
      const updated = await tx.transaction.update({
        where: {
          id,
          userId: user.id,
        },
        data: {
          ...data,
          accountId: targetAccountId,
          nextRecurringDate:
            data.isRecurring && data.recurringInterval
              ? calculateNextRecurringDate(data.date, data.recurringInterval)
              : null,
        },
      });

      // Update account balance
      await tx.account.update({
        where: { id: targetAccountId },
        data: {
          balance: {
            increment: netBalanceChange,
          },
        },
      });

      return updated;
    });

    revalidatePath("/dashboard");
    revalidatePath(`/account/${targetAccountId}`);

    return { success: true, data: serializeAmount(transaction) };
  } catch (error) {
    throw new Error(error.message);
  }
}

// Get User Transactions
export async function getUserTransactions(query = {}) {
  try {
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    if (!user) {
      throw new Error("User not found");
    }

    const transactions = await db.transaction.findMany({
      where: {
        userId: user.id,
        ...query,
      },
      include: {
        account: true,
      },
      orderBy: {
        date: "desc",
      },
    });

    return { success: true, data: transactions };
  } catch (error) {
    throw new Error(error.message);
  }
}

// Helper to safely parse amounts like "₹1,245.50", "Rs. 500", or 1245.5
function parseReceiptAmount(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : NaN;
  }
  if (value === null || value === undefined) return NaN;
  const cleaned = String(value)
    .replace(/[₹,\s]/g, "")
    .replace(/^(rs\.?|inr)/i, "")
    .trim();
  const match = cleaned.match(/-?\d+(?:\.\d+)?/);
  return match ? parseFloat(match[0]) : NaN;
}

// Helper to recursively collect readable text from Sarvam Document AI parse results
function extractTextFromParsedDoc(node) {
  if (!node) return "";
  if (typeof node === "string") return node;
  if (Array.isArray(node)) {
    return node.map(extractTextFromParsedDoc).filter(Boolean).join("\n");
  }
  if (typeof node === "object") {
    if (typeof node.markdown === "string" && node.markdown.trim()) return node.markdown;
    if (typeof node.text === "string" && node.text.trim()) return node.text;
    if (typeof node.content === "string" && node.content.trim()) return node.content;
    if (Array.isArray(node.blocks)) return extractTextFromParsedDoc(node.blocks);
    if (Array.isArray(node.pages)) return extractTextFromParsedDoc(node.pages);
    if (node.result) return extractTextFromParsedDoc(node.result);
    if (node.data) return extractTextFromParsedDoc(node.data);
  }
  return "";
}

// Scan Receipt using Sarvam Document AI (+ Sarvam-105B fallback normalization)
export async function scanReceipt(input) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return { success: false, error: "Unauthorized. Please sign in again." };
    }

    const file = input instanceof FormData ? input.get("file") : input;
    if (!file || typeof file.arrayBuffer !== "function") {
      return { success: false, error: "No valid bill file received." };
    }

    const receiptSchema = {
      type: "object",
      properties: {
        amount: { type: "number" },
        date: { type: "string" },
        description: { type: "string" },
        merchantName: { type: "string" },
        category: { type: "string" },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              price: { type: "number" },
            },
          },
        },
      },
    };

    let extracted = null;
    let extractErrorMessage = null;

    // 1. Try Sarvam Document AI structured extract first (with async job polling)
    try {
      const extractResult = await extractDocumentWithSarvam(file, receiptSchema, {
        fileName: file.name || "receipt.jpg",
      });
      const candidate =
        extractResult?.result || extractResult?.data || extractResult;

      if (candidate && typeof candidate === "object") {
        const rawAmt =
          candidate.amount ??
          candidate.total ??
          candidate.total_amount ??
          candidate.grand_total ??
          candidate.totalAmount ??
          candidate.bill_amount;
        if (Number.isFinite(parseReceiptAmount(rawAmt))) {
          extracted = {
            ...candidate,
            amount: rawAmt,
            merchantName:
              candidate.merchantName ||
              candidate.merchant_name ||
              candidate.merchant ||
              candidate.vendor ||
              candidate.store_name ||
              "",
            date: candidate.date || candidate.bill_date || candidate.invoice_date,
          };
        }
      }
    } catch (extractError) {
      extractErrorMessage = extractError.message;
      console.warn(
        "Sarvam Document AI extract unavailable, falling back to parse + chat:",
        extractError.message
      );
    }

    // 2. Fallback: parse raw bill text with Sarvam Document AI (with async job polling), then normalize with Sarvam-105B
    if (!extracted) {
      const parsedDoc = await parseDocumentWithSarvam(file, {
        language: "en-IN",
        outputFormat: "md",
        fileName: file.name || "receipt.jpg",
      });

      const docText = extractTextFromParsedDoc(parsedDoc).trim();

      if (!docText) {
        return {
          success: false,
          error:
            extractErrorMessage ||
            "Sarvam Document AI could not read text from this image. Try a clearer photo.",
        };
      }

      const llmReply = await chatWithSarvam(
        [
          {
            role: "system",
            content:
              "Extract receipt details into strict JSON only with no markdown fences or extra text.",
          },
          {
            role: "user",
            content: `Analyze this bill/receipt text and return JSON in this exact format:
{
  "amount": number,
  "date": "YYYY-MM-DD",
  "description": "brief summary of items purchased",
  "merchantName": "store or vendor name",
  "category": "one of: housing,transportation,groceries,utilities,entertainment,food,shopping,healthcare,education,personal,travel,insurance,gifts,bills,other-expense",
  "items": [{ "name": "item name", "price": number }]
}

Receipt text:
${docText.slice(0, 6000)}`,
          },
        ],
        { temperature: 0.1, maxTokens: 1024 }
      );

      extracted = extractJsonFromText(llmReply);
    }

    const amount = parseReceiptAmount(
      extracted.amount ??
        extracted.total ??
        extracted.total_amount ??
        extracted.grand_total
    );
    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        success: false,
        error: "Could not detect total amount on this receipt.",
      };
    }

    const VALID_EXPENSE_CATEGORIES = [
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
    const rawCat = String(extracted.category || "").trim().toLowerCase();
    const matchedCategory =
      VALID_EXPENSE_CATEGORIES.find((id) => id === rawCat) ||
      VALID_EXPENSE_CATEGORIES.find((id) => rawCat.includes(id)) ||
      "other-expense";

    const parsedDate = extracted.date ? new Date(extracted.date) : new Date();
    const safeDate = Number.isNaN(parsedDate.getTime())
      ? new Date()
      : parsedDate;

    const parsedItems = Array.isArray(extracted.items)
      ? extracted.items
          .map((item) => {
            const name = String(item?.name || "").trim();
            const price = parseReceiptAmount(item?.price);
            if (!name || !Number.isFinite(price) || price < 0) return null;
            return { name: name.slice(0, 80), pricePaise: Math.round(price * 100) };
          })
          .filter(Boolean)
          .slice(0, 25)
      : [];

    return {
      success: true,
      data: {
        type: "EXPENSE",
        amount,
        date: safeDate.toISOString(),
        description:
          extracted.description || extracted.merchantName || "Receipt expense",
        category: matchedCategory,
        merchantName: extracted.merchantName || "",
        items: parsedItems,
      },
    };
  } catch (error) {
    console.error("Error scanning receipt with Sarvam:", error);
    return {
      success: false,
      error: error.message || "Failed to scan receipt with Sarvam AI.",
    };
  }
}

// Helper function to calculate next recurring date
function calculateNextRecurringDate(startDate, interval) {
  const date = new Date(startDate);

  switch (interval) {
    case "DAILY":
      date.setDate(date.getDate() + 1);
      break;
    case "WEEKLY":
      date.setDate(date.getDate() + 7);
      break;
    case "MONTHLY":
      date.setMonth(date.getMonth() + 1);
      break;
    case "YEARLY":
      date.setFullYear(date.getFullYear() + 1);
      break;
  }

  return date;
}