import { z } from "zod";

export const accountSchema = z.object({
  name: z.string().min(1, "Name is required"),
  type: z.enum(["CURRENT", "SAVINGS"]),
  balance: z.string().min(1, "Initial balance is required"),
  isDefault: z.boolean().default(false),
});

export const transactionSchema = z
  .object({
    type: z.enum(["INCOME", "EXPENSE"]),
    amount: z.string().min(1, "Amount is required"),
    description: z.string().optional(),
    date: z.date({ required_error: "Date is required" }),
    accountId: z.string().optional(),
    category: z.string().min(1, "Category is required"),
    isRecurring: z.boolean().default(false),
    recurringInterval: z
      .enum(["DAILY", "WEEKLY", "MONTHLY", "YEARLY"])
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.isRecurring && !data.recurringInterval) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Recurring interval is required for recurring transactions",
        path: ["recurringInterval"],
      });
    }
  });

export const splitModeEnum = z.enum(["EQUAL", "PERCENTAGE", "EXACT_PAISE"]);
export const splitStatusEnum = z.enum(["PENDING", "SETTLED"]);
export const insightScopeEnum = z.enum(["ALL", "PERSONAL", "SPLITS", "LEAKS"]);

export const splitParticipantInputSchema = z.object({
  name: z.string().trim().min(1, "Participant name is required").max(80),
  email: z
    .string()
    .trim()
    .email("Enter a valid email")
    .optional()
    .or(z.literal("")),
  isSelf: z.boolean().default(false),
  percentageBps: z.number().int().min(0).max(10000).nullable().optional(),
  sharePaise: z.number().int().min(0).nullable().optional(),
});

export const sharedExpenseSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(120),
    merchantName: z.string().trim().max(120).optional().nullable(),
    category: z.string().trim().min(1, "Category is required"),
    totalPaise: z
      .number()
      .int("Total must be in integer paise")
      .positive("Total amount must be greater than ₹0"),
    splitMode: splitModeEnum.default("EQUAL"),
    paidByName: z.string().trim().min(1, "Payer name is required").max(80),
    expenseDate: z.coerce.date(),
    transactionId: z.string().uuid().optional().nullable(),
    isSubscription: z.boolean().default(false),
    previousAmountPaise: z.number().int().positive().optional().nullable(),
    renewalDate: z.coerce.date().optional().nullable(),
    notes: z.string().trim().max(300).optional().nullable(),
    participants: z
      .array(splitParticipantInputSchema)
      .min(2, "Add at least 2 participants to split a bill")
      .max(20, "Maximum 20 participants per bill"),
  })
  .superRefine((data, ctx) => {
    const names = data.participants.map((p) => p.name.trim().toLowerCase());
    if (new Set(names).size !== names.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Participant names must be unique",
        path: ["participants"],
      });
    }

    if (data.splitMode === "PERCENTAGE") {
      const bpsTotal = data.participants.reduce(
        (sum, p) => sum + (Number.isInteger(p.percentageBps) ? p.percentageBps : 0),
        0
      );
      if (bpsTotal !== 10000) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Percentages must sum to 100.00% (currently ${(bpsTotal / 100).toFixed(2)}%)`,
          path: ["participants"],
        });
      }
    }

    if (data.splitMode === "EXACT_PAISE") {
      const paiseTotal = data.participants.reduce(
        (sum, p) => sum + (Number.isInteger(p.sharePaise) ? p.sharePaise : 0),
        0
      );
      if (paiseTotal !== data.totalPaise) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Exact paise shares must sum to ${data.totalPaise} paise (currently ${paiseTotal} paise)`,
          path: ["participants"],
        });
      }
    }
  });

export const markSettlementPaidSchema = z.object({
  settlementId: z.string().uuid("Invalid settlement ID"),
  note: z.string().trim().max(200).optional(),
});

export const deleteSharedExpenseSchema = z.object({
  sharedExpenseId: z.string().uuid("Invalid shared expense ID"),
});