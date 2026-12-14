import type { ReactNode } from "react"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

const digitGrouping = new Intl.NumberFormat("en-IN")

// Largest amount the form accepts: ten digits, a little under ₹1,000 crore.
const MAX_AMOUNT_DIGITS = 10

export function Field({
  label,
  htmlFor,
  optional,
  hint,
  children,
}: {
  label: string
  htmlFor: string
  optional?: boolean
  hint?: string
  children: ReactNode
}) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
        {optional && (
          <span className="font-normal text-muted-foreground"> optional</span>
        )}
      </label>
      {children}
      {hint !== undefined && (
        <p className="min-h-4 text-xs text-muted-foreground">{hint}</p>
      )}
    </div>
  )
}

/**
 * Whole-rupee amount field. `value` is the digits only ("100000"); the field
 * shows them grouped the Indian way ("1,00,000").
 */
export function AmountInput({
  id,
  value,
  onChange,
  placeholder,
}: {
  id: string
  value: string
  onChange: (digits: string) => void
  placeholder?: string
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground">
        ₹
      </span>
      <Input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        className="pl-6 font-mono"
        value={value ? digitGrouping.format(Number(value)) : ""}
        onChange={(e) =>
          onChange(
            e.target.value
              .replace(/\D/g, "")
              .replace(/^0+/, "")
              .slice(0, MAX_AMOUNT_DIGITS),
          )
        }
      />
    </div>
  )
}

export function Preview({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg bg-muted px-3 py-2.5 text-[13px] text-muted-foreground [&_b]:font-semibold [&_b]:text-foreground">
      {children}
    </div>
  )
}

export function KeyValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 [&+&]:mt-1">
      <span>{label}</span>
      <b className="font-mono">{value}</b>
    </div>
  )
}

export function CheckRow({
  checked,
  onChange,
  disabled,
  children,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <label
      className={cn(
        "flex items-start gap-2 text-sm",
        disabled ? "cursor-not-allowed" : "cursor-pointer",
      )}
    >
      <input
        type="checkbox"
        className="mt-0.5 size-4 shrink-0 accent-primary"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{children}</span>
    </label>
  )
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="text-[13px] text-destructive">
      {message}
    </p>
  )
}
