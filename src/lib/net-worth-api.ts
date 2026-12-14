import { supabase } from "./supabase"
import { kiteCostHeld } from "./net-worth-utils"

/**
 * Cost put into the Kite portfolio as of the latest holdings snapshot.
 * null when that snapshot's cost cannot be read. 0 when there is no snapshot.
 */
export async function fetchLatestKiteCost(userId: string): Promise<number | null> {
  const { data, error } = await supabase
    .from("kite_holdings_snapshots")
    .select("snapshot_date, stock_holdings, mf_units")
    .eq("user_id", userId)
    .order("snapshot_date", { ascending: false })
    .limit(1)
  if (error) throw error
  const row = data?.[0]
  if (!row) return 0
  return kiteCostHeld(row.stock_holdings, row.mf_units)
}
