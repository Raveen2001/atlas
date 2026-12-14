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
  Field,
  FormError,
  Preview,
} from "@/components/lending/form-parts"
import {
  addMonths,
  capitalOut,
  formatMonth,
  formatRupees,
  monthKey,
  monthlyInterest,
  repaymentError,
} from "@/lib/lending-utils"
import type { Lending, LendingData } from "@/types/lending"

interface CapitalRepaymentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  lending: Lending
  data: LendingData
  today: string
  onSave: (amount: number, repaidOn: string) => Promise<boolean>
}

/** Records part of the capital coming back. Interest drops from the next month. */
export function CapitalRepaymentDialog({
  open,
  onOpenChange,
  ...form
}: CapitalRepaymentDialogProps) {
  const name =
    form.data.people.find((person) => person.id === form.lending.person_id)?.name ?? ""
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader className="pr-6">
          <DialogTitle>Record capital returned</DialogTitle>
          <DialogDescription>
            {name} is returning part of the{" "}
            {formatRupees(capitalOut(form.lending, form.data))} still out.
          </DialogDescription>
        </DialogHeader>
        {/* Mounted only while the dialog is open, so every opening starts blank. */}
        <RepaymentForm {...form} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function RepaymentForm({
  lending,
  data,
  today,
  onSave,
  onClose,
}: Omit<CapitalRepaymentDialogProps, "open" | "onOpenChange"> & {
  onClose: () => void
}) {
  const [amount, setAmount] = useState("")
  const [repaidOn, setRepaidOn] = useState(today)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const out = capitalOut(lending, data)
  const amountNumber = Number(amount)

  const submit = async () => {
    const problem = repaymentError(lending, data, amountNumber, repaidOn, today)
    if (problem) return setError(problem)
    setError(null)
    setSaving(true)
    const saved = await onSave(amountNumber, repaidOn)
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
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount returned" htmlFor="repayment-amount">
            <AmountInput id="repayment-amount" value={amount} onChange={setAmount} />
          </Field>
          <Field label="Date" htmlFor="repayment-date">
            <Input
              id="repayment-date"
              type="date"
              min={lending.lent_on}
              max={today}
              value={repaidOn}
              onChange={(e) => setRepaidOn(e.target.value)}
            />
          </Field>
        </div>

        <Preview>
          {!(amountNumber > 0) ? (
            <>
              Interest is {formatRupees(monthlyInterest(out, lending.interest_rate))} a
              month on {formatRupees(out)} right now.
            </>
          ) : amountNumber >= out ? (
            <>
              That is everything still out. Use <b>Close lending</b> to take back the
              full amount.
            </>
          ) : (
            <>
              <b className="font-mono">{formatRupees(out - amountNumber)}</b> stays out.
              Interest becomes{" "}
              <b className="font-mono">
                {formatRupees(
                  monthlyInterest(out - amountNumber, lending.interest_rate),
                )}
              </b>{" "}
              a month from {formatMonth(addMonths(monthKey(repaidOn || today), 1))}.
            </>
          )}
        </Preview>
      </div>

      <FormError message={error} />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving..." : "Save"}
        </Button>
      </DialogFooter>
    </form>
  )
}
