import { supabase } from "./supabase"
import { sleevesToKiteCost } from "./net-worth-utils"

/**
 * Cost put into the Kite portfolio from each sleeve\'s latest snapshot.
 * Stocks: latest row (empty stock_holdings = none held).
 * Funds: latest row that has mf_units (null mf_units can mean the MF API
 * failed that day, so those rows are skipped).
 * No snapshots at all → 0. Unreadable fund data → null.
 */
export async function fetchLatestKiteCost(userId: string): Promise<number | null> {
  const [stockRes, fundRes] = await Promise.all([
    supabase
      .from("kite_holdings_snapshots")
      .select("snapshot_date, stock_holdings")
      .eq("user_id", userId)
      .order("snapshot_date", { ascending: false })
      .limit(1),
    supabase
      .from("kite_holdings_snapshots")
      .select("snapshot_date, mf_units")
      .eq("user_id", userId)
      .not("mf_units", "is", null)
      .order("snapshot_date", { ascending: false })
      .limit(1),
  ])
  if (stockRes.error) throw stockRes.error
  if (fundRes.error) throw fundRes.error

  const stockRow = stockRes.data?.[0]
  const fundRow = fundRes.data?.[0]
  return sleevesToKiteCost(
    stockRow ? stockRow.stock_holdings : null,
    fundRow ? fundRow.mf_units : null,
  )
}
