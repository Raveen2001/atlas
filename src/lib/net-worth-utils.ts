import { isInvestmentAsset } from "@/lib/asset-utils"
import { fundCost, stockCost } from "@/lib/investment-flow-utils"
import { capitalOut } from "@/lib/lending-utils"
import type { Asset } from "@/types/assets"
import type { LendingData } from "@/types/lending"

/** null = this leg could not be known (not "zero"). */
export interface NetWorthLegs {
  assets: number | null
  investments: number | null
  lending: number | null
}

export interface NetWorthTotals extends NetWorthLegs {
  /** null if any leg is null. */
  netWorth: number | null
}

/** Purchase total of active investment assets (land, gold, silver, jewellery). */
export function assetsPutIn(assets: Asset[]): number {
  return assets
    .filter((asset) => asset.status === "active" && isInvestmentAsset(asset))
    .reduce((total, asset) => total + asset.purchase_price, 0)
}

/**
 * Cost held in a Kite snapshot. Missing stock holdings mean no stocks (0).
 * Unknown fund cost makes the whole investments leg unknown.
 */
export function kiteCostHeld(
  stockHoldings: unknown,
  mfUnits: unknown,
): number | null {
  const stocks = stockCost(stockHoldings)
  // The sync writes mf_units: null when no funds are held; that is zero, not unknown.
  const funds = mfUnits == null ? 0 : fundCost(mfUnits)
  if (stocks === null || funds === null) return null
  return Math.round((stocks + funds) * 100) / 100
}

/** Capital still out across all lendings (closed ones are zero). */
export function lendingCapitalOut(data: LendingData): number {
  return data.lendings.reduce(
    (total, lending) => total + capitalOut(lending, data),
    0,
  )
}

export function netWorthTotals(legs: NetWorthLegs): NetWorthTotals {
  const { assets, investments, lending } = legs
  const netWorth =
    assets === null || investments === null || lending === null
      ? null
      : Math.round((assets + investments + lending) * 100) / 100
  return { assets, investments, lending, netWorth }
}
