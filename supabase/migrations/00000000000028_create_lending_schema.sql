-- Lending: money lent to people at interest.
--
-- Only what happened is stored: who, each lending, each time capital came
-- back, each time interest was received. Monthly figures (interest due,
-- incoming, realised, outgoing) are calculated by the app and never stored.

-- People money is lent to. Names are unique per user, ignoring case.
create table public.lending_people (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  name text not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);

create unique index idx_lending_people_user_name on public.lending_people(user_id, lower(name));

alter table public.lending_people enable row level security;

create policy "Users can view own lending_people" on public.lending_people for select using ((select auth.uid()) = user_id);
create policy "Users can insert own lending_people" on public.lending_people for insert with check ((select auth.uid()) = user_id);
create policy "Users can update own lending_people" on public.lending_people for update using ((select auth.uid()) = user_id);
create policy "Users can delete own lending_people" on public.lending_people for delete using ((select auth.uid()) = user_id);

create trigger on_lending_person_updated before update on public.lending_people
  for each row execute function public.handle_updated_at();

-- One row per lending.
create table public.lendings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  person_id uuid references public.lending_people(id) on delete restrict not null,
  amount numeric(14,2) not null check (amount > 0),
  -- Percent per year: 31.5 means 31.5%.
  interest_rate numeric(6,3) not null check (interest_rate > 0),
  lent_on date not null,
  note text,
  -- Null while active. Once set, the remaining capital counts as returned on this date.
  closed_on date,
  -- First day of the last month that earns interest. Null while active. May be
  -- the month before lent_on's month, meaning the lending never earned interest.
  last_interest_month date check (extract(day from last_interest_month) = 1),
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  check ((closed_on is null) = (last_interest_month is null))
);

create index idx_lendings_user_lent_on on public.lendings(user_id, lent_on);
create index idx_lendings_person on public.lendings(person_id);

alter table public.lendings enable row level security;

create policy "Users can view own lendings" on public.lendings for select using ((select auth.uid()) = user_id);
create policy "Users can insert own lendings" on public.lendings for insert with check ((select auth.uid()) = user_id);
create policy "Users can update own lendings" on public.lendings for update using ((select auth.uid()) = user_id);
create policy "Users can delete own lendings" on public.lendings for delete using ((select auth.uid()) = user_id);

create trigger on_lending_updated before update on public.lendings
  for each row execute function public.handle_updated_at();

-- One row each time part of the capital comes back before the lending is closed.
create table public.lending_capital_repayments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  lending_id uuid references public.lendings(id) on delete cascade not null,
  amount numeric(14,2) not null check (amount > 0),
  repaid_on date not null,
  created_at timestamptz default now() not null
);

create index idx_lending_capital_repayments_lending on public.lending_capital_repayments(lending_id);
create index idx_lending_capital_repayments_user on public.lending_capital_repayments(user_id);

alter table public.lending_capital_repayments enable row level security;

create policy "Users can view own lending_capital_repayments" on public.lending_capital_repayments for select using ((select auth.uid()) = user_id);
create policy "Users can insert own lending_capital_repayments" on public.lending_capital_repayments for insert with check ((select auth.uid()) = user_id);
create policy "Users can update own lending_capital_repayments" on public.lending_capital_repayments for update using ((select auth.uid()) = user_id);
create policy "Users can delete own lending_capital_repayments" on public.lending_capital_repayments for delete using ((select auth.uid()) = user_id);

-- One row each time interest is received. A month paid in parts has several rows.
create table public.lending_interest_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  lending_id uuid references public.lendings(id) on delete cascade not null,
  -- First day of the month the interest is for, which may differ from the month it was paid in.
  interest_month date not null check (extract(day from interest_month) = 1),
  amount numeric(14,2) not null check (amount > 0),
  -- The day the money arrived.
  paid_on date not null,
  created_at timestamptz default now() not null
);

create index idx_lending_interest_payments_lending_month on public.lending_interest_payments(lending_id, interest_month);
create index idx_lending_interest_payments_user on public.lending_interest_payments(user_id);

alter table public.lending_interest_payments enable row level security;

create policy "Users can view own lending_interest_payments" on public.lending_interest_payments for select using ((select auth.uid()) = user_id);
create policy "Users can insert own lending_interest_payments" on public.lending_interest_payments for insert with check ((select auth.uid()) = user_id);
create policy "Users can update own lending_interest_payments" on public.lending_interest_payments for update using ((select auth.uid()) = user_id);
create policy "Users can delete own lending_interest_payments" on public.lending_interest_payments for delete using ((select auth.uid()) = user_id);
