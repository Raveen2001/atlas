import { useState } from "react"
import { Navigate, useLocation, useNavigate, useParams } from "react-router"
import { ArrowLeft, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { CapitalRepaymentDialog } from "@/components/lending/capital-repayment-dialog"
import { CloseLendingDialog } from "@/components/lending/close-lending-dialog"
import { InterestPaymentDialog } from "@/components/lending/interest-payment-dialog"
import { InterestRow } from "@/components/lending/interest-row"
import { LendingCard } from "@/components/lending/lending-card"
import { LoadFailed } from "@/components/lending/load-failed"
import { StatCard } from "@/components/lending/stat-card"
import { useLending } from "@/hooks/use-lending"
import {
  capitalOut,
  countLabel,
  formatDate,
  formatMonth,
  formatRate,
  formatRupees,
  lendingEntries,
  monthlyInterest,
} from "@/lib/lending-utils"
import type { MonthKey } from "@/types/lending"

const sectionTitle =
  "text-sm font-semibold tracking-wider text-muted-foreground uppercase"

interface CapitalRow {
  key: string
  title: string
  amount: number
  meta: string
  /** Set on a capital repayment that can still be removed. */
  repaymentId?: string
}

export function LendingDetailPage() {
  const { lendingId } = useParams<{ lendingId: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const {
    data,
    loading,
    failed,
    retry,
    saving,
    today,
    currentMonth,
    markPaid,
    addPayment,
    undoPayments,
    addRepayment,
    removeRepayment,
    closeLending,
    deleteLending,
  } = useLending()

  const [payingMonth, setPayingMonth] = useState<MonthKey | null>(null)
  const [repaymentOpen, setRepaymentOpen] = useState(false)
  const [closeOpen, setCloseOpen] = useState(false)

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" />
      </div>
    )
  }

  // Before the redirect below: with nothing loaded, every lending looks unknown.
  if (failed) {
    return <LoadFailed onRetry={retry} />
  }

  const lending = data.lendings.find((item) => item.id === lendingId)
  // Also where a deleted lending lands: once it is gone from the data, leave.
  if (!lending) {
    return <Navigate to="/lending" replace />
  }

  const name = data.people.find((person) => person.id === lending.person_id)?.name ?? ""
  const closed = lending.closed_on !== null
  const out = capitalOut(lending, data)
  const entries = lendingEntries(lending, data, currentMonth)
  const received = entries.reduce((total, entry) => total + entry.received, 0)
  const pending = entries.reduce((total, entry) => total + entry.left, 0)
  const payingEntry = entries.find((entry) => entry.month === payingMonth) ?? null
  const others = data.lendings.filter(
    (item) => item.person_id === lending.person_id && item.id !== lending.id,
  )

  // Capital history, oldest first: the money going out, each part coming
  // back, and the rest coming back when the lending was closed.
  let stillOut = lending.amount
  const capitalRows: CapitalRow[] = [
    {
      key: "lent",
      title: "Lent",
      amount: lending.amount,
      meta: formatDate(lending.lent_on),
    },
  ]
  const repayments = data.repayments
    .filter((repayment) => repayment.lending_id === lending.id)
    .sort((a, b) => (a.repaid_on < b.repaid_on ? -1 : a.repaid_on > b.repaid_on ? 1 : 0))
  for (const repayment of repayments) {
    stillOut -= repayment.amount
    capitalRows.push({
      key: repayment.id,
      title: "Capital returned",
      amount: repayment.amount,
      meta: `${formatDate(repayment.repaid_on)} · ${formatRupees(stillOut)} still out`,
      repaymentId: closed ? undefined : repayment.id,
    })
  }
  if (lending.closed_on) {
    capitalRows.push({
      key: "closed",
      title: "Closed, capital returned",
      amount: stillOut,
      meta: `${formatDate(lending.closed_on)} · nothing left out`,
    })
  }

  const goBack = () => {
    // "default" is the key of the first page opened in this tab: no history to go back to.
    if (location.key !== "default") navigate(-1)
    else navigate("/lending")
  }

  const handleDelete = () => {
    if (!confirm("Delete this lending and its payment history? This cannot be undone.")) {
      return
    }
    // Once it is deleted the lending is no longer in the data, and the
    // redirect above takes over.
    void deleteLending(lending.id)
  }

  return (
    <>
      <div className="space-y-6 max-w-2xl">
        <button
          type="button"
          onClick={goBack}
          className="inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ArrowLeft className="size-4" />
          Lending
        </button>

        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">{name}</h1>
            {closed ? (
              <Badge variant="secondary">Closed</Badge>
            ) : (
              <Badge className="bg-green-600/10 text-green-600">Active</Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Lent {formatRupees(lending.amount)} on {formatDate(lending.lent_on)} at{" "}
            {formatRate(lending.interest_rate)} a year
            {lending.closed_on && `. Closed on ${formatDate(lending.closed_on)}.`}
          </p>
        </div>

        {lending.note && (
          <p className="rounded-lg bg-muted px-3 py-2.5 text-[13px] text-muted-foreground">
            {lending.note}
          </p>
        )}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard
            label="Capital Out"
            value={formatRupees(out)}
            sub={
              closed
                ? "fully returned"
                : out < lending.amount
                  ? `of ${formatRupees(lending.amount)}`
                  : "nothing returned yet"
            }
          />
          <StatCard
            label="Interest Per Month"
            value={formatRupees(closed ? 0 : monthlyInterest(out, lending.interest_rate))}
            sub={closed ? "stopped" : `${formatRate(lending.interest_rate)} a year`}
          />
          <StatCard
            label="Interest Received"
            value={formatRupees(received)}
            valueClassName="text-green-600"
            sub={`over ${countLabel(entries.length, "month")}`}
          />
          <StatCard
            label="Interest Pending"
            value={formatRupees(pending)}
            valueClassName={pending > 0 ? "text-amber-600" : undefined}
            sub={pending > 0 ? "not yet paid" : "all paid up"}
          />
        </div>

        {!closed && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={saving} onClick={() => setRepaymentOpen(true)}>
              Record capital returned
            </Button>
            <Button variant="outline" disabled={saving} onClick={() => setCloseOpen(true)}>
              Close lending
            </Button>
          </div>
        )}

        <section className="space-y-3">
          <h2 className={sectionTitle}>Interest by month</h2>
          {entries.length > 0 ? (
            <div className="space-y-2">
              {[...entries].reverse().map((entry) => (
                <InterestRow
                  key={entry.month}
                  entry={entry}
                  title={formatMonth(entry.month)}
                  meta={`on ${formatRupees(entry.balance)}`}
                  disabled={saving}
                  onMarkPaid={() => void markPaid(lending.id, entry.month)}
                  onPartPaid={() => setPayingMonth(entry.month)}
                  onUndo={() => void undoPayments(lending.id, entry.month)}
                />
              ))}
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No interest months on this lending.
            </p>
          )}
        </section>

        <section className="space-y-3">
          <h2 className={sectionTitle}>Capital</h2>
          <div className="space-y-2">
            {[...capitalRows].reverse().map(({ repaymentId, ...row }) => (
              <Card key={row.key} className="gap-1.5 p-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-sm font-medium">{row.title}</span>
                  <span className="font-mono text-sm font-semibold whitespace-nowrap">
                    {formatRupees(row.amount)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <span className="text-xs text-muted-foreground">{row.meta}</span>
                  {repaymentId && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="ml-auto text-muted-foreground"
                      disabled={saving}
                      onClick={() => void removeRepayment(repaymentId)}
                    >
                      Remove
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </section>

        {others.length > 0 && (
          <section className="space-y-3">
            <h2 className={sectionTitle}>Other lendings with {name}</h2>
            <div className="space-y-2">
              {others.map((other) => (
                <LendingCard
                  key={other.id}
                  lending={other}
                  data={data}
                  currentMonth={currentMonth}
                  onOpen={() => navigate(`/lending/${other.id}`)}
                />
              ))}
            </div>
          </section>
        )}

        <div className="border-t pt-4">
          <Button variant="destructive" size="sm" disabled={saving} onClick={handleDelete}>
            <Trash2 className="h-4 w-4 mr-1" />
            Delete lending
          </Button>
        </div>
      </div>

      <InterestPaymentDialog
        entry={payingEntry}
        personName={name}
        onOpenChange={(open) => {
          if (!open) setPayingMonth(null)
        }}
        onSave={(amount) =>
          payingMonth
            ? addPayment(lending.id, payingMonth, amount)
            : Promise.resolve(false)
        }
      />

      <CapitalRepaymentDialog
        open={repaymentOpen}
        onOpenChange={setRepaymentOpen}
        lending={lending}
        data={data}
        today={today}
        onSave={(amount, repaidOn) => addRepayment(lending.id, amount, repaidOn)}
      />

      <CloseLendingDialog
        open={closeOpen}
        onOpenChange={setCloseOpen}
        lending={lending}
        data={data}
        today={today}
        currentMonth={currentMonth}
        onSave={(closedOn, includeClosingMonth) =>
          closeLending(lending.id, closedOn, includeClosingMonth)
        }
      />
    </>
  )
}
