import { describe, expect, it } from "vitest"
import {
  assetsPutIn,
  kiteCostHeld,
  lendingCapitalOut,
  netWorthTotals,
  sleevesToKiteCost,
} from "./net-worth-utils"
import type { Asset, AssetCategory, AssetStatus } from "@/types/assets"
import type { Lending, LendingData, LendingPerson } from "@/types/lending"

const at = "2026-01-01T00:00:00Z"

function active(category: AssetCategory, purchase_price: number): Asset {
  return {
    id: `${category}-${purchase_price}`,
    user_id: "u1",
    name: category,
    category,
    purchase_date: "2026-01-01",
    purchase_price,
    current_value: purchase_price * 2, // must not be used: put-in is purchase
    warranty_expiry: null,
    serial_number: null,
    retailer: null,
    status: "active",
    sold_price: null,
    sold_date: null,
    note: null,
    created_at: at,
    updated_at: at,
  }
}

describe("assetsPutIn", () => {
  it("sums purchase price of active land/gold/silver/jewellery only", () => {
    expect(
      assetsPutIn([
        active("land", 100000),
        active("gold", 50000),
        active("electronics", 20000),
        { ...active("silver", 10000), status: "sold" as AssetStatus },
      ]),
    ).toBe(150000)
  })

  it("is 0 when there are none", () => {
    expect(assetsPutIn([])).toBe(0)
  })
})

describe("kiteCostHeld", () => {
  it("adds stock and fund cost", () => {
    expect(
      kiteCostHeld(
        { INFY: { qty: 10, avg_price: 1000 } },
        { F1: { units: 100, avg_price: 20 } },
      ),
    ).toBe(12000)
  })

  it("treats missing stock holdings as zero stocks", () => {
    expect(kiteCostHeld(null, { F1: { units: 10, avg_price: 5 } })).toBe(50)
  })

  it("treats a snapshot with no mutual funds field as zero funds", () => {
    // The sync stores mf_units: null when no funds are held.
    expect(kiteCostHeld({ INFY: { qty: 2, avg_price: 500 } }, null)).toBe(1000)
  })

  it("is unknown when a fund has no buy price", () => {
    expect(kiteCostHeld({ INFY: { qty: 1, avg_price: 100 } }, { F1: 10 })).toBeNull()
  })
})

describe("lendingCapitalOut", () => {
  it("sums capital still out on active lendings", () => {
    const person = (id: string, name: string): LendingPerson => ({
      id,
      name,
      created_at: at,
      updated_at: at,
    })
    const lend = (
      id: string,
      person_id: string,
      amount: number,
      closed_on: string | null = null,
    ): Lending => ({
      id,
      person_id,
      amount,
      interest_rate: 12,
      lent_on: "2026-01-01",
      note: null,
      closed_on,
      last_interest_month: closed_on ? "2026-01-01" : null,
      created_at: at,
      updated_at: at,
    })
    const data: LendingData = {
      people: [person("p1", "A"), person("p2", "B"), person("p3", "C")],
      lendings: [
        lend("l1", "p1", 200000),
        lend("l2", "p2", 100000),
        lend("l3", "p3", 150000, "2026-10-28"),
      ],
      repayments: [
        { id: "r1", lending_id: "l2", amount: 40000, repaid_on: "2026-11-20", created_at: at },
      ],
      payments: [],
    }
    // 200000 + (100000 − 40000) + 0 closed
    expect(lendingCapitalOut(data)).toBe(260000)
  })
})

describe("netWorthTotals", () => {
  it("adds the three legs", () => {
    expect(netWorthTotals({ assets: 1, investments: 2, lending: 3 })).toEqual({
      assets: 1,
      investments: 2,
      lending: 3,
      netWorth: 6,
    })
  })

  it("is unknown when any leg is unknown", () => {
    expect(netWorthTotals({ assets: 1, investments: null, lending: 3 }).netWorth).toBeNull()
    expect(netWorthTotals({ assets: null, investments: 2, lending: 3 }).assets).toBeNull()
  })
})

describe("sleevesToKiteCost", () => {
  it("uses each sleeve's own latest snapshot", () => {
    expect(
      sleevesToKiteCost(
        { INFY: { qty: 10, avg_price: 100 } },
        { F1: { units: 5, avg_price: 20 } },
      ),
    ).toBe(1100)
  })

  it("treats a missing fund snapshot as zero funds, not unknown", () => {
    expect(sleevesToKiteCost({ INFY: { qty: 2, avg_price: 50 } }, null)).toBe(100)
  })

  it("treats a missing stock snapshot as zero stocks", () => {
    expect(sleevesToKiteCost(null, { F1: { units: 10, avg_price: 3 } })).toBe(30)
  })

  it("is unknown when the fund snapshot cannot be read", () => {
    expect(sleevesToKiteCost({ INFY: { qty: 1, avg_price: 100 } }, { F1: 10 })).toBeNull()
  })

  it("is 0 when neither sleeve has a snapshot", () => {
    expect(sleevesToKiteCost(null, null)).toBe(0)
  })
})
