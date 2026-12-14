import { addMonths, formatRupees, monthKey } from "@/lib/lending-utils"
import type { MonthKey } from "@/types/lending"

// Net new money: what went into stocks and mutual funds in a month, minus
// what came back out. It is worked out from two holdings snapshots, one
// before the month and one inside it:
//
//   net new money = rise in cost held − profit booked from sales
//
// A purchase raises cost held by what was paid. A sale lowers it by the cost
// of what was sold and brings in that cost plus the profit. So purchases
// minus sale proceeds is the change in cost held minus the profit.

/** Cost held in one half (stocks or mutual funds) on one day. null = cannot be known. */
export interface CostPoint {
  date: string
  cost: number | null
}

/**
 * Why a half has no number: no snapshot before the month, nothing synced
 * inside it, or a snapshot whose cost cannot be read.
 */
export type FlowGap = "no-start" | "no-sync" | "no-cost"

/** Profit booked from sales on one day. A loss is negative. */
export interface BookedDay {
  date: string
  stocks: number
  funds: number
}

/** One half of a month. The numbers are null exactly when `gap` is set. */
export interface SleeveFlow {
  net: number | null
  costChange: number | null
  booked: number | null
  /** Date of the snapshot the month was measured up to. */
  upTo: string | null
  gap: FlowGap | null
}

export interface FlowPoints {
  stockStart: CostPoint | null
  stockEnd: CostPoint | null
  fundStart: CostPoint | null
  fundEnd: CostPoint | null
}

/** Totals are null unless both halves are known. */
export interface MonthFlow {
  stocks: SleeveFlow
  funds: SleeveFlow
  net: number | null
  costChange: number | null
  booked: number | null
  upTo: string | null
}

const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
]

function round2(amount: number): number {
  return Math.round(amount * 100) / 100
}

export function lastDayOfMonth(month: MonthKey): string {
  const [year, monthNumber] = month.split("-").map(Number)
  // Day 0 of the following month is the last day of this one.
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  return `${month}-${String(days).padStart(2, "0")}`
}

// ---------- Cost held ----------

/** A number, or text holding one. Anything else, including null, is not a number. */
function readNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/**
 * Quantity times average price over every entry. One entry that cannot be
 * read makes the whole cost unknown: a total that leaves a holding out
 * would look like money taken out.
 */
function costOf(
  entries: Record<string, unknown>,
  quantityKey: string,
  priceAllowed: (price: number) => boolean,
): number | null {
  let total = 0
  for (const entry of Object.values(entries)) {
    if (!isRecord(entry)) return null
    const quantity = readNumber(entry[quantityKey])
    const price = readNumber(entry.avg_price)
    if (quantity === null || quantity < 0 || price === null || !priceAllowed(price)) {
      return null
    }
    total += quantity * price
  }
  return round2(total)
}

/**
 * Cost of the stocks in one snapshot's `stock_holdings`. A snapshot with no
 * stock holdings means none were held: the sync saves no snapshot at all
 * when it cannot read them.
 */
export function stockCost(holdings: unknown): number | null {
  if (holdings === null || holdings === undefined) return 0
  if (!isRecord(holdings)) return null
  return costOf(holdings, "qty", (price) => price >= 0)
}

/**
 * Cost of the mutual funds in one snapshot's `mf_units`. Snapshots from
 * before mid-July 2026 hold a plain unit count with no buy price; their
 * cost cannot be known.
 */
export function fundCost(units: unknown): number | null {
  if (!isRecord(units)) return null
  return costOf(units, "units", (price) => price > 0)
}

// ---------- Net new money ----------

const UNKNOWN = { net: null, costChange: null, booked: null }

/**
 * One half of a month, measured from `start` to `end`. `booked` may hold
 * days outside that span; only days after the start snapshot, up to and
 * including the end snapshot, are counted.
 */
export function sleeveFlow(
  start: CostPoint | null,
  end: CostPoint | null,
  booked: { date: string; amount: number }[],
): SleeveFlow {
  const upTo = end?.date ?? null
  if (!start) return { ...UNKNOWN, upTo, gap: "no-start" }
  if (!end || end.date <= start.date) return { ...UNKNOWN, upTo, gap: "no-sync" }
  if (start.cost === null || end.cost === null) return { ...UNKNOWN, upTo, gap: "no-cost" }

  const costChange = round2(end.cost - start.cost)
  const profit = round2(
    booked
      .filter((day) => day.date > start.date && day.date <= end.date)
      .reduce((total, day) => total + day.amount, 0),
  )
  return { net: round2(costChange - profit), costChange, booked: profit, upTo, gap: null }
}

export function monthFlow(points: FlowPoints, booked: BookedDay[]): MonthFlow {
  const stocks = sleeveFlow(
    points.stockStart,
    points.stockEnd,
    booked.map((day) => ({ date: day.date, amount: day.stocks })),
  )
  const funds = sleeveFlow(
    points.fundStart,
    points.fundEnd,
    booked.map((day) => ({ date: day.date, amount: day.funds })),
  )
  const both = (a: number | null, b: number | null) =>
    a === null || b === null ? null : round2(a + b)
  return {
    stocks,
    funds,
    net: both(stocks.net, funds.net),
    costChange: both(stocks.costChange, funds.costChange),
    booked: both(stocks.booked, funds.booked),
    upTo: stocks.upTo ?? funds.upTo,
  }
}

/**
 * The first month that can be measured: the one after the first snapshot,
 * since a month needs a snapshot from before it began.
 */
export function earliestFlowMonth(
  firstSnapshotDate: string | null,
  currentMonth: MonthKey,
): MonthKey {
  if (!firstSnapshotDate) return currentMonth
  const next = addMonths(monthKey(firstSnapshotDate), 1)
  return next < currentMonth ? next : currentMonth
}

// ---------- Wording ----------

/** Whole rupees, with the minus sign in front of the rupee sign. */
export function formatFlow(amount: number): string {
  const rupees = Math.round(amount)
  return (rupees < 0 ? "−" : "") + formatRupees(Math.abs(rupees))
}

function formatDayMonth(date: string): string {
  const [, monthNumber, day] = date.split("-").map(Number)
  return `${day} ${MONTH_SHORT[monthNumber - 1]}`
}

// Each reason alone, and as it reads after "Stocks: " or "Mutual funds: ".
const GAP_REASON: Record<FlowGap, { alone: string; after: string }> = {
  "no-start": {
    alone: "No snapshot before this month to measure from.",
    after: "no snapshot before this month to measure from.",
  },
  "no-sync": {
    alone: "Kite was not synced in this month.",
    after: "nothing was synced in this month.",
  },
  "no-cost": {
    alone: "Buy prices were not saved for this month.",
    after: "buy prices were not saved for this month.",
  },
}

/** One line under the numbers: how they were reached, or why one is missing. */
export function flowStatus(
  flow: MonthFlow,
  month: MonthKey,
  currentMonth: MonthKey,
): string {
  const stockGap = flow.stocks.gap
  const fundGap = flow.funds.gap
  if (stockGap && stockGap === fundGap) return GAP_REASON[stockGap].alone
  if (stockGap || fundGap) {
    return [
      stockGap && `Stocks: ${GAP_REASON[stockGap].after}`,
      fundGap && `Mutual funds: ${GAP_REASON[fundGap].after}`,
    ]
      .filter(Boolean)
      .join(" ")
  }

  const change = Math.round(flow.costChange ?? 0)
  const booked = Math.round(flow.booked ?? 0)
  const parts = [
    change === 0
      ? "Cost held unchanged"
      : `Cost held ${change > 0 ? "up" : "down"} ${formatRupees(Math.abs(change))}`,
    // Not "nothing sold": a sale at cost, or one the sync missed, books nothing too.
    booked === 0
      ? "no profit booked"
      : `${booked > 0 ? "profit" : "loss"} booked ${formatRupees(Math.abs(booked))}`,
  ]
  if (flow.upTo) {
    parts.push(`${month === currentMonth ? "as of" : "up to"} ${formatDayMonth(flow.upTo)}`)
  }
  return parts.join(" · ")
}
