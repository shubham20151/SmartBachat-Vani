"use client";

import { useMemo } from "react";
import { Plus, Trash2, Users, AlertCircle, CheckCircle2, Receipt } from "lucide-react";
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
import { computeSplitShares, formatPaiseINR, rupeesToPaise } from "@/lib/split-math";
import { computeSplitSavings } from "@/lib/savings-advisor";

const SPLIT_MODES = [
  { id: "EQUAL", label: "Equal" },
  { id: "PERCENTAGE", label: "Custom %" },
  { id: "EXACT_PAISE", label: "Exact Paise" },
];

export function ReceiptSplitSection({
  enabled,
  onToggle,
  totalAmountRupees,
  extractedItems = [],
  splitState,
  onChange,
}) {
  const totalPaise = useMemo(() => {
    const num = Number(totalAmountRupees);
    if (!Number.isFinite(num) || num <= 0) return 0;
    try {
      return rupeesToPaise(num);
    } catch {
      return 0;
    }
  }, [totalAmountRupees]);

  const preview = useMemo(() => {
    if (!enabled || totalPaise <= 0) return { ok: false, shares: [], error: "" };
    try {
      const shares = computeSplitShares({
        totalPaise,
        mode: splitState.mode,
        participants: splitState.participants.map((p) => ({
          name: p.name,
          email: p.email,
          isSelf: p.isSelf,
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
      return { ok: true, shares, error: "" };
    } catch (error) {
      return { ok: false, shares: [], error: error.message };
    }
  }, [enabled, totalPaise, splitState.mode, splitState.participants]);

  const updateParticipant = (index, patch) => {
    const next = splitState.participants.map((p, i) =>
      i === index ? { ...p, ...patch } : p
    );
    onChange({ ...splitState, participants: next });
  };

  const addParticipant = () => {
    const nextNum = splitState.participants.length;
    onChange({
      ...splitState,
      participants: [
        ...splitState.participants,
        {
          name: `Friend ${nextNum}`,
          email: "",
          isSelf: false,
          percentageInput: "0",
          exactPaiseInput: "0",
        },
      ],
    });
  };

  const removeParticipant = (index) => {
    if (splitState.participants.length <= 2) return;
    const removed = splitState.participants[index];
    const next = splitState.participants.filter((_, i) => i !== index);
    const nextPayer =
      splitState.paidByName === removed.name
        ? next[0]?.name || "You"
        : splitState.paidByName;
    onChange({
      ...splitState,
      paidByName: nextPayer,
      participants: next,
    });
  };

  const handleModeChange = (nextMode) => {
    const count = splitState.participants.length;
    let nextParticipants = splitState.participants;

    if (nextMode === "PERCENTAGE") {
      const baseBps = Math.floor(10000 / count);
      const remBps = 10000 - baseBps * count;
      nextParticipants = splitState.participants.map((p, i) => ({
        ...p,
        percentageInput: ((baseBps + (i < remBps ? 1 : 0)) / 100).toFixed(2),
      }));
    } else if (nextMode === "EXACT_PAISE" && totalPaise > 0) {
      const base = Math.floor(totalPaise / count);
      const rem = totalPaise - base * count;
      nextParticipants = splitState.participants.map((p, i) => ({
        ...p,
        exactPaiseInput: String(base + (i < rem ? 1 : 0)),
      }));
    }

    onChange({ ...splitState, mode: nextMode, participants: nextParticipants });
  };

  return (
    <div className="rounded-lg border border-blue-200/80 bg-blue-50/30 p-4 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-blue-600" />
            <label className="text-base font-medium">Split this bill</label>
          </div>
          <p className="text-sm text-muted-foreground">
            Divide deterministically in exact integer paise (no LLM math)
          </p>
        </div>
        <Switch checked={enabled} onCheckedChange={onToggle} />
      </div>

      {/* Extracted Receipt Items Context */}
      {extractedItems.length > 0 && (
        <div className="rounded-md border border-slate-200 bg-white p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Receipt className="h-3.5 w-3.5 text-blue-600" />
            Extracted Bill Items ({extractedItems.length})
          </div>
          <div className="max-h-32 overflow-y-auto space-y-1 text-xs">
            {extractedItems.map((item, idx) => (
              <div
                key={`${item.name}-${idx}`}
                className="flex items-center justify-between gap-2 text-slate-600"
              >
                <span className="truncate">{item.name}</span>
                <span className="font-mono font-medium text-slate-800 shrink-0">
                  {formatPaiseINR(item.pricePaise)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {enabled && (
        <div className="space-y-4 pt-1">
          {/* Split Mode Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-600">
              Split Mode
            </span>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
              {SPLIT_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleModeChange(m.id)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                    splitState.mode === m.id
                      ? "bg-blue-600 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Paid By */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600">
              Paid By
            </label>
            <Select
              value={splitState.paidByName}
              onValueChange={(value) =>
                onChange({ ...splitState, paidByName: value })
              }
            >
              <SelectTrigger className="bg-white h-9">
                <SelectValue placeholder="Who paid this bill?" />
              </SelectTrigger>
              <SelectContent>
                {splitState.participants
                  .filter((p) => p.name.trim())
                  .map((p, idx) => (
                    <SelectItem key={`${p.name}-${idx}`} value={p.name}>
                      {p.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>

          {/* Participants */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">
                Participants ({splitState.participants.length})
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs bg-white"
                onClick={addParticipant}
              >
                <Plus className="mr-1 h-3.5 w-3.5" />
                Add Person
              </Button>
            </div>

            <div className="space-y-2">
              {splitState.participants.map((p, idx) => {
                const computedShare = preview.ok ? preview.shares[idx] : null;
                return (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center rounded-md border border-slate-200 bg-white p-2"
                  >
                    <div className="col-span-5 sm:col-span-5">
                      <Input
                        value={p.name}
                        onChange={(e) => {
                          const newName = e.target.value;
                          const prevName = p.name;
                          const next = splitState.participants.map((item, i) =>
                            i === idx ? { ...item, name: newName } : item
                          );
                          onChange({
                            ...splitState,
                            paidByName:
                              splitState.paidByName === prevName
                                ? newName
                                : splitState.paidByName,
                            participants: next,
                          });
                        }}
                        placeholder="Name"
                        className="h-8 text-sm"
                      />
                    </div>

                    <div className="col-span-4 sm:col-span-3">
                      {splitState.mode === "EQUAL" && (
                        <div className="text-xs text-muted-foreground px-2">
                          Equal share
                        </div>
                      )}
                      {splitState.mode === "PERCENTAGE" && (
                        <div className="relative">
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            max="100"
                            value={p.percentageInput}
                            onChange={(e) =>
                              updateParticipant(idx, {
                                percentageInput: e.target.value,
                              })
                            }
                            className="h-8 text-xs pr-6"
                            placeholder="50"
                          />
                          <span className="absolute right-2 top-1.5 text-xs text-muted-foreground">
                            %
                          </span>
                        </div>
                      )}
                      {splitState.mode === "EXACT_PAISE" && (
                        <div className="relative">
                          <Input
                            type="number"
                            step="1"
                            min="0"
                            value={p.exactPaiseInput}
                            onChange={(e) =>
                              updateParticipant(idx, {
                                exactPaiseInput: e.target.value,
                              })
                            }
                            className="h-8 text-xs pr-8 font-mono"
                            placeholder="5000"
                          />
                          <span className="absolute right-2 top-1.5 text-[10px] text-muted-foreground">
                            p
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="col-span-2 sm:col-span-3 text-right font-mono text-xs font-semibold text-slate-800">
                      {computedShare ? formatPaiseINR(computedShare.sharePaise) : "—"}
                    </div>

                    <div className="col-span-1 flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-red-600"
                        disabled={splitState.participants.length <= 2}
                        onClick={() => removeParticipant(idx)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Optional Shared Subscription Tracking */}
          <div className="rounded-md border border-slate-200 bg-white p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-slate-800">
                  Track as shared subscription
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Flag upcoming renewals and price hikes deterministically
                </p>
              </div>
              <Switch
                checked={splitState.isSubscription}
                onCheckedChange={(checked) =>
                  onChange({ ...splitState, isSubscription: checked })
                }
              />
            </div>

            {splitState.isSubscription && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-600">
                    Previous Cycle Amount (₹, optional)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="e.g. 499"
                    value={splitState.previousAmountRupees}
                    onChange={(e) =>
                      onChange({
                        ...splitState,
                        previousAmountRupees: e.target.value,
                      })
                    }
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-600">
                    Next Renewal Date (optional)
                  </label>
                  <Input
                    type="date"
                    value={splitState.renewalDate}
                    onChange={(e) =>
                      onChange({ ...splitState, renewalDate: e.target.value })
                    }
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Live Deterministic Verification Banner */}
          {totalPaise <= 0 ? (
            <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              Enter a bill amount above (or scan a receipt) to calculate exact paise shares.
            </div>
          ) : preview.ok ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Exact sum verified: {formatPaiseINR(totalPaise)} ({totalPaise} paise)
                </span>
                <span className="font-mono text-[11px]">
                  Payer: {splitState.paidByName}
                </span>
              </div>
              {(() => {
                const saving = computeSplitSavings({
                  totalPaise,
                  participantsCount: splitState.participants.length,
                  isSubscription: splitState.isSubscription,
                });
                if (saving.savingsPerCyclePaise <= 0) return null;
                return (
                  <p className="text-[11px] font-medium text-emerald-700 px-1">
                    Tip: Splitting across {saving.participantsCount} saves you{" "}
                    {formatPaiseINR(saving.savingsPerCyclePaise)} ({saving.savingsPercent}%)
                    vs paying solo
                    {saving.annualSavingsPaise > 0
                      ? ` (~${formatPaiseINR(saving.annualSavingsPaise)}/year)`
                      : ""}
                    .
                  </p>
                );
              })()}
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {preview.error}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
