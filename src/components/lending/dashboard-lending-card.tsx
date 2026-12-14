import { useState } from "react"
import { useNavigate } from "react-router"
import { HandCoins } from "lucide-react"
import { Card } from "@/components/ui/card"
import { MonthStepper } from "@/components/lending/month-stepper"
import { useLending } from "@/hooks/use-lending"
import {
  collectedPercent,
  earliestMonth,
  formatMonth,
  formatRupees,
  monthTotals,
  overdueEntries,
} from "@/lib/lending-utils"
import { cn } from "@/lib/utils"
import type { MonthKey } from "@/types/lending"

/** The month's Incoming, Realised Incoming and Outgoing on the dashboard. */
export function DashboardLendingCard() {
  const navigate = useNavigate()
  const { data, loading, failed, currentMonth } = useLending()
  // null follows the current month; stepping pins a month.
  const [selected, setSelected] = useState<MonthKey | null>(null)

  const earliest = earliestMonth(data, currentMonth)
  const month =
    selected && selected >= earliest && selected <= currentMonth
      ? selected
      : currentMonth
  const totals = monthTotals(data, month, currentMonth)
  const pending = totals.pending
  const overdue =
    month === currentMonth
      ? overdueEntries(data, currentMonth).reduce(
          (total, entry) => total + entry.left,
          0,
        )
      : 0
  // No number is shown until the data is in: a zero would read as "nothing due".
  const amount = (value: number) =>
    loading ? "…" : failed ? "—" : formatRupees(value)

  const status = () => {
    if (loading) return ""
    if (failed) return "Could not load your lendings. Open Lending to try again."
    if (data.lendings.length === 0) return "No lendings yet"
    if (totals.incoming === 0) return "No interest due this month"
    if (pending > 0) return `${formatRupees(pending)} still to collect`
    return "All interest collected"
  }

  return (
    <Card className="col-span-full gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <HandCoins className="size-4" />
          Lending
        </span>
        <MonthStepper
          month={month}
          earliest={earliest}
          current={currentMonth}
          onChange={setSelected}
        />
      </div>

      <button
        type="button"
        onClick={() => navigate(`/lending?month=${month}`)}
        aria-label={`Open Lending for ${formatMonth(month)}`}
        className="flex w-full flex-col gap-3 rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="flex flex-col gap-1.5 sm:grid sm:grid-cols-3 sm:gap-4">
          <Figure label="Incoming" value={amount(totals.incoming)} sub="interest expected" />
          <Figure
            label="Realised Incoming"
            value={amount(totals.realised)}
            sub="interest marked paid"
            valueClassName="text-green-600"
            divided
          />
          <Figure
            label="Outgoing"
            value={amount(totals.outgoing)}
            sub="money lent out"
            divided
          />
        </span>

        <span className="block h-1 overflow-hidden rounded-full bg-muted">
          <span
            className="block h-full rounded-full bg-green-600 transition-[width]"
            style={{ width: `${collectedPercent(totals)}%` }}
          />
        </span>

        <span className="flex min-h-4 flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span>{status()}</span>
          {overdue > 0 && (
            <span className="text-amber-600">
              {formatRupees(overdue)} overdue from earlier months
            </span>
          )}
        </span>
      </button>
    </Card>
  )
}

/** One of the three numbers: a row on a phone, a column from 640px. */
function Figure({
  label,
  value,
  sub,
  valueClassName,
  divided,
}: {
  label: string
  value: string
  sub: string
  valueClassName?: string
  divided?: boolean
}) {
  return (
    <span
      className={cn(
        "flex items-baseline justify-between gap-3 sm:flex-col sm:items-start sm:justify-start sm:gap-0",
        divided && "sm:border-l sm:pl-4",
      )}
    >
      <span className="text-sm text-muted-foreground sm:text-xs sm:font-medium">
        {label}
      </span>
      <span
        className={cn("font-mono text-xl font-bold sm:text-3xl", valueClassName)}
      >
        {value}
      </span>
      <span className="hidden text-xs text-muted-foreground sm:block">{sub}</span>
    </span>
  )
}
