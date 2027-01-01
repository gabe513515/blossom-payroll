"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Gift, Users } from "lucide-react";
import { Badge, Button, ErrorBanner, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import type { ReferralSummary } from "@/lib/referrals";

export default function ReferralsPage() {
  const [summary, setSummary] = useState<ReferralSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    api<ReferralSummary>("/api/referrals")
      .then((res) => {
        setSummary(res);
        setError("");
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load referral dashboard."))
      .finally(() => setLoading(false));
  }, []);

  async function copyUrl() {
    if (!summary?.code.url) return;
    try {
      await navigator.clipboard.writeText(summary.code.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      /* ignore clipboard error */
    }
  }

  return (
    <div className="min-w-0 space-y-6">
      <PageHeader
        eyebrow="Growth & Partner Rewards"
        title="Referral Links & Free-Month Credits"
        description="Share your unique Blossom Payroll link with local business owners, bookkeepers, or CPA clients. Earn 1 free month for every referred business that converts."
      />

      {error && <ErrorBanner message={error} />}

      {loading ? (
        <p className="text-sm text-muted">Loading your referral link…</p>
      ) : summary ? (
        <>
          <section className="rounded-3xl border border-[#bfdbfe] bg-[#eff6ff] p-4 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1e40af]">
                  Your Unique {summary.code.ownerType === "partner" ? "CPA / Bookkeeper Partner" : "Employer"} Link
                </p>
                <p className="mt-1.5 break-all rounded-2xl border border-[#bfdbfe] bg-white px-3.5 py-2.5 font-mono text-sm text-pine-deep">
                  {summary.code.url}
                </p>
              </div>
              <Button type="button" onClick={copyUrl} className="shrink-0">
                {copied ? <Check className="mr-1.5 h-4 w-4" /> : <Copy className="mr-1.5 h-4 w-4" />}
                {copied ? "Copied!" : "Copy Referral Link"}
              </Button>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-3xl border border-line bg-white p-4">
              <p className="text-xs font-medium text-muted">Referred Signups</p>
              <p className="mt-1 flex items-center gap-2 font-display text-3xl text-pine-deep">
                <Users className="h-5 w-5 text-[#1e40af]" />
                {summary.totals.referredSignups}
              </p>
            </div>
            <div className="rounded-3xl border border-line bg-white p-4">
              <p className="text-xs font-medium text-muted">Converted Businesses</p>
              <p className="mt-1 font-display text-3xl text-[#1e40af]">{summary.totals.conversions}</p>
            </div>
            <div className="rounded-3xl border border-line bg-white p-4">
              <p className="text-xs font-medium text-muted">Earned Free-Month Credits</p>
              <p className="mt-1 flex items-center gap-2 font-display text-3xl text-pine-deep">
                <Gift className="h-5 w-5 text-[#1e40af]" />
                {summary.totals.earnedFreeMonths} mo
              </p>
            </div>
          </div>

          <section className="rounded-3xl border border-line bg-white p-4 sm:p-6">
            <h2 className="font-display text-xl text-pine-deep">Referral Attribution History</h2>
            {summary.attributions.length === 0 ? (
              <p className="mt-3 text-sm text-muted">
                No signups attributed to your link yet. Share your link above to start earning free months.
              </p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-line text-xs uppercase tracking-wider text-muted">
                      <th className="py-2 pr-3">Referred Email</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Signed Up</th>
                      <th className="py-2 pr-3">Credit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.attributions.map((row) => (
                      <tr key={row.id} className="border-b border-line/60">
                        <td className="py-2.5 pr-3 font-medium text-pine-deep">{row.referredEmail}</td>
                        <td className="py-2.5 pr-3">
                          <Badge tone={row.status === "converted" ? "pine" : "warn"}>
                            {row.status === "converted" ? "Converted" : "Signed Up"}
                          </Badge>
                        </td>
                        <td className="py-2.5 pr-3 text-muted">{row.signedUpAt.slice(0, 10)}</td>
                        <td className="py-2.5 pr-3 text-pine-deep">
                          {row.creditMonths > 0 ? `${row.creditMonths} free month (${row.creditStatus})` : "Pending"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
