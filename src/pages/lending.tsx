import { useState, type ReactNode } from "react"
import { useNavigate, useSearchParams } from "react-router"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { SegmentedControl } from "@/components/ui/segmented-control"
import { InterestPaymentDialog } from "@/components/lending/interest-payment-dialog"
import { InterestRow } from "@/components/lending/interest-row"
import { LendingCard } from "@/components/lending/lending-card"
import { LendingDialog } from "@/components/lending/lending-dialog"
import { LoadFailed } from "@/components/lending/load-failed"
import { MonthStepper } from "@/components/lending/month-stepper"
import { MonthSummary } from "@/components/lending/month-summary"
import { StatCard } from "@/components/lending/stat-card"
import { useLending } from "@/hooks/use-lending"
import {
  capitalOut,
  countLabel,
  earliestMonth,
  formatDate,
  formatMonth,
  formatRate,
  formatRupees,
  interestEntry,
  monthKey,
  monthlyInterest,
  monthTotals,
  overdueEntries,
} from "@/lib/lending-utils"
import type {
  InterestEntry,
  Lending,
  LendingData,
  LendingFormData,
  MonthKey,
} from "@/types/lending"

type Tab = "monthly" | "lendings"

const TABS: { value: Tab; label: string }[] = [
  { value: "monthly", label: "Monthly" },
  { value: "lendings", label: "Lendings" },
]

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

const sectionTitle =
  "text-sm font-semibold tracking-wider text-muted-foreground uppercase"

export function LendingPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const {
    data,
    loading,
    failed,
    retry,
    saving,
    today,
    currentMonth,
    createLending,
    markPaid,
    addPayment,
    undoPayments,
  } = useLending()

  const [newOpen, setNewOpen] = useState(false)
  const [paying, setPaying] = useState<{ lendingId: string; month: MonthKey } | null>(
    null,
  )

  // The tab and the month live in the URL, so a link or a reload lands on the
  // same view. Anything missing or out of range means "Monthly, this month".
  const earliest = earliestMonth(data, currentMonth)
  const tab: Tab = params.get("tab") === "lendings" ? "lendings" : "monthly"
  const requested = params.get("month") ?? ""
  const month =
    MONTH_PATTERN.test(requested) && requested >= earliest && requested <= currentMonth
      ? requested
      : currentMonth

  const show = (next: { tab?: Tab; month?: MonthKey }) => {
    const nextTab = next.tab ?? tab
    const nextMonth = next.month ?? month
    const query = new URLSearchParams()
    if (nextTab !== "monthly") query.set("tab", nextTab)
    if (nextMonth !== currentMonth) query.set("month", nextMonth)
    setParams(query, { replace: true })
  }

  const nameOf = (lending: Lending) =>
    data.people.find((person) => person.id === lending.person_id)?.name ?? ""
  const openLending = (lending: Lending) => navigate(`/lending/${lending.id}`)

  const payingLending = paying
    ? data.lendings.find((lending) => lending.id === paying.lendingId)
    : undefined
  const payingEntry =
    paying && payingLending
      ? interestEntry(payingLending, data, paying.month, currentMonth)
      : null

  const handleCreate = async (form: LendingFormData) => {
    const saved = await createLending(form)
    // Land on the month the money went out, where the new lending shows up.
    if (saved) show({ tab: "monthly", month: monthKey(form.lentOn) })
    return saved
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" />
      </div>
    )
  }

  if (failed) {
    return (
      <div className="space-y-6 max-w-2xl">
        <h1 className="text-2xl font-bold tracking-tight">Lending</h1>
        <LoadFailed onRetry={retry} />
      </div>
    )
  }

  const rowFor = (entry: InterestEntry, overdue: boolean) => (
    <InterestRow
      key={`${entry.lending.id}-${entry.month}`}
      entry={entry}
      title={nameOf(entry.lending)}
      meta={`${formatRupees(entry.balance)} at ${formatRate(entry.lending.interest_rate)}${
        overdue ? ` · ${formatMonth(entry.month)}` : ""
      }`}
      overdue={overdue}
      disabled={saving}
      onOpen={() => openLending(entry.lending)}
      onMarkPaid={() => void markPaid(entry.lending.id, entry.month)}
      onPartPaid={() => setPaying({ lendingId: entry.lending.id, month: entry.month })}
      onUndo={() => void undoPayments(entry.lending.id, entry.month)}
    />
  )

  return (
    <>
      <div className="space-y-6 max-w-2xl">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-tight">Lending</h1>
          <Button size="sm" onClick={() => setNewOpen(true)}>
            <Plus className="h-4 w-4 mr-1" />
            New Lending
          </Button>
        </div>

        {data.lendings.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground text-sm mb-4">
              No lendings yet. Add the money you have lent and track the
              interest each month.
            </p>
            <Button onClick={() => setNewOpen(true)}>
              <Plus className="h-4 w-4 mr-1" />
              Add your first lending
            </Button>
          </div>
        ) : (
          <>
            <SegmentedControl
              options={TABS}
              value={tab}
              onChange={(value) => show({ tab: value })}
            />
            {tab === "monthly" ? (
              <MonthlyTab
                data={data}
                month={month}
                earliest={earliest}
                currentMonth={currentMonth}
                onMonthChange={(value) => show({ month: value })}
                renderRow={rowFor}
                nameOf={nameOf}
                onOpen={openLending}
              />
            ) : (
              <LendingsTab
                data={data}
                currentMonth={currentMonth}
                onOpen={openLending}
              />
            )}
          </>
        )}
      </div>

      <LendingDialog
        open={newOpen}
        onOpenChange={setNewOpen}
        data={data}
        today={today}
        currentMonth={currentMonth}
        onSave={handleCreate}
      />

      <InterestPaymentDialog
        entry={payingEntry}
        personName={payingLending ? nameOf(payingLending) : ""}
        onOpenChange={(open) => {
          if (!open) setPaying(null)
        }}
        onSave={(amount) =>
          paying
            ? addPayment(paying.lendingId, paying.month, amount)
            : Promise.resolve(false)
        }
      />
    </>
  )
}

function MonthlyTab({
  data,
  month,
  earliest,
  currentMonth,
  onMonthChange,
  renderRow,
  nameOf,
  onOpen,
}: {
  data: LendingData
  month: MonthKey
  earliest: MonthKey
  currentMonth: MonthKey
  onMonthChange: (month: MonthKey) => void
  renderRow: (entry: InterestEntry, overdue: boolean) => ReactNode
  nameOf: (lending: Lending) => string
  onOpen: (lending: Lending) => void
}) {
  const totals = monthTotals(data, month, currentMonth)
  // Interest still unpaid from earlier months is shown only on the current month.
  const overdue = month === currentMonth ? overdueEntries(data, currentMonth) : []
  const overdueTotal = overdue.reduce((total, entry) => total + entry.left, 0)
  const paidCount = totals.entries.filter((entry) => entry.status === "paid").length

  return (
    <>
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <MonthStepper
            month={month}
            earliest={earliest}
            current={currentMonth}
            onChange={onMonthChange}
          />
          {month !== currentMonth && (
            <button
              type="button"
              className="text-xs font-medium text-primary hover:underline"
              onClick={() => onMonthChange(currentMonth)}
            >
              Back to this month
            </button>
          )}
        </div>
        <MonthSummary totals={totals} />
      </div>

      {overdue.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className={`${sectionTitle} text-amber-600`}>Overdue</h2>
            <span className="font-mono text-xs text-amber-600">
              {formatRupees(overdueTotal)}
            </span>
          </div>
          <div className="space-y-2">
            {overdue.map((entry) => renderRow(entry, true))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className={sectionTitle}>Interest for {formatMonth(month)}</h2>
          {totals.entries.length > 0 && (
            <span className="text-xs text-muted-foreground">
              {paidCount} of {totals.entries.length} paid
            </span>
          )}
        </div>
        {totals.entries.length > 0 ? (
          <div className="space-y-2">
            {totals.entries.map((entry) => renderRow(entry, false))}
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No interest was due in {formatMonth(month)}.
          </p>
        )}
      </section>

      {totals.lent.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className={sectionTitle}>Lent in {formatMonth(month)}</h2>
            <span className="font-mono text-xs text-muted-foreground">
              {formatRupees(totals.outgoing)}
            </span>
          </div>
          <div className="space-y-2">
            {totals.lent.map((lending) => (
              <Card key={lending.id} className="gap-1.5 p-3">
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onOpen(lending)}
                    className="min-w-0 truncate rounded-sm text-sm font-medium outline-none hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {nameOf(lending)}
                  </button>
                  <span className="font-mono text-sm font-semibold whitespace-nowrap">
                    {formatRupees(lending.amount)}
                  </span>
                </div>
                <span className="text-xs text-muted-foreground">
                  {formatDate(lending.lent_on)} · {formatRate(lending.interest_rate)} a
                  year
                </span>
              </Card>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

function LendingsTab({
  data,
  currentMonth,
  onOpen,
}: {
  data: LendingData
  currentMonth: MonthKey
  onOpen: (lending: Lending) => void
}) {
  const active = data.lendings.filter((lending) => !lending.closed_on)
  const closed = data.lendings.filter((lending) => lending.closed_on)
  const peopleCount = new Set(active.map((lending) => lending.person_id)).size
  const out = active.reduce((total, lending) => total + capitalOut(lending, data), 0)
  const perMonth = active.reduce(
    (total, lending) =>
      total + monthlyInterest(capitalOut(lending, data), lending.interest_rate),
    0,
  )

  const list = (lendings: Lending[]) => (
    <div className="space-y-2">
      {lendings.map((lending) => (
        <LendingCard
          key={lending.id}
          lending={lending}
          data={data}
          currentMonth={currentMonth}
          onOpen={() => onOpen(lending)}
        />
      ))}
    </div>
  )

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <StatCard
          label="Capital Out Now"
          value={formatRupees(out)}
          sub={`${countLabel(active.length, "lending")} with ${countLabel(peopleCount, "person", "people")}`}
        />
        <StatCard
          label="Interest Per Month"
          value={formatRupees(perMonth)}
          sub="at today's balances"
        />
      </div>

      <section className="space-y-3">
        <h2 className={sectionTitle}>Active</h2>
        {active.length > 0 ? (
          list(active)
        ) : (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No active lendings.
          </p>
        )}
      </section>

      {closed.length > 0 && (
        <section className="space-y-3">
          <h2 className={sectionTitle}>Closed</h2>
          {list(closed)}
        </section>
      )}
    </>
  )
}
