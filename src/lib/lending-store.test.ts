import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { LendingData } from "@/types/lending"

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() },
}))
vi.mock("@/lib/lending-api", () => ({ fetchLendingData: vi.fn() }))

import { toast } from "sonner"
import { fetchLendingData } from "@/lib/lending-api"
import {
  getSnapshot,
  openLending,
  resetLendingStore,
  runAction,
  subscribe,
} from "./lending-store"

const USER = "user-1"
const fetchMock = vi.mocked(fetchLendingData)

/** Data told apart by how many payments it holds. */
function dataWith(payments: number): LendingData {
  return {
    people: [],
    lendings: [],
    repayments: [],
    payments: Array.from({ length: payments }, (_, index) => ({
      id: `pay-${index}`,
      lending_id: "l1",
      interest_month: "2026-12-01",
      amount: 100,
      paid_on: "2026-12-14",
      created_at: "2026-12-14T00:00:00Z",
    })),
  }
}

/** A fetch that finishes only when the test says so. */
function pendingFetch() {
  let resolve!: (data: LendingData) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<LendingData>((res, rej) => {
    resolve = res
    reject = rej
  })
  fetchMock.mockReturnValueOnce(promise)
  return { resolve, reject }
}

const paymentsShown = () => getSnapshot().data.payments.length

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 14, 10, 0, 0))
  vi.spyOn(console, "error").mockImplementation(() => {})
  fetchMock.mockReset()
  vi.mocked(toast.error).mockReset()
  vi.mocked(toast.success).mockReset()
  vi.mocked(toast.info).mockReset()
  resetLendingStore()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("opening a page", () => {
  it("loads once for page copies that open together", async () => {
    fetchMock.mockResolvedValue(dataWith(3))
    const first = openLending(USER)
    const second = openLending(USER)
    expect(getSnapshot().status).toBe("loading")
    await Promise.all([first, second])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(getSnapshot()).toMatchObject({ userId: USER, status: "ready", today: "2026-12-14" })
    expect(paymentsShown()).toBe(3)
  })

  it("tells every listener when the data arrives", async () => {
    fetchMock.mockResolvedValue(dataWith(1))
    const listener = vi.fn()
    const stop = subscribe(listener)
    await openLending(USER)
    expect(listener).toHaveBeenCalled()
    stop()
    listener.mockClear()
    await openLending(USER)
    expect(listener).not.toHaveBeenCalled()
  })

  it("reports a first load that fails as failed, not as an empty account", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"))
    await openLending(USER)
    expect(getSnapshot().status).toBe("failed")

    fetchMock.mockResolvedValueOnce(dataWith(2))
    const retry = openLending(USER)
    expect(getSnapshot().status).toBe("loading")
    await retry
    expect(getSnapshot().status).toBe("ready")
    expect(paymentsShown()).toBe(2)
  })

  it("keeps what is on screen when a later refresh fails", async () => {
    fetchMock.mockResolvedValueOnce(dataWith(2))
    await openLending(USER)
    fetchMock.mockRejectedValueOnce(new Error("offline"))
    await openLending(USER)
    expect(getSnapshot().status).toBe("ready")
    expect(paymentsShown()).toBe(2)
  })

  it("refreshes the data and the date when the page is come back to", async () => {
    fetchMock.mockResolvedValueOnce(dataWith(1))
    await openLending(USER)
    expect(getSnapshot().today).toBe("2026-12-14")

    // Left open overnight; a payment was recorded on another device meanwhile.
    vi.setSystemTime(new Date(2027, 0, 1, 8, 0, 0))
    fetchMock.mockResolvedValueOnce(dataWith(2))
    await openLending(USER)
    expect(getSnapshot().today).toBe("2027-01-01")
    expect(paymentsShown()).toBe(2)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("never shows one person's data to another", async () => {
    fetchMock.mockResolvedValueOnce(dataWith(5))
    await openLending(USER)

    const late = pendingFetch()
    const stale = openLending(USER)
    fetchMock.mockResolvedValueOnce(dataWith(1))
    const other = openLending("user-2")
    expect(getSnapshot()).toMatchObject({ userId: "user-2", status: "loading" })
    expect(paymentsShown()).toBe(0)

    late.resolve(dataWith(9))
    await Promise.all([stale, other])
    expect(getSnapshot()).toMatchObject({ userId: "user-2", status: "ready" })
    expect(paymentsShown()).toBe(1)
  })
})

describe("saving a change", () => {
  beforeEach(async () => {
    fetchMock.mockResolvedValueOnce(dataWith(1))
    await openLending(USER)
  })

  it("reloads, then says what was saved", async () => {
    fetchMock.mockResolvedValueOnce(dataWith(2))
    const saved = await runAction(USER, "Failed to mark paid", async () => "₹4,000 marked paid")
    expect(saved).toBe(true)
    expect(paymentsShown()).toBe(2)
    expect(toast.success).toHaveBeenCalledWith("₹4,000 marked paid")
    expect(getSnapshot().saving).toBe(false)
  })

  it("refuses a second change while one is saving, and says so", async () => {
    let finishFirst!: (message: string) => void
    const first = runAction(USER, "Failed", () => new Promise<string>((resolve) => (finishFirst = resolve)))
    expect(getSnapshot().saving).toBe(true)

    const secondAction = vi.fn(async () => "second")
    const second = await runAction(USER, "Failed", secondAction)
    expect(second).toBe(false)
    expect(secondAction).not.toHaveBeenCalled()
    expect(toast.info).toHaveBeenCalledWith("Still saving the last change. Try again in a moment.")

    fetchMock.mockResolvedValueOnce(dataWith(2))
    finishFirst("first")
    expect(await first).toBe(true)
    expect(getSnapshot().saving).toBe(false)
  })

  it("reports a change that failed, and still reloads", async () => {
    fetchMock.mockResolvedValueOnce(dataWith(1))
    const saved = await runAction(USER, "Failed to mark paid", async () => {
      throw new Error("no")
    })
    expect(saved).toBe(false)
    expect(toast.error).toHaveBeenCalledWith("Failed to mark paid")
    expect(toast.success).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(getSnapshot()).toMatchObject({ status: "ready", saving: false })
  })

  it("shows the result at once, even if another load started meanwhile", async () => {
    const reload = pendingFetch()
    const action = runAction(USER, "Failed", async () => "saved")
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))

    // A second copy of the page opens while the reload is on its way.
    const opened = pendingFetch()
    void openLending(USER)

    reload.resolve(dataWith(2))
    expect(await action).toBe(true)
    expect(paymentsShown()).toBe(2)

    opened.resolve(dataWith(2))
  })

  it("does not let a load from before the change put the old data back", async () => {
    // A refresh is already on its way when the change is saved.
    const before = pendingFetch()
    const refresh = openLending(USER)

    fetchMock.mockResolvedValueOnce(dataWith(2))
    expect(await runAction(USER, "Failed", async () => "saved")).toBe(true)
    expect(paymentsShown()).toBe(2)

    before.resolve(dataWith(1))
    await refresh
    expect(paymentsShown()).toBe(2)
  })

  it("takes the page off screen when a change was saved but could not be reloaded", async () => {
    const before = pendingFetch()
    const refresh = openLending(USER)

    fetchMock.mockRejectedValueOnce(new Error("offline"))
    const saved = await runAction(USER, "Failed", async () => "saved")
    expect(saved).toBe(true)
    expect(toast.error).toHaveBeenCalledWith("Saved, but the page could not refresh.")
    expect(toast.success).not.toHaveBeenCalled()
    // The rows on screen no longer match what is saved; leaving them up
    // would let the same payment be recorded again.
    expect(getSnapshot().status).toBe("failed")

    // The refresh from before the change must not bring the old rows back.
    before.resolve(dataWith(1))
    await refresh
    expect(getSnapshot().status).toBe("failed")

    fetchMock.mockResolvedValueOnce(dataWith(2))
    await openLending(USER)
    expect(getSnapshot().status).toBe("ready")
    expect(paymentsShown()).toBe(2)
  })

  it("does nothing when no one is signed in", async () => {
    const action = vi.fn(async () => "saved")
    expect(await runAction(undefined, "Failed", action)).toBe(false)
    expect(action).not.toHaveBeenCalled()
  })
})
