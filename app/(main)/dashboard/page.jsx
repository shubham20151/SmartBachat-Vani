import Link from "next/link";
import { Plus } from "lucide-react";
import { getDashboardData } from "@/actions/dashboard";
import { getCurrentBudget } from "@/actions/budget";
import { BudgetProgress } from "./_components/budget-progress";
import { SpendBreakdownCard } from "./_components/spend-breakdown-card";
import { DashboardOverview } from "./_components/transaction-overview";
import { SarvamInsightsCard } from "./_components/sarvam-insights-card";
import { TransactionTable } from "../account/_components/transaction-table";
import { Button } from "@/components/ui/button";

export default async function DashboardPage() {
  const [transactions, budgetData] = await Promise.all([
    getDashboardData(),
    getCurrentBudget(),
  ]);

  const safeTransactions = transactions || [];

  return (
    <div className="space-y-8">
      {/* Quick Header Action */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">
            Track expenses, spot non-essential leaks, and get Indic voice savings guidance.
          </p>
        </div>
        <Link href="/transaction/create">
          <Button className="bg-blue-600 hover:bg-blue-700 text-white">
            <Plus className="mr-2 h-4 w-4" />
            Add Transaction
          </Button>
        </Link>
      </div>

      {/* Monthly Budget Progress (all spend) */}
      <BudgetProgress
        initialBudget={budgetData?.budget}
        currentExpenses={budgetData?.currentExpenses || 0}
      />

      {/* Essential vs Non-Essential Spend Analysis */}
      <SpendBreakdownCard transactions={safeTransactions} />

      {/* Sarvam AI Savings Coach & Leak Insights */}
      <SarvamInsightsCard />

      {/* Recent Transactions & Category Pie Chart */}
      <DashboardOverview transactions={safeTransactions} />

      {/* Full Transaction Tracker */}
      <div className="space-y-4">
        <h2 className="text-xl font-semibold">All Transactions</h2>
        <TransactionTable transactions={safeTransactions} />
      </div>
    </div>
  );
}
