# Investments: Net New Money Per Month Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A dashboard card showing, for one month at a time, the net new money put into stocks and mutual funds.

**Architecture:** Net new money = rise in cost held − profit booked. Cost held comes from two rows of `kite_holdings_snapshots` (the last before the month, the last inside it); profit booked comes from `investment_logs` for the days between them. Pure rules in one file, Supabase reads in another, a small hook, one card.

**Tech Stack:** React 19, TypeScript, Supabase JS, Tailwind 4, Vitest (node environment, `src/**/*.test.ts`).

**Spec:** `docs/superpowers/specs/2026-12-14-investment-net-new-money-design.md`

## Global Constraints

- No database change, no migration, no change to `supabase/functions/**`.
- Never read or write the hosted Supabase project: no `supabase` command, no sign-in, no MCP query. Checks use mocked or in-memory data only.
- A number that cannot be worked out is shown as "—" with a reason, never as zero.
- Months are `YYYY-MM` strings cut from date strings; never `new Date("YYYY-MM-DD")`.
- Commit on `main`, staging only the files the task names. Never `git add -A` or `git add .`. Never stage or read `.env`. Do not push.
- Prefix node commands with `export PATH="$HOME/.nvm/versions/node/v26.13.0/bin:$PATH";`. `npm run build` hangs inside the agent sandbox; run it with full permissions.
- Files this plan touches must be lint-clean. The repo-wide count (66 problems) must not rise.

## Review Focus

- **Odd snapshot contents:** numbers saved as strings, a missing `avg_price`, an entry that is not an object. Expected: strings are read as numbers; anything that cannot be read makes that half "not available", never a silent zero. Pinned in Task 1.
- **Stepping months quickly:** an older month's answer arriving late must not replace the newer month on screen. Checked in the browser in Task 4 with a slow fake network.
- **A failed read:** the card must say it could not load and show no numbers. Pinned in Task 2 (the read throws) and checked in the browser in Task 4.
- **The page is mounted twice** by `src/layouts/auth-layout.tsx`: two cards each load. Expected: both show the same numbers; doubled requests are accepted.
- **A month with nothing synced, and the first month:** the stepper stops at the right month and the card gives the reason. Pinned in Task 1.

---

### Task 1: The rules

**Files:**
- Create: `src/lib/investment-flow-utils.ts`
- Test: `src/lib/investment-flow-utils.test.ts`

**Interfaces:**
- Consumes: `addMonths`, `monthKey`, `formatRupees` from `@/lib/lending-utils`; `MonthKey` from `@/types/lending`.
- Produces:

```ts
/** Cost held in one half (stocks or mutual funds) on one day. null = cannot be known. */
export interface CostPoint { date: string; cost: number | null }
export type FlowGap = "no-start" | "no-sync" | "no-cost"
export interface BookedDay { date: string; stocks: number; funds: number }
export interface SleeveFlow {
  net: number | null; costChange: number | null; booked: number | null
  upTo: string | null; gap: FlowGap | null
}
export interface FlowPoints {
  stockStart: CostPoint | null; stockEnd: CostPoint | null
  fundStart: CostPoint | null; fundEnd: CostPoint | null
}
export interface MonthFlow {
  stocks: SleeveFlow; funds: SleeveFlow
  net: number | null; costChange: number | null; booked: number | null; upTo: string | null
}
export function lastDayOfMonth(month: MonthKey): string
export function stockCost(holdings: unknown): number | null   // null/undefined holdings → 0
export function fundCost(units: unknown): number | null
export function sleeveFlow(start: CostPoint | null, end: CostPoint | null, booked: { date: string; amount: number }[]): SleeveFlow
export function monthFlow(points: FlowPoints, booked: BookedDay[]): MonthFlow
export function earliestFlowMonth(firstSnapshotDate: string | null, currentMonth: MonthKey): MonthKey
export function formatFlow(amount: number): string             // "₹80,000", "−₹30,000"
export function flowStatus(flow: MonthFlow, month: MonthKey, currentMonth: MonthKey): string
```

- [ ] **Step 1: Write the failing tests** in `src/lib/investment-flow-utils.test.ts`:

```ts
const p = (date: string, cost: number | null): CostPoint => ({ date, cost })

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
  const booked: BookedDay[] = [{ date: "2026-12-03", stocks: 10000, funds: 2500 }]
  const points: FlowPoints = {
    stockStart: p("2026-11-28", 500000), stockEnd: p("2026-12-12", 590000),
    fundStart: p("2026-11-28", 200000), fundEnd: p("2026-12-12", 252500),
  }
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
    expect(flowStatus(quiet, "2026-12", "2026-12")).toBe("Cost held unchanged · nothing sold · as of 12 Dec")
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
```

- [ ] **Step 2: Run** `npm test` — Expected: FAIL, `investment-flow-utils` cannot be found.

- [ ] **Step 3: Implement `src/lib/investment-flow-utils.ts`** with the signatures above. Decisions the tests do not settle:
  - A stock or fund entry counts only if its quantity and average price are finite numbers after `Number(...)`, and for funds the average price is above zero. One unreadable entry makes the whole cost `null`.
  - The booked window is `start.date < day <= end.date`.
  - `gap` order: `no-start`, then `no-sync` (no end, or `end.date <= start.date`), then `no-cost`.
  - `MonthFlow.upTo` is `stocks.upTo ?? funds.upTo`.
  - `flowStatus` when a half has a gap: if both halves have the same gap, the reason alone; otherwise `Stocks: ` or `Mutual funds: ` plus the reason in lower-case first letter. Reasons: `No snapshot before this month to measure from.`, `Kite was not synced in this month.`, `Buy prices were not saved for this month.`
  - The date in the status line is `as of` for the current month and `up to` for an earlier one, formatted `12 Dec`.

- [ ] **Step 4: Run** `npm test` — Expected: PASS, all files.

- [ ] **Step 5: Commit**

```bash
git add src/lib/investment-flow-utils.ts src/lib/investment-flow-utils.test.ts
git commit -m "feat(investments): rules for net new money per month"
```

### Task 2: The reads

**Files:**
- Create: `src/lib/investment-flow-api.ts`
- Test: `src/lib/investment-flow-api.test.ts`

**Interfaces:**
- Consumes: `stockCost`, `fundCost`, `lastDayOfMonth`, `CostPoint`, `FlowPoints`, `BookedDay` from Task 1; `addMonths` from `@/lib/lending-utils`; `supabase` from `./supabase`.
- Produces:

```ts
export interface MonthFlowData { firstSnapshotDate: string | null; points: FlowPoints; booked: BookedDay[] }
export async function fetchMonthFlowData(userId: string, month: MonthKey): Promise<MonthFlowData>
```

- [ ] **Step 1: Write the failing tests** in `src/lib/investment-flow-api.test.ts`. Mock `./supabase` with a small in-file fake (the pattern in `src/lib/lending-api.test.ts`) that supports `select`, `eq`, `lte`, `gt`, `not(column, "is", null)`, `order(column, { ascending })`, `limit`, and can be told to fail. Seed, for `user-1`:

| snapshot_date | stock_holdings | mf_units |
|---|---|---|
| 2026-07-14 | A: 10 × 100 | F: 5 (old format) |
| 2026-10-30 | A: 10 × 100 | F: { units: 100, avg_price: 20 } |
| 2026-11-27 | A: 20 × 100 | F: { units: 150, avg_price: 20 } |
| 2026-11-28 | A: 30 × 100 | null |
| 2026-12-01 | A: 30 × 100 | F: { units: 200, avg_price: 20 } |
| 2026-12-12 | null | F: { units: 250, avg_price: 20 } |

and one row for `user-2` dated 2026-12-20; logs for `user-1`: 2026-11-27 (stock 111, mf 0), 2026-11-28 (stock 500, mf null), 2026-12-03 (stock 1000, mf 250), 2026-12-12 (stock null, mf 40), 2026-12-13 (stock 9999, mf 9999).

```ts
it("measures December from the last snapshot before it to the last one in it", async () => {
  const { points } = await fetchMonthFlowData("user-1", "2026-12")
  expect(points.stockStart).toEqual({ date: "2026-11-28", cost: 3000 })
  expect(points.stockEnd).toEqual({ date: "2026-12-12", cost: 0 })      // no stocks held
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
  fake.failOnRequest = 3
  await expect(fetchMonthFlowData("user-1", "2026-12")).rejects.toMatchObject({ message: "boom" })
})
```

- [ ] **Step 2: Run** `npm test` — Expected: FAIL, `investment-flow-api` cannot be found.

- [ ] **Step 3: Implement `fetchMonthFlowData`.** Five reads in parallel, each `limit(1)`: first snapshot date (ascending); stocks at the end boundary and at the start boundary (any row, `select("snapshot_date, stock_holdings")`); funds at both boundaries (`.not("mf_units", "is", null)`). End boundary: `lte("snapshot_date", lastDayOfMonth(month))`. Start boundary: `lte("snapshot_date", lastDayOfMonth(addMonths(month, -1)))`. Then, only if at least one start and one end point exist, one read of `investment_logs` (`logged_date, realised_stock_pnl, realised_mf_pnl`) with `gt("logged_date", earliest start date)`, `lte("logged_date", latest end date)`, ordered by `logged_date` ascending; null amounts become 0. Any error is thrown.

- [ ] **Step 4: Run** `npm test` — Expected: PASS, all files.

- [ ] **Step 5: Commit**

```bash
git add src/lib/investment-flow-api.ts src/lib/investment-flow-api.test.ts
git commit -m "feat(investments): read the snapshots and booked profit for a month"
```

### Task 3: The card

**Files:**
- Create: `src/hooks/use-investment-flow.ts`
- Create: `src/components/dashboard-figure.tsx` (the `Figure` now local to the Lending card, moved unchanged and exported as `DashboardFigure`)
- Create: `src/components/investments/dashboard-net-invested-card.tsx`
- Modify: `src/components/lending/dashboard-lending-card.tsx` (use `DashboardFigure`; no visible change)
- Modify: `src/pages/dashboard.tsx` (place `<DashboardNetInvestedCard />` directly after `<DashboardLendingCard />`)

**Interfaces:**
- Consumes: `fetchMonthFlowData`, `MonthFlowData` (Task 2); `monthFlow`, `earliestFlowMonth`, `formatFlow`, `flowStatus`, `MonthFlow` (Task 1); `MonthStepper` from `@/components/lending/month-stepper`; `useAuth`; `todayString`, `monthKey`, `formatMonth` from `@/lib/lending-utils`; `getPnlColor` from `@/lib/investment-utils`.
- Produces:

```ts
export function useInvestmentFlow(month: MonthKey): {
  status: "loading" | "ready" | "failed"
  flow: MonthFlow | null                 // set when status is "ready"
  firstSnapshotDate: string | null | undefined   // undefined until first known
  retry: () => void
}
export function DashboardNetInvestedCard(): JSX.Element
```

- [ ] **Step 1: Implement `useInvestmentFlow`.** One effect keyed on user id, month and a retry counter; it calls `fetchMonthFlowData` and stores the result with the key it was loaded for. `status` is "loading" whenever the stored key is not the current key, so a late answer for another month is never shown; the effect's cleanup also drops its answer. No `setState` in the effect body (lint rule `react-hooks/set-state-in-effect`): state is set only in the promise callbacks. The last known `firstSnapshotDate` is kept across months.

- [ ] **Step 2: Implement the card** to the spec's sketch. Layout and classes follow `DashboardLendingCard`: `Card` with `col-span-full gap-3 p-4`; header row with a `TrendingUp` icon, the word `Investments`, and `MonthStepper` (`earliest = earliestFlowMonth(firstSnapshotDate ?? null, currentMonth)`); body is one `button` that navigates to `/investments` and has `aria-label="Open Investments"`; three `DashboardFigure`s: `Net new money` (sub `into stocks and funds`), `Stocks` (sub `bought minus sold`), `Mutual funds` (sub `bought minus redeemed`). Exact copy:
  - Loading: every number `…`, empty status line.
  - Failed: every number `—`, status `Could not load.`, and a `Try again` button below the body (outside it) that calls `retry`.
  - No snapshots at all (`firstSnapshotDate === null`): every number `—`, status `Connect Kite and sync once to start tracking.`
  - Ready: `formatFlow(net)` or `—` when null, coloured with `getPnlColor` only when negative; status `flowStatus(flow, month, currentMonth)`.

- [ ] **Step 3: Verify** — Run `npx tsc -b` and `npx eslint` on the five files. Expected: no output from either. Run `npm test`. Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add src/hooks/use-investment-flow.ts src/components/dashboard-figure.tsx src/components/investments/dashboard-net-invested-card.tsx src/components/lending/dashboard-lending-card.tsx src/pages/dashboard.tsx
git commit -m "feat(investments): net new money card on the dashboard"
```

### Task 4: Check in the browser and finish

**Files:**
- Create (throwaway, in this plan's git-ignored workspace, deleted at the end): a Vite config and an in-memory stand-in for `src/lib/supabase.ts`, seeded with Task 2's rows and a signed-in fake user, with switches for a slow network and failing reads. It must block every request that is not to localhost.

- [ ] **Step 1: Check in the browser**, against the in-memory data only. Expected, each observed:
  - December: Net new money `−₹2,290`, Stocks `−₹4,000`, Mutual funds `₹1,710`; status `Cost held down ₹1,000 · profit booked ₹1,290 · as of 12 Dec`.
  - November: Net new money `₹2,389`, Stocks `₹1,389`, Mutual funds `₹1,000`; status `Cost held up ₹3,000 · profit booked ₹611 · up to 28 Nov`.
  - October: Stocks `₹0`; Mutual funds and the total `—`; status `Mutual funds: buy prices were not saved for this month.`
  - The stepper stops at August 2026. August and September show `—` everywhere and `Kite was not synced in this month.`
  - Slow network: step back three months quickly; the card ends on the last month chosen with that month's numbers.
  - Failing reads: `Could not load.` and `—`; `Try again` recovers.
  - No snapshots: `Connect Kite and sync once to start tracking.`
  - Both mounted copies of the dashboard show the same numbers; the Lending card looks as before.
  - Phone width: the three figures stack as rows like the Lending card.
- [ ] **Step 2: Run** `npm test` (PASS), `npm run build` with full permissions (ends with `files generated`), `npx eslint` on every touched file (no output), `npm run lint` (`66 problems` or fewer).
- [ ] **Step 3: Final review** by a fresh reviewer, one fix pass for Critical and Important findings, then stop the check server, delete the workspace, and hand over.
