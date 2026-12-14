import { toast } from "sonner"
import { fetchLendingData } from "@/lib/lending-api"
import { todayString } from "@/lib/lending-utils"
import type { LendingData } from "@/types/lending"

// The lending data, held once for the whole app.
//
// The app layout mounts every page twice, once inside the desktop layout and
// once inside the phone layout, and shows one of them. If each copy kept its
// own data, the hidden copy would go stale after a change, and turning a
// phone sideways would bring it on screen with a paid month still looking
// unpaid. So the data lives here and every mounted useLending reads the same
// copy.

export const EMPTY_LENDING_DATA: LendingData = {
  people: [],
  lendings: [],
  repayments: [],
  payments: [],
}

export interface LendingSnapshot {
  userId: string | null
  data: LendingData
  /**
   * "failed" means the data could not be loaded, or a change was saved and
   * could not be read back. Either way `data` is not what is saved, and a
   * screen must say so rather than show it.
   */
  status: "loading" | "ready" | "failed"
  /** True while a change is being saved. Only one is saved at a time. */
  saving: boolean
  /** Today as YYYY-MM-DD, brought up to date whenever a page is opened or come back to. */
  today: string
}

function initial(): LendingSnapshot {
  return {
    userId: null,
    data: EMPTY_LENDING_DATA,
    status: "loading",
    saving: false,
    today: todayString(),
  }
}

let snapshot = initial()
const listeners = new Set<() => void>()

// Loads are numbered in the order they start. A load's result is shown only
// if its number is above `shownUpTo`, which rises when a result is shown and
// when a change is saved. So an older load cannot overwrite a newer one, and
// a load that started before a change cannot put the old data back.
let lastLoad = 0
let shownUpTo = 0
// The page-open load on its way, shared by page copies that open together.
let opening: { userId: string; load: number; done: Promise<void> } | null = null

function publish(next: LendingSnapshot) {
  snapshot = next
  listeners.forEach((listener) => listener())
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getSnapshot(): LendingSnapshot {
  return snapshot
}

/** The user's data as it is now, for an action to check against. */
export function currentData(userId: string | undefined): LendingData {
  return userId !== undefined && snapshot.userId === userId && snapshot.status === "ready"
    ? snapshot.data
    : EMPTY_LENDING_DATA
}

/** Today's date, read from the clock again in case the page was left open overnight. */
export function syncToday(): string {
  const today = todayString()
  if (today !== snapshot.today) publish({ ...snapshot, today })
  return today
}

function startLoad(userId: string): { load: number; done: Promise<void> } {
  const load = ++lastLoad
  const done = fetchLendingData(userId).then((data) => {
    if (load > shownUpTo && snapshot.userId === userId) {
      shownUpTo = load
      publish({ ...snapshot, data, status: "ready" })
    }
  })
  return { load, done }
}

/**
 * Loads the user's data: when a page opens, when the app is come back to,
 * and when the user asks to try again. What is already on screen stays there
 * until the fresh data arrives.
 */
export function openLending(userId: string): Promise<void> {
  syncToday()
  if (snapshot.userId !== userId) {
    shownUpTo = lastLoad
    publish({ ...snapshot, userId, data: EMPTY_LENDING_DATA, status: "loading" })
  } else if (snapshot.status === "failed") {
    publish({ ...snapshot, status: "loading" })
  }

  // Share a load that is on its way, unless a change saved since it started
  // means its result will be thrown away.
  if (opening && opening.userId === userId && opening.load > shownUpTo) return opening.done

  const { load, done } = startLoad(userId)
  const settled = done
    .catch((e) => {
      console.error(e)
      // A refresh that fails leaves what is on screen alone. Only a load
      // with nothing to show yet is reported.
      if (load > shownUpTo && snapshot.userId === userId && snapshot.status === "loading") {
        publish({ ...snapshot, status: "failed" })
        toast.error("Failed to load lendings")
      }
    })
    .finally(() => {
      if (opening?.load === load) opening = null
    })
  opening = { userId, load, done: settled }
  return settled
}

/**
 * Saves one change, then reloads. `action` returns the success message, or
 * null when it has already told the user what happened. Resolves true when
 * the change was saved.
 */
export async function runAction(
  userId: string | undefined,
  failure: string,
  action: (userId: string) => Promise<string | null>,
): Promise<boolean> {
  if (!userId) return false
  if (snapshot.saving) {
    // Not run: a second tap on "Mark paid" must not record the payment twice.
    toast.info("Still saving the last change. Try again in a moment.")
    return false
  }
  publish({ ...snapshot, saving: true })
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

    // Any load that started before now may hold the data from before the change.
    shownUpTo = lastLoad
    // Reload even after a failure: an action made of several writes may have
    // saved some of them, and the screen must show what exists.
    try {
      await startLoad(userId).done
    } catch (e) {
      console.error(e)
      if (saved) {
        toast.error("Saved, but the page could not refresh.")
        // What is on screen no longer matches what is saved. Leaving it up
        // would invite recording the same payment again.
        if (snapshot.userId === userId) publish({ ...snapshot, status: "failed" })
      }
      return saved
    }
    if (saved && message) toast.success(message)
    return saved
  } finally {
    publish({ ...snapshot, saving: false })
  }
}

/** For tests: forget everything. */
export function resetLendingStore() {
  listeners.clear()
  lastLoad = 0
  shownUpTo = 0
  opening = null
  snapshot = initial()
}
