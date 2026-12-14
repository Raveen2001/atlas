import { cn } from "@/lib/utils"

/**
 * One of the numbers on a full-width dashboard card: a row on a phone, a
 * column from 640px.
 */
export function DashboardFigure({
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
