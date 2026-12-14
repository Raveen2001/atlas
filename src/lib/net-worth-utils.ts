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
 * Cost held when stocks and funds may come from different snapshot rows
 * (each sleeve's latest). `null` for a sleeve means no snapshot for that
 * sleeve → treat as zero put in. A present but unreadable sleeve is unknown.
 */
export function sleevesToKiteCost(
  stockHoldings: unknown | null,
  mfUnits: unknown | null,
): number | null {
  const stocks = stockHoldings === null ? 0 : stockCost(stockHoldings)
  const funds = mfUnits === null ? 0 : fundCost(mfUnits)
  if (stocks === null || funds === null) return null
  return Math.round((stocks + funds) * 100) / 100
}

/**
 * Cost held in one snapshot row. Missing stock holdings mean no stocks (0).
 * A null mf_units field means no funds on that row (sync behaviour).
 */
export function kiteCostHeld(
  stockHoldings: unknown,
  mfUnits: unknown,
): number | null {
  return sleevesToKiteCost(
    stockHoldings === null || stockHoldings === undefined ? null : stockHoldings,
    mfUnits === null || mfUnits === undefined ? null : mfUnits,
  )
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
