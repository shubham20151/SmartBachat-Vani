/**
 * @file Deterministic split-benefit math and Indian platform offer playbook.
 *
 * INVARIANT: All savings totals, per-person shares, and yearly projections are
 * computed in exact integer paise (₹1 = 100 paise) — never by an LLM.
 *
 * NOTE: Platform tips are curated Indian saving strategies (not live scraped
 * checkout prices). Users should always verify the final coupon at checkout.
 */

import { computeSplitShares, formatPaiseINR, rupeesToPaise } from "./split-math.js";

export const PLATFORM_PLAYBOOKS = {
  food: {
    label: "Food & Dining",
    platforms: [
      {
        name: "ONDC / Magicpin",
        bestFor: "Lower menu markups & flat food coupons",
        tip: "Often avoids the higher platform markup seen on mainstream delivery apps for burgers, bowls & biryani.",
      },
      {
        name: "Swiggy / Zomato",
        bestFor: "Bank card offers & combo deals",
        tip: "Compare final cart totals side-by-side (taxes + platform + delivery fees), not just the coupon %.",
      },
      {
        name: "Direct Brand App / Pickup",
        bestFor: "Fast food (McD, Burger King, Domino's, KFC)",
        tip: "App-only combo deals + self-pickup regularly remove delivery and packaging charges.",
      },
    ],
    splitTip:
      "Ordering a combo / party meal together hits free-delivery thresholds and splits delivery + platform fees across everyone.",
  },
  groceries: {
    label: "Groceries & Essentials",
    platforms: [
      {
        name: "DMart Ready / JioMart",
        bestFor: "Monthly bulk staples & lowest unit price",
        tip: "Stock up on atta, oil, dal, and detergent monthly instead of frequent small orders.",
      },
      {
        name: "Blinkit / Zepto / Swiggy Instamart",
        bestFor: "Urgent top-ups & flash price drops",
        tip: "Compare 2 apps before checkout and bundle items to waive small-cart handling fees.",
      },
      {
        name: "BigBasket (BBNow / Slot)",
        bestFor: "Scheduled baskets & bank cashback",
        tip: "Scheduled delivery slots often carry lower fees and stronger UPI / card discounts.",
      },
    ],
    splitTip:
      "Flatmates splitting bulk packs (5kg rice, oil cans, cleaning kits) pay noticeably less per unit than solo packs.",
  },
  subscription: {
    label: "Subscriptions & OTT",
    platforms: [
      {
        name: "Family / Duo Plans",
        bestFor: "OTT, music & cloud storage",
        tip: "Splitting a Family plan legally across household members is much cheaper per head than separate solo plans.",
      },
      {
        name: "Telecom Bundles (Jio / Airtel / Vi)",
        bestFor: "Included OTT perks on broadband/mobile",
        tip: "Check if your existing Wi-Fi or postpaid plan already bundles Amazon Prime, Hotstar, or Netflix before paying separately.",
      },
      {
        name: "Annual Billing",
        bestFor: "Long-term tools you actually use",
        tip: "Annual plans often reduce monthly effective cost by 15%–30% — avoid auto-renewing unused trials.",
      },
    ],
    splitTip:
      "Always track the renewal date and previous cycle price so silent price hikes don't drain your budget.",
  },
  shopping: {
    label: "Shopping & Electronics",
    platforms: [
      {
        name: "Amazon / Flipkart / Myntra",
        bestFor: "Festival sales, bank instant discounts & exchange",
        tip: "Check price history first and stack instant bank/UPI offers rather than buying on the first listing.",
      },
      {
        name: "Brand Official Store / Unidays",
        bestFor: "Warranty bundles & student/new-user codes",
        tip: "Students and first-time buyers often get extra flat off directly on brand websites.",
      },
    ],
    splitTip:
      "Combine orders with friends/family to unlock minimum-cart promo codes and free shipping.",
  },
  entertainment: {
    label: "Movies & Outings",
    platforms: [
      {
        name: "BookMyShow / District (Paytm)",
        bestFor: "BOGO credit card offers & weekday shows",
        tip: "Morning / weekday slots and BOGO card offers cut ticket costs drastically compared to weekend evenings.",
      },
      {
        name: "Theatre / Venue Direct Counter",
        bestFor: "Zero convenience fee",
        tip: "Buying directly at the counter skips online booking/convenience fees.",
      },
    ],
    splitTip:
      "Share a single large snack combo or cab ride instead of paying individually for each seat.",
  },
  travel: {
    label: "Cabs, Flights & Travel",
    platforms: [
      {
        name: "Metro / Rapido / Uber / Ola",
        bestFor: "Short city commutes",
        tip: "Compare ride apps at booking time and check metro/bus + last-mile auto for peak surge hours.",
      },
      {
        name: "MakeMyTrip / Ixigo / Cleartrip / IRCTC",
        bestFor: "Zero-fee train/bus or card-linked flight promos",
        tip: "Compare total payable fare (including convenience fee) before picking a portal.",
      },
    ],
    splitTip:
      "Cab-pooling or sharing an outstation car immediately cuts your travel cost per km in half or more.",
  },
  general: {
    label: "Everyday Purchases",
    platforms: [
      {
        name: "Compare 2–3 Apps Before Paying",
        bestFor: "Avoiding hidden fees & markups",
        tip: "Always compare the FINAL checkout screen (delivery + handling + GST), not the headline discount banner.",
      },
      {
        name: "UPI / Card Cashback & Rewards",
        bestFor: "Extra 2%–10% effective savings",
        tip: "Use a no-fee reward card or verified UPI offer only for things you already planned to buy.",
      },
    ],
    splitTip:
      "Sharing bulk packs, delivery fees, or multi-user plans lowers everyone's effective cost.",
  },
};

const KEYWORD_MAP = [
  {
    category: "food",
    keywords: [
      "burger", "pizza", "biryani", "food", "dinner", "lunch", "breakfast",
      "swiggy", "zomato", "mcd", "mcdonald", "kfc", "domino", "coffee",
      "chai", "cafe", "snack", "momos", "maggi", "restaurant", "meal",
      "combo", "order", "eat",
    ],
  },
  {
    category: "groceries",
    keywords: [
      "grocery", "groceries", "milk", "vegetable", "fruit", "dmart", "blinkit",
      "zepto", "instamart", "bigbasket", "jiomart", "rice", "atta", "oil",
      "ration", "supermarket",
    ],
  },
  {
    category: "subscription",
    keywords: [
      "netflix", "spotify", "prime", "hotstar", "youtube", "subscription",
      "ott", "icloud", "chatgpt", "plan", "membership", "wifi", "broadband",
      "jiofiber", "airtel",
    ],
  },
  {
    category: "entertainment",
    keywords: [
      "movie", "ticket", "pvr", "inox", "cinema", "concert", "game",
      "bookmyshow", "outing", "bowling", "party",
    ],
  },
  {
    category: "travel",
    keywords: [
      "uber", "ola", "rapido", "cab", "taxi", "auto", "flight", "train",
      "bus", "hotel", "trip", "travel", "metro", "petrol", "fuel", "irctc",
    ],
  },
  {
    category: "shopping",
    keywords: [
      "shoe", "sneaker", "clothes", "shirt", "jeans", "phone", "laptop",
      "headphone", "earbud", "watch", "amazon", "flipkart", "myntra", "ajio",
      "meesho", "shopping", "electronics", "gadget",
    ],
  },
];

/**
 * Classifies a purchase query into one of our curated Indian deal categories.
 * @param {string} itemQuery
 * @returns {string}
 */
export function matchPurchaseCategory(itemQuery) {
  const cleaned = String(itemQuery || "").toLowerCase();
  for (const entry of KEYWORD_MAP) {
    if (entry.keywords.some((kw) => cleaned.includes(kw))) {
      return entry.category;
    }
  }
  return "general";
}

/**
 * Deterministically computes exact paise savings when splitting a purchase or
 * subscription equally across `participantsCount` people vs. paying solo.
 *
 * @param {{
 *   totalPaise: number,
 *   participantsCount: number,
 *   isSubscription?: boolean,
 * }} params
 */
export function computeSplitSavings({
  totalPaise,
  participantsCount,
  isSubscription = false,
}) {
  const safeTotal = Number.isInteger(totalPaise) && totalPaise > 0 ? totalPaise : 0;
  const safeCount = Math.max(1, Math.min(20, Math.floor(Number(participantsCount) || 1)));

  if (safeTotal === 0) {
    return {
      totalPaise: 0,
      participantsCount: safeCount,
      yourSharePaise: 0,
      savingsPerCyclePaise: 0,
      annualSavingsPaise: 0,
      savingsPercent: 0,
    };
  }

  if (safeCount === 1) {
    return {
      totalPaise: safeTotal,
      participantsCount: 1,
      yourSharePaise: safeTotal,
      savingsPerCyclePaise: 0,
      annualSavingsPaise: 0,
      savingsPercent: 0,
    };
  }

  const participants = Array.from({ length: safeCount }, (_, i) => ({
    name: i === 0 ? "You" : `Friend ${i}`,
    isSelf: i === 0,
  }));
  const shares = computeSplitShares({
    totalPaise: safeTotal,
    mode: "EQUAL",
    participants,
  });
  const yourSharePaise = shares[0].sharePaise;
  const savingsPerCyclePaise = safeTotal - yourSharePaise;
  const savingsPercent = Math.round((savingsPerCyclePaise * 100) / safeTotal);
  const annualSavingsPaise = isSubscription ? savingsPerCyclePaise * 12 : 0;

  return {
    totalPaise: safeTotal,
    participantsCount: safeCount,
    yourSharePaise,
    savingsPerCyclePaise,
    annualSavingsPaise,
    savingsPercent,
  };
}

/**
 * Builds a complete deterministic deal + split-benefit advisory package.
 * @param {{
 *   item: string,
 *   amountRupees: number | string,
 *   participantsCount?: number,
 *   isSubscription?: boolean,
 * }} params
 */
export function buildSavingsAdvisoryPackage({
  item,
  amountRupees,
  participantsCount = 2,
  isSubscription = false,
}) {
  const category = matchPurchaseCategory(item);
  const playbook = PLATFORM_PLAYBOOKS[category] || PLATFORM_PLAYBOOKS.general;
  const totalPaise = rupeesToPaise(amountRupees);
  const splitSavings = computeSplitSavings({
    totalPaise,
    participantsCount,
    isSubscription,
  });

  return {
    item: String(item || "").trim(),
    category,
    categoryLabel: playbook.label,
    totalFormatted: formatPaiseINR(splitSavings.totalPaise),
    yourShareFormatted: formatPaiseINR(splitSavings.yourSharePaise),
    savingsFormatted: formatPaiseINR(splitSavings.savingsPerCyclePaise),
    annualSavingsFormatted: formatPaiseINR(splitSavings.annualSavingsPaise),
    splitSavings,
    platforms: playbook.platforms,
    splitTip: playbook.splitTip,
    isLivePriceQuote: false,
  };
}
