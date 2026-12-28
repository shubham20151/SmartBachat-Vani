import { PrismaClient } from "../lib/generated/prisma/index.js";
import {
  buildSettlementObligations,
  computeSplitShares,
  rupeesToPaise,
} from "../lib/split-math.js";

const db = new PrismaClient();
const TARGET_EMAIL = "shubhamsalgare78@gmail.com";

function daysFromNow(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d;
}

async function main() {
  const user = await db.user.findUnique({
    where: { email: TARGET_EMAIL },
    include: { accounts: true },
  });

  if (!user) {
    throw new Error(`User ${TARGET_EMAIL} not found in database.`);
  }

  let account =
    user.accounts.find((a) => a.isDefault) || user.accounts[0] || null;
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

  // Realistic monthly budget so budget progress bar & Sarvam insights look clear
  await db.budget.upsert({
    where: { userId: user.id },
    update: { amount: 35000 },
    create: { userId: user.id, amount: 35000 },
  });

  const now = new Date();
  const thisMonthDate = (day) => {
    const maxDay = Math.min(day, now.getDate());
    return new Date(now.getFullYear(), now.getMonth(), Math.max(1, maxDay), 12, 0, 0);
  };
  const lastMonthDate = (day) =>
    new Date(now.getFullYear(), now.getMonth() - 1, Math.min(day, 28), 12, 0, 0);

  // Clean up any previous demo seed from this script to keep it idempotent
  await db.sharedExpense.deleteMany({
    where: { userId: user.id, notes: "[DEMO_SEED]" },
  });
  await db.transaction.deleteMany({
    where: { userId: user.id, description: { contains: "(Demo)" } },
  });

  const txSeeds = [
    // Income
    {
      type: "INCOME",
      amount: 65000,
      description: "Monthly Salary (Demo)",
      category: "salary",
      date: thisMonthDate(1),
      isRecurring: true,
      recurringInterval: "MONTHLY",
      nextRecurringDate: daysFromNow(30),
    },
    {
      type: "INCOME",
      amount: 18000,
      description: "Freelance UI Project (Demo)",
      category: "freelance",
      date: thisMonthDate(6),
      isRecurring: false,
    },
    // Essential Expenses
    {
      type: "EXPENSE",
      amount: 14000,
      description: "Apartment Rent (Demo)",
      category: "housing",
      date: thisMonthDate(2),
      isRecurring: true,
      recurringInterval: "MONTHLY",
      nextRecurringDate: daysFromNow(28),
    },
    {
      type: "EXPENSE",
      amount: 3840,
      description: "DMart Monthly Groceries (Demo)",
      category: "groceries",
      date: thisMonthDate(4),
      isRecurring: false,
    },
    {
      type: "EXPENSE",
      amount: 1620,
      description: "MSEDCL Electricity Bill (Demo)",
      category: "utilities",
      date: thisMonthDate(8),
      isRecurring: true,
      recurringInterval: "MONTHLY",
      nextRecurringDate: daysFromNow(22),
    },
    {
      type: "EXPENSE",
      amount: 2100,
      description: "Petrol & Metro Pass (Demo)",
      category: "transportation",
      date: thisMonthDate(9),
      isRecurring: false,
    },
    {
      type: "EXPENSE",
      amount: 780,
      description: "Apollo Pharmacy Medicines (Demo)",
      category: "healthcare",
      date: thisMonthDate(11),
      isRecurring: false,
    },
    // Non-Essential Expenses (Leaks)
    {
      type: "EXPENSE",
      amount: 685,
      description: "Swiggy Dinner Order (Demo)",
      category: "food",
      date: thisMonthDate(12),
      isRecurring: false,
    },
    {
      type: "EXPENSE",
      amount: 940,
      description: "Zomato Weekend Party (Demo)",
      category: "food",
      date: thisMonthDate(14),
      isRecurring: false,
    },
    {
      type: "EXPENSE",
      amount: 2499,
      description: "Myntra Sneakers & Hoodie (Demo)",
      category: "shopping",
      date: thisMonthDate(15),
      isRecurring: false,
    },
    {
      type: "EXPENSE",
      amount: 860,
      description: "PVR Movie Tickets (Demo)",
      category: "entertainment",
      date: thisMonthDate(17),
      isRecurring: false,
    },
    // Duplicate charge pair (same description & exact amount within 1 day)
    {
      type: "EXPENSE",
      amount: 240,
      description: "Chai Point Coffee (Demo)",
      category: "food",
      date: daysFromNow(-2),
      isRecurring: false,
    },
    {
      type: "EXPENSE",
      amount: 240,
      description: "Chai Point Coffee (Demo)",
      category: "food",
      date: daysFromNow(-1),
      isRecurring: false,
    },
    // Recurring subscriptions with Price Hikes + Upcoming Renewals (<= 7 days)
    {
      type: "EXPENSE",
      amount: 499,
      description: "Netflix Family Plan (Demo)",
      category: "entertainment",
      date: lastMonthDate(10),
      isRecurring: true,
      recurringInterval: "MONTHLY",
    },
    {
      type: "EXPENSE",
      amount: 649,
      description: "Netflix Family Plan (Demo)",
      category: "entertainment",
      date: thisMonthDate(10),
      isRecurring: true,
      recurringInterval: "MONTHLY",
      nextRecurringDate: daysFromNow(3),
    },
    {
      type: "EXPENSE",
      amount: 149,
      description: "Spotify Duo (Demo)",
      category: "entertainment",
      date: lastMonthDate(12),
      isRecurring: true,
      recurringInterval: "MONTHLY",
    },
    {
      type: "EXPENSE",
      amount: 179,
      description: "Spotify Duo (Demo)",
      category: "entertainment",
      date: thisMonthDate(12),
      isRecurring: true,
      recurringInterval: "MONTHLY",
      nextRecurringDate: daysFromNow(5),
    },
    {
      type: "EXPENSE",
      amount: 999,
      description: "JioFiber Broadband (Demo)",
      category: "utilities",
      date: thisMonthDate(5),
      isRecurring: true,
      recurringInterval: "MONTHLY",
      nextRecurringDate: daysFromNow(2),
    },
  ];

  // Transactions that will be linked to SharedExpenses
  const linkedDinnerTx = await db.transaction.create({
    data: {
      userId: user.id,
      accountId: account.id,
      type: "EXPENSE",
      amount: 2401,
      description: "Goa Weekend Dinner (Demo)",
      category: "food",
      date: thisMonthDate(18),
      isRecurring: false,
      status: "COMPLETED",
    },
  });

  const linkedFlatTx = await db.transaction.create({
    data: {
      userId: user.id,
      accountId: account.id,
      type: "EXPENSE",
      amount: 3200,
      description: "Flat Electricity & Wi-Fi (Demo)",
      category: "utilities",
      date: thisMonthDate(16),
      isRecurring: false,
      status: "COMPLETED",
    },
  });

  await db.transaction.createMany({
    data: txSeeds.map((tx) => ({
      ...tx,
      userId: user.id,
      accountId: account.id,
      status: "COMPLETED",
    })),
  });

  // Helper to insert a SharedExpense + participants + settlements deterministically
  async function createSeededSplit({
    title,
    merchantName,
    category,
    totalPaise,
    splitMode,
    paidByName,
    expenseDate,
    transactionId = null,
    isSubscription = false,
    previousAmountPaise = null,
    renewalDate = null,
    participants,
    settledParticipantNames = [],
  }) {
    const computedShares = computeSplitShares({
      totalPaise,
      mode: splitMode,
      participants,
    });
    const payerLower = paidByName.trim().toLowerCase();
    const settledSet = new Set(
      settledParticipantNames.map((n) => n.trim().toLowerCase())
    );

    const sharedExpense = await db.sharedExpense.create({
      data: {
        userId: user.id,
        transactionId,
        title,
        merchantName,
        category,
        totalPaise,
        splitMode,
        paidByName,
        expenseDate,
        isSubscription,
        previousAmountPaise,
        renewalDate,
        notes: "[DEMO_SEED]",
      },
    });

    const createdParticipants = [];
    for (const share of computedShares) {
      const nameLower = share.name.trim().toLowerCase();
      const isSettled = nameLower === payerLower || settledSet.has(nameLower);
      const p = await db.splitParticipant.create({
        data: {
          sharedExpenseId: sharedExpense.id,
          name: share.name,
          email: share.email,
          isSelf: share.isSelf,
          sharePaise: share.sharePaise,
          percentageBps: share.percentageBps,
          status: isSettled ? "SETTLED" : "PENDING",
          settledAt: isSettled ? new Date() : null,
        },
      });
      createdParticipants.push(p);
    }

    const obligations = buildSettlementObligations({
      paidByName,
      participants: createdParticipants,
    });

    for (const ob of obligations) {
      const isSettled = settledSet.has(ob.fromName.trim().toLowerCase());
      await db.settlement.create({
        data: {
          userId: user.id,
          sharedExpenseId: sharedExpense.id,
          participantId: ob.participantId,
          fromName: ob.fromName,
          toName: ob.toName,
          amountPaise: ob.amountPaise,
          status: isSettled ? "SETTLED" : "PENDING",
          settledAt: isSettled ? new Date() : null,
        },
      });
    }
  }

  // 1. EQUAL split with remainder paise (240100 / 3 = 80034 + 80033 + 80033)
  await createSeededSplit({
    title: "Goa Weekend Dinner",
    merchantName: "Britto's Restaurant",
    category: "food",
    totalPaise: rupeesToPaise(2401),
    splitMode: "EQUAL",
    paidByName: "You",
    expenseDate: thisMonthDate(18),
    transactionId: linkedDinnerTx.id,
    participants: [
      { name: "You", email: TARGET_EMAIL, isSelf: true },
      { name: "Rohan", email: "rohan@example.com", isSelf: false },
      { name: "Priya", email: "priya@example.com", isSelf: false },
    ],
    settledParticipantNames: ["Priya"],
  });

  // 2. PERCENTAGE split (50% / 30% / 20%)
  await createSeededSplit({
    title: "Flat Electricity & Wi-Fi",
    merchantName: "MSEDCL + JioFiber",
    category: "utilities",
    totalPaise: rupeesToPaise(3200),
    splitMode: "PERCENTAGE",
    paidByName: "You",
    expenseDate: thisMonthDate(16),
    transactionId: linkedFlatTx.id,
    participants: [
      { name: "You", email: TARGET_EMAIL, isSelf: true, percentageBps: 5000 },
      { name: "Amit", email: "amit@example.com", isSelf: false, percentageBps: 3000 },
      { name: "Sneha", email: "sneha@example.com", isSelf: false, percentageBps: 2000 },
    ],
  });

  // 3. EXACT_PAISE shared subscription with price-hike & upcoming renewal flag
  await createSeededSplit({
    title: "Netflix Family Plan",
    merchantName: "Netflix India",
    category: "entertainment",
    totalPaise: 64900,
    splitMode: "EXACT_PAISE",
    paidByName: "Rohan",
    expenseDate: thisMonthDate(10),
    isSubscription: true,
    previousAmountPaise: 49900,
    renewalDate: daysFromNow(3),
    participants: [
      { name: "You", email: TARGET_EMAIL, isSelf: true, sharePaise: 21700 },
      { name: "Rohan", email: "rohan@example.com", isSelf: false, sharePaise: 21600 },
      { name: "Karan", email: "karan@example.com", isSelf: false, sharePaise: 21600 },
    ],
  });

  // Recalculate account balance deterministically in paise
  const allUserTx = await db.transaction.findMany({
    where: { accountId: account.id },
  });
  let balancePaise = 0;
  for (const tx of allUserTx) {
    const p = rupeesToPaise(tx.amount.toNumber());
    balancePaise += tx.type === "INCOME" ? p : -p;
  }
  await db.account.update({
    where: { id: account.id },
    data: { balance: balancePaise / 100 },
  });

  const [txCount, seCount, settlementCount] = await Promise.all([
    db.transaction.count({ where: { userId: user.id } }),
    db.sharedExpense.count({ where: { userId: user.id } }),
    db.settlement.count({ where: { userId: user.id } }),
  ]);

  console.log("SEED_COMPLETE:", {
    email: user.email,
    budget: 35000,
    accountBalance: balancePaise / 100,
    transactions: txCount,
    sharedExpenses: seCount,
    settlements: settlementCount,
  });
}

main()
  .catch((e) => {
    console.error("SEED_ERROR:", e);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
