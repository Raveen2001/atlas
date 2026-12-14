# Lending module design

Date: 2026-12-14
Status: approved by Raveen on 2026-12-14
Reference prototype: `prototypes/lending.html` (throwaway, sample data only)

## Intent

Raveen lends money to people at interest and wants Atlas to track it: who
owes what, how much interest is expected each month, how much of it has
actually been collected, and how much money went out. Today this lives
outside the app.

The module answers three questions for any month, current or past:

- **Incoming**: how much interest was expected that month.
- **Realised Incoming**: how much of that interest has been marked paid.
- **Outgoing**: how much money was lent out that month.

## Goals

- Record a lending: a person (found by name, created if new), an amount,
  a yearly interest rate, and the date lent.
- Produce one interest amount per lending per month, starting with the
  month the money was lent.
- Mark a month's interest paid in full or in part.
- Record part of the capital coming back, which lowers later interest.
- Close a lending: the remaining capital is back and interest stops.
- Show Incoming, Realised Incoming and Outgoing for the current month on
  the main dashboard and on the Lending page, and let the user step back
  through earlier months.
- Keep unpaid interest from earlier months visible as overdue.

## Non-goals

- Editing a lending's person, amount, rate or date after it is saved.
- Changing the interest rate partway through a lending. The user closes
  it and creates a new one.
- Reopening a closed lending.
- Renaming, merging or deleting people.
- Compound interest, daily or pro-rata interest, penalties, due dates
  within a month, reminders or notifications.
- Showing returned capital in the monthly numbers. It appears only on the
  lending's own page.
- Viewing future months.

## Anti-goals

- A past month's numbers must never depend on a background job having
  run. If the data is there, the month can be rebuilt.
- Two people must never exist with the same name for one user, compared
  without regard to case or surrounding spaces.
- Money that was actually received must never disappear from Realised
  Incoming because of a later change elsewhere.

## Constraints

- Follow the existing module structure: a migration in
  `supabase/migrations`, types in `src/types`, Supabase calls in
  `src/lib/*-api.ts`, pure calculations in `src/lib/*-utils.ts`, a hook in
  `src/hooks`, pages in `src/pages`, components in
  `src/components/<module>`. The Assets module is the closest model.
- Every table carries `user_id` with the same four row-level security
  policies the other tables use, and `handle_updated_at` where a row can
  be updated.
- UI uses the existing components in `src/components/ui` and the tokens
  in `src/app.css`. Amounts use the mono font and Indian digit grouping,
  as elsewhere in the app.
- The app is used on a phone as well as a desktop. Every screen must work
  at 375px wide.
- Supabase returns `numeric` columns as strings; the API layer converts
  them to numbers, as `assets-api.ts` does.

## Approaches

Three ways of keeping history were considered.

1. **Store what happened, calculate each month (chosen).** Save lendings,
   capital repayments and interest payments. Work out each month's
   interest due from them when the page loads. No scheduled job, part
   payments are just rows, and nothing can drift out of step. The cost:
   a past month's amount due is calculated, so backdating a capital
   repayment changes it, and a rate cannot change partway.
2. **Also save one row per lending per month with the amount due.**
   History is frozen and a single month could be overridden. It needs a
   scheduled job to create rows and repair logic whenever something is
   backdated. Rejected: more moving parts than the data needs.
3. **Calculate monthly totals in the database with a view or function.**
   Rejected: the data is a handful of rows per user, the other modules
   calculate in the client, and the rules are easier to test as plain
   functions.

Raveen picked approach 1 and confirmed that rates do not change on a
running lending.

## Decisions made with Raveen

- The rate is **per year**. One month's interest is balance × rate ÷ 12.
- Interest is due for **every month from the month lent**, including
  that first month.
- **Part payments** happen for both interest and capital.
- **Returned capital is not shown** in the monthly numbers.
- Storage follows approach 1 above.
- The prototype's layout and flows are approved.

## Data model

Four tables. All ids are `uuid default gen_random_uuid()`. All have
`user_id uuid references auth.users(id) on delete cascade not null`,
`created_at`, row-level security enabled, and the four own-row policies.

**`lending_people`**
- `name text not null`
- `updated_at`
- Unique index on `(user_id, lower(name))`.

**`lendings`**
- `person_id uuid not null references lending_people(id) on delete restrict`
- `amount numeric(14,2) not null check (amount > 0)`
- `interest_rate numeric(6,3) not null check (interest_rate >= 0)`:
  percent per year, so `31.5` means 31.5%.
- `lent_on date not null`
- `note text`
- `closed_on date`: null while the lending is active.
- `last_interest_month date`: first day of the last month that earns
  interest. Null while active. May be the month before `lent_on`'s month,
  which means the lending never earned interest.
- `updated_at`
- Check: `closed_on` and `last_interest_month` are both null or both set.
- Index on `(user_id, lent_on)`.

**`lending_capital_repayments`**: one row each time part of the capital
comes back.
- `lending_id uuid not null references lendings(id) on delete cascade`
- `amount numeric(14,2) not null check (amount > 0)`
- `repaid_on date not null`
- Index on `lending_id`.

**`lending_interest_payments`**: one row each time interest is received.
- `lending_id uuid not null references lendings(id) on delete cascade`
- `interest_month date not null`: first day of the month the interest is
  for. Check that the day is 1.
- `amount numeric(14,2) not null check (amount > 0)`
- `paid_on date not null`: the day the money arrived.
- Index on `(lending_id, interest_month)`.

Closing a lending is a single update to `lendings` (`closed_on` and
`last_interest_month`). It does **not** insert a repayment row: once
`closed_on` is set, the remaining capital is taken as returned on that
date. This differs from the prototype, which adds a row, and keeps
closing to one write.

## Rules

All calculation lives in pure functions in `src/lib/lending-utils.ts`.
Months are compared as `YYYY-MM`. "Today" and "the current month" use the
device's local date.

For a lending and a month:

- **Balance at the start of the month** = `amount` minus every capital
  repayment dated before the first day of that month.
- **Capital out now** = `amount` minus all capital repayments, or 0 once
  closed.
- **Interest due** is 0 if the month is before the month of `lent_on`,
  after `last_interest_month` on a closed lending, or after the current
  month on an active one. Otherwise it is balance at the start of the
  month × `interest_rate` ÷ 1200, rounded half up to a whole rupee.
- **Received** = the sum of interest payments for that month.
- **Left** = due minus received, never below 0.
- **Status** = paid when received ≥ due, partial when received is above 0
  but below due, otherwise unpaid.

A capital repayment therefore lowers interest from the month after it is
dated, never the month it falls in.

For a month across all lendings:

- **Incoming** = sum of interest due.
- **Realised Incoming** = sum of interest payments whose `interest_month`
  is that month. Interest paid late still counts toward the month it was
  for. The sum is not capped at the amount due.
- **Outgoing** = sum of `amount` for lendings whose `lent_on` is in that
  month.

**Overdue** = every lending-month before the current month with an amount
left. It is listed only when the current month is on screen.

The earliest month the user can step back to is the month of the earliest
`lent_on`. They cannot go past the current month.

## Actions

- **New lending.** Name, amount, rate, date lent (today or earlier),
  optional note. The name is trimmed and inner spaces collapsed, then
  matched without regard to case; if no person matches, one is created.
  When the date is in an earlier month, a ticked-by-default box offers to
  mark interest for the months before the current one as already paid; if
  ticked, one full payment row is written per such month with `paid_on`
  set to today.
- **Mark paid.** Inserts one payment for the amount left, `paid_on` today.
- **Part paid / Add payment.** Asks for an amount above 0 and no more
  than the amount left, and inserts one payment, `paid_on` today.
- **Undo** on a paid month deletes every payment row for that lending and
  month, returning it to unpaid.
- **Record capital returned.** Amount above 0 and below capital out now;
  date from `lent_on` to today. An amount equal to capital out is
  refused with a pointer to Close lending.
- **Close lending.** Date closed, from the later of `lent_on`, the latest
  capital repayment, and the first day of the latest month with an
  interest payment, up to today. A box, ticked by default, says the
  closing month's interest is still due. Ticked sets
  `last_interest_month` to the closing month; unticked sets it to the
  month before. If the closing month already has a payment, the box is
  ticked and cannot be cleared. Unpaid interest from earlier months stays
  overdue after closing.

Amounts are entered as whole rupees. Rates accept decimals.

## Screens

The prototype is the reference for layout, wording and states. Open
`prototypes/lending.html` in a browser; it runs with no build step.

- **Dashboard** (`src/pages/dashboard.tsx`): a full-width Lending card at
  the top of the grid with its own month stepper, the three numbers, a
  bar showing how much of the month's interest is collected, the amount
  still to collect, and the overdue total when on the current month.
  Selecting the card opens the Lending page.
- **Lending page** at `/lending`, with two tabs.
  - *Monthly*: month stepper, the three numbers, the overdue list
    (current month only), the month's interest per lending with its
    actions, and the lendings made that month.
  - *Lendings*: capital out now, interest per month at current balances,
    then active and closed lendings. Each opens its detail page.
- **Lending detail** at `/lending/:lendingId`: person, terms, four
  figures (capital out, interest per month, interest received, interest
  pending), the two capital actions while active, interest by month
  newest first, capital history, and the person's other lendings.
- **Navigation**: Lending sits after Investments in the sidebar and first
  in the mobile More menu, using the `HandCoins` icon.

Loading and failure states follow the other pages: a spinner while
loading, a toast when a call fails.

## Calls made by the designer

These were not discussed with Raveen. Each is open to change.

1. **Delete lending** on the detail page, behind a confirmation. It
   removes the lending with its repayments and payments. With editing out
   of scope this is the only way to fix a lending entered wrongly.
2. **Remove** on a capital repayment row in the capital history, for the
   same reason.
3. Realised Incoming is **not capped** at the amount due, so recorded
   money never vanishes if a backdated repayment later lowers the due
   amount. The prototype caps it.
4. Closing writes no repayment row (see Data model).
5. A new person, a new lending and any backfilled payments are written
   as separate calls from the client, in that order, like the other
   modules. A failure partway leaves at worst a person with no lending or
   a lending whose earlier months show as overdue; both are visible and
   fixable by the user.
6. **Vitest is added** as a dev dependency to unit-test
   `lending-utils.ts`. The project has no test runner today, and the
   money rules are the part most worth testing. Nothing else gets tests.
7. The prototype file stays in the repo as the reference during the build
   and can be deleted afterwards.

## Left to the builder

- Component breakdown under `src/components/lending`.
- Whether the active tab and selected month live in component state or
  the URL.
- Exact shape of the hook, provided the dashboard and the Lending pages
  read the same derived numbers from the same functions.
- How the person field is built from existing UI components, provided it
  offers matching names while typing and makes clear when a new person
  will be created.
- Whether to reuse `formatAmount` from `asset-utils.ts` or move a shared
  rupee formatter somewhere neutral.
- The migration is the next number in `supabase/migrations`. Raveen
  applies it to the hosted project with `supabase db push`.

## Verification

The app talks only to the hosted Supabase project and signs in through
Google, so the builder cannot exercise the finished screens with data.
Raveen chose this split:

- **The builder** writes the migration and the code, and stops at unit
  tests, `npm run build` and ESLint on the files touched. The builder does not apply
  the migration, does not sign in, and does not enter sample data in the
  hosted project. No local Supabase stack is set up.
- **Raveen** runs `supabase db push`, signs in, and tries the module with
  his real lendings at desktop width and on a phone.

## Done when

Builder:

- Unit tests cover interest due across the start month, a mid-month
  capital repayment, a closed lending with and without its closing
  month, rounding of a half rupee, and the three monthly totals. The
  prototype's sample scenario is one of the test cases and produces the
  prototype's monthly numbers.
- `npm run build` passes.
- ESLint reports no problems in any file this work adds or changes.
  Repo-wide `npm run lint` already fails before this work (66 problems on
  2026-12-14, none in the four existing files this work edits), so the
  repo-wide count must not rise rather than reach zero. Two existing
  patterns trip the `react-hooks/set-state-in-effect` rule and must not
  be copied: calling a state-setting fetch function directly in an effect
  body (`use-assets.ts`), and resetting dialog form state in an effect
  (`asset-dialog.tsx`).
- The migration file is written and handed over unapplied.

Raveen, after pushing the migration:

- A lending can be created, paid in full and in part, partly repaid,
  closed and deleted, and the monthly numbers on the dashboard and the
  Lending page agree with each other.
