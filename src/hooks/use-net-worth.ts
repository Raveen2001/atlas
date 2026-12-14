import { useCallback, useEffect, useState } from "react"
import { useAuth } from "@/hooks/use-auth"
import { fetchAssets } from "@/lib/assets-api"
import { fetchLendingData } from "@/lib/lending-api"
import { fetchLatestKiteCost } from "@/lib/net-worth-api"
import {
  assetsPutIn,
  lendingCapitalOut,
  netWorthTotals,
  type NetWorthTotals,
} from "@/lib/net-worth-utils"

/**
 * Capital put into assets, Kite, and lending for the home strip.
 * A failed load is "failed", not an empty zero — empty success is ₹0.
 */
export function useNetWorth(): {
  status: "loading" | "ready" | "failed"
  totals: NetWorthTotals | null
  retry: () => void
} {
  const { user } = useAuth()
  const userId = user?.id
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<{
    key: string
    totals: NetWorthTotals | null
  } | null>(null)

  const key = userId ? `${userId}|${attempt}` : null

  useEffect(() => {
    if (!userId || !key) return
    let dropped = false
    Promise.all([
      fetchAssets(userId),
      fetchLendingData(userId),
      fetchLatestKiteCost(userId),
    ]).then(
      ([assets, lending, investments]) => {
        if (dropped) return
        setLoaded({
          key,
          totals: netWorthTotals({
            assets: assetsPutIn(assets),
            investments,
            lending: lendingCapitalOut(lending),
          }),
        })
      },
      (e) => {
        if (dropped) return
        console.error(e)
        setLoaded({ key, totals: null })
      },
    )
    return () => {
      dropped = true
    }
  }, [userId, key])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  const mine = loaded && loaded.key === key ? loaded.totals : undefined

  return {
    status: mine === undefined ? "loading" : mine === null ? "failed" : "ready",
    totals: mine ?? null,
    retry,
  }
}
