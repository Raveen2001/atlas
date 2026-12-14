import { beforeEach, describe, expect, it, vi } from "vitest"

type Row = Record<string, unknown>

// A stand-in for the Supabase client that behaves like the hosted API in the
// one way that matters here: a request never returns more than 1,000 rows.
const fake = vi.hoisted(() => {
  const state = {
    serverCap: 1000,
    tables: {} as Record<string, Record<string, unknown>[]>,
    requests: 0,
    failOnRequest: 0,
  }

  function from(table: string) {
    let rows = [...(state.tables[table] ?? [])]
    const orderBy: string[] = []
    let range: [number, number] | null = null
    const query = {
      select: () => query,
      eq(column: string, value: unknown) {
        rows = rows.filter((row) => row[column] === value)
        return query
      },
      order(column: string) {
        orderBy.push(column)
        return query
      },
      range(first: number, last: number) {
        range = [first, last]
        return query
      },
      then<T>(resolve: (result: unknown) => T) {
        state.requests += 1
        if (state.requests === state.failOnRequest) {
          return Promise.resolve({ data: null, count: null, error: { code: "XX000", message: "boom" } }).then(resolve)
        }
        const sorted = [...rows].sort((a, b) => {
          for (const column of orderBy) {
            if (a[column] !== b[column]) return String(a[column]) < String(b[column]) ? -1 : 1
          }
          return 0
        })
        const first = range ? range[0] : 0
        const wanted = range ? range[1] - range[0] + 1 : state.serverCap
        const data = sorted.slice(first, first + Math.min(wanted, state.serverCap))
        return Promise.resolve({ data, count: sorted.length, error: null }).then(resolve)
      },
    }
    return query
  }

  return { state, supabase: { from } }
})

vi.mock("./supabase", () => ({ supabase: fake.supabase }))

import { fetchLendingData } from "./lending-api"

const USER = "user-1"

function payments(count: number): Row[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `pay-${String(index).padStart(5, "0")}`,
    user_id: USER,
    lending_id: "l1",
    // Twelve payments share each month, as part payments would.
    interest_month: `${2000 + Math.floor(index / 144)}-${String((Math.floor(index / 12) % 12) + 1).padStart(2, "0")}-01`,
    amount: "100.00",
    paid_on: "2026-12-14",
    created_at: "2026-12-14T00:00:00Z",
  }))
}

beforeEach(() => {
  fake.state.requests = 0
  fake.state.serverCap = 1000
  fake.state.failOnRequest = 0
  fake.state.tables = {
    lending_people: [{ id: "p1", user_id: USER, name: "Suresh Kumar" }],
    lendings: [
      { id: "l1", user_id: USER, person_id: "p1", amount: "200000.00", interest_rate: "24.000", lent_on: "2000-01-05" },
    ],
    lending_capital_repayments: [],
    lending_interest_payments: [],
  }
})

describe("fetchLendingData", () => {
  it("loads every row when a table holds more than one request returns", () => {
    fake.state.tables.lending_interest_payments = payments(2500)
    return fetchLendingData(USER).then((data) => {
      expect(data.payments).toHaveLength(2500)
      expect(new Set(data.payments.map((p) => p.id)).size).toBe(2500)
      // The newest rows are the ones a capped request would have cut off.
      expect(data.payments.at(-1)?.id).toBe("pay-02499")
    })
  })

  it("still loads every row when the server returns smaller pages than asked for", async () => {
    fake.state.serverCap = 400
    fake.state.tables.lending_interest_payments = payments(2500)
    const data = await fetchLendingData(USER)
    expect(data.payments).toHaveLength(2500)
    expect(new Set(data.payments.map((p) => p.id)).size).toBe(2500)
  })

  it("stops after one request per table when everything fits", async () => {
    fake.state.tables.lending_interest_payments = payments(40)
    const data = await fetchLendingData(USER)
    expect(data.payments).toHaveLength(40)
    expect(fake.state.requests).toBe(4)
  })

  it("only returns the signed-in user's rows, with amounts as numbers", async () => {
    fake.state.tables.lending_interest_payments = [
      ...payments(3),
      { id: "other", user_id: "user-2", lending_id: "x", interest_month: "2026-12-01", amount: "5.00" },
    ]
    const data = await fetchLendingData(USER)
    expect(data.payments.map((p) => p.id)).toEqual(["pay-00000", "pay-00001", "pay-00002"])
    expect(data.payments[0].amount).toBe(100)
    expect(data.lendings[0]).toMatchObject({ amount: 200000, interest_rate: 24 })
  })

  it("fails as a whole when a later page fails, rather than returning part of the data", async () => {
    fake.state.tables.lending_interest_payments = payments(2500)
    // Four first pages go out together; the fifth request is the payments' second page.
    fake.state.failOnRequest = 5
    await expect(fetchLendingData(USER)).rejects.toMatchObject({ message: "boom" })
  })
})
