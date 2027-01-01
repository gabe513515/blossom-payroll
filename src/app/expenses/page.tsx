"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Car, Check, DollarSign, ExternalLink, Receipt, X } from "lucide-react";
import { useAccess } from "@/components/AccessProvider";
import { Badge, Button, ErrorBanner, Field, inputClass, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import type { ExpenseKind, ExpenseReimbursement, IrsMileageRateInfo } from "@/lib/expenses";

export default function ExpensesPage() {
  const access = useAccess();
  const isManager = access.role === "admin" || access.role === "manager";
  const [expenses, setExpenses] = useState<ExpenseReimbursement[]>([]);
  const [irsRate, setIrsRate] = useState<IrsMileageRateInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [kind, setKind] = useState<ExpenseKind>("mileage");
  const [category, setCategory] = useState("Business Mileage");
  const [description, setDescription] = useState("");
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [miles, setMiles] = useState("");
  const [amount, setAmount] = useState("");
  const [receiptNote, setReceiptNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ expenses: ExpenseReimbursement[]; irsMileageRate: IrsMileageRateInfo }>(
        "/api/expenses",
      );
      setExpenses(res.expenses ?? []);
      setIrsRate(res.irsMileageRate ?? null);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load expense reimbursements.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const activeRate = irsRate?.ratePerMile ?? 0.765;
  const previewMileageAmount = useMemo(() => {
    const parsed = Number(miles);
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return Math.round(parsed * activeRate * 100) / 100;
  }, [miles, activeRate]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      await api("/api/expenses", {
        method: "POST",
        body: JSON.stringify({
          kind,
          category,
          description,
          expenseDate,
          miles: kind === "mileage" ? Number(miles) : undefined,
          amount: kind === "expense" ? Number(amount) : undefined,
          receiptNote,
        }),
      });
      setDescription("");
      setMiles("");
      setAmount("");
      setReceiptNote("");
      setNotice("Reimbursement claim submitted for manager review.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit reimbursement.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReview(id: number, decision: "approved" | "denied") {
    setError("");
    setNotice("");
    try {
      await api(`/api/expenses/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ decision }),
      });
      setNotice(
        decision === "approved"
          ? "Expense approved — queued as a non-taxable reimbursement in the next payroll run."
          : "Expense claim denied.",
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update expense claim.");
    }
  }

  const pendingTotal = expenses
    .filter((e) => e.status === "pending")
    .reduce((sum, e) => sum + e.amount, 0);
  const approvedTotal = expenses
    .filter((e) => e.status === "approved")
    .reduce((sum, e) => sum + e.amount, 0);
  const paidTotal = expenses
    .filter((e) => e.status === "paid")
    .reduce((sum, e) => sum + e.amount, 0);

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        eyebrow="Reimbursements"
        title="Expenses & Mileage"
        description="Submit non-taxable business expenses and IRS standard mileage claims. Approved items flow automatically into the next payroll run."
      />

      {error && <ErrorBanner message={error} />}
      {notice && (
        <div className="rounded-2xl border border-[#bfdbfe] bg-[#eff6ff] px-4 py-3 text-sm text-[#1e40af]">
          {notice}
        </div>
      )}

      <div className="rounded-3xl border border-[#bfdbfe] bg-[#eff6ff] p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1e40af]">
              {irsRate?.label ?? "2027 IRS Standard Business Mileage Rate"}
            </p>
            <p className="mt-1 text-lg font-semibold text-pine-deep">
              ${(irsRate?.ratePerMile ?? 0.765).toFixed(3)} per mile ({irsRate?.centsPerMile ?? 76.5}¢/mile)
            </p>
            <p className="mt-0.5 text-xs text-muted">
              Effective {irsRate?.effectiveRange ?? "Jan 1, 2027 – Dec 31, 2027"} · Source: IRS{" "}
              {irsRate?.notice ?? "IR-2026-155"}
            </p>
          </div>
          <a
            href={
              irsRate?.sourceUrl ??
              "https://www.irs.gov/newsroom/irs-sets-an-increase-in-the-business-standard-mileage-rate-to-76-point-5-cents-per-mile-for-2027"
            }
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-[#bfdbfe] bg-white px-4 text-xs font-medium text-[#1e40af] hover:bg-[#f8fbff]"
          >
            IRS.gov Source <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-3xl border border-line bg-white p-4">
          <p className="text-xs font-medium text-muted">Pending Approval</p>
          <p className="mt-1 font-display text-2xl text-pine-deep">${pendingTotal.toFixed(2)}</p>
        </div>
        <div className="rounded-3xl border border-line bg-white p-4">
          <p className="text-xs font-medium text-muted">Approved (Next Payroll)</p>
          <p className="mt-1 font-display text-2xl text-[#1e40af]">${approvedTotal.toFixed(2)}</p>
        </div>
        <div className="rounded-3xl border border-line bg-white p-4">
          <p className="text-xs font-medium text-muted">Paid Non-Taxable</p>
          <p className="mt-1 font-display text-2xl text-pine-deep">${paidTotal.toFixed(2)}</p>
        </div>
      </div>

      <section className="rounded-3xl border border-line bg-white p-4 sm:p-6">
        <h2 className="font-display text-xl text-pine-deep">Submit a Claim</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            variant={kind === "mileage" ? "primary" : "secondary"}
            onClick={() => {
              setKind("mileage");
              setCategory("Business Mileage");
            }}
          >
            <Car className="mr-1.5 h-4 w-4" /> Mileage
          </Button>
          <Button
            type="button"
            variant={kind === "expense" ? "primary" : "secondary"}
            onClick={() => {
              setKind("expense");
              setCategory("Supplies");
            }}
          >
            <Receipt className="mr-1.5 h-4 w-4" /> Expense Receipt
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Date">
            <input
              type="date"
              className={inputClass}
              required
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
            />
          </Field>
          <Field label="Category">
            <input
              className={inputClass}
              required
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
          </Field>
          {kind === "mileage" ? (
            <Field label="Business Miles Driven">
              <input
                type="number"
                step="0.1"
                min="0.1"
                className={inputClass}
                required
                placeholder="e.g. 42.5"
                value={miles}
                onChange={(e) => setMiles(e.target.value)}
              />
              {previewMileageAmount > 0 && (
                <p className="mt-1 text-xs font-medium text-[#1e40af]">
                  Calculated reimbursement: ${previewMileageAmount.toFixed(2)} ({miles} mi × ${activeRate.toFixed(3)})
                </p>
              )}
            </Field>
          ) : (
            <Field label="Amount ($)">
              <input
                type="number"
                step="0.01"
                min="0.01"
                className={inputClass}
                required
                placeholder="e.g. 38.50"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </Field>
          )}
          <Field label="Receipt / Trip Note (Optional)">
            <input
              className={inputClass}
              placeholder="e.g. Midland to Odessa client delivery"
              value={receiptNote}
              onChange={(e) => setReceiptNote(e.target.value)}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Description">
              <input
                className={inputClass}
                required
                placeholder="What was this business expense or trip for?"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <Button type="submit" disabled={submitting}>
              <DollarSign className="mr-1.5 h-4 w-4" />
              {submitting ? "Submitting…" : "Submit Claim"}
            </Button>
          </div>
        </form>
      </section>

      <section className="rounded-3xl border border-line bg-white p-4 sm:p-6">
        <h2 className="font-display text-xl text-pine-deep">
          {isManager ? "Team Reimbursement Claims" : "My Reimbursement Claims"}
        </h2>
        {loading ? (
          <p className="mt-4 text-sm text-muted">Loading claims…</p>
        ) : expenses.length === 0 ? (
          <p className="mt-4 text-sm text-muted">No expense or mileage claims yet.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {expenses.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-3 rounded-2xl border border-line bg-[#fbfdff] p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#e7f1ff] px-2.5 py-0.5 text-xs font-medium text-[#1e40af]">
                      {item.kind === "mileage" ? "Mileage" : item.category}
                    </span>
                    <Badge
                      tone={
                        item.status === "paid" || item.status === "approved"
                          ? "pine"
                          : item.status === "denied"
                            ? "bad"
                            : "warn"
                      }
                    >
                      {item.status === "approved"
                        ? "Approved (Next Payroll)"
                        : item.status === "paid"
                          ? `Paid (Run #${item.payRunId ?? ""})`
                          : item.status === "denied"
                            ? "Denied"
                            : "Pending"}
                    </Badge>
                    <span className="text-xs text-muted">{item.expenseDate}</span>
                  </div>
                  <p className="mt-1.5 font-medium text-pine-deep">
                    ${item.amount.toFixed(2)} — {item.description}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {item.employeeName}
                    {item.kind === "mileage" && item.miles != null && item.mileageRate != null
                      ? ` · ${item.miles} mi @ $${item.mileageRate.toFixed(3)}/mi`
                      : ""}
                    {item.receiptNote ? ` · ${item.receiptNote}` : ""}
                  </p>
                </div>
                {isManager && item.status === "pending" && (
                  <div className="flex shrink-0 gap-2">
                    <Button type="button" onClick={() => handleReview(item.id, "approved")}>
                      <Check className="mr-1 h-4 w-4" /> Approve
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => handleReview(item.id, "denied")}
                    >
                      <X className="mr-1 h-4 w-4" /> Deny
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
