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
  CheckRow,
  Field,
  FormError,
  KeyValue,
  Preview,
} from "@/components/lending/form-parts"
import {
  balanceAtStart,
  capitalOut,
  closeError,
  earliestCloseDate,
  formatMonth,
  formatRupees,
  lendingEntries,
  monthKey,
  monthlyInterest,
  mustIncludeClosingMonth,
} from "@/lib/lending-utils"
import type { Lending, LendingData, MonthKey } from "@/types/lending"

interface CloseLendingDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  lending: Lending
  data: LendingData
  today: string
  currentMonth: MonthKey
  onSave: (closedOn: string, includeClosingMonth: boolean) => Promise<boolean>
}

/** Closes a lending: the capital is back and no interest is added afterwards. */
export function CloseLendingDialog({
  open,
  onOpenChange,
  ...form
}: CloseLendingDialogProps) {
  const name =
    form.data.people.find((person) => person.id === form.lending.person_id)?.name ?? ""
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader className="pr-6">
          <DialogTitle>Close lending</DialogTitle>
          <DialogDescription>
            {name} has returned the capital. No interest is added after this.
          </DialogDescription>
        </DialogHeader>
        {/* Mounted only while the dialog is open, so every opening starts fresh. */}
        <CloseForm {...form} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function CloseForm({
  lending,
  data,
  today,
  currentMonth,
  onSave,
  onClose,
}: Omit<CloseLendingDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const [closedOn, setClosedOn] = useState(today)
  const [includeChosen, setIncludeChosen] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const closingMonth = monthKey(closedOn || today)
  // Interest already received for the closing month keeps that month due.
  const mustInclude = mustIncludeClosingMonth(lending, data, closedOn || today)
  const include = mustInclude || includeChosen
  const closingInterest = monthlyInterest(
    balanceAtStart(lending, data, closingMonth),
    lending.interest_rate,
  )
  const earlierUnpaid = lendingEntries(lending, data, currentMonth)
    .filter((entry) => entry.month < closingMonth)
    .reduce((total, entry) => total + entry.left, 0)

  const submit = async () => {
    const problem = closeError(lending, data, closedOn, today)
    if (problem) return setError(problem)
    setError(null)
    setSaving(true)
    const saved = await onSave(closedOn, include)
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
        <Preview>
          <KeyValue
            label="Capital coming back"
            value={formatRupees(capitalOut(lending, data))}
          />
        </Preview>

        <Field label="Date closed" htmlFor="close-date">
          <Input
            id="close-date"
            type="date"
            min={earliestCloseDate(lending, data)}
            max={today}
            value={closedOn}
            onChange={(e) => setClosedOn(e.target.value)}
          />
        </Field>

        <CheckRow checked={include} disabled={mustInclude} onChange={setIncludeChosen}>
          Interest for {formatMonth(closingMonth)} is still due{" "}
          <span className="font-mono text-muted-foreground">
            ({formatRupees(closingInterest)})
          </span>
        </CheckRow>

        {mustInclude && (
          <p className="text-xs text-muted-foreground">
            Interest for {formatMonth(closingMonth)} has already been received, so
            that month stays.
          </p>
        )}
        {earlierUnpaid > 0 && (
          <p className="text-xs text-muted-foreground">
            {formatRupees(earlierUnpaid)} of earlier interest is unpaid. It stays under
            Overdue until you mark it paid.
          </p>
        )}
      </div>

      <FormError message={error} />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Closing..." : "Close lending"}
        </Button>
      </DialogFooter>
    </form>
  )
}
