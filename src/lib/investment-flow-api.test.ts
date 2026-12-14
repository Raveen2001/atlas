import { beforeEach, describe, expect, it, vi } from "vitest"

type Row = Record<string, unknown>

// A stand-in for the Supabase client, with just the filters these reads use.
const fake = vi.hoisted(() => {
  const state = {
    tables: {} as Record<string, Record<string, unknown>[]>,
    requests: 0,
    failOnRequest: 0,
  }

  function from(table: string) {
    let rows = [...(state.tables[table] ?? [])]
    let limit = Infinity
    const keep = (test: (row: Record<string, unknown>) => boolean) => {
      rows = rows.filter(test)
      return query
    }
    const query = {
      select: () => query,
      eq: (column: string, value: unknown) => keep((row) => row[column] === value),
      lte: (column: string, value: string) => keep((row) => String(row[column]) <= value),
      gt: (column: string, value: string) => keep((row) => String(row[column]) > value),
      not(column: string, operator: string, value: unknown) {
        if (operator !== "is" || value !== null) throw new Error("fake: unsupported not()")
        return keep((row) => row[column] !== null && row[column] !== undefined)
      },
      order(column: string, options?: { ascending?: boolean }) {
        const direction = options?.ascending === false ? -1 : 1
        rows.sort((a, b) =>
          a[column] === b[column] ? 0 : String(a[column]) < String(b[column]) ? -direction : direction,
        )
        return query
      },
      limit(count: number) {
        limit = count
        return query
      },
      then<T>(resolve: (result: unknown) => T) {
        state.requests += 1
        if (state.requests === state.failOnRequest) {
          return Promise.resolve({ data: null, error: { code: "XX000", message: "boom" } }).then(resolve)
        }
        return Promise.resolve({ data: rows.slice(0, limit), error: null }).then(resolve)
      },
    }
    return query
  }

  return { state, supabase: { from } }
})

vi.mock("./supabase", () => ({ supabase: fake.supabase }))

import { fetchMonthFlowData } from "./investment-flow-api"

const stock = (qty: number) => ({ A: { qty, avg_price: 100, last_price: 120, close_price: 118 } })
const fund = (units: number) => ({ F: { units, avg_price: 20 } })

function snapshot(user_id: string, snapshot_date: string, stock_holdings: unknown, mf_units: unknown): Row {
  return { id: `${user_id}-${snapshot_date}`, user_id, snapshot_date, stock_holdings, mf_units }
}

function log(logged_date: string, realised_stock_pnl: unknown, realised_mf_pnl: unknown): Row {
  return { id: logged_date, user_id: "user-1", logged_date, pnl_amount: "0.00", realised_stock_pnl, realised_mf_pnl }
}

beforeEach(() => {
  fake.state.requests = 0
  fake.state.failOnRequest = 0
  fake.state.tables = {
    kite_holdings_snapshots: [
      snapshot("user-1", "2026-12-01", stock(30), fund(200)),
      snapshot("user-1", "2026-07-14", stock(10), { F: 5 }), // old format: units only
      snapshot("user-1", "2026-11-28", stock(30), null), // mutual fund call failed that day
      snapshot("user-1", "2026-10-30", stock(10), fund(100)),
      snapshot("user-1", "2026-12-12", null, fund(250)), // every stock sold
      snapshot("user-1", "2026-11-27", stock(20), fund(150)),
      snapshot("user-2", "2026-12-20", stock(999), fund(999)),
    ],
    investment_logs: [
      log("2026-12-13", "9999.00", "9999.00"),
      log("2026-11-27", "111.00", "0.00"),
      log("2026-12-03", "1000.00", "250.00"),
      log("2026-11-28", "500.00", null),
      log("2026-12-12", null, "40.00"),
      { ...log("2026-12-05", "7777.00", "7777.00"), user_id: "user-2" },
    ],
  }
})

describe("fetchMonthFlowData", () => {
  it("measures December from the last snapshot before it to the last one in it", async () => {
    const { points } = await fetchMonthFlowData("user-1", "2026-12")
    expect(points.stockStart).toEqual({ date: "2026-11-28", cost: 3000 })
    expect(points.stockEnd).toEqual({ date: "2026-12-12", cost: 0 }) // no stocks held
    expect(points.fundEnd).toEqual({ date: "2026-12-12", cost: 5000 })
  })

  it("uses the latest snapshot that has mutual fund data", async () => {
    const { points } = await fetchMonthFlowData("user-1", "2026-12")
    expect(points.fundStart).toEqual({ date: "2026-11-27", cost: 3000 })
  })

  it("measures a past month up to its own last snapshot", async () => {
    const { points } = await fetchMonthFlowData("user-1", "2026-11")
    expect(points.stockStart?.date).toBe("2026-10-30")
    expect(points.stockEnd).toEqual({ date: "2026-11-28", cost: 3000 })
    expect(points.fundEnd?.date).toBe("2026-11-27")
  })

  it("returns the profit booked between the earliest start and the latest end", async () => {
    const { booked } = await fetchMonthFlowData("user-1", "2026-12")
    expect(booked).toEqual([
      { date: "2026-11-28", stocks: 500, funds: 0 },
      { date: "2026-12-03", stocks: 1000, funds: 250 },
      { date: "2026-12-12", stocks: 0, funds: 40 },
    ])
  })

  it("marks old-format fund snapshots as unknown cost", async () => {
    const { points } = await fetchMonthFlowData("user-1", "2026-08")
    expect(points.fundStart).toEqual({ date: "2026-07-14", cost: null })
  })

  it("reports the first snapshot date, and nothing at all for a new user", async () => {
    expect((await fetchMonthFlowData("user-1", "2026-12")).firstSnapshotDate).toBe("2026-07-14")
    expect(await fetchMonthFlowData("user-3", "2026-12")).toEqual({
      firstSnapshotDate: null,
      points: { stockStart: null, stockEnd: null, fundStart: null, fundEnd: null },
      booked: [],
    })
  })

  it("never reads another user's rows", async () => {
    expect((await fetchMonthFlowData("user-1", "2026-12")).points.stockEnd?.date).toBe("2026-12-12")
  })

  it("fails as a whole when any read fails", async () => {
    fake.state.failOnRequest = 3
    await expect(fetchMonthFlowData("user-1", "2026-12")).rejects.toMatchObject({ message: "boom" })
  })

  it("fails rather than count an amount it cannot read as nothing", async () => {
    fake.state.tables.investment_logs.push(log("2026-12-04", "n/a", null))
    await expect(fetchMonthFlowData("user-1", "2026-12")).rejects.toThrow("Could not read")
  })

  it("fails rather than add up only part of the days", async () => {
    // More days between two snapshots than one request returns.
    fake.state.tables.kite_holdings_snapshots = [
      snapshot("user-1", "2020-01-01", stock(10), fund(100)),
      snapshot("user-1", "2026-12-12", stock(20), fund(100)),
    ]
    fake.state.tables.investment_logs = Array.from({ length: 1000 }, (_, index) => {
      const day = new Date(Date.UTC(2020, 0, 2 + index)).toISOString().slice(0, 10)
      return log(day, "1.00", null)
    })
    await expect(fetchMonthFlowData("user-1", "2026-12")).rejects.toThrow("Too many days")
  })

  it("fails as a whole when the booked profit cannot be read", async () => {
    fake.state.failOnRequest = 6 // five snapshot reads, then the logs
    await expect(fetchMonthFlowData("user-1", "2026-12")).rejects.toMatchObject({ message: "boom" })
  })
})
