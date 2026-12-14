import { supabase } from "./supabase"
import {
  fundCost,
  lastDayOfMonth,
  stockCost,
  type BookedDay,
  type CostPoint,
  type FlowPoints,
} from "./investment-flow-utils"
import { addMonths } from "./lending-utils"
import type { MonthKey } from "@/types/lending"

export interface MonthFlowData {
  /** Date of the user's first holdings snapshot; null when there is none. */
  firstSnapshotDate: string | null
  points: FlowPoints
  /** Profit booked on each day between the earliest start and the latest end. */
  booked: BookedDay[]
}

// The API returns at most this many rows for one request.
const MAX_ROWS = 1000

type Sleeve = "stock_holdings" | "mf_units"

/**
 * Cost held in one half as of the latest snapshot dated on or before
 * `onOrBefore`.
 *
 * For stocks any snapshot counts, and one with no stock holdings means none
 * were held. For mutual funds only snapshots that have fund data count: an
 * empty one can also mean the fund call failed that day.
 */
async function fetchCostPoint(
  userId: string,
  sleeve: Sleeve,
  onOrBefore: string,
): Promise<CostPoint | null> {
  let query = supabase
    .from("kite_holdings_snapshots")
    .select(`snapshot_date, ${sleeve}`)
    .eq("user_id", userId)
    .lte("snapshot_date", onOrBefore)
  if (sleeve === "mf_units") query = query.not("mf_units", "is", null)

  const { data, error } = await query
    .order("snapshot_date", { ascending: false })
    .limit(1)
  if (error) throw error
  const row = (data?.[0] ?? null) as Record<string, unknown> | null
  if (!row) return null
  return {
    date: row.snapshot_date as string,
    cost: sleeve === "mf_units" ? fundCost(row.mf_units) : stockCost(row.stock_holdings),
  }
}

async function fetchFirstSnapshotDate(userId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("kite_holdings_snapshots")
    .select("snapshot_date")
    .eq("user_id", userId)
    .order("snapshot_date", { ascending: true })
    .limit(1)
  if (error) throw error
  return (data?.[0]?.snapshot_date as string | undefined) ?? null
}

/** An amount column: empty means nothing booked that day. */
function amount(value: unknown): number {
  if (value === null || value === undefined) return 0
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) throw new Error("Could not read a booked profit amount")
  return parsed
}

/** Profit booked on each day after `after`, up to and including `upTo`. */
async function fetchBooked(
  userId: string,
  after: string,
  upTo: string,
): Promise<BookedDay[]> {
  const { data, error } = await supabase
    .from("investment_logs")
    .select("logged_date, realised_stock_pnl, realised_mf_pnl")
    .eq("user_id", userId)
    .gt("logged_date", after)
    .lte("logged_date", upTo)
    .order("logged_date", { ascending: true })
  if (error) throw error
  const rows = (data ?? []) as Record<string, unknown>[]
  // One row per day, so this takes a gap of years between two snapshots.
  // Fail rather than add up part of the days.
  if (rows.length >= MAX_ROWS) throw new Error("Too many days between snapshots to read")
  return rows.map((row) => ({
    date: row.logged_date as string,
    stocks: amount(row.realised_stock_pnl),
    funds: amount(row.realised_mf_pnl),
  }))
}

/**
 * What is needed to work out one month's net new money: the cost held at
 * the last snapshot before the month and at the last one inside it, for
 * stocks and for mutual funds, and the profit booked in between. Throws if
 * any part cannot be read; a partial answer would give a wrong number.
 */
export async function fetchMonthFlowData(
  userId: string,
  month: MonthKey,
): Promise<MonthFlowData> {
  const endBoundary = lastDayOfMonth(month)
  const startBoundary = lastDayOfMonth(addMonths(month, -1))

  const [firstSnapshotDate, stockStart, stockEnd, fundStart, fundEnd] = await Promise.all([
    fetchFirstSnapshotDate(userId),
    fetchCostPoint(userId, "stock_holdings", startBoundary),
    fetchCostPoint(userId, "stock_holdings", endBoundary),
    fetchCostPoint(userId, "mf_units", startBoundary),
    fetchCostPoint(userId, "mf_units", endBoundary),
  ])

  const starts = [stockStart, fundStart].flatMap((point) => (point ? [point.date] : []))
  const ends = [stockEnd, fundEnd].flatMap((point) => (point ? [point.date] : []))
  const booked =
    starts.length > 0 && ends.length > 0
      ? await fetchBooked(userId, starts.sort()[0], ends.sort().at(-1) as string)
      : []

  return {
    firstSnapshotDate,
    points: { stockStart, stockEnd, fundStart, fundEnd },
    booked,
  }
}
