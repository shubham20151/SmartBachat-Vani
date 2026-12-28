/**
 * @file Deterministic integer-paise financial math utilities for
 * Subscription Tracking & Bill Splitting.
 *
 * INVARIANT: All rupee amounts are converted to exact integer paise (₹1 = 100 paise)
 * before computing shares, balances, totals, or price-hike deltas.
 * LLMs must NEVER compute these numbers.
 */

/**
 * Converts a rupee amount (number or string) to exact integer paise.
 * @param {number | string} rupees
 * @returns {number}
 */
export function rupeesToPaise(rupees) {
  const num = Number(rupees);
  if (!Number.isFinite(num)) {
    throw new Error("Invalid rupee amount.");
  }
  return Math.round(num * 100);
}

/**
 * Converts integer paise to a rupee number with 2 decimal precision.
 * @param {number} paise
 * @returns {number}
 */
export function paiseToRupees(paise) {
  if (!Number.isInteger(paise)) {
    return Math.round(Number(paise) || 0) / 100;
  }
  return paise / 100;
}

/**
 * Formats integer paise as an Indian Rupee string (e.g., ₹1,250 or ₹1,250.50).
 * @param {number} paise
 * @returns {string}
 */
export function formatPaiseINR(paise) {
  const safe = Math.round(Number(paise) || 0);
  const abs = Math.abs(safe);
  const rupees = Math.floor(abs / 100);
  const remPaise = abs % 100;
  const formattedRupees = rupees.toLocaleString("en-IN");
  const sign = safe < 0 ? "-" : "";
  if (remPaise === 0) {
    return `${sign}₹${formattedRupees}`;
  }
  return `${sign}₹${formattedRupees}.${String(remPaise).padStart(2, "0")}`;
}

/**
 * Computes exact integer-paise shares for each participant.
 * Guarantees that the sum of returned `sharePaise` values equals `totalPaise`.
 *
 * @param {{
 *   totalPaise: number,
 *   mode: "EQUAL" | "PERCENTAGE" | "EXACT_PAISE",
 *   participants: Array<{
 *     name: string,
 *     email?: string,
 *     isSelf?: boolean,
 *     percentageBps?: number | null,
 *     sharePaise?: number | null,
 *   }>
 * }} params
 * @returns {Array<{
 *   name: string,
 *   email: string | null,
 *   isSelf: boolean,
 *   sharePaise: number,
 *   percentageBps: number | null,
 * }>}
 */
export function computeSplitShares({ totalPaise, mode, participants }) {
  if (!Number.isInteger(totalPaise) || totalPaise <= 0) {
    throw new Error("Total bill amount must be a positive integer in paise.");
  }
  if (!Array.isArray(participants) || participants.length < 2) {
    throw new Error("Add at least 2 participants to split a bill.");
  }

  const normalized = participants.map((p) => {
    const name = String(p?.name || "").trim();
    if (!name) {
      throw new Error("Every participant must have a name.");
    }
    const email = p?.email ? String(p.email).trim() : null;
    return {
      name,
      email: email || null,
      isSelf: Boolean(p?.isSelf),
      percentageBps:
        p?.percentageBps !== undefined && p?.percentageBps !== null
          ? Number(p.percentageBps)
          : null,
      sharePaise:
        p?.sharePaise !== undefined && p?.sharePaise !== null
          ? Number(p.sharePaise)
          : null,
    };
  });

  if (mode === "EQUAL") {
    const count = normalized.length;
    const base = Math.floor(totalPaise / count);
    const remainder = totalPaise - base * count;
    const baseBps = Math.floor(10000 / count);
    const remBps = 10000 - baseBps * count;

    return normalized.map((p, idx) => ({
      name: p.name,
      email: p.email,
      isSelf: p.isSelf,
      sharePaise: base + (idx < remainder ? 1 : 0),
      percentageBps: baseBps + (idx < remBps ? 1 : 0),
    }));
  }

  if (mode === "PERCENTAGE") {
    let bpsSum = 0;
    for (const p of normalized) {
      if (
        !Number.isInteger(p.percentageBps) ||
        p.percentageBps < 0 ||
        p.percentageBps > 10000
      ) {
        throw new Error(
          `Invalid percentage for "${p.name}". Percentages must be valid non-negative values.`
        );
      }
      bpsSum += p.percentageBps;
    }
    if (bpsSum !== 10000) {
      throw new Error(
        `Percentages must add up to 100.00% (currently ${(bpsSum / 100).toFixed(2)}%).`
      );
    }

    // Largest-remainder allocation in integer arithmetic
    const rawAllocations = normalized.map((p, idx) => {
      const numerator = totalPaise * p.percentageBps;
      return {
        idx,
        floor: Math.floor(numerator / 10000),
        rem: numerator % 10000,
      };
    });

    const floorSum = rawAllocations.reduce((sum, a) => sum + a.floor, 0);
    let leftOver = totalPaise - floorSum;

    const byRemainder = [...rawAllocations].sort((a, b) =>
      b.rem !== a.rem ? b.rem - a.rem : a.idx - b.idx
    );
    const bonus = new Set();
    for (let i = 0; i < leftOver; i++) {
      bonus.add(byRemainder[i].idx);
    }

    return normalized.map((p, idx) => ({
      name: p.name,
      email: p.email,
      isSelf: p.isSelf,
      sharePaise: rawAllocations[idx].floor + (bonus.has(idx) ? 1 : 0),
      percentageBps: p.percentageBps,
    }));
  }

  if (mode === "EXACT_PAISE") {
    let exactSum = 0;
    for (const p of normalized) {
      if (!Number.isInteger(p.sharePaise) || p.sharePaise < 0) {
        throw new Error(
          `Exact share for "${p.name}" must be a non-negative integer in paise.`
        );
      }
      exactSum += p.sharePaise;
    }
    if (exactSum !== totalPaise) {
      const diff = totalPaise - exactSum;
      throw new Error(
        `Exact shares must equal ${formatPaiseINR(totalPaise)} (${diff > 0 ? `${formatPaiseINR(diff)} remaining` : `${formatPaiseINR(-diff)} over`}).`
      );
    }

    return normalized.map((p) => ({
      name: p.name,
      email: p.email,
      isSelf: p.isSelf,
      sharePaise: p.sharePaise,
      percentageBps: Math.round((p.sharePaise * 10000) / totalPaise),
    }));
  }

  throw new Error(`Unsupported split mode: ${mode}`);
}

/**
 * Computes settlement records deterministically from computed participant shares.
 * The payer (`paidByName`) is owed by every other participant with `sharePaise > 0`.
 *
 * @param {{
 *   paidByName: string,
 *   participants: Array<{ id?: string, name: string, isSelf: boolean, sharePaise: number }>
 * }} params
 */
export function buildSettlementObligations({ paidByName, participants }) {
  const cleanPayer = String(paidByName || "You").trim();
  const payerLower = cleanPayer.toLowerCase();

  return participants
    .filter((p) => p.sharePaise > 0 && p.name.trim().toLowerCase() !== payerLower)
    .map((p) => ({
      participantId: p.id || null,
      fromName: p.name,
      toName: cleanPayer,
      amountPaise: p.sharePaise,
    }));
}

/**
 * Summarizes pending & settled balances strictly in integer paise.
 *
 * @param {Array<{
 *   id: string,
 *   fromName: string,
 *   toName: string,
 *   amountPaise: number,
 *   status: "PENDING" | "SETTLED",
 * }>} settlements
 * @param {string} [selfName="You"]
 */
export function summarizeSettlements(settlements = [], selfName = "You") {
  const selfLower = selfName.trim().toLowerCase();
  let pendingOwedToYouPaise = 0;
  let pendingYouOwePaise = 0;
  let settledTotalPaise = 0;
  let pendingCount = 0;
  let settledCount = 0;

  for (const s of settlements) {
    const amt = Number.isInteger(s.amountPaise)
      ? s.amountPaise
      : Math.round(Number(s.amountPaise) || 0);
    if (s.status === "SETTLED") {
      settledTotalPaise += amt;
      settledCount += 1;
      continue;
    }

    pendingCount += 1;
    const toIsSelf = String(s.toName || "").trim().toLowerCase() === selfLower;
    const fromIsSelf =
      String(s.fromName || "").trim().toLowerCase() === selfLower;

    if (toIsSelf) {
      pendingOwedToYouPaise += amt;
    } else if (fromIsSelf) {
      pendingYouOwePaise += amt;
    }
  }

  return {
    pendingOwedToYouPaise,
    pendingYouOwePaise,
    settledTotalPaise,
    netPendingPaise: pendingOwedToYouPaise - pendingYouOwePaise,
    pendingCount,
    settledCount,
  };
}

/**
 * Normalizes a description/merchant key for deterministic recurring/duplicate checks.
 * @param {string | null | undefined} value
 * @returns {string}
 */
function normalizeMerchantKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Deterministically detects upcoming renewals, price hikes, and possible
 * duplicate charges using integer paise arithmetic.
 *
 * @param {Array<{
 *   id: string,
 *   type: string,
 *   amount: number,
 *   description?: string | null,
 *   category: string,
 *   date: string | Date,
 *   isRecurring?: boolean,
 *   recurringInterval?: string | null,
 *   nextRecurringDate?: string | Date | null,
 * }>} transactions
 * @param {Array<{
 *   id: string,
 *   title: string,
 *   merchantName?: string | null,
 *   category: string,
 *   totalPaise: number,
 *   isSubscription?: boolean,
 *   previousAmountPaise?: number | null,
 *   renewalDate?: string | Date | null,
 * }>} sharedExpenses
 */
export function detectSubscriptionLeaks(transactions = [], sharedExpenses = []) {
  const now = new Date();
  const msPerDay = 24 * 60 * 60 * 1000;
  const upcomingRenewals = [];
  const priceHikes = [];
  const duplicateCharges = [];

  // 1. Recurring transactions: upcoming renewals (within 7 days or overdue)
  const recurringByKey = new Map();
  for (const tx of transactions) {
    if (tx.type !== "EXPENSE") continue;
    const txDate = new Date(tx.date);
    const amtPaise = rupeesToPaise(tx.amount);

    if (tx.isRecurring) {
      const key =
        normalizeMerchantKey(tx.description) || normalizeMerchantKey(tx.category);
      if (!recurringByKey.has(key)) recurringByKey.set(key, []);
      recurringByKey.get(key).push({ tx, txDate, amtPaise });

      if (tx.nextRecurringDate) {
        const nextDate = new Date(tx.nextRecurringDate);
        const daysUntil = Math.ceil((nextDate.getTime() - now.getTime()) / msPerDay);
        if (daysUntil <= 7) {
          upcomingRenewals.push({
            id: `tx-${tx.id}`,
            source: "transaction",
            title: tx.description || tx.category,
            category: tx.category,
            amountPaise: amtPaise,
            interval: tx.recurringInterval || "MONTHLY",
            renewalDate: nextDate.toISOString(),
            daysUntil,
            isOverdue: daysUntil < 0,
          });
        }
      }
    }
  }

  // 2. Price hikes across recurring transactions with the same key
  for (const [key, entries] of recurringByKey.entries()) {
    if (!key || entries.length < 2) continue;
    entries.sort((a, b) => b.txDate.getTime() - a.txDate.getTime());
    const latest = entries[0];
    const previous = entries[1];
    if (latest.amtPaise > previous.amtPaise) {
      const deltaPaise = latest.amtPaise - previous.amtPaise;
      const pctIncrease = Math.round((deltaPaise * 10000) / previous.amtPaise) / 100;
      priceHikes.push({
        id: `hike-tx-${latest.tx.id}`,
        source: "transaction",
        title: latest.tx.description || latest.tx.category,
        category: latest.tx.category,
        previousPaise: previous.amtPaise,
        currentPaise: latest.amtPaise,
        deltaPaise,
        pctIncrease,
        detectedAt: latest.txDate.toISOString(),
      });
    }
  }

  // 3. Shared subscription renewals & explicit price-hike flags
  for (const exp of sharedExpenses) {
    if (
      exp.isSubscription &&
      exp.previousAmountPaise &&
      exp.totalPaise > exp.previousAmountPaise
    ) {
      const deltaPaise = exp.totalPaise - exp.previousAmountPaise;
      const pctIncrease =
        Math.round((deltaPaise * 10000) / exp.previousAmountPaise) / 100;
      priceHikes.push({
        id: `hike-se-${exp.id}`,
        source: "shared_expense",
        title: exp.title,
        category: exp.category,
        previousPaise: exp.previousAmountPaise,
        currentPaise: exp.totalPaise,
        deltaPaise,
        pctIncrease,
        detectedAt: (exp.renewalDate ? new Date(exp.renewalDate) : now).toISOString(),
      });
    }

    if (exp.isSubscription && exp.renewalDate) {
      const renewal = new Date(exp.renewalDate);
      const daysUntil = Math.ceil((renewal.getTime() - now.getTime()) / msPerDay);
      if (daysUntil <= 7) {
        upcomingRenewals.push({
          id: `se-${exp.id}`,
          source: "shared_expense",
          title: exp.title,
          category: exp.category,
          amountPaise: exp.totalPaise,
          interval: "MONTHLY",
          renewalDate: renewal.toISOString(),
          daysUntil,
          isOverdue: daysUntil < 0,
        });
      }
    }
  }

  // 4. Duplicate charges (same merchant/description & exact paise within 3 days)
  const expenses = transactions
    .filter((tx) => tx.type === "EXPENSE")
    .map((tx) => ({
      tx,
      key: normalizeMerchantKey(tx.description),
      amtPaise: rupeesToPaise(tx.amount),
      ts: new Date(tx.date).getTime(),
    }))
    .filter((e) => e.key.length >= 3)
    .sort((a, b) => b.ts - a.ts);

  const seenDupIds = new Set();
  for (let i = 0; i < expenses.length; i++) {
    for (let j = i + 1; j < expenses.length; j++) {
      const a = expenses[i];
      const b = expenses[j];
      const diffDays = Math.abs(a.ts - b.ts) / msPerDay;
      if (diffDays > 3) break;
      if (a.key === b.key && a.amtPaise === b.amtPaise) {
        const pairKey = `${a.tx.id}-${b.tx.id}`;
        if (!seenDupIds.has(pairKey)) {
          seenDupIds.add(pairKey);
          duplicateCharges.push({
            id: `dup-${pairKey}`,
            title: a.tx.description || a.tx.category,
            category: a.tx.category,
            amountPaise: a.amtPaise,
            firstDate: new Date(b.ts).toISOString(),
            secondDate: new Date(a.ts).toISOString(),
          });
        }
      }
    }
  }

  upcomingRenewals.sort((a, b) => a.daysUntil - b.daysUntil);
  priceHikes.sort((a, b) => b.deltaPaise - a.deltaPaise);

  return {
    upcomingRenewals,
    priceHikes,
    duplicateCharges,
    totalLeakFlags:
      upcomingRenewals.length + priceHikes.length + duplicateCharges.length,
  };
}
