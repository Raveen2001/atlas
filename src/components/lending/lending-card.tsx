import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  capitalOut,
  formatDate,
  formatRate,
  formatRupees,
  initials,
  lendingEntries,
  monthlyInterest,
} from "@/lib/lending-utils"
import { cn } from "@/lib/utils"
import type { Lending, LendingData, MonthKey } from "@/types/lending"

/** One lending in a list: who, how much is still out, and what it earns a month. */
export function LendingCard({
  lending,
  data,
  currentMonth,
  onOpen,
}: {
  lending: Lending
  data: LendingData
  currentMonth: MonthKey
  onOpen: () => void
}) {
  const name = data.people.find((p) => p.id === lending.person_id)?.name ?? ""
  const closed = lending.closed_on !== null
  const out = capitalOut(lending, data)
  const returned = closed ? 0 : lending.amount - out
  const overdue = lendingEntries(lending, data, currentMonth)
    .filter((entry) => entry.month < currentMonth)
    .reduce((total, entry) => total + entry.left, 0)

  const meta = lending.closed_on
    ? `${formatRate(lending.interest_rate)} · ${formatDate(lending.lent_on)} to ${formatDate(lending.closed_on)}`
    : `${formatRate(lending.interest_rate)} · since ${formatDate(lending.lent_on)}${
        returned ? ` · ${formatRupees(returned)} returned` : ""
      }`

  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "flex w-full items-center gap-3 rounded-xl bg-card p-3 text-left text-sm text-card-foreground ring-1 ring-foreground/10 transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50",
        closed && "opacity-60",
      )}
    >
      <Avatar className="size-9 after:hidden">
        <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
          {initials(name)}
        </AvatarFallback>
      </Avatar>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{name}</span>
        <span className="text-xs text-muted-foreground">{meta}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end">
        <span className="font-mono font-semibold">
          {formatRupees(closed ? lending.amount : out)}
        </span>
        <span className="font-mono text-xs text-muted-foreground">
          {closed
            ? "Closed"
            : `${formatRupees(monthlyInterest(out, lending.interest_rate))} / month`}
        </span>
        {overdue > 0 && (
          <span className="font-mono text-xs text-amber-600">
            {formatRupees(overdue)} overdue
          </span>
        )}
      </span>
    </button>
  )
}
