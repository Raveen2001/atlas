import { describe, expect, it } from "vitest"
import {
  earliestFlowMonth,
  flowStatus,
  formatFlow,
  fundCost,
  lastDayOfMonth,
  monthFlow,
  sleeveFlow,
  stockCost,
  type BookedDay,
  type CostPoint,
  type FlowPoints,
} from "./investment-flow-utils"

const p = (date: string, cost: number | null): CostPoint => ({ date, cost })

// The December in the design: stocks 80,000, mutual funds 50,000.
const booked: BookedDay[] = [{ date: "2026-12-03", stocks: 10000, funds: 2500 }]
const points: FlowPoints = {
  stockStart: p("2026-11-28", 500000), stockEnd: p("2026-12-12", 590000),
  fundStart: p("2026-11-28", 200000), fundEnd: p("2026-12-12", 252500),
}

describe("cost held", () => {
  it("adds quantity times average price over every stock", () => {
    expect(stockCost({ INFY: { qty: 10, avg_price: 1500 }, TCS: { qty: 2, avg_price: 3500.5 } })).toBe(22001)
  })
  it("reads no stock holdings as nothing held", () => {
    expect(stockCost(null)).toBe(0)
    expect(stockCost({})).toBe(0)
  })
  it("reads numbers saved as text, and gives up on anything it cannot read", () => {
    expect(stockCost({ INFY: { qty: "10", avg_price: "1500" } })).toBe(15000)
    expect(stockCost({ INFY: { qty: 10 } })).toBeNull()
    expect(stockCost({ INFY: 10 })).toBeNull()
    expect(stockCost("oops")).toBeNull()
  })
  it("adds units times average price over every fund", () => {
    expect(fundCost({ INF1: { units: 100.5, avg_price: 20 }, INF2: { units: 10, avg_price: 55.25 } })).toBe(2562.5)
    expect(fundCost({})).toBe(0)
  })
  it("cannot know the cost of funds saved without a buy price", () => {
    expect(fundCost({ INF1: 100.5 })).toBeNull()                       // old format
    expect(fundCost({ INF1: { units: 100, avg_price: null } })).toBeNull()
    expect(fundCost(null)).toBeNull()
  })
})

describe("one half of the month", () => {
  it("is the rise in cost held minus the profit booked between the two snapshots", () => {
    // Sold shares that cost 40,000 for 50,000 and bought 80,000 of another.
    const flow = sleeveFlow(p("2026-11-28", 500000), p("2026-12-12", 540000), [
      { date: "2026-11-28", amount: 99999 },   // on the start day: before the window
      { date: "2026-12-03", amount: 10000 },
      { date: "2026-12-13", amount: 77777 },   // after the end snapshot
    ])
    expect(flow).toEqual({ net: 30000, costChange: 40000, booked: 10000, upTo: "2026-12-12", gap: null })
  })
  it("is negative when more came out than went in", () => {
    expect(sleeveFlow(p("2026-10-30", 300000), p("2026-11-28", 250000), []).net).toBe(-50000)
  })
  it("adds a booked loss back", () => {
    expect(sleeveFlow(p("2026-10-30", 100000), p("2026-11-28", 90000), [{ date: "2026-11-10", amount: -2000 }]).net).toBe(-8000)
  })
  it("rounds to paise", () => {
    expect(sleeveFlow(p("2026-10-30", 0.1), p("2026-11-28", 0.3), []).net).toBe(0.2)
  })
  it("is not available without a snapshot before the month", () => {
    expect(sleeveFlow(null, p("2026-12-12", 540000), [])).toEqual({ net: null, costChange: null, booked: null, upTo: "2026-12-12", gap: "no-start" })
  })
  it("is not available when nothing was synced in the month", () => {
    const same = p("2026-10-30", 300000)
    expect(sleeveFlow(same, same, []).gap).toBe("no-sync")
    expect(sleeveFlow(same, null, []).gap).toBe("no-sync")
  })
  it("is not available when either cost is unknown", () => {
    expect(sleeveFlow(p("2026-10-30", null), p("2026-11-28", 1), []).gap).toBe("no-cost")
    expect(sleeveFlow(p("2026-10-30", 1), p("2026-11-28", null), []).net).toBeNull()
  })
})

describe("the month", () => {
  it("adds stocks and mutual funds", () => {
    const flow = monthFlow(points, booked)
    expect(flow.stocks.net).toBe(80000)
    expect(flow.funds.net).toBe(50000)
    expect(flow).toMatchObject({ net: 130000, costChange: 142500, booked: 12500, upTo: "2026-12-12" })
  })
  it("has no total when one half is not available, and still shows the other", () => {
    const flow = monthFlow({ ...points, fundStart: p("2026-11-28", null) }, booked)
    expect(flow.net).toBeNull()
    expect(flow.costChange).toBeNull()
    expect(flow.stocks.net).toBe(80000)
    expect(flow.funds.gap).toBe("no-cost")
  })
})

describe("months and wording", () => {
  it("knows the last day of a month", () => {
    expect(lastDayOfMonth("2026-12")).toBe("2026-12-31")
    expect(lastDayOfMonth("2026-11")).toBe("2026-11-30")
    expect(lastDayOfMonth("2028-02")).toBe("2028-02-29")
    expect(lastDayOfMonth("2027-02")).toBe("2027-02-28")
  })
  it("starts the stepper at the month after the first snapshot", () => {
    expect(earliestFlowMonth("2026-07-14", "2026-12")).toBe("2026-08")
    expect(earliestFlowMonth("2026-12-02", "2026-12")).toBe("2026-12")
    expect(earliestFlowMonth(null, "2026-12")).toBe("2026-12")
  })
  it("writes money with a minus sign in front of the rupee sign", () => {
    expect(formatFlow(130000)).toBe("₹1,30,000")
    expect(formatFlow(-30000.4)).toBe("−₹30,000")
    expect(formatFlow(-0.2)).toBe("₹0")
  })
  it("sums the month up in one line", () => {
    expect(flowStatus(monthFlow(points, booked), "2026-12", "2026-12")).toBe(
      "Cost held up ₹1,42,500 · profit booked ₹12,500 · as of 12 Dec")
    const november = monthFlow({
      stockStart: p("2026-10-30", 300000), stockEnd: p("2026-11-28", 250000),
      fundStart: p("2026-10-30", 0), fundEnd: p("2026-11-28", 0),
    }, [{ date: "2026-11-10", stocks: -2000, funds: 0 }])
    expect(flowStatus(november, "2026-11", "2026-12")).toBe(
      "Cost held down ₹50,000 · loss booked ₹2,000 · up to 28 Nov")
    const quiet = monthFlow({ ...points, stockEnd: p("2026-12-12", 500000), fundEnd: p("2026-12-12", 200000) }, [])
    expect(flowStatus(quiet, "2026-12", "2026-12")).toBe("Cost held unchanged · no profit booked · as of 12 Dec")
  })
  it("says why a number is missing", () => {
    const none: FlowPoints = { stockStart: null, stockEnd: p("2026-12-12", 1), fundStart: null, fundEnd: p("2026-12-12", 1) }
    expect(flowStatus(monthFlow(none, []), "2026-12", "2026-12")).toBe("No snapshot before this month to measure from.")
    const same = p("2026-10-30", 1)
    expect(flowStatus(monthFlow({ stockStart: same, stockEnd: same, fundStart: same, fundEnd: same }, []), "2026-11", "2026-12"))
      .toBe("Kite was not synced in this month.")
    expect(flowStatus(monthFlow({ ...points, fundStart: p("2026-11-28", null) }, []), "2026-12", "2026-12"))
      .toBe("Mutual funds: buy prices were not saved for this month.")
  })
})
