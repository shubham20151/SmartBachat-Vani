import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { Plus } from "lucide-react";
import { getDashboardData } from "@/actions/dashboard";
import { getCurrentBudget } from "@/actions/budget";
import { getSplitsAndLeaksData } from "@/actions/splits";
import { BudgetProgress } from "./_components/budget-progress";
import { SpendBreakdownCard } from "./_components/spend-breakdown-card";
import { DashboardOverview } from "./_components/transaction-overview";
import { SplitsAndLeaksPanel } from "./_components/splits-leaks-panel";
import { TransactionTable } from "../account/_components/transaction-table";
import { Button } from "@/components/ui/button";

export default async function DashboardPage() {
  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  const [transactions, budgetData] = await Promise.all([
    getDashboardData(),
    getCurrentBudget(),
  ]);

  const safeTransactions = transactions || [];

  const splitsAndLeaks = await getSplitsAndLeaksData(safeTransactions).catch(
    () => ({
      sharedExpenses: [],
      settlements: [],
      settlementSummary: {
        pendingOwedToYouPaise: 0,
        pendingYouOwePaise: 0,
        settledTotalPaise: 0,
        netPendingPaise: 0,
        pendingCount: 0,
        settledCount: 0,
      },
      leakReport: {
        upcomingRenewals: [],
        priceHikes: [],
        duplicateCharges: [],
        totalLeakFlags: 0,
      },
    })
  );

  const overviewContent = (
    <>
      <BudgetProgress
        initialBudget={budgetData?.budget}
        currentExpenses={budgetData?.currentExpenses || 0}
      />

      <SpendBreakdownCard transactions={safeTransactions} />

      <DashboardOverview transactions={safeTransactions} />

      <div className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">
          All Transactions
        </h2>
        <TransactionTable transactions={safeTransactions} />
      </div>
    </>
  );

  return (
    <div className="space-y-6">
      {/* Clean Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">
            Simple money tracking, bill splits, leak alerts &amp; Indic voice AI — all neatly organized.
          </p>
        </div>
        <Link href="/transaction/create">
          <Button className="bg-blue-600 hover:bg-blue-700 text-white">
            <Plus className="mr-2 h-4 w-4" />
            Add Transaction
          </Button>
        </Link>
      </div>

      {/* Neat 5-Tab Workspace (AI Coach & Deal Finder lazy-loaded on demand) */}
      <SplitsAndLeaksPanel
        sharedExpenses={splitsAndLeaks.sharedExpenses}
        settlements={splitsAndLeaks.settlements}
        settlementSummary={splitsAndLeaks.settlementSummary}
        leakReport={splitsAndLeaks.leakReport}
        overviewContent={overviewContent}
      />
    </div>
  );
}
