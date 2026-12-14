import { useCallback, useEffect, useMemo, useState } from "react"
import { useAuth } from "@/hooks/use-auth"
import { fetchMonthFlowData, type MonthFlowData } from "@/lib/investment-flow-api"
import { monthFlow, type MonthFlow } from "@/lib/investment-flow-utils"
import type { MonthKey } from "@/types/lending"

/**
 * Net new money put into stocks and mutual funds in one month. See
 * investment-flow-utils for how it is worked out.
 */
export function useInvestmentFlow(month: MonthKey): {
  status: "loading" | "ready" | "failed"
  /** Set when status is "ready". */
  flow: MonthFlow | null
  /** The user's first snapshot date: null if there is none, undefined until known. */
  firstSnapshotDate: string | null | undefined
  retry: () => void
} {
  const { user } = useAuth()
  const userId = user?.id
  const [attempt, setAttempt] = useState(0)
  // What was loaded, and what it was loaded for. `data` is null when the
  // load failed.
  const [loaded, setLoaded] = useState<{ key: string; data: MonthFlowData | null } | null>(null)
  const [first, setFirst] = useState<{ userId: string; date: string | null } | null>(null)

  const key = userId ? `${userId}|${month}|${attempt}` : null

  useEffect(() => {
    if (!userId || !key) return
    // Set when the month, the user or the attempt changes before the answer
    // arrives; that answer is then for something no longer on screen.
    let dropped = false
    fetchMonthFlowData(userId, month).then(
      (data) => {
        if (dropped) return
        setLoaded({ key, data })
        setFirst({ userId, date: data.firstSnapshotDate })
      },
      (e) => {
        if (dropped) return
        console.error(e)
        setLoaded({ key, data: null })
      },
    )
    return () => {
      dropped = true
    }
  }, [userId, month, key])

  // Only an answer loaded for exactly what is asked for now counts.
  const data = loaded && loaded.key === key ? loaded.data : undefined
  const flow = useMemo(() => (data ? monthFlow(data.points, data.booked) : null), [data])
  const retry = useCallback(() => setAttempt((count) => count + 1), [])

  return {
    status: data === undefined ? "loading" : data === null ? "failed" : "ready",
    flow,
    firstSnapshotDate: first && first.userId === userId ? first.date : undefined,
    retry,
  }
}
