"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { request } from "@arcjet/next";
import aj from "@/lib/arcjet";
import { checkUser } from "@/lib/checkUser";
import { db } from "@/lib/prisma";
import {
  deleteSharedExpenseSchema,
  markSettlementPaidSchema,
  sharedExpenseSchema,
} from "@/app/lib/schema";
import {
  buildSettlementObligations,
  computeSplitShares,
  detectSubscriptionLeaks,
  summarizeSettlements,
} from "@/lib/split-math";

async function enforceAuthAndArcjet() {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }

  const req = await request();
  const decision = await aj.protect(req, {
    userId,
    requested: 1,
  });

  if (decision.isDenied()) {
    if (decision.reason.isRateLimit()) {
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

  return user;
}

/**
 * Serializes a SharedExpense record safely for Client Components.
 */
function serializeSharedExpense(exp) {
  return {
    id: exp.id,
    title: exp.title,
    merchantName: exp.merchantName,
    category: exp.category,
    totalPaise: exp.totalPaise,
    splitMode: exp.splitMode,
    paidByName: exp.paidByName,
    expenseDate: exp.expenseDate.toISOString(),
    isSubscription: exp.isSubscription,
    previousAmountPaise: exp.previousAmountPaise,
    renewalDate: exp.renewalDate ? exp.renewalDate.toISOString() : null,
    notes: exp.notes,
    transactionId: exp.transactionId,
    createdAt: exp.createdAt.toISOString(),
    participants: (exp.participants || []).map((p) => ({
      id: p.id,
      name: p.name,
      email: p.email,
      isSelf: p.isSelf,
      sharePaise: p.sharePaise,
      percentageBps: p.percentageBps,
      status: p.status,
      settledAt: p.settledAt ? p.settledAt.toISOString() : null,
    })),
    settlements: (exp.settlements || []).map((s) => ({
      id: s.id,
      participantId: s.participantId,
      fromName: s.fromName,
      toName: s.toName,
      amountPaise: s.amountPaise,
      status: s.status,
      settledAt: s.settledAt ? s.settledAt.toISOString() : null,
      note: s.note,
      sharedExpenseId: s.sharedExpenseId,
    })),
  };
}

/**
 * Creates a SharedExpense with SplitParticipant and Settlement rows atomically.
 * All shares and obligations are deterministically recomputed in integer paise.
 */
export async function createSharedExpense(rawInput) {
  try {
    const user = await enforceAuthAndArcjet();

    const parsed = sharedExpenseSchema.safeParse(rawInput);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues?.[0]?.message || "Invalid split data";
      return { success: false, error: firstIssue };
    }

    const input = parsed.data;

    // Verify optional linked transaction belongs to the signed-in user
    if (input.transactionId) {
      const ownedTx = await db.transaction.findFirst({
        where: { id: input.transactionId, userId: user.id },
        select: { id: true },
      });
      if (!ownedTx) {
        return { success: false, error: "Linked transaction not found." };
      }
    }

    // Recompute shares deterministically in integer paise (never trust client sums)
    const computedShares = computeSplitShares({
      totalPaise: input.totalPaise,
      mode: input.splitMode,
      participants: input.participants,
    });

    const payerLower = input.paidByName.trim().toLowerCase();

    const created = await db.$transaction(async (tx) => {
      const sharedExpense = await tx.sharedExpense.create({
        data: {
          userId: user.id,
          transactionId: input.transactionId || null,
          title: input.title,
          merchantName: input.merchantName || null,
          category: input.category,
          totalPaise: input.totalPaise,
          splitMode: input.splitMode,
          paidByName: input.paidByName,
          expenseDate: input.expenseDate,
          isSubscription: input.isSubscription,
          previousAmountPaise: input.previousAmountPaise || null,
          renewalDate: input.renewalDate || null,
          notes: input.notes || null,
        },
      });

      const createdParticipants = [];
      for (const share of computedShares) {
        const isPayer = share.name.trim().toLowerCase() === payerLower;
        const participant = await tx.splitParticipant.create({
          data: {
            sharedExpenseId: sharedExpense.id,
            name: share.name,
            email: share.email,
            isSelf: share.isSelf,
            sharePaise: share.sharePaise,
            percentageBps: share.percentageBps,
            status: isPayer ? "SETTLED" : "PENDING",
            settledAt: isPayer ? new Date() : null,
          },
        });
        createdParticipants.push(participant);
      }

      const obligations = buildSettlementObligations({
        paidByName: input.paidByName,
        participants: createdParticipants,
      });

      const createdSettlements = [];
      for (const ob of obligations) {
        const settlement = await tx.settlement.create({
          data: {
            userId: user.id,
            sharedExpenseId: sharedExpense.id,
            participantId: ob.participantId,
            fromName: ob.fromName,
            toName: ob.toName,
            amountPaise: ob.amountPaise,
            status: "PENDING",
          },
        });
        createdSettlements.push(settlement);
      }

      return {
        ...sharedExpense,
        participants: createdParticipants,
        settlements: createdSettlements,
      };
    });

    revalidatePath("/dashboard");
    return { success: true, data: serializeSharedExpense(created) };
  } catch (error) {
    console.error("Create shared expense error:", error);
    return {
      success: false,
      error: error.message || "Failed to save shared expense.",
    };
  }
}

/**
 * Fetches all shared expenses, deterministic settlement totals, and
 * subscription renewal/price-hike/duplicate leak flags for the signed-in user.
 * Accepts optional preloaded serialized transactions to avoid a duplicate DB query.
 */
export async function getSplitsAndLeaksData(preloadedTransactions = null) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  const user = await checkUser();
  if (!user) throw new Error("User not found");

  const [sharedExpenses, rawTransactions] = await Promise.all([
    db.sharedExpense.findMany({
      where: { userId: user.id },
      include: {
        participants: { orderBy: { createdAt: "asc" } },
        settlements: { orderBy: { createdAt: "asc" } },
      },
      orderBy: { expenseDate: "desc" },
    }),
    preloadedTransactions
      ? Promise.resolve(null)
      : db.transaction.findMany({
          where: { userId: user.id },
          orderBy: { date: "desc" },
          take: 250,
        }),
  ]);

  const serializedExpenses = sharedExpenses.map(serializeSharedExpense);
  const allSettlements = serializedExpenses.flatMap((exp) =>
    exp.settlements.map((s) => ({
      ...s,
      expenseTitle: exp.title,
      expenseDate: exp.expenseDate,
      category: exp.category,
    }))
  );

  const serializedTransactions = preloadedTransactions
    ? preloadedTransactions.map((tx) => ({
        ...tx,
        amount: Number(tx.amount),
        date: tx.date instanceof Date ? tx.date.toISOString() : tx.date,
        nextRecurringDate:
          tx.nextRecurringDate instanceof Date
            ? tx.nextRecurringDate.toISOString()
            : tx.nextRecurringDate || null,
      }))
    : rawTransactions.map((tx) => ({
        ...tx,
        amount: tx.amount.toNumber(),
        date: tx.date.toISOString(),
        nextRecurringDate: tx.nextRecurringDate
          ? tx.nextRecurringDate.toISOString()
          : null,
      }));

  const settlementSummary = summarizeSettlements(allSettlements, "You");
  const leakReport = detectSubscriptionLeaks(
    serializedTransactions,
    serializedExpenses
  );

  return {
    sharedExpenses: serializedExpenses,
    settlements: allSettlements,
    settlementSummary,
    leakReport,
  };
}

/**
 * One-click mark-as-paid action for a pending settlement.
 * Atomically marks both the Settlement and its linked SplitParticipant as SETTLED.
 */
export async function markSettlementPaid(rawInput) {
  try {
    const user = await enforceAuthAndArcjet();

    const parsed = markSettlementPaidSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues?.[0]?.message || "Invalid settlement ID.",
      };
    }

    const { settlementId, note } = parsed.data;

    const existing = await db.settlement.findFirst({
      where: { id: settlementId, userId: user.id },
    });
    if (!existing) {
      return { success: false, error: "Settlement not found." };
    }
    if (existing.status === "SETTLED") {
      return { success: true, alreadySettled: true };
    }

    const settledAt = new Date();
    const updated = await db.$transaction(async (tx) => {
      const s = await tx.settlement.update({
        where: { id: existing.id },
        data: {
          status: "SETTLED",
          settledAt,
          ...(note ? { note } : {}),
        },
      });

      if (existing.participantId) {
        await tx.splitParticipant.update({
          where: { id: existing.participantId },
          data: {
            status: "SETTLED",
            settledAt,
          },
        });
      }

      return s;
    });

    revalidatePath("/dashboard");
    return {
      success: true,
      data: {
        id: updated.id,
        status: updated.status,
        settledAt: updated.settledAt.toISOString(),
      },
    };
  } catch (error) {
    console.error("Mark settlement paid error:", error);
    return {
      success: false,
      error: error.message || "Failed to mark settlement as paid.",
    };
  }
}

/**
 * Deletes a shared expense owned by the signed-in user (cascades participants & settlements).
 */
export async function deleteSharedExpense(rawInput) {
  try {
    const user = await enforceAuthAndArcjet();

    const parsed = deleteSharedExpenseSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.issues?.[0]?.message || "Invalid shared expense ID.",
      };
    }

    const deleted = await db.sharedExpense.deleteMany({
      where: { id: parsed.data.sharedExpenseId, userId: user.id },
    });

    if (deleted.count === 0) {
      return { success: false, error: "Shared expense not found." };
    }

    revalidatePath("/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Delete shared expense error:", error);
    return {
      success: false,
      error: error.message || "Failed to delete shared expense.",
    };
  }
}
