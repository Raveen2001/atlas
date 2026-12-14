import { ChevronLeft, ChevronRight } from "lucide-react"
import { addMonths, formatMonth } from "@/lib/lending-utils"
import type { MonthKey } from "@/types/lending"

const stepButton =
  "rounded-md p-1 transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"

/** Steps one month at a time between the earliest month and the current one. */
export function MonthStepper({
  month,
  earliest,
  current,
  onChange,
}: {
  month: MonthKey
  earliest: MonthKey
  current: MonthKey
  onChange: (month: MonthKey) => void
}) {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className={stepButton}
        onClick={() => onChange(addMonths(month, -1))}
        disabled={month <= earliest}
        aria-label="Previous month"
      >
        <ChevronLeft className="size-4" />
      </button>
      <span className="min-w-[118px] text-center text-sm font-semibold tracking-wider text-muted-foreground uppercase">
        {formatMonth(month)}
      </span>
      <button
        type="button"
        className={stepButton}
        onClick={() => onChange(addMonths(month, 1))}
        disabled={month >= current}
        aria-label="Next month"
      >
        <ChevronRight className="size-4" />
      </button>
    </div>
  )
}
