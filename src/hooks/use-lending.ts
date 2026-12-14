import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react"
import { toast } from "sonner"
import { useAuth } from "@/hooks/use-auth"
import * as api from "@/lib/lending-api"
import {
  currentData,
  EMPTY_LENDING_DATA,
  getSnapshot,
  openLending,
  runAction,
  subscribe,
  syncToday,
} from "@/lib/lending-store"
import {
  closeError,
  findPerson,
  formatRupees,
  interestEntry,
  lastInterestMonthFor,
  interestRateError,
  lentOnError,
  monthKey,
  monthlyInterest,
  monthsBefore,
  monthStart,
  mustIncludeClosingMonth,
  normalizeName,
  repaymentError,
} from "@/lib/lending-utils"
import type { LendingFormData, MonthKey } from "@/types/lending"

function reject(message: string): false {
  toast.error(message)
  return false
}

/**
 * Everything the Lending screens need, and the actions. The data is shared:
 * see lending-store. Every action resolves true when the change was saved
 * and false when it was not, so a dialog knows whether to close.
 */
export function useLending() {
  const { user } = useAuth()
  const userId = user?.id
  const shared = useSyncExternalStore(subscribe, getSnapshot)
  const mine = userId !== undefined && shared.userId === userId
  const data = mine && shared.status === "ready" ? shared.data : EMPTY_LENDING_DATA
  const loading = !mine || shared.status === "loading"
  // The data could not be loaded. Screens must say so instead of showing
  // an empty account.
  const failed = mine && shared.status === "failed"
  const today = shared.today
  const currentMonth = monthKey(today)

  const retry = useCallback(() => {
    if (userId) void openLending(userId)
  }, [userId])

  useEffect(() => {
    if (!userId) return
    void openLending(userId)
    // A page left open goes out of date: a payment recorded on another
    // device would still look unpaid here, and could be recorded twice. So
    // load again whenever the app is come back to.
    const refresh = () => {
      if (document.visibilityState === "visible") void openLending(userId)
    }
    document.addEventListener("visibilitychange", refresh)
    window.addEventListener("focus", refresh)
    return () => {
      document.removeEventListener("visibilitychange", refresh)
      window.removeEventListener("focus", refresh)
    }
  }, [userId])

  const actions = useMemo(() => {
    // Actions read the data and the date as they are when they run, not as
    // they were when the screen last rendered.
    const current = () => currentData(userId)
    const lendingById = (lendingId: string) =>
      current().lendings.find((lending) => lending.id === lendingId)

    return {
      async createLending(form: LendingFormData): Promise<boolean> {
        const name = normalizeName(form.personName)
        if (!name) return reject("Enter the person's name.")
        if (!(form.amount > 0)) return reject("Enter the amount you lent.")
        if (interestRateError(String(form.interestRate))) {
          return reject("Enter the interest rate.")
        }
        const today = syncToday()
        const currentMonth = monthKey(today)
        const dateError = lentOnError(form.lentOn, today)
        if (dateError) return reject(dateError)

        return runAction(userId, "Failed to add lending", async (uid) => {
          let person = findPerson(current().people, name)
          if (!person) {
            try {
              person = await api.createPerson(uid, name)
            } catch (e) {
              // Someone with this name was added since the data was loaded.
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
            // Interest payments must be > 0 in the database; skip at 0%.
            if (interest <= 0) {
              return `Lent ${formatRupees(form.amount)} to ${person.name}`
            }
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

      async addPayment(
        lendingId: string,
        month: MonthKey,
        amount: number,
      ): Promise<boolean> {
        const today = syncToday()
        const currentMonth = monthKey(today)
        const lending = lendingById(lendingId)
        if (!lending) return false
        const { left } = interestEntry(lending, current(), month, currentMonth)
        if (!(amount > 0)) return reject("Enter the amount you received.")
        if (amount > left) {
          return reject(`Only ${formatRupees(left)} is left for this month.`)
        }
        return runAction(userId, "Failed to record payment", async (uid) => {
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

      async markPaid(lendingId: string, month: MonthKey): Promise<boolean> {
        const today = syncToday()
        const currentMonth = monthKey(today)
        const lending = lendingById(lendingId)
        if (!lending) return false
        const { left } = interestEntry(lending, current(), month, currentMonth)
        if (left <= 0) return true
        const name =
          current().people.find((person) => person.id === lending.person_id)?.name ?? ""
        return runAction(userId, "Failed to mark paid", async (uid) => {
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

      undoPayments(lendingId: string, month: MonthKey): Promise<boolean> {
        return runAction(userId, "Failed to undo payment", async () => {
          await api.deleteInterestPayments(lendingId, monthStart(month))
          return "Marked as not paid"
        })
      },

      async addRepayment(
        lendingId: string,
        amount: number,
        repaidOn: string,
      ): Promise<boolean> {
        const lending = lendingById(lendingId)
        if (!lending || lending.closed_on) return false
        const today = syncToday()
        const error = repaymentError(lending, current(), amount, repaidOn, today)
        if (error) return reject(error)
        return runAction(userId, "Failed to record capital returned", async (uid) => {
          await api.createRepayment(uid, lendingId, amount, repaidOn)
          return `${formatRupees(amount)} capital returned`
        })
      },

      removeRepayment(repaymentId: string): Promise<boolean> {
        return runAction(userId, "Failed to remove repayment", async () => {
          await api.deleteRepayment(repaymentId)
          return "Repayment removed"
        })
      },

      async closeLending(
        lendingId: string,
        closedOn: string,
        includeClosingMonth: boolean,
      ): Promise<boolean> {
        const lending = lendingById(lendingId)
        if (!lending || lending.closed_on) return false
        const today = syncToday()
        const error = closeError(lending, current(), closedOn, today)
        if (error) return reject(error)
        const include =
          includeClosingMonth || mustIncludeClosingMonth(lending, current(), closedOn)
        return runAction(userId, "Failed to close lending", async () => {
          await api.closeLending(
            lendingId,
            closedOn,
            lastInterestMonthFor(closedOn, include),
          )
          return "Lending closed"
        })
      },

      deleteLending(lendingId: string): Promise<boolean> {
        return runAction(userId, "Failed to delete lending", async () => {
          await api.deleteLending(lendingId)
          return "Lending deleted"
        })
      },
    }
  }, [userId])

  return {
    data,
    loading,
    failed,
    retry,
    /** True while a change is being saved; buttons that save should be disabled. */
    saving: shared.saving,
    today,
    currentMonth,
    ...actions,
  }
}
