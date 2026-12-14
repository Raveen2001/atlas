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

export async function fetchLendingData(userId: string): Promise<LendingData> {
  const [people, lendings, repayments, payments] = await Promise.all([
    supabase.from("lending_people").select("*").eq("user_id", userId).order("name"),
    supabase.from("lendings").select("*").eq("user_id", userId).order("lent_on"),
    supabase
      .from("lending_capital_repayments")
      .select("*")
      .eq("user_id", userId)
      .order("repaid_on"),
    supabase
      .from("lending_interest_payments")
      .select("*")
      .eq("user_id", userId)
      .order("interest_month"),
  ])

  const failed = [people, lendings, repayments, payments].find((r) => r.error)
  if (failed?.error) throw failed.error

  return {
    people: (people.data ?? []) as LendingPerson[],
    lendings: (lendings.data ?? []).map(parseLending),
    repayments: (repayments.data ?? []).map((row) => parseAmount<CapitalRepayment>(row)),
    payments: (payments.data ?? []).map((row) => parseAmount<InterestPayment>(row)),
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
