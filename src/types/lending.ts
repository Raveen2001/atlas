export type MonthKey = string // "YYYY-MM"

export interface LendingPerson { id: string; name: string; created_at: string; updated_at: string }
export interface Lending {
  id: string; person_id: string; amount: number; interest_rate: number; lent_on: string
  note: string | null; closed_on: string | null; last_interest_month: string | null
  created_at: string; updated_at: string
}
export interface CapitalRepayment { id: string; lending_id: string; amount: number; repaid_on: string; created_at: string }
export interface InterestPayment { id: string; lending_id: string; interest_month: string; amount: number; paid_on: string; created_at: string }
export interface LendingData { people: LendingPerson[]; lendings: Lending[]; repayments: CapitalRepayment[]; payments: InterestPayment[] }

export type InterestStatus = "paid" | "partial" | "unpaid"
export interface InterestEntry {
  lending: Lending; month: MonthKey; balance: number
  due: number; received: number; left: number; status: InterestStatus
}
export interface MonthTotals {
  incoming: number
  realised: number
  /** Interest for the month still not received, added up lending by lending. */
  pending: number
  outgoing: number
  entries: InterestEntry[]
  lent: Lending[]
}
export interface LendingFormData {
  personName: string; amount: number; interestRate: number; lentOn: string; note: string; earlierMonthsPaid: boolean
}
