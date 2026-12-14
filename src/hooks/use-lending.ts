import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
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

// ---------- Shared data ----------
//
// The app layout mounts every page twice, once inside the desktop layout and
// once inside the phone layout, and shows one of them. If each copy kept its
// own data, the hidden copy would go stale after a change, and turning a
// phone sideways would bring it on screen with a paid month still looking
// unpaid. So the data is held here, once, and every mounted useLending reads
// the same copy.

interface Snapshot {
  userId: string | null
  data: LendingData
  loading: boolean
}

let snapshot: Snapshot = { userId: null, data: EMPTY, loading: true }
const listeners = new Set<() => void>()
// Counts loads, so a slow older load cannot overwrite a newer one.
let latestLoad = 0
// The user a page-open load is running for; copies mounting together share it.
let openingFor: string | null = null
// True while an action is being saved. A second action started in that time
// is dropped, so a double tap cannot record a payment twice.
let saving = false

function publish(next: Snapshot) {
  snapshot = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot() {
  return snapshot
}

/** Fetches the user's data into the shared copy. Throws when the fetch fails. */
async function reload(userId: string): Promise<void> {
  const load = ++latestLoad
  const data = await api.fetchLendingData(userId)
  if (load === latestLoad && snapshot.userId === userId) {
    publish({ userId, data, loading: false })
  }
}

/** Loads when a page opens. What is already held stays on screen meanwhile. */
function open(userId: string) {
  if (snapshot.userId !== userId) publish({ userId, data: EMPTY, loading: true })
  if (openingFor === userId) return
  openingFor = userId
  reload(userId)
    .catch((e) => {
      if (snapshot.userId === userId && snapshot.loading) {
        publish({ ...snapshot, loading: false })
      }
      toast.error("Failed to load lendings")
      console.error(e)
    })
    .finally(() => {
      if (openingFor === userId) openingFor = null
    })
}

/**
 * Runs one action, then reloads. `action` returns the success message, or
 * null when it has already told the user what happened. Resolves true when
 * the change was saved.
 */
async function run(
  userId: string | undefined,
  failure: string,
  action: (userId: string) => Promise<string | null>,
): Promise<boolean> {
  if (!userId || saving) return false
  saving = true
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
      await reload(userId)
    } catch (e) {
      if (saved) toast.error("Saved, but the page could not refresh. Reload to see it.")
      console.error(e)
      return saved
    }
    if (saved && message) toast.success(message)
    return saved
  } finally {
    saving = false
  }
}

function reject(message: string): false {
  toast.error(message)
  return false
}

// ---------- Hook ----------

/**
 * Everything the Lending screens need, and the actions. Every action
 * resolves true when the change was saved and false when it was not, so a
 * dialog knows whether to close.
 */
export function useLending() {
  const { user } = useAuth()
  const userId = user?.id
  const shared = useSyncExternalStore(subscribe, getSnapshot)
  const mine = userId !== undefined && shared.userId === userId
  const data = mine ? shared.data : EMPTY
  const loading = !mine || shared.loading
  const [today] = useState(todayString)
  const currentMonth = monthKey(today)

  useEffect(() => {
    if (userId) open(userId)
  }, [userId])

  const actions = useMemo(() => {
    // Actions read the data as it is when they run, not as it was when the
    // screen last rendered.
    const current = () => (snapshot.userId === userId ? snapshot.data : EMPTY)
    const lendingById = (lendingId: string) =>
      current().lendings.find((lending) => lending.id === lendingId)

    return {
      async createLending(form: LendingFormData): Promise<boolean> {
        const name = normalizeName(form.personName)
        if (!name) return reject("Enter the person's name.")
        if (!(form.amount > 0)) return reject("Enter the amount you lent.")
        if (!(form.interestRate > 0)) return reject("Enter the interest rate.")
        if (!form.lentOn || form.lentOn > today) {
          return reject("Pick the date you lent the money. It cannot be in the future.")
        }

        return run(userId, "Failed to add lending", async (uid) => {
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
        const lending = lendingById(lendingId)
        if (!lending) return false
        const { left } = interestEntry(lending, current(), month, currentMonth)
        if (!(amount > 0)) return reject("Enter the amount you received.")
        if (amount > left) {
          return reject(`Only ${formatRupees(left)} is left for this month.`)
        }
        return run(userId, "Failed to record payment", async (uid) => {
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
        const lending = lendingById(lendingId)
        if (!lending) return false
        const { left } = interestEntry(lending, current(), month, currentMonth)
        if (left <= 0) return true
        const name =
          current().people.find((person) => person.id === lending.person_id)?.name ?? ""
        return run(userId, "Failed to mark paid", async (uid) => {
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
        return run(userId, "Failed to undo payment", async () => {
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
        const error = repaymentError(lending, current(), amount, repaidOn, today)
        if (error) return reject(error)
        return run(userId, "Failed to record capital returned", async (uid) => {
          await api.createRepayment(uid, lendingId, amount, repaidOn)
          return `${formatRupees(amount)} capital returned`
        })
      },

      removeRepayment(repaymentId: string): Promise<boolean> {
        return run(userId, "Failed to remove repayment", async () => {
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
        const error = closeError(lending, current(), closedOn, today)
        if (error) return reject(error)
        const include =
          includeClosingMonth || mustIncludeClosingMonth(lending, current(), closedOn)
        return run(userId, "Failed to close lending", async () => {
          await api.closeLending(
            lendingId,
            closedOn,
            lastInterestMonthFor(closedOn, include),
          )
          return "Lending closed"
        })
      },

      deleteLending(lendingId: string): Promise<boolean> {
        return run(userId, "Failed to delete lending", async () => {
          await api.deleteLending(lendingId)
          return "Lending deleted"
        })
      },
    }
  }, [userId, today, currentMonth])

  return { data, loading, today, currentMonth, ...actions }
}
