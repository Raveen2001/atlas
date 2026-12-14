# Investments: net new money per month

Status: approved by Raveen on 14 Dec 2026.
Calendar placement on the Investments page approved on 15 Dec 2026.

## Intent

Raveen wants to see, month by month, how much new money he put into stocks
and mutual funds, the way the Lending card shows what went out each month.
He should be able to step back to earlier months.

## What "net new money" means

Money that went into purchases minus money that came back from sales. Selling
₹50,000 of one stock and buying ₹80,000 of another in the same month is
₹30,000 of net new money. A month where more came out than went in is
negative.

It is computed from data the daily Kite sync already saves:

    net new money = rise in cost held − profit booked from sales

- **Cost held** on a day is quantity × average buy price, added up over every
  holding in that day's row of `kite_holdings_snapshots` (`stock_holdings`
  for stocks, `mf_units` for mutual funds).
- **Profit booked** is the realised P&L in `investment_logs`
  (`realised_stock_pnl`, `realised_mf_pnl`), the same figure the Investments
  page shows.

Why the formula holds: a purchase raises cost held by what was paid. A sale
lowers it by the cost of what was sold and brings in that cost plus the
profit. So purchases minus sale proceeds equals the change in cost held
minus the profit.

## Goals

- A card on the dashboard, under the Lending card, showing net new money for
  one month, split into stocks and mutual funds, with a month stepper.
- The same month figure on the P&L calendar already on the Investments page,
  using that calendar's month.
- Earlier months can be viewed, back to the first month that has data.
- A number that cannot be worked out is shown as not available, never as zero.

## Non-goals

- No chart or list of all months at once.
- No change to the Kite sync, and no saving of buy orders.
- No database change.
- Assets (land, gold) and Lending are not included in the figure.

## Anti-goals

- Showing a confident number that is wrong. Where the data has a gap the
  card must say so.

## Approaches

1. **Read two snapshots per month, no database change (chosen by Raveen).**
   For the month shown, fetch the last snapshot of the month and the last
   one before the month began. Nothing to push or deploy. Showing many
   months at once would mean many small requests, which is why there is no
   chart.
2. **A database view of cost held per day.** One migration; cheap history
   chart. Not chosen: it needs a push and would be the first view in the
   project, for a chart nobody asked for.
3. **Save buy orders going forward.** Dropped: the sync only runs on days
   the Kite connection is fresh, and Kite lists only that day's stock
   orders, so a buy on a day without a connection would be lost for good.
   Snapshots correct themselves on the next run.

## Design

### The month's window

The sync does not run every day (weekends, and days Kite was not
reconnected). So a month is measured between two snapshots:

- **End:** the latest snapshot dated on or before the month's last day. For
  the current month this is simply the latest snapshot.
- **Start:** the latest snapshot dated before the month's first day.

Profit booked is added up over the days after the start snapshot's date, up
to and including the end snapshot's date. Using the same dates for both
halves keeps the formula true even when the snapshots are not exactly at
the month's edges.

The card states the end date: "as of 12 Dec" for the current month, "up to
28 Nov" for a past month whose last snapshot was before month end.

### Stocks and mutual funds are worked out separately

- **Stocks:** a snapshot row with no `stock_holdings` means no stocks were
  held (the sync writes no row at all when the holdings call fails). So the
  row is used as is, and empty means a cost of zero.
- **Mutual funds:** a row with no `mf_units` can also mean the mutual fund
  call failed that day. So for mutual funds the latest row that has
  `mf_units` is used. (Designer's call. Cost if wrong: after selling every
  fund, the exit would not show until a fund is held again.)

The headline is stocks plus mutual funds. If either half is not available,
the headline is not available too, and the half that is known is still
shown.

### When a number is not available

- There is no start snapshot (the month of the first snapshot, or earlier).
  The stepper stops at the month after the first snapshot's month.
- There is no end snapshot newer than the start snapshot (nothing synced in
  that month).
- A mutual fund entry on either side has no average price, or is in the old
  format (a plain unit count, before mid-July 2026).

The card then shows "—" for that number and one line saying why.

### What the card shows

Full width, directly under the Lending card. Clicking it opens Investments.

    Investments                                         ‹ December 2026 ›

    Net new money        Stocks              Mutual funds
    ₹1,30,000            ₹80,000             ₹50,000

    Cost held up ₹1,42,500 · profit booked ₹12,500 · as of 12 Dec

A negative number is shown with a minus sign in the usual loss colour.
While loading the numbers show "…". If loading fails the card says "Could
not load" with no numbers. With no snapshots at all it says "Connect Kite
and sync once to start tracking."

### On the Investments calendar

The P&L calendar on the Investments page already has its own month stepper
and a month total (the sum of daily P&L). Under or beside that total, show
**Net new money** for the same month, using the same rules and wording as
the dashboard card.

    Calendar                                    ‹ December 2026 ›
    P&L  +₹12,400          Net new money  ₹1,30,000
    Cost held up ₹1,42,500 · profit booked ₹12,500 · as of 12 Dec

    [ weekday grid unchanged ]

Day cells stay P&L-only: money in or out is a month figure, not a per-day
one. When the number cannot be worked out, show "—" and the same reason
line. While loading show "…". A failed load shows "Could not load" with a
retry, and does not invent a zero.

### Known limits (to be stated in the card's help text or accepted)

- A stock sale on a day Kite was not connected is never recorded by the
  sync. That month is then off by that sale's profit or loss. It can be
  corrected by entering the realised P&L for that day in the existing log
  dialog.
- A purchase after the month's last snapshot counts in the next month.
- Booked profit uses the average buy price. If Zerodha removes the oldest
  shares first on a part sale, the figure for that month is slightly off;
  the total over the months before and after is still right.
- A demerger or similar event that changes cost without money moving shows
  up as money in or out.

## Where the code goes

Following the module layout used elsewhere:

- `src/lib/investment-flow-utils.ts`: pure functions (cost of a snapshot,
  the month's window, net new money, the not-available rules), with Vitest
  tests beside it.
- `src/lib/investment-flow-api.ts`: the snapshot reads, and the booked
  profit for the days between the two snapshots.
- `src/hooks/use-investment-flow.ts`: loads both for the selected month.
  It reads the booked profit itself instead of taking the daily logs from
  `useInvestments`: that hook turns a failed load into an empty list, which
  would read as "no profit booked" and give a wrong number. (Changed after
  approval; nothing Raveen sees changes.)
- `src/components/investments/dashboard-net-invested-card.tsx`: the card.
  Reuses `MonthStepper` from the Lending components.
- `src/pages/dashboard.tsx`: one line to place the card.
- `src/components/investments/pnl-calendar.tsx`: the month figure next to the
  calendar's existing month P&L total, driven by the calendar's own month.

## Left to the builder

- Exact wording of the status line and the not-available reasons.
- Whether the two snapshot reads for stocks and mutual funds are combined
  when they land on the same row.
- Caching of months already viewed while the card is mounted.

## How it will be checked

- Unit tests for the rules above, including the not-available cases and a
  month with a sale.
- `npm test`, `npm run build`, lint clean on touched files.
- The card checked in the browser against in-memory data.
- Raveen compares one past month with his own record of money added to and
  withdrawn from Zerodha. This is the only check against real data; the
  builder does not read the hosted database.
