# Dashboard Net Worth Strip Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A full-width home strip showing Assets | Investments | Lending | Net worth (all capital put in).

**Architecture:** Pure totals in `net-worth-utils`; load assets (existing fetch), lending data (existing), and the latest Kite snapshot cost (stocks + funds via `stockCost`/`fundCost`); one dashboard card using `DashboardFigure`.

**Tech Stack:** React 19, TypeScript, Supabase JS, Vitest (`src/**/*.test.ts`), Tailwind 4.

**Spec:** `docs/superpowers/specs/2026-12-15-dashboard-net-worth-design.md`

## Global Constraints

- No database change, no migration, no change to Kite sync.
- Never invent a zero for a failed load: failed → "—"; empty-but-loaded → ₹0.
- Net worth is null whenever any leg is null.
- Commit on `main`, stage only named files. Never `git add -A`. Never stage `.env`. Do not push unless asked.
- Prefix node with `export PATH="$HOME/.nvm/versions/node/v26.13.0/bin:$PATH";`. Build needs full permissions.
- Touched files lint-clean; repo lint problems must not rise above 66.

## Review Focus

- **Failed assets load that looks empty:** `useAssets` today turns failure into `[]`. Expected: strip must not treat that as ₹0 Assets. Pin via an explicit status from the strip’s own load (or a dedicated fetch), not by trusting empty arrays alone when the fetch errored.
- **Mutual funds without buy price on the latest snapshot:** `fundCost` returns null → Investments and Net worth are "—", even if stocks have a cost. Pinned in Task 1.
- **Closed lendings:** contribute 0 to Lending, not their original amount. Pinned in Task 1.
- **Non-investment assets** (e.g. electronics): excluded from Assets. Pinned in Task 1.
- **Double mount** (`auth-layout`): both copies may fetch; both must show the same figures for the same user.

---

### Task 1: Pure totals

**Files:**
- Create: `src/lib/net-worth-utils.ts`
- Test: `src/lib/net-worth-utils.test.ts`

**Interfaces:**
- Consumes: `stockCost`, `fundCost` from `@/lib/investment-flow-utils`; `capitalOut` from `@/lib/lending-utils`; `isInvestmentAsset` (or category set) from `@/lib/asset-utils` / `@/types/assets`; `Asset`, `LendingData` / `Lending` types.
- Produces:

```ts
/** null = this leg could not be known (not “zero”). */
export interface NetWorthLegs {
  assets: number | null
  investments: number | null
  lending: number | null
}
export interface NetWorthTotals extends NetWorthLegs {
  /** null if any leg is null. */
  netWorth: number | null
}
export function assetsPutIn(assets: Asset[]): number
export function kiteCostHeld(stockHoldings: unknown, mfUnits: unknown): number | null
export function lendingCapitalOut(data: LendingData): number
export function netWorthTotals(legs: NetWorthLegs): NetWorthTotals
```

- [ ] **Step 1: Write the failing tests** in `src/lib/net-worth-utils.test.ts`:

```ts
describe("assetsPutIn", () => {
  it("sums purchase price of active land/gold/silver/jewellery only", () => {
    expect(assetsPutIn([
      active("land", 100000),
      active("gold", 50000),
      active("electronics", 20000), // out
      { ...active("silver", 10000), status: "sold" }, // out
    ])).toBe(150000)
  })
  it("is 0 when there are none", () => {
    expect(assetsPutIn([])).toBe(0)
  })
})

describe("kiteCostHeld", () => {
  it("adds stock and fund cost", () => {
    expect(kiteCostHeld(
      { INFY: { qty: 10, avg_price: 1000 } },
      { F1: { units: 100, avg_price: 20 } },
    )).toBe(12000)
  })
  it("treats missing stock holdings as zero stocks", () => {
    expect(kiteCostHeld(null, { F1: { units: 10, avg_price: 5 } })).toBe(50)
  })
  it("is unknown when a fund has no buy price", () => {
    expect(kiteCostHeld({ INFY: { qty: 1, avg_price: 100 } }, { F1: 10 })).toBeNull()
  })
})

describe("lendingCapitalOut", () => {
  it("sums capital still out on active lendings", () => {
    // Use the same shape as lending-utils tests: one active with a repayment, one closed.
    expect(lendingCapitalOut(fixture)).toBe(/* active remaining only */)
  })
})

describe("netWorthTotals", () => {
  it("adds the three legs", () => {
    expect(netWorthTotals({ assets: 1, investments: 2, lending: 3 })).toEqual({
      assets: 1, investments: 2, lending: 3, netWorth: 6,
    })
  })
  it("is unknown when any leg is unknown", () => {
    expect(netWorthTotals({ assets: 1, investments: null, lending: 3 }).netWorth).toBeNull()
  })
})
```

Fill `fixture` / `active` helpers from existing asset and lending test patterns; assert the exact remaining capital for the lending case.

- [ ] **Step 2: Run tests — expect FAIL** (functions missing).

Run: `export PATH="$HOME/.nvm/versions/node/v26.13.0/bin:$PATH"; npm test -- src/lib/net-worth-utils.test.ts`

- [ ] **Step 3: Implement** the functions in `src/lib/net-worth-utils.ts` so the tests pass. `assetsPutIn`: active + `isInvestmentAsset`, sum `purchase_price`. `kiteCostHeld`: `stockCost` + `fundCost`, null if either null (`stockCost(null)` is 0). `lendingCapitalOut`: sum `capitalOut` over `data.lendings`. `netWorthTotals`: null net if any leg null; else sum rounded as neighbouring money utils do (whole rupees or paise-consistent with inputs).

- [ ] **Step 4: Run tests — expect PASS.**

- [ ] **Step 5: Commit**

```bash
git add src/lib/net-worth-utils.ts src/lib/net-worth-utils.test.ts docs/superpowers/specs/2026-12-15-dashboard-net-worth-design.md docs/superpowers/plans/2026-12-15-dashboard-net-worth.md
git commit -m "feat(dashboard): rules for net worth strip totals"
```

---

### Task 2: Load data and show the strip

**Files:**
- Create: `src/lib/net-worth-api.ts` (latest snapshot read for both sleeves)
- Create: `src/hooks/use-net-worth.ts`
- Create: `src/components/dashboard-net-worth-strip.tsx`
- Modify: `src/pages/dashboard.tsx` (mount strip first among money cards)
- Test: extend `src/lib/net-worth-utils.test.ts` only if a pure formatter is added; otherwise API tested with a mocked supabase like `investment-flow-api.test.ts`, or skip API unit test and verify via browser + eslint/tsc.

**Interfaces:**
- Consumes: Task 1 exports; `fetchAssets` from assets-api; `fetchLendingData` from lending-api; supabase snapshots table; `DashboardFigure`; `formatRupees` / compact INR as used on dashboard.
- Produces: `useNetWorth()` → `{ status, totals, retry }` where each leg in `totals` is `number | null` and `status` is `loading | ready | failed` for the combined load (or per-leg statuses if clearer — builder call: prefer one load of all three, failed if any throw).

- [ ] **Step 1: Fetch API for latest kite cost**

`fetchLatestKiteCost(userId): Promise<number | null>` — read the latest `kite_holdings_snapshots` row (or the latest stock row + latest mf row using the same sleeve rules as `fetchCostPoint` with `onOrBefore` = today). Return `kiteCostHeld(stock, mf)`.

If writing a unit test with mocked supabase, pin: one snapshot with stocks+funds → cost; fund old-format → null.

- [ ] **Step 2: Hook `useNetWorth`**

On user id: parallel fetch assets, lending data, kite cost. Map to `netWorthTotals({ assets: assetsPutIn(...), investments: kiteCost, lending: lendingCapitalOut(...) })`. Distinguish fetch failure from empty: on throw → `status: "failed"` (totals unused); on success with empty data → zeros. Retry support.

- [ ] **Step 3: Strip UI**

Full-width `Card`, four `DashboardFigure`s: Assets, Investments, Lending, Net worth. Values: loading → "…"; failed leg/all → "—"; else `formatRupees` (or existing compact formatter if the other cards use it for large numbers — match Lending card style). Subs: e.g. "land, gold…", "Kite cost", "capital out", "put in". First three navigate on click (button or card regions); Net worth is not a link.

- [ ] **Step 4: Mount on dashboard** first in the money grid / above the other full-width cards.

- [ ] **Step 5: Verify**

Run: `npm test`; `npx eslint` on touched files; `npm run build` (full permissions); browser home page shows four figures.

- [ ] **Step 6: Commit**

```bash
git add src/lib/net-worth-api.ts src/hooks/use-net-worth.ts src/components/dashboard-net-worth-strip.tsx src/pages/dashboard.tsx
# plus any test files created in this task
git commit -m "feat(dashboard): net worth strip on home"
```
