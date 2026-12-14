import { StatCard } from "@/components/lending/stat-card"
import { collectedPercent, countLabel, formatRupees } from "@/lib/lending-utils"
import type { MonthTotals } from "@/types/lending"

/** Incoming, Realised Incoming and Outgoing for one month. */
export function MonthSummary({ totals }: { totals: MonthTotals }) {
  const pending = Math.max(0, totals.incoming - totals.realised)
  const percent = collectedPercent(totals)
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatCard
          label="Incoming"
          value={formatRupees(totals.incoming)}
          sub={
            totals.entries.length
              ? `interest from ${countLabel(totals.entries.length, "lending")}`
              : "no interest due"
          }
        />
        <StatCard
          label="Realised Incoming"
          value={formatRupees(totals.realised)}
          valueClassName="text-green-600"
          sub={
            totals.incoming
              ? pending
                ? `${formatRupees(pending)} still pending`
                : "all collected"
              : "nothing to collect"
          }
        />
        <StatCard
          className="col-span-2 sm:col-span-1"
          label="Outgoing"
          value={formatRupees(totals.outgoing)}
          sub={
            totals.lent.length
              ? countLabel(totals.lent.length, "new lending")
              : "nothing lent"
          }
        />
      </div>
      <div
        className="h-1 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Interest collected this month"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div
          className="h-full rounded-full bg-green-600 transition-[width]"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  )
}
