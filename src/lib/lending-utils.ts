import { format } from "date-fns"
import type {
  InterestEntry,
  Lending,
  LendingData,
  LendingPerson,
  MonthKey,
  MonthTotals,
} from "@/types/lending"

// Months are "YYYY-MM" strings cut from "YYYY-MM-DD" date strings. A date
// string is never parsed into a Date to find its month: `new Date("2026-12-01")`
// is midnight UTC, which is still November in time zones behind UTC.

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

const rupeeFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 })

function sum<T>(items: T[], value: (item: T) => number): number {
  return items.reduce((total, item) => total + value(item), 0)
}

function latest(dates: string[]): string {
  return dates.reduce((max, date) => (date > max ? date : max))
}

// ---------- Months and formatting ----------

export function monthKey(date: string): MonthKey {
  return date.slice(0, 7)
}

export function monthStart(month: MonthKey): string {
  return `${month}-01`
}

export function addMonths(month: MonthKey, count: number): MonthKey {
  const [year, monthNumber] = month.split("-").map(Number)
  const index = year * 12 + (monthNumber - 1) + count
  const nextYear = String(Math.floor(index / 12)).padStart(4, "0")
  return `${nextYear}-${String((index % 12) + 1).padStart(2, "0")}`
}

/** Today's date on this device, as "yyyy-MM-dd". */
export function todayString(now: Date = new Date()): string {
  return format(now, "yyyy-MM-dd")
}

export function formatMonth(month: MonthKey): string {
  const [year, monthNumber] = month.split("-").map(Number)
  return `${MONTH_NAMES[monthNumber - 1]} ${year}`
}

export function formatDate(date: string): string {
  const [year, monthNumber, day] = date.split("-").map(Number)
  return format(new Date(year, monthNumber - 1, day), "MMM d, yyyy")
}

export function formatRupees(amount: number): string {
  return "₹" + rupeeFormat.format(amount)
}

export function formatRate(rate: number): string {
  return `${Number(rate.toFixed(3))}%`
}

/** "1 lending", "3 lendings", "2 people". */
export function countLabel(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}

/** Up to two initials for a person's avatar. */
export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0]?.toUpperCase() ?? "")
    .join("")
}

// ---------- Interest rules ----------

/**
 * One month's interest on `balance` at `ratePercent` per year, rounded half
 * up to a whole rupee. Integer arithmetic keeps exact halves exact: 42,000 at
 * 0.7% is 24.5 and must give 25, where floating point lands on 24.4999….
 */
export function monthlyInterest(balance: number, ratePercent: number): number {
  const n = Math.round(balance) * Math.round(ratePercent * 1000)
  return Math.floor((2 * n + 1_200_000) / 2_400_000)
}

function repaymentsOf(lending: Lending, data: LendingData) {
  return data.repayments.filter((r) => r.lending_id === lending.id)
}

function paymentsOf(lending: Lending, data: LendingData) {
  return data.payments.filter((p) => p.lending_id === lending.id)
}

/** Capital still out on the first day of `month`. */
export function balanceAtStart(
  lending: Lending,
  data: LendingData,
  month: MonthKey,
): number {
  const firstDay = monthStart(month)
  const returned = sum(
    repaymentsOf(lending, data).filter((r) => r.repaid_on < firstDay),
    (r) => r.amount,
  )
  return lending.amount - returned
}

/** Capital still out today. A closed lending has all of it back. */
export function capitalOut(lending: Lending, data: LendingData): number {
  if (lending.closed_on) return 0
  return lending.amount - sum(repaymentsOf(lending, data), (r) => r.amount)
}

/** The last month this lending earns interest, as far as `currentMonth`. */
function lastInterestMonth(lending: Lending, currentMonth: MonthKey): MonthKey {
  return lending.last_interest_month
    ? monthKey(lending.last_interest_month)
    : currentMonth
}

export function interestEntry(
  lending: Lending,
  data: LendingData,
  month: MonthKey,
  currentMonth: MonthKey,
): InterestEntry {
  const earnsInterest =
    month >= monthKey(lending.lent_on) &&
    month <= lastInterestMonth(lending, currentMonth)
  const balance = balanceAtStart(lending, data, month)
  const due = earnsInterest ? monthlyInterest(balance, lending.interest_rate) : 0
  const received = sum(
    paymentsOf(lending, data).filter((p) => monthKey(p.interest_month) === month),
    (p) => p.amount,
  )
  return {
    lending,
    month,
    balance,
    due,
    received,
    left: Math.max(0, due - received),
    status: received >= due ? "paid" : received > 0 ? "partial" : "unpaid",
  }
}

/** Every month this lending earns interest, oldest first. */
export function lendingEntries(
  lending: Lending,
  data: LendingData,
  currentMonth: MonthKey,
): InterestEntry[] {
  const entries: InterestEntry[] = []
  const last = lastInterestMonth(lending, currentMonth)
  for (let month = monthKey(lending.lent_on); month <= last; month = addMonths(month, 1)) {
    entries.push(interestEntry(lending, data, month, currentMonth))
  }
  return entries
}

export function monthTotals(
  data: LendingData,
  month: MonthKey,
  currentMonth: MonthKey,
): MonthTotals {
  const entries = data.lendings
    .map((lending) => interestEntry(lending, data, month, currentMonth))
    .filter((entry) => entry.due > 0)
  const lent = data.lendings.filter((lending) => monthKey(lending.lent_on) === month)
  return {
    incoming: sum(entries, (entry) => entry.due),
    // Every payment for the month counts, even beyond what was due, so money
    // already recorded never drops out when a due amount is lowered later.
    realised: sum(
      data.payments.filter((p) => monthKey(p.interest_month) === month),
      (p) => p.amount,
    ),
    // Added up lending by lending. Incoming minus realised would let one
    // lending's overpayment hide what another still owes.
    pending: sum(entries, (entry) => entry.left),
    outgoing: sum(lent, (lending) => lending.amount),
    entries,
    lent,
  }
}

/** Share of a month's interest that has come in, as a whole percent from 0 to 100. */
export function collectedPercent(totals: MonthTotals): number {
  if (totals.incoming <= 0) return 0
  const collected = totals.incoming - totals.pending
  return Math.max(0, Math.min(100, Math.round((collected / totals.incoming) * 100)))
}

/** Interest from before the current month that is not fully paid, oldest first. */
export function overdueEntries(
  data: LendingData,
  currentMonth: MonthKey,
): InterestEntry[] {
  return data.lendings
    .flatMap((lending) => lendingEntries(lending, data, currentMonth))
    .filter((entry) => entry.month < currentMonth && entry.left > 0)
    .sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : 0))
}

/** The earliest month there is anything to show. */
export function earliestMonth(data: LendingData, currentMonth: MonthKey): MonthKey {
  return data.lendings.reduce((earliest, lending) => {
    const month = monthKey(lending.lent_on)
    return month < earliest ? month : earliest
  }, currentMonth)
}

/** Interest months of a lending made on `lentOn` that fall before the current month. */
export function monthsBefore(lentOn: string, currentMonth: MonthKey): MonthKey[] {
  const months: MonthKey[] = []
  for (let month = monthKey(lentOn); month < currentMonth; month = addMonths(month, 1)) {
    months.push(month)
  }
  return months
}

// ---------- Form input ----------

// Largest amount a form accepts: ten digits, a little under ₹1,000 crore.
const MAX_AMOUNT_DIGITS = 10

/**
 * The whole rupees in whatever was typed or pasted into an amount field, as
 * digits only. Anything after a decimal point is dropped, so "1500.50" is
 * 1500 and not 150050.
 */
export function amountDigits(text: string): string {
  return text
    .split(".")[0]
    .replace(/\D/g, "")
    .replace(/^0+/, "")
    .slice(0, MAX_AMOUNT_DIGITS)
}

/** No lending in this app is older than this; an earlier date is a mistyped year. */
export const EARLIEST_LENT_ON = "2000-01-01"

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/** Blank is an error so an empty field is not treated as 0%. Zero is allowed. */
export function interestRateError(rateText: string): string | null {
  if (rateText.trim() === "") return "Enter the interest rate."
  const rate = Number(rateText)
  if (!Number.isFinite(rate) || rate < 0) return "Enter the interest rate."
  return null
}

export function lentOnError(lentOn: string, today: string): string | null {
  if (!DATE_PATTERN.test(lentOn) || lentOn > today) {
    return "Pick the date you lent the money. It cannot be in the future."
  }
  if (lentOn < EARLIEST_LENT_ON) return "Check the year in the date you lent the money."
  return null
}

// ---------- People ----------

export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ")
}

export function findPerson(
  people: LendingPerson[],
  name: string,
): LendingPerson | undefined {
  const wanted = normalizeName(name).toLowerCase()
  return people.find((person) => normalizeName(person.name).toLowerCase() === wanted)
}

// ---------- Capital actions ----------

export function repaymentError(
  lending: Lending,
  data: LendingData,
  amount: number,
  repaidOn: string,
  today: string,
): string | null {
  if (!(amount > 0)) return "Enter the amount returned."
  if (amount >= capitalOut(lending, data)) {
    return "That is the full amount. Use Close lending instead."
  }
  if (!repaidOn || repaidOn < lending.lent_on || repaidOn > today) {
    return "Pick a date between the day you lent and today."
  }
  return null
}

/**
 * A lending cannot close before anything already recorded against it: the
 * day it was lent, its latest capital repayment, or its latest paid month.
 */
export function earliestCloseDate(lending: Lending, data: LendingData): string {
  return latest([
    lending.lent_on,
    ...repaymentsOf(lending, data).map((r) => r.repaid_on),
    ...paymentsOf(lending, data).map((p) => p.interest_month),
  ])
}

export function closeError(
  lending: Lending,
  data: LendingData,
  closedOn: string,
  today: string,
): string | null {
  const earliest = earliestCloseDate(lending, data)
  if (!closedOn || closedOn < earliest || closedOn > today) {
    return `Pick a date from ${formatDate(earliest)} to today.`
  }
  return null
}

/** First day of the last month that earns interest on a lending closed on `closedOn`. */
export function lastInterestMonthFor(
  closedOn: string,
  includeClosingMonth: boolean,
): string {
  const closingMonth = monthKey(closedOn)
  return monthStart(includeClosingMonth ? closingMonth : addMonths(closingMonth, -1))
}

/** Interest already received for the closing month means that month must stay due. */
export function mustIncludeClosingMonth(
  lending: Lending,
  data: LendingData,
  closedOn: string,
): boolean {
  const closingMonth = monthKey(closedOn)
  return paymentsOf(lending, data).some(
    (p) => monthKey(p.interest_month) === closingMonth,
  )
}
