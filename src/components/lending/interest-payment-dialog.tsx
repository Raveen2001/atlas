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
import {
  AmountInput,
  Field,
  FormError,
  KeyValue,
  Preview,
} from "@/components/lending/form-parts"
import { formatMonth, formatRupees } from "@/lib/lending-utils"
import type { InterestEntry } from "@/types/lending"

interface InterestPaymentDialogProps {
  /** The month being paid; null keeps the dialog closed. */
  entry: InterestEntry | null
  personName: string
  onOpenChange: (open: boolean) => void
  onSave: (amount: number) => Promise<boolean>
}

/** Records part (or all) of one month's interest. */
export function InterestPaymentDialog({
  entry,
  personName,
  onOpenChange,
  onSave,
}: InterestPaymentDialogProps) {
  // The last month shown stays on screen while the dialog fades out.
  const [shown, setShown] = useState(entry)
  if (entry && entry !== shown) setShown(entry)

  return (
    <Dialog open={entry !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* The content unmounts when the dialog closes, so the amount starts fresh. */}
        {shown && (
          <PaymentForm
            entry={shown}
            personName={personName}
            onSave={onSave}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function PaymentForm({
  entry,
  personName,
  onSave,
  onClose,
}: {
  entry: InterestEntry
  personName: string
  onSave: (amount: number) => Promise<boolean>
  onClose: () => void
}) {
  // What was left when the dialog opened; the field starts on the full amount.
  const [left] = useState(entry.left)
  const [amount, setAmount] = useState(String(entry.left))
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const submit = async () => {
    const amountNumber = Number(amount)
    if (!(amountNumber > 0)) return setError("Enter the amount you received.")
    if (amountNumber > left) {
      return setError(
        `Only ${formatRupees(left)} is left for ${formatMonth(entry.month)}.`,
      )
    }
    setError(null)
    setSaving(true)
    const saved = await onSave(amountNumber)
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
      <DialogHeader className="pr-6">
        <DialogTitle>Record interest</DialogTitle>
        <DialogDescription>
          {personName} · {formatMonth(entry.month)}
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-3.5">
        <Preview>
          <KeyValue label="Interest due" value={formatRupees(entry.due)} />
          <KeyValue label="Received so far" value={formatRupees(entry.received)} />
        </Preview>
        <Field
          label="Amount received now"
          htmlFor="interest-amount"
          hint={`Up to ${formatRupees(left)}. Enter less and the rest stays pending.`}
        >
          <AmountInput id="interest-amount" value={amount} onChange={setAmount} />
        </Field>
      </div>

      <FormError message={error} />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving..." : "Save payment"}
        </Button>
      </DialogFooter>
    </form>
  )
}
