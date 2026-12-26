"use client";

import { AlertTriangle, CheckCircle2, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { categoryNames, isEssentialCategory } from "@/data/categories";

export function SpendBreakdownCard({ transactions = [] }) {
  const now = new Date();
  const currentMonthExpenses = transactions.filter((tx) => {
    const txDate = new Date(tx.date);
    return (
      tx.type === "EXPENSE" &&
      txDate.getMonth() === now.getMonth() &&
      txDate.getFullYear() === now.getFullYear()
    );
  });

  let essentialTotal = 0;
  let nonEssentialTotal = 0;
  const nonEssentialByCategory = {};

  for (const tx of currentMonthExpenses) {
    const amt = Number(tx.amount) || 0;
    if (isEssentialCategory(tx.category)) {
      essentialTotal += amt;
    } else {
      nonEssentialTotal += amt;
      nonEssentialByCategory[tx.category] =
        (nonEssentialByCategory[tx.category] || 0) + amt;
    }
  }

  const totalSpend = essentialTotal + nonEssentialTotal;
  const essentialPct =
    totalSpend > 0 ? Math.round((essentialTotal / totalSpend) * 100) : 0;
  const nonEssentialPct = totalSpend > 0 ? 100 - essentialPct : 0;

  const topNonEssential = Object.entries(nonEssentialByCategory)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  const isHighNonEssential = nonEssentialPct >= 35;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base font-semibold">
            Essential vs. Non-Essential Spend (This Month)
          </CardTitle>
          {totalSpend > 0 && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                isHighNonEssential
                  ? "bg-amber-50 text-amber-700 border border-amber-200"
                  : "bg-green-50 text-green-700 border border-green-200"
              }`}
            >
              {isHighNonEssential ? (
                <>
                  <AlertTriangle className="h-3.5 w-3.5" />
                  High non-essential spend
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Balanced spending
                </>
              )}
            </span>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {totalSpend === 0 ? (
          <p className="text-sm text-muted-foreground">
            Add your first expense this month to see how much goes to essential
            needs vs. non-essential wants.
          </p>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-lg border p-3">
                <p className="text-xs text-muted-foreground">Total Spent</p>
                <p className="text-2xl font-bold mt-1">
                  ₹{totalSpend.toFixed(0)}
                </p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
                <div className="flex items-center gap-1.5 text-xs text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Essential (Needs)
                </div>
                <p className="text-2xl font-bold text-emerald-700 mt-1">
                  ₹{essentialTotal.toFixed(0)}
                </p>
                <p className="text-xs text-emerald-700/80">{essentialPct}% of spend</p>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50/50 p-3">
                <div className="flex items-center gap-1.5 text-xs text-rose-700">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Non-Essential (Wants)
                </div>
                <p className="text-2xl font-bold text-rose-700 mt-1">
                  ₹{nonEssentialTotal.toFixed(0)}
                </p>
                <p className="text-xs text-rose-700/80">{nonEssentialPct}% of spend</p>
              </div>
            </div>

            {/* Stacked progress bar */}
            <div className="space-y-1.5">
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="bg-emerald-500 transition-all"
                  style={{ width: `${essentialPct}%` }}
                />
                <div
                  className="bg-rose-500 transition-all"
                  style={{ width: `${nonEssentialPct}%` }}
                />
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Needs: {essentialPct}%</span>
                <span>Wants / Leaks: {nonEssentialPct}%</span>
              </div>
            </div>

            {/* Top Non-Essential Leaks */}
            {topNonEssential.length > 0 && (
              <div className="pt-1">
                <p className="text-xs font-medium text-muted-foreground mb-2">
                  Top non-essential categories this month
                </p>
                <div className="flex flex-wrap gap-2">
                  {topNonEssential.map(([catId, amount]) => (
                    <span
                      key={catId}
                      className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-white px-2.5 py-1 text-xs"
                    >
                      <span className="font-medium text-slate-700">
                        {categoryNames[catId] || catId}
                      </span>
                      <span className="text-rose-600 font-semibold">
                        ₹{amount.toFixed(0)}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
