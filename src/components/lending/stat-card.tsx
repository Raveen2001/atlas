import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"

export function StatCard({
  label,
  value,
  sub,
  valueClassName,
  className,
}: {
  label: string
  value: string
  sub: string
  valueClassName?: string
  className?: string
}) {
  return (
    <Card className={cn("gap-0 p-3", className)}>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className={cn("font-mono text-xl leading-7 font-bold", valueClassName)}>
        {value}
      </p>
      <p className="text-xs text-muted-foreground">{sub}</p>
    </Card>
  )
}
