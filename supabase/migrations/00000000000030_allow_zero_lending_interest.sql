-- Interest-free lendings (0% a year) are allowed. Negative rates are not.
alter table public.lendings
  drop constraint if exists lendings_interest_rate_check;

alter table public.lendings
  add constraint lendings_interest_rate_check check (interest_rate >= 0);
