# Investments Calendar: Net New Money Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the month's net new money on the Investments P&L calendar, next to the month's P&L total, using that calendar's month.

**Architecture:** Reuse `useInvestmentFlow`, `formatFlow`, and `flowStatus`. The calendar converts its `Date` month to a `MonthKey` (`yyyy-MM`) and loads that month. Day cells stay P&L-only.

**Tech Stack:** React 19, TypeScript, Vitest (node, `src/**/*.test.ts`), existing investment-flow module.

**Spec:** `docs/superpowers/specs/2026-12-14-investment-net-new-money-design.md` (calendar section approved 15 Dec 2026).

## Global Constraints

- No database change, no migration, no change to `supabase/functions/**`.
- Never read or write the hosted Supabase project. Checks use mocked or in-memory data only.
- A number that cannot be worked out is "—", never zero.
- Months for the flow hook are `YYYY-MM` strings; the calendar may keep its existing `Date` state for the grid.
- Commit on `main`, staging only the files the task names. Never `git add -A` or `git add .`. Never stage or read `.env`. Do not push unless Raveen asks.
- Prefix node commands with `export PATH="$HOME/.nvm/versions/node/v26.13.0/bin:$PATH";`. `npm run build` needs full permissions outside the sandbox.
- Touched files must be lint-clean. Repo-wide lint count must not rise above 66.

## Review Focus

- **Month mismatch:** the calendar's `Date` month and the flow hook's `MonthKey` must be the same calendar month in Asia/Kolkata terms the app already uses (`format(month, "yyyy-MM")`). Wrong conversion would show December's money under November.
- **Failed load on the calendar:** must not fall back to the month P&L as if it were net new money, and must offer retry.
- **Loading:** while the flow loads, the P&L total already known from `logs` stays visible; only the net-new-money figure shows "…".
- **Partial gap:** if only stocks (or only funds) are known, show that half's number in the status or a secondary line, and "—" for the headline — same rules as the dashboard.
- **Double mount:** both calendar copies may fetch; both must show the same figure for the same month.

---

### Task 1: Calendar shows net new money for its month

**Files:**
- Modify: `src/components/investments/pnl-calendar.tsx`
- Create (only if a pure helper is extracted): keep helpers in the existing `investment-flow-utils` / hook — do not duplicate rules.
- Test: no new unit file required for layout; pin any new pure helper in `src/lib/investment-flow-utils.test.ts` if one is added. Otherwise verify with `npm test` (existing suite stays green) and a browser check against the in-memory harness or the running app with mocked flow if no harness exists.

**Interfaces:**
- Consumes: `useInvestmentFlow(month: MonthKey)` from `@/hooks/use-investment-flow`; `formatFlow`, `flowStatus` from `@/lib/investment-flow-utils`; `monthKey` / date formatting already used by the dashboard card (`format(month, "yyyy-MM")` is enough for a `Date` that is `startOfMonth`).
- Produces: UI only — no new exported API.

- [ ] **Step 1: Confirm the existing flow API still matches the dashboard**

Run: `export PATH="$HOME/.nvm/versions/node/v26.13.0/bin:$PATH"; npm test -- src/lib/investment-flow-utils.test.ts src/lib/investment-flow-api.test.ts`
Expected: PASS (existing suite).

- [ ] **Step 2: Wire the calendar to the selected month's flow**

In `pnl-calendar.tsx`:

- Derive `flowMonth = format(month, "yyyy-MM")` from the calendar's `month` state.
- Call `useInvestmentFlow(flowMonth)`.
- In the header row that currently shows only the month P&L total, add a second figure labeled **Net new money** (or a compact pair: P&L | Net new money), using `formatFlow` when `status === "ready"` and `flow.net != null`, `"…"` while loading, `"—"` when not available, and on `failed` show "Could not load" with a small Try again that calls `retry`.
- Under the figures (or as a second line in that header block), show `flowStatus(flow, flowMonth, currentMonth)` when ready and a flow exists; omit when loading. `currentMonth` = `format(startOfMonth(new Date()), "yyyy-MM")` or the same `todayString`/`monthKey` pattern the dashboard card uses.
- Do not change day cell colours, tooltips, or the selected-day P&L detail.

Exact layout is a builder call within the spec sketch:

```
P&L  +₹12,400          Net new money  ₹1,30,000
Cost held up … · profit booked … · as of …
```

- [ ] **Step 3: Lint and tests**

Run: `export PATH="$HOME/.nvm/versions/node/v26.13.0/bin:$PATH"; npx eslint src/components/investments/pnl-calendar.tsx; npm test; npm run build` (build with full permissions).
Expected: eslint clean on the file; tests green; build OK; repo lint problems still ≤ 66.

- [ ] **Step 4: Browser check**

Open Investments → Calendar. For the current month, confirm Net new money matches the dashboard card for the same month. Step to a month before the first measurable month (or one with no sync) and confirm "—" plus a reason, not ₹0. Fail the load (if a harness/fail flag exists) and confirm Try again.

- [ ] **Step 5: Commit**

```bash
git add src/components/investments/pnl-calendar.tsx docs/superpowers/specs/2026-12-14-investment-net-new-money-design.md docs/superpowers/plans/2026-12-15-investment-calendar-net-new-money.md
git commit -m "$(cat <<'EOF'
feat(investments): show net new money on the P&L calendar

EOF
)"
```

Stage only these paths (plus any pure helper test files if Step 2 added them). Do not stage `.env` or `supabase/config.toml` unless this task edited them (it should not).
