import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { useAuth } from "@/hooks/use-auth"
import * as api from "@/lib/lending-api"
import {
  closeError,
  findPerson,
  formatRupees,
  interestEntry,
  lastInterestMonthFor,
  monthKey,
  monthlyInterest,
  monthsBefore,
  monthStart,
  mustIncludeClosingMonth,
  normalizeName,
  repaymentError,
  todayString,
} from "@/lib/lending-utils"
import type { LendingData, LendingFormData, MonthKey } from "@/types/lending"

const EMPTY: LendingData = { people: [], lendings: [], repayments: [], payments: [] }

/**
 * Loads everything the Lending screens need and exposes the actions.
 * Every action resolves true when the change was saved and false when it
 * was not, so a dialog knows whether to close.
 */
export function useLending() {
  const { user } = useAuth()
  const userId = user?.id
  const [data, setData] = useState<LendingData>(EMPTY)
  const [loading, setLoading] = useState(true)
  const [today] = useState(todayString)
  const currentMonth = monthKey(today)
  // True while an action is being saved. A second action started in that
  // time is dropped, so a double tap cannot record a payment twice.
  const saving = useRef(false)

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    api.fetchLendingData(userId).then(
      (loaded) => {
        if (cancelled) return
        setData(loaded)
        setLoading(false)
      },
      (e) => {
        if (cancelled) return
        setLoading(false)
        toast.error("Failed to load lendings")
        console.error(e)
      },
    )
    return () => {
      cancelled = true
    }
  }, [userId])

  /**
   * Runs one action, then reloads. `action` returns the success message, or
   * null when it has already told the user what happened.
   */
  const run = useCallback(
    async (
      failure: string,
      action: (userId: string) => Promise<string | null>,
    ): Promise<boolean> => {
      if (!userId || saving.current) return false
      saving.current = true
      try {
        let message: string | null = null
        let saved = true
        try {
          message = await action(userId)
        } catch (e) {
          saved = false
          toast.error(failure)
          console.error(e)
        }
        // Reload even after a failure: an action made of several writes may
        // have saved some of them, and the screen must show what exists.
        try {
          setData(await api.fetchLendingData(userId))
        } catch (e) {
          if (saved) toast.error("Saved, but the page could not refresh. Reload to see it.")
          console.error(e)
          return saved
        }
        if (saved && message) toast.success(message)
        return saved
      } finally {
        saving.current = false
      }
    },
    [userId],
  )

  const createLending = useCallback(
    async (form: LendingFormData): Promise<boolean> => {
      const name = normalizeName(form.personName)
      if (!name) return reject("Enter the person's name.")
      if (!(form.amount > 0)) return reject("Enter the amount you lent.")
      if (!(form.interestRate > 0)) return reject("Enter the interest rate.")
      if (!form.lentOn || form.lentOn > today) {
        return reject("Pick the date you lent the money. It cannot be in the future.")
      }

      return run("Failed to add lending", async (uid) => {
        let person = findPerson(data.people, name)
        if (!person) {
          try {
            person = await api.createPerson(uid, name)
          } catch (e) {
            // Someone with this name was added since the page loaded.
            if (!api.isUniqueViolation(e)) throw e
            person = findPerson((await api.fetchLendingData(uid)).people, name)
            if (!person) throw e
          }
        }

        const lending = await api.createLending(uid, {
          person_id: person.id,
          amount: form.amount,
          interest_rate: form.interestRate,
          lent_on: form.lentOn,
          note: form.note.trim() || null,
        })

        if (form.earlierMonthsPaid) {
          const interest = monthlyInterest(form.amount, form.interestRate)
          try {
            await api.createInterestPayments(
              uid,
              monthsBefore(form.lentOn, currentMonth).map((month) => ({
                lending_id: lending.id,
                interest_month: monthStart(month),
                amount: interest,
                paid_on: today,
              })),
            )
          } catch (e) {
            // The lending exists; reporting failure would invite a duplicate.
            console.error(e)
            toast.error(
              "Lending added, but the earlier months could not be marked paid. Mark them from the lending's page.",
            )
            return null
          }
        }

        return `Lent ${formatRupees(form.amount)} to ${person.name}`
      })
    },
    [data.people, today, currentMonth, run],
  )

  const addPayment = useCallback(
    async (lendingId: string, month: MonthKey, amount: number): Promise<boolean> => {
      const lending = data.lendings.find((l) => l.id === lendingId)
      if (!lending) return false
      const { left } = interestEntry(lending, data, month, currentMonth)
      if (!(amount > 0)) return reject("Enter the amount you received.")
      if (amount > left) {
        return reject(`Only ${formatRupees(left)} is left for this month.`)
      }
      return run("Failed to record payment", async (uid) => {
        await api.createInterestPayments(uid, [
          {
            lending_id: lendingId,
            interest_month: monthStart(month),
            amount,
            paid_on: today,
          },
        ])
        return `${formatRupees(amount)} recorded`
      })
    },
    [data, today, currentMonth, run],
  )

  const markPaid = useCallback(
    async (lendingId: string, month: MonthKey): Promise<boolean> => {
      const lending = data.lendings.find((l) => l.id === lendingId)
      if (!lending) return false
      const { left } = interestEntry(lending, data, month, currentMonth)
      if (left <= 0) return true
      const name = data.people.find((p) => p.id === lending.person_id)?.name ?? ""
      return run("Failed to mark paid", async (uid) => {
        await api.createInterestPayments(uid, [
          {
            lending_id: lendingId,
            interest_month: monthStart(month),
            amount: left,
            paid_on: today,
          },
        ])
        return `${formatRupees(left)} from ${name} marked paid`
      })
    },
    [data, today, currentMonth, run],
  )

  const undoPayments = useCallback(
    (lendingId: string, month: MonthKey): Promise<boolean> =>
      run("Failed to undo payment", async () => {
        await api.deleteInterestPayments(lendingId, monthStart(month))
        return "Marked as not paid"
      }),
    [run],
  )

  const addRepayment = useCallback(
    async (lendingId: string, amount: number, repaidOn: string): Promise<boolean> => {
      const lending = data.lendings.find((l) => l.id === lendingId)
      if (!lending || lending.closed_on) return false
      const error = repaymentError(lending, data, amount, repaidOn, today)
      if (error) return reject(error)
      return run("Failed to record capital returned", async (uid) => {
        await api.createRepayment(uid, lendingId, amount, repaidOn)
        return `${formatRupees(amount)} capital returned`
      })
    },
    [data, today, run],
  )

  const removeRepayment = useCallback(
    (repaymentId: string): Promise<boolean> =>
      run("Failed to remove repayment", async () => {
        await api.deleteRepayment(repaymentId)
        return "Repayment removed"
      }),
    [run],
  )

  const closeLending = useCallback(
    async (
      lendingId: string,
      closedOn: string,
      includeClosingMonth: boolean,
    ): Promise<boolean> => {
      const lending = data.lendings.find((l) => l.id === lendingId)
      if (!lending || lending.closed_on) return false
      const error = closeError(lending, data, closedOn, today)
      if (error) return reject(error)
      const include =
        includeClosingMonth || mustIncludeClosingMonth(lending, data, closedOn)
      return run("Failed to close lending", async () => {
        await api.closeLending(
          lendingId,
          closedOn,
          lastInterestMonthFor(closedOn, include),
        )
        return "Lending closed"
      })
    },
    [data, today, run],
  )

  const deleteLending = useCallback(
    (lendingId: string): Promise<boolean> =>
      run("Failed to delete lending", async () => {
        await api.deleteLending(lendingId)
        return "Lending deleted"
      }),
    [run],
  )

  return {
    data,
    loading,
    today,
    currentMonth,
    createLending,
    markPaid,
    addPayment,
    undoPayments,
    addRepayment,
    removeRepayment,
    closeLending,
    deleteLending,
  }
}

function reject(message: string): false {
  toast.error(message)
  return false
}
