"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CalendarIcon, Loader2 } from "lucide-react";
import { format } from "date-fns";
import { useRouter, useSearchParams } from "next/navigation";
import useFetch from "@/hooks/use-fetch";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import { createTransaction, updateTransaction } from "@/actions/transaction";
import { createSharedExpense } from "@/actions/splits";
import { rupeesToPaise } from "@/lib/split-math";
import { transactionSchema } from "@/app/lib/schema";
import { ReceiptScanner } from "./recipt-scanner";
import { VoiceExpenseInput } from "./voice-expense-input";
import { ReceiptSplitSection } from "./receipt-split-section";

export function AddTransactionForm({
  categories,
  editMode = false,
  initialData = null,
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");

  const [splitEnabled, setSplitEnabled] = useState(false);
  const [savingSplit, setSavingSplit] = useState(false);
  const [extractedItems, setExtractedItems] = useState([]);
  const [scannedMerchant, setScannedMerchant] = useState("");
  const [splitState, setSplitState] = useState({
    mode: "EQUAL",
    paidByName: "You",
    isSubscription: false,
    previousAmountRupees: "",
    renewalDate: "",
    participants: [
      { name: "You", email: "", isSelf: true, percentageInput: "50", exactPaiseInput: "0" },
      { name: "Friend 1", email: "", isSelf: false, percentageInput: "50", exactPaiseInput: "0" },
    ],
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
    watch,
    setValue,
    getValues,
    reset,
  } = useForm({
    resolver: zodResolver(transactionSchema),
    defaultValues:
      editMode && initialData
        ? {
            type: initialData.type,
            amount: initialData.amount.toString(),
            description: initialData.description,
            accountId: initialData.accountId,
            category: initialData.category,
            date: new Date(initialData.date),
            isRecurring: initialData.isRecurring,
            ...(initialData.recurringInterval && {
              recurringInterval: initialData.recurringInterval,
            }),
          }
        : {
            type: "EXPENSE",
            amount: "",
            description: "",
            date: new Date(),
            isRecurring: false,
          },
  });

  const {
    loading: transactionLoading,
    fn: transactionFn,
    data: transactionResult,
  } = useFetch(editMode ? updateTransaction : createTransaction);

  const onSubmit = async (data) => {
    const amountNum = parseFloat(data.amount);
    const formData = {
      ...data,
      amount: amountNum,
    };

    if (editMode) {
      transactionFn(editId, formData);
      return;
    }

    if (!splitEnabled || data.type !== "EXPENSE") {
      transactionFn(formData);
      return;
    }

    // Create transaction + linked SharedExpense with deterministic integer paise math
    setSavingSplit(true);
    try {
      const totalPaise = rupeesToPaise(amountNum);
      const txRes = await createTransaction(formData);
      if (!txRes?.success || !txRes?.data?.id) {
        toast.error("Could not create transaction.");
        return;
      }

      const prevNum = Number(splitState.previousAmountRupees);
      const splitRes = await createSharedExpense({
        title: data.description || scannedMerchant || "Shared Expense",
        merchantName: scannedMerchant || null,
        category: data.category,
        totalPaise,
        splitMode: splitState.mode,
        paidByName: splitState.paidByName || "You",
        expenseDate: data.date,
        transactionId: txRes.data.id,
        isSubscription: splitState.isSubscription,
        previousAmountPaise:
          splitState.isSubscription && Number.isFinite(prevNum) && prevNum > 0
            ? rupeesToPaise(prevNum)
            : null,
        renewalDate:
          splitState.isSubscription && splitState.renewalDate
            ? new Date(splitState.renewalDate)
            : null,
        participants: splitState.participants.map((p) => ({
          name: p.name.trim(),
          email: p.email?.trim() || "",
          isSelf: Boolean(p.isSelf),
          percentageBps:
            splitState.mode === "PERCENTAGE"
              ? Math.round((Number(p.percentageInput) || 0) * 100)
              : null,
          sharePaise:
            splitState.mode === "EXACT_PAISE"
              ? Math.round(Number(p.exactPaiseInput) || 0)
              : null,
        })),
      });

      if (!splitRes?.success) {
        toast.error(
          splitRes?.error ||
            "Transaction saved, but bill split could not be saved."
        );
        router.push("/dashboard");
        return;
      }

      toast.success("Transaction & bill split saved successfully");
      reset();
      router.push("/dashboard");
    } catch (error) {
      toast.error(error.message || "Failed to save split transaction.");
    } finally {
      setSavingSplit(false);
    }
  };

  const normalizeCategoryId = (rawCategory, txType = "EXPENSE") => {
    const validForType = categories.filter((c) => c.type === txType);
    if (!rawCategory) {
      return txType === "INCOME" ? "other-income" : "other-expense";
    }
    const cleaned = String(rawCategory).trim().toLowerCase();
    const byId = validForType.find((c) => c.id.toLowerCase() === cleaned);
    if (byId) return byId.id;
    const byName = validForType.find(
      (c) =>
        c.name.toLowerCase() === cleaned ||
        c.name.toLowerCase().includes(cleaned) ||
        cleaned.includes(c.id.toLowerCase())
    );
    return byName
      ? byName.id
      : txType === "INCOME"
        ? "other-income"
        : "other-expense";
  };

  const applyExtractedTransaction = (rawPayload, toastPrefix) => {
    const payload = rawPayload?.data || rawPayload;
    if (!payload) return;
    const nextType = payload.type === "INCOME" ? "INCOME" : "EXPENSE";
    const cleanedAmtStr = String(payload.amount ?? "")
      .replace(/[₹,\s]/g, "")
      .replace(/^(rs\.?|inr)/i, "");
    const parsedAmount = Number(cleanedAmtStr);
    const parsedDate = payload.date ? new Date(payload.date) : new Date();
    const safeDate = Number.isNaN(parsedDate.getTime())
      ? new Date()
      : parsedDate;
    const nextCategory = normalizeCategoryId(payload.category, nextType);
    const nextDescription =
      payload.description || payload.merchantName || getValues("description") || "";
    const nextAmountStr =
      Number.isFinite(parsedAmount) && parsedAmount > 0
        ? String(parsedAmount)
        : "";

    setValue("type", nextType, { shouldValidate: true, shouldDirty: true });
    setValue("amount", nextAmountStr, { shouldValidate: true, shouldDirty: true });
    setValue("date", safeDate, { shouldValidate: true, shouldDirty: true });
    setValue("description", nextDescription, {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue("category", nextCategory, {
      shouldValidate: true,
      shouldDirty: true,
    });

    if (toastPrefix) {
      const catLabel =
        categories.find((c) => c.id === nextCategory)?.name || nextCategory;
      toast.success(
        nextAmountStr
          ? `${toastPrefix}: ₹${nextAmountStr} • ${catLabel}`
          : toastPrefix
      );
    }
  };

  const handleScanComplete = (scannedData) => {
    if (Array.isArray(scannedData?.items)) {
      setExtractedItems(scannedData.items);
    }
    if (scannedData?.merchantName) {
      setScannedMerchant(scannedData.merchantName);
    }
    applyExtractedTransaction(scannedData, "Receipt scanned & filled");
  };

  const handleVoiceComplete = (voiceTx) => {
    applyExtractedTransaction(voiceTx);
  };

  useEffect(() => {
    if (transactionResult?.success && !transactionLoading) {
      toast.success(
        editMode
          ? "Transaction updated successfully"
          : "Transaction created successfully"
      );
      reset();
      router.push("/dashboard");
    }
  }, [transactionResult, transactionLoading, editMode]);

  const type = watch("type");
  const amountValue = watch("amount");
  const category = watch("category");
  const isRecurring = watch("isRecurring");
  const date = watch("date");

  const filteredCategories = categories.filter(
    (category) => category.type === type
  );

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      {/* Receipt Scanner & Indic Voice Input - Only show in create mode */}
      {!editMode && (
        <div className="space-y-3">
          <ReceiptScanner onScanComplete={handleScanComplete} />
          <VoiceExpenseInput onVoiceComplete={handleVoiceComplete} />
        </div>
      )}

      {/* Type */}
      <div className="space-y-2">
        <label className="text-sm font-medium">Type</label>
        <Select
          onValueChange={(value) => setValue("type", value)}
          value={type}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select type" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="EXPENSE">Expense</SelectItem>
            <SelectItem value="INCOME">Income</SelectItem>
          </SelectContent>
        </Select>
        {errors.type && (
          <p className="text-sm text-red-500">{errors.type.message}</p>
        )}
      </div>

      {/* Amount */}
      <div className="space-y-2">
        <label className="text-sm font-medium">Amount (₹)</label>
        <Input
          type="number"
          step="0.01"
          placeholder="0.00"
          {...register("amount")}
        />
        {errors.amount && (
          <p className="text-sm text-red-500">{errors.amount.message}</p>
        )}
      </div>

      {/* Category */}
      <div className="space-y-2">
        <label className="text-sm font-medium">Category</label>
        <Select
          key={`cat-${type}-${category || ""}`}
          onValueChange={(value) =>
            setValue("category", value, { shouldValidate: true, shouldDirty: true })
          }
          value={category || ""}
        >
          <SelectTrigger>
            <SelectValue placeholder="Select category" />
          </SelectTrigger>
          <SelectContent>
            {filteredCategories.map((category) => (
              <SelectItem key={category.id} value={category.id}>
                {category.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors.category && (
          <p className="text-sm text-red-500">{errors.category.message}</p>
        )}
      </div>

      {/* Date */}
      <div className="space-y-2">
        <label className="text-sm font-medium">Date</label>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              className={cn(
                "w-full pl-3 text-left font-normal",
                !date && "text-muted-foreground"
              )}
            >
              {date ? format(date, "PPP") : <span>Pick a date</span>}
              <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              selected={date}
              onSelect={(date) => setValue("date", date)}
              disabled={(date) =>
                date > new Date() || date < new Date("1900-01-01")
              }
              initialFocus
            />
          </PopoverContent>
        </Popover>
        {errors.date && (
          <p className="text-sm text-red-500">{errors.date.message}</p>
        )}
      </div>

      {/* Description */}
      <div className="space-y-2">
        <label className="text-sm font-medium">Description</label>
        <Input placeholder="Enter description" {...register("description")} />
        {errors.description && (
          <p className="text-sm text-red-500">{errors.description.message}</p>
        )}
      </div>

      {/* Recurring Toggle */}
      <div className="flex flex-row items-center justify-between rounded-lg border p-4">
        <div className="space-y-0.5">
          <label className="text-base font-medium">Recurring Transaction</label>
          <div className="text-sm text-muted-foreground">
            Set up a recurring schedule for this transaction
          </div>
        </div>
        <Switch
          checked={isRecurring}
          onCheckedChange={(checked) => setValue("isRecurring", checked)}
        />
      </div>

      {/* Recurring Interval */}
      {isRecurring && (
        <div className="space-y-2">
          <label className="text-sm font-medium">Recurring Interval</label>
          <Select
            onValueChange={(value) => setValue("recurringInterval", value)}
            defaultValue={getValues("recurringInterval")}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select interval" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="DAILY">Daily</SelectItem>
              <SelectItem value="WEEKLY">Weekly</SelectItem>
              <SelectItem value="MONTHLY">Monthly</SelectItem>
              <SelectItem value="YEARLY">Yearly</SelectItem>
            </SelectContent>
          </Select>
          {errors.recurringInterval && (
            <p className="text-sm text-red-500">
              {errors.recurringInterval.message}
            </p>
          )}
        </div>
      )}

      {/* Receipt-to-Split Section (create mode, EXPENSE) */}
      {!editMode && type === "EXPENSE" && (
        <ReceiptSplitSection
          enabled={splitEnabled}
          onToggle={setSplitEnabled}
          totalAmountRupees={amountValue}
          extractedItems={extractedItems}
          splitState={splitState}
          onChange={setSplitState}
        />
      )}

      {/* Actions */}
      <div className="flex gap-4">
        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={() => router.back()}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          className="w-full"
          disabled={transactionLoading || savingSplit}
        >
          {transactionLoading || savingSplit ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              {editMode ? "Updating..." : savingSplit ? "Saving Split..." : "Creating..."}
            </>
          ) : editMode ? (
            "Update Transaction"
          ) : splitEnabled && type === "EXPENSE" ? (
            "Save Expense & Split"
          ) : (
            "Create Transaction"
          )}
        </Button>
      </div>
    </form>
  );
}