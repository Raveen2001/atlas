import { useNavigate } from "react-router"
import { Wallet } from "lucide-react"
import { DashboardFigure } from "@/components/dashboard-figure"
import { Card } from "@/components/ui/card"
import { useNetWorth } from "@/hooks/use-net-worth"
import { formatRupees } from "@/lib/lending-utils"

/**
 * Home strip: capital put into Assets, Investments (Kite), and Lending, and the total.
 */
export function DashboardNetWorthStrip() {
  const navigate = useNavigate()
  const { status, totals, retry } = useNetWorth()

  const figure = (amount: number | null | undefined) => {
    if (status === "loading") return { value: "…" }
    if (status === "failed" || amount === null || amount === undefined) {
      return { value: "—" }
    }
    return { value: formatRupees(amount) }
  }

  return (
    <Card className="col-span-full gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Wallet className="size-4" />
          Put in
        </span>
        {status === "failed" && (
          <button
            type="button"
            onClick={retry}
            className="rounded-sm text-xs font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            Could not load · Try again
          </button>
        )}
      </div>

      <span className="flex flex-col gap-1.5 sm:grid sm:grid-cols-4 sm:gap-4">
        <button
          type="button"
          onClick={() => navigate("/assets")}
          aria-label="Open Assets"
          className="rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <DashboardFigure
            label="Assets"
            sub="land, gold, silver, jewellery"
            {...figure(totals?.assets)}
          />
        </button>
        <button
          type="button"
          onClick={() => navigate("/investments")}
          aria-label="Open Investments"
          className="rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <DashboardFigure
            label="Investments"
            sub="Kite cost held"
            divided
            {...figure(totals?.investments)}
          />
        </button>
        <button
          type="button"
          onClick={() => navigate("/lending")}
          aria-label="Open Lending"
          className="rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <DashboardFigure
            label="Lending"
            sub="capital still out"
            divided
            {...figure(totals?.lending)}
          />
        </button>
        <div>
          <DashboardFigure
            label="Net worth"
            sub="assets + investments + lending"
            divided
            {...figure(totals?.netWorth)}
          />
        </div>
      </span>
    </Card>
  )
}
