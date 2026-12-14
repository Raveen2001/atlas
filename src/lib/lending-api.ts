import { supabase } from "./supabase"
import type {
  CapitalRepayment,
  InterestPayment,
  Lending,
  LendingData,
  LendingPerson,
} from "@/types/lending"

type Row = Record<string, unknown>

// Supabase numeric columns come back as strings
function parseLending(row: Row): Lending {
  return {
    ...(row as unknown as Lending),
    amount: Number(row.amount),
    interest_rate: Number(row.interest_rate),
  }
}

function parseAmount<T extends { amount: number }>(row: Row): T {
  return { ...(row as unknown as T), amount: Number(row.amount) }
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "23505"
  )
}

// The API returns at most this many rows for one request, whatever is asked
// for. A table with more rows has to be read a page at a time; a single
// request would silently leave out the newest rows.
const PAGE_SIZE = 1000

/** Every row the user has in `table`, oldest first by `orderBy`. */
async function fetchAll(table: string, userId: string, orderBy: string): Promise<Row[]> {
  const rows: Row[] = []
  for (;;) {
    const { data, count, error } = await supabase
      .from(table)
      .select("*", { count: "exact" })
      .eq("user_id", userId)
      .order(orderBy)
      // A second key keeps the order the same from one page to the next.
      .order("id")
      .range(rows.length, rows.length + PAGE_SIZE - 1)
    if (error) throw error
    rows.push(...(data ?? []))
    // Stop on the reported total rather than on a short page, so a server
    // that caps pages lower than PAGE_SIZE is still read to the end.
    if (!data || data.length === 0 || count === null || rows.length >= count) return rows
  }
}

export async function fetchLendingData(userId: string): Promise<LendingData> {
  const [people, lendings, repayments, payments] = await Promise.all([
    fetchAll("lending_people", userId, "name"),
    fetchAll("lendings", userId, "lent_on"),
    fetchAll("lending_capital_repayments", userId, "repaid_on"),
    fetchAll("lending_interest_payments", userId, "interest_month"),
  ])

  return {
    people: people as unknown as LendingPerson[],
    lendings: lendings.map(parseLending),
    repayments: repayments.map((row) => parseAmount<CapitalRepayment>(row)),
    payments: payments.map((row) => parseAmount<InterestPayment>(row)),
  }
}

export async function createPerson(
  userId: string,
  name: string,
): Promise<LendingPerson> {
  const { data, error } = await supabase
    .from("lending_people")
    .insert({ user_id: userId, name })
    .select()
    .single()

  if (error) throw error
  return data as LendingPerson
}

export async function createLending(
  userId: string,
  input: {
    person_id: string
    amount: number
    interest_rate: number
    lent_on: string
    note: string | null
  },
): Promise<Lending> {
  const { data, error } = await supabase
    .from("lendings")
    .insert({ user_id: userId, ...input })
    .select()
    .single()

  if (error) throw error
  return parseLending(data)
}

/** Closing is this one update; the remaining capital counts as returned on `closedOn`. */
export async function closeLending(
  lendingId: string,
  closedOn: string,
  lastInterestMonth: string,
): Promise<void> {
  const { error } = await supabase
    .from("lendings")
    .update({ closed_on: closedOn, last_interest_month: lastInterestMonth })
    .eq("id", lendingId)
  if (error) throw error
}

/** Removes the lending with its repayments and payments (database cascade). */
export async function deleteLending(lendingId: string): Promise<void> {
  const { error } = await supabase.from("lendings").delete().eq("id", lendingId)
  if (error) throw error
}

export async function createRepayment(
  userId: string,
  lendingId: string,
  amount: number,
  repaidOn: string,
): Promise<void> {
  const { error } = await supabase
    .from("lending_capital_repayments")
    .insert({ user_id: userId, lending_id: lendingId, amount, repaid_on: repaidOn })
  if (error) throw error
}

export async function deleteRepayment(repaymentId: string): Promise<void> {
  const { error } = await supabase
    .from("lending_capital_repayments")
    .delete()
    .eq("id", repaymentId)
  if (error) throw error
}

export async function createInterestPayments(
  userId: string,
  rows: {
    lending_id: string
    interest_month: string
    amount: number
    paid_on: string
  }[],
): Promise<void> {
  if (rows.length === 0) return
  const { error } = await supabase
    .from("lending_interest_payments")
    .insert(rows.map((row) => ({ user_id: userId, ...row })))
  if (error) throw error
}

/** Deletes every payment recorded for one lending and month. */
export async function deleteInterestPayments(
  lendingId: string,
  interestMonth: string,
): Promise<void> {
  const { error } = await supabase
    .from("lending_interest_payments")
    .delete()
    .eq("lending_id", lendingId)
    .eq("interest_month", interestMonth)
  if (error) throw error
}
