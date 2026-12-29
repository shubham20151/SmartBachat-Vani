"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BadgePercent,
  CalendarClock,
  CheckCircle2,
  Copy,
  LayoutDashboard,
  Loader2,
  Sparkles,
  Trash2,
  TrendingUp,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { deleteSharedExpense, markSettlementPaid } from "@/actions/splits";
import { formatPaiseINR } from "@/lib/split-math";
import { categoryNames } from "@/data/categories";

const TabSkeleton = () => (
  <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3 animate-pulse">
    <div className="h-5 w-48 rounded bg-slate-200" />
    <div className="h-4 w-72 rounded bg-slate-100" />
    <div className="h-28 w-full rounded-lg bg-slate-100" />
  </div>
);

const LazySarvamInsightsCard = dynamic(
  () => import("./sarvam-insights-card").then((m) => m.SarvamInsightsCard),
  { ssr: false, loading: TabSkeleton }
);

const LazySmartSavingsAdvisor = dynamic(
  () => import("./smart-savings-advisor").then((m) => m.SmartSavingsAdvisor),
  { ssr: false, loading: TabSkeleton }
);

const MODE_LABELS = {
  EQUAL: "Equal",
  PERCENTAGE: "Custom %",
  EXACT_PAISE: "Exact Paise",
};

export function SplitsAndLeaksPanel({
  initialTab = "overview",
  sharedExpenses = [],
  settlements = [],
  settlementSummary = {
    pendingOwedToYouPaise: 0,
    pendingYouOwePaise: 0,
    settledTotalPaise: 0,
    netPendingPaise: 0,
    pendingCount: 0,
    settledCount: 0,
  },
  leakReport = {
    upcomingRenewals: [],
    priceHikes: [],
    duplicateCharges: [],
    totalLeakFlags: 0,
  },
  overviewContent,
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState(initialTab);
  const [settlementFilter, setSettlementFilter] = useState("ALL");
  const [busyId, setBusyId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const filteredSettlements = settlements.filter((s) => {
    if (settlementFilter === "PENDING") return s.status === "PENDING";
    if (settlementFilter === "SETTLED") return s.status === "SETTLED";
    return true;
  });

  const handleMarkPaid = async (settlementId) => {
    setBusyId(settlementId);
    try {
      const res = await markSettlementPaid({ settlementId });
      if (!res?.success) {
        toast.error(res?.error || "Could not mark settlement as paid.");
        return;
      }
      toast.success("Marked as paid");
      router.refresh();
    } catch (error) {
      toast.error(error.message || "Failed to update settlement.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteExpense = async (sharedExpenseId) => {
    setDeletingId(sharedExpenseId);
    try {
      const res = await deleteSharedExpense({ sharedExpenseId });
      if (!res?.success) {
        toast.error(res?.error || "Could not delete shared expense.");
        return;
      }
      toast.success("Shared expense removed");
      router.refresh();
    } catch (error) {
      toast.error(error.message || "Failed to delete shared expense.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Dashboard View Switcher */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/80 p-1.5">
        <button
          type="button"
          onClick={() => setActiveTab("overview")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeTab === "overview"
              ? "bg-white text-blue-700 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <LayoutDashboard className="h-4 w-4" />
          Overview
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("coach")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeTab === "coach"
              ? "bg-white text-blue-700 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Sparkles className="h-4 w-4" />
          AI Coach
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("deals")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeTab === "deals"
              ? "bg-white text-emerald-700 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <BadgePercent className="h-4 w-4" />
          Deal Finder
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("splits")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeTab === "splits"
              ? "bg-white text-blue-700 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Users className="h-4 w-4" />
          Splits
          {settlementSummary.pendingCount > 0 && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
              {settlementSummary.pendingCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("leaks")}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
            activeTab === "leaks"
              ? "bg-white text-rose-700 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <AlertTriangle className="h-4 w-4" />
          Leaks
          {leakReport.totalLeakFlags > 0 && (
            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
              {leakReport.totalLeakFlags}
            </span>
          )}
        </button>
      </div>

      {/* Overview Tab */}
      {activeTab === "overview" && <div className="space-y-6">{overviewContent}</div>}

      {/* AI Coach Tab (lazy-loaded on demand) */}
      {activeTab === "coach" && <LazySarvamInsightsCard />}

      {/* Deal Finder Tab (lazy-loaded on demand) */}
      {activeTab === "deals" && <LazySmartSavingsAdvisor />}

      {/* Splits & Settlements Tab */}
      {activeTab === "splits" && (
        <div className="space-y-6">
          {/* Deterministic Paise Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border-emerald-200 bg-emerald-50/40">
              <CardContent className="p-4">
                <p className="text-xs font-medium text-emerald-700">
                  Owed to You (Pending)
                </p>
                <p className="text-2xl font-bold text-emerald-700 mt-1 font-mono">
                  {formatPaiseINR(settlementSummary.pendingOwedToYouPaise)}
                </p>
              </CardContent>
            </Card>
            <Card className="border-rose-200 bg-rose-50/40">
              <CardContent className="p-4">
                <p className="text-xs font-medium text-rose-700">
                  You Owe (Pending)
                </p>
                <p className="text-2xl font-bold text-rose-700 mt-1 font-mono">
                  {formatPaiseINR(settlementSummary.pendingYouOwePaise)}
                </p>
              </CardContent>
            </Card>
            <Card className="border-blue-200 bg-blue-50/40">
              <CardContent className="p-4">
                <p className="text-xs font-medium text-blue-700">
                  Net Pending Balance
                </p>
                <p className="text-2xl font-bold text-blue-700 mt-1 font-mono">
                  {formatPaiseINR(settlementSummary.netPendingPaise)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground">
                  Total Settled ({settlementSummary.settledCount})
                </p>
                <p className="text-2xl font-bold text-slate-800 mt-1 font-mono">
                  {formatPaiseINR(settlementSummary.settledTotalPaise)}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Who Owes Whom */}
          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3">
              <CardTitle className="text-base font-semibold">
                Who Owes Whom
              </CardTitle>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
                {["ALL", "PENDING", "SETTLED"].map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    onClick={() => setSettlementFilter(filter)}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                      settlementFilter === filter
                        ? "bg-white text-blue-700 shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {filter === "ALL"
                      ? `All (${settlements.length})`
                      : filter === "PENDING"
                        ? `Pending (${settlementSummary.pendingCount})`
                        : `Settled (${settlementSummary.settledCount})`}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent>
              {filteredSettlements.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4">
                  No {settlementFilter === "ALL" ? "" : settlementFilter.toLowerCase() + " "}
                  settlements yet. Toggle &ldquo;Split this bill&rdquo; when adding a
                  transaction or scanning a receipt.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {filteredSettlements.map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-slate-900">
                          <span>{s.fromName}</span>
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                          <span>{s.toName}</span>
                        </div>
                        <p className="text-xs text-muted-foreground truncate">
                          {s.expenseTitle} •{" "}
                          {categoryNames[s.category] || s.category} •{" "}
                          {new Date(s.expenseDate).toLocaleDateString("en-IN")}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-sm font-bold text-slate-900">
                          {formatPaiseINR(s.amountPaise)}
                        </span>
                        {s.status === "SETTLED" ? (
                          <Badge
                            variant="outline"
                            className="border-emerald-200 bg-emerald-50 text-emerald-700"
                          >
                            <CheckCircle2 className="mr-1 h-3 w-3" />
                            Settled
                          </Badge>
                        ) : (
                          <Button
                            size="sm"
                            disabled={busyId === s.id}
                            onClick={() => handleMarkPaid(s.id)}
                            className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white"
                          >
                            {busyId === s.id ? (
                              <>
                                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                Saving...
                              </>
                            ) : (
                              "Mark as Paid"
                            )}
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Shared Bills History */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">
                Shared Bills ({sharedExpenses.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {sharedExpenses.length === 0 ? (
                <p className="text-sm text-muted-foreground py-2">
                  No shared bills recorded yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {sharedExpenses.map((exp) => (
                    <div
                      key={exp.id}
                      className="rounded-lg border border-slate-200 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-slate-900">
                              {exp.title}
                            </h3>
                            <Badge variant="outline" className="text-[11px]">
                              {MODE_LABELS[exp.splitMode] || exp.splitMode}
                            </Badge>
                            {exp.isSubscription && (
                              <Badge
                                variant="outline"
                                className="border-indigo-200 bg-indigo-50 text-indigo-700 text-[11px]"
                              >
                                Subscription
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            Paid by <span className="font-medium text-slate-700">{exp.paidByName}</span> •{" "}
                            {categoryNames[exp.category] || exp.category} •{" "}
                            {new Date(exp.expenseDate).toLocaleDateString("en-IN")}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="font-mono text-base font-bold text-slate-900">
                            {formatPaiseINR(exp.totalPaise)}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-red-600"
                            disabled={deletingId === exp.id}
                            onClick={() => handleDeleteExpense(exp.id)}
                            title="Delete shared expense"
                          >
                            {deletingId === exp.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </Button>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {exp.participants.map((p) => (
                          <div
                            key={p.id}
                            className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs ${
                              p.status === "SETTLED"
                                ? "border-emerald-200 bg-emerald-50/50 text-emerald-800"
                                : "border-amber-200 bg-amber-50/50 text-amber-800"
                            }`}
                          >
                            <span className="font-medium">{p.name}</span>
                            <span className="font-mono font-semibold">
                              {formatPaiseINR(p.sharePaise)}
                            </span>
                            <span className="text-[10px] uppercase">
                              {p.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Renewals & Leaks Tab */}
      {activeTab === "leaks" && (
        <div className="space-y-6">
          {/* Price Hike Alerts */}
          <Card className="border-rose-200">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-rose-600" />
                <CardTitle className="text-base font-semibold">
                  Price-Hike Flags ({leakReport.priceHikes.length})
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              {leakReport.priceHikes.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No subscription price hikes detected. We compare recurring bills
                  deterministically in exact paise.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {leakReport.priceHikes.map((hike) => (
                    <div
                      key={hike.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50/50 px-4 py-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {hike.title}
                        </p>
                        <p className="text-xs text-rose-700">
                          {formatPaiseINR(hike.previousPaise)} →{" "}
                          {formatPaiseINR(hike.currentPaise)}
                        </p>
                      </div>
                      <Badge className="bg-rose-600 text-white font-mono">
                        +{formatPaiseINR(hike.deltaPaise)} (+{hike.pctIncrease}%)
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Upcoming Renewals */}
          <Card className="border-amber-200">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-5 w-5 text-amber-600" />
                <CardTitle className="text-base font-semibold">
                  Upcoming Renewals — Next 7 Days ({leakReport.upcomingRenewals.length})
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              {leakReport.upcomingRenewals.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No recurring bills or shared subscriptions due in the next 7 days.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {leakReport.upcomingRenewals.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/40 px-4 py-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {r.title}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {r.interval} • Due{" "}
                          {new Date(r.renewalDate).toLocaleDateString("en-IN")}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900">
                          {formatPaiseINR(r.amountPaise)}
                        </span>
                        <Badge
                          variant="outline"
                          className={
                            r.isOverdue
                              ? "border-red-200 bg-red-50 text-red-700"
                              : "border-amber-200 bg-white text-amber-800"
                          }
                        >
                          {r.isOverdue
                            ? `${Math.abs(r.daysUntil)}d overdue`
                            : r.daysUntil === 0
                              ? "Due today"
                              : `In ${r.daysUntil}d`}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Duplicate Charges */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2">
                <Copy className="h-5 w-5 text-slate-600" />
                <CardTitle className="text-base font-semibold">
                  Possible Duplicate Charges ({leakReport.duplicateCharges.length})
                </CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              {leakReport.duplicateCharges.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No duplicate charges detected within a 3-day window.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {leakReport.duplicateCharges.map((dup) => (
                    <div
                      key={dup.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {dup.title}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Charged on{" "}
                          {new Date(dup.firstDate).toLocaleDateString("en-IN")} &amp;{" "}
                          {new Date(dup.secondDate).toLocaleDateString("en-IN")}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-bold text-rose-700">
                        {formatPaiseINR(dup.amountPaise)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
