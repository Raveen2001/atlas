# Home: Assets + Investments + Lending + Net worth strip

Status: approved by Raveen on 15 Dec 2026.

## Intent

On the home dashboard, see at a glance how much capital is tied up in
investment assets, in the Kite portfolio, and in lending, and the total.

## What each number means

All four figures are **money put in** (capital), not mark-to-market wealth:

| Figure | Meaning |
|--------|---------|
| **Assets** | Purchase total of **active** assets in land, gold, silver, jewellery only. Electronics, furniture, and the rest are excluded. |
| **Investments** | Cost held in the latest Kite holdings snapshot: stocks and mutual funds, quantity × average buy price. |
| **Lending** | Capital still out across active lendings (amount lent minus capital returned; closed lendings contribute zero). |
| **Net worth** | Assets + Investments + Lending. |

## Goals

- One full-width strip on the home dashboard: Assets \| Investments \| Lending \| Net worth.
- Tapping Assets / Investments / Lending opens that module. Net worth is display-only.
- A leg that cannot be loaded shows "—"; then Net worth is "—" too. Never show a fake zero that reads as “nothing”.

## Non-goals

- No month stepper on this strip.
- No market-value (last price) version of Investments or Assets.
- No change to the existing Lending monthly card or the Investments “net new money” card.
- No database change.

## Approaches

1. **One combined strip (chosen).** Four figures in one card, same layout language as the other full-width dashboard cards (`DashboardFigure`).
2. Two separate Assets and Net worth cards — rejected after discussion.
3. Net worth only, with Assets nested — rejected; Raveen asked for the combined strip.

## Design

Place the strip at the top of the dashboard money area (above or with the
existing Lending / net-new-money cards — builder places it first among the
full-width money cards).

While a leg is loading, that figure shows "…". If loading fails, that figure
and Net worth show "—" (and a short “Could not load” is allowed on the
failed leg only; no need for a whole-card error if other legs are fine).

Empty-but-loaded (no investment assets, no snapshot, no lendings) is a real
**₹0**, not "—".

## Where the code goes

- `src/lib/net-worth-utils.ts` — pure totals and the null rules, with Vitest.
- Reuse `stockCost` / `fundCost` from `investment-flow-utils`, `capitalOut` from
  `lending-utils`, and investment-category filtering from `asset-utils`.
- A small read for the latest snapshot that includes both sleeves (or two
  reads), plus existing asset and lending data hooks or shared fetches.
- `src/components/dashboard-net-worth-strip.tsx` — the card.
- `src/pages/dashboard.tsx` — mount the strip.

## How it will be checked

- Unit tests for the four totals and the "— when any leg is missing" rule.
- `npm test`, `npm run build`, lint clean on touched files.
- Spot-check on the home page in the browser (real or in-memory data).
