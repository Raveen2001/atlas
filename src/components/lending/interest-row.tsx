import { Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { formatRupees } from "@/lib/lending-utils"
import { cn } from "@/lib/utils"
import type { InterestEntry } from "@/types/lending"

/** One month's interest on one lending, with the actions its status allows. */
export function InterestRow({
  entry,
  title,
  meta,
  overdue,
  disabled,
  onOpen,
  onMarkPaid,
  onPartPaid,
  onUndo,
}: {
  entry: InterestEntry
  title: string
  meta: string
  overdue?: boolean
  /** True while a change is being saved: the row's actions cannot be used. */
  disabled?: boolean
  onOpen?: () => void
  onMarkPaid: () => void
  onPartPaid: () => void
  onUndo: () => void
}) {
  // Show what came in beside what was due whenever the two differ.
  const showReceived = entry.received > 0 && entry.received !== entry.due

  return (
    <Card
      className={cn("gap-1.5 p-3", overdue && "bg-amber-50/60 ring-amber-600/30")}
    >
      <div className="flex items-center justify-between gap-3">
        {onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            className="min-w-0 truncate rounded-sm text-sm font-medium outline-none hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {title}
          </button>
        ) : (
          <span className="min-w-0 truncate text-sm font-medium">{title}</span>
        )}
        <span className="font-mono text-sm font-semibold whitespace-nowrap">
          {showReceived ? (
            <>
              {formatRupees(entry.received)}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                of {formatRupees(entry.due)}
              </span>
            </>
          ) : (
            formatRupees(entry.due)
          )}
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span className="text-xs text-muted-foreground">{meta}</span>
        <span className="ml-auto flex items-center gap-1.5">
          {entry.status === "paid" && (
            <>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-green-600">
                <Check className="size-3.5" />
                Paid
              </span>
              {entry.received > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground"
                  disabled={disabled}
                  onClick={onUndo}
                >
                  Undo
                </Button>
              )}
            </>
          )}
          {entry.status === "partial" && (
            <>
              <span className="text-xs font-medium text-amber-600">
                {formatRupees(entry.left)} left
              </span>
              <Button variant="outline" size="sm" disabled={disabled} onClick={onPartPaid}>
                Add payment
              </Button>
              <Button size="sm" disabled={disabled} onClick={onMarkPaid}>
                Mark paid
              </Button>
            </>
          )}
          {entry.status === "unpaid" && (
            <>
              <Button variant="outline" size="sm" disabled={disabled} onClick={onPartPaid}>
                Part paid
              </Button>
              <Button size="sm" disabled={disabled} onClick={onMarkPaid}>
                Mark paid
              </Button>
            </>
          )}
        </span>
      </div>
    </Card>
  )
}
