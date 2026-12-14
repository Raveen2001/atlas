import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  AmountInput,
  CheckRow,
  Field,
  FormError,
  Preview,
} from "@/components/lending/form-parts"
import { PersonField } from "@/components/lending/person-field"
import {
  EARLIEST_LENT_ON,
  formatMonth,
  formatRupees,
  interestRateError,
  lentOnError,
  monthKey,
  monthlyInterest,
  monthsBefore,
  normalizeName,
} from "@/lib/lending-utils"
import type { LendingData, LendingFormData, MonthKey } from "@/types/lending"

// Up to three digits before the point and three after: what the rate column holds.
const RATE_PATTERN = /^\d{0,3}(\.\d{0,3})?$/

interface LendingDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  data: LendingData
  today: string
  currentMonth: MonthKey
  onSave: (form: LendingFormData) => Promise<boolean>
}

export function LendingDialog({ open, onOpenChange, ...form }: LendingDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader className="pr-6">
          <DialogTitle>New Lending</DialogTitle>
          <DialogDescription>
            Money you are lending out. Interest starts from the month you lend.
          </DialogDescription>
        </DialogHeader>
        {/* Mounted only while the dialog is open, so every opening starts blank. */}
        <LendingForm {...form} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function LendingForm({
  data,
  today,
  currentMonth,
  onSave,
  onClose,
}: Omit<LendingDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const [personName, setPersonName] = useState("")
  const [amount, setAmount] = useState("")
  const [rate, setRate] = useState("")
  const [lentOn, setLentOn] = useState(today)
  const [earlierMonthsPaid, setEarlierMonthsPaid] = useState(true)
  const [note, setNote] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const amountNumber = Number(amount)
  const rateNumber = Number(rate)
  // A half-typed date, such as a year of 0202, is not a date to count months from.
  const dateError = lentOnError(lentOn, today)
  const earlierMonths = dateError ? [] : monthsBefore(lentOn, currentMonth)

  const submit = async () => {
    if (!normalizeName(personName)) return setError("Enter the person's name.")
    if (!(amountNumber > 0)) return setError("Enter the amount you lent.")
    const rateError = interestRateError(rate)
    if (rateError) return setError(rateError)
    if (dateError) return setError(dateError)
    setError(null)
    setSaving(true)
    const saved = await onSave({
      personName,
      amount: amountNumber,
      interestRate: rateNumber,
      lentOn,
      note,
      earlierMonthsPaid: earlierMonths.length > 0 && earlierMonthsPaid,
    })
    if (saved) onClose()
    else setSaving(false)
  }

  return (
    <form
      className="grid gap-4"
      noValidate
      // Editing any field clears the last problem shown.
      onChange={() => setError(null)}
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <div className="grid gap-3.5">
        <PersonField
          value={personName}
          onChange={setPersonName}
          people={data.people}
          lendings={data.lendings}
        />

        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount" htmlFor="lending-amount">
            <AmountInput
              id="lending-amount"
              value={amount}
              onChange={setAmount}
              placeholder="1,00,000"
            />
          </Field>
          <Field label="Interest per year" htmlFor="lending-rate">
            <div className="relative">
              <Input
                id="lending-rate"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="24"
                className="pr-7 font-mono"
                value={rate}
                onChange={(e) => {
                  if (RATE_PATTERN.test(e.target.value)) setRate(e.target.value)
                }}
              />
              <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground">
                %
              </span>
            </div>
          </Field>
        </div>

        <Field label="Date lent" htmlFor="lending-date">
          <Input
            id="lending-date"
            type="date"
            min={EARLIEST_LENT_ON}
            max={today}
            value={lentOn}
            onChange={(e) => setLentOn(e.target.value)}
          />
        </Field>

        {earlierMonths.length > 0 && (
          <CheckRow checked={earlierMonthsPaid} onChange={setEarlierMonthsPaid}>
            Interest for{" "}
            {earlierMonths.length === 1
              ? formatMonth(earlierMonths[0])
              : `the ${earlierMonths.length} months before ${formatMonth(currentMonth)}`}{" "}
            is already paid
          </CheckRow>
        )}

        <Field label="Note" htmlFor="lending-note" optional>
          <Input
            id="lending-note"
            type="text"
            autoComplete="off"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>

        <Preview>
          {amountNumber > 0 && rate.trim() !== "" && rateNumber >= 0 ? (
            <>
              <b className="font-mono">
                {formatRupees(monthlyInterest(amountNumber, rateNumber))}
              </b>{" "}
              interest every month, starting {formatMonth(monthKey(dateError ? today : lentOn))}.
            </>
          ) : (
            "Enter an amount and a rate to see the monthly interest."
          )}
        </Preview>
      </div>

      <FormError message={error} />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving..." : "Save lending"}
        </Button>
      </DialogFooter>
    </form>
  )
}
