import { useState } from "react"
import { useNavigate } from "react-router"
import { TrendingUp } from "lucide-react"
import { DashboardFigure } from "@/components/dashboard-figure"
import { MonthStepper } from "@/components/lending/month-stepper"
import { Card } from "@/components/ui/card"
import { useInvestmentFlow } from "@/hooks/use-investment-flow"
import { earliestFlowMonth, flowStatus, formatFlow } from "@/lib/investment-flow-utils"
import { monthKey, todayString } from "@/lib/lending-utils"
import type { MonthKey } from "@/types/lending"

/**
 * Net new money put into stocks and mutual funds in a month: what went into
 * purchases minus what came back from sales.
 */
export function DashboardNetInvestedCard() {
  const navigate = useNavigate()
  const [today] = useState(todayString)
  const currentMonth = monthKey(today)
  // null follows the current month; stepping pins a month. The stepper only
  // offers months from the earliest one up to the current one.
  const [selected, setSelected] = useState<MonthKey | null>(null)
  const month = selected ?? currentMonth
  const { status, flow, firstSnapshotDate, retry } = useInvestmentFlow(month)
  const earliest = earliestFlowMonth(firstSnapshotDate ?? null, currentMonth)

  const noSnapshots = status === "ready" && firstSnapshotDate === null
  const known = status === "ready" && !noSnapshots && flow !== null

  // A number is shown only when it is known. A zero would read as "nothing
  // invested".
  const figure = (amount: number | null | undefined) => {
    if (status === "loading") return { value: "…" }
    if (!known || amount === null || amount === undefined) return { value: "—" }
    return {
      value: formatFlow(amount),
      valueClassName: Math.round(amount) < 0 ? "text-red-600" : undefined,
    }
  }

  const statusLine = () => {
    if (status === "loading") return ""
    if (status === "failed") return "Could not load."
    if (noSnapshots) return "Connect Kite and sync once to start tracking."
    return flow ? flowStatus(flow, month, currentMonth) : ""
  }

  return (
    <Card className="col-span-full gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <TrendingUp className="size-4" />
          Investments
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
        onClick={() => navigate("/investments")}
        aria-label="Open Investments"
        className="flex w-full flex-col gap-3 rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="flex flex-col gap-1.5 sm:grid sm:grid-cols-3 sm:gap-4">
          <DashboardFigure
            label="Net new money"
            sub="into stocks and funds"
            {...figure(flow?.net)}
          />
          <DashboardFigure
            label="Stocks"
            sub="bought minus sold"
            divided
            {...figure(flow?.stocks.net)}
          />
          <DashboardFigure
            label="Mutual funds"
            sub="bought minus redeemed"
            divided
            {...figure(flow?.funds.net)}
          />
        </span>

        <span className="min-h-4 text-xs text-muted-foreground">{statusLine()}</span>
      </button>

      {status === "failed" && (
        <button
          type="button"
          onClick={retry}
          className="self-start rounded-sm text-xs font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Try again
        </button>
      )}
    </Card>
  )
}
