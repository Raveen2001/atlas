import { describe, expect, it } from "vitest"
import * as u from "./lending-utils"
import type { InterestPayment, Lending, LendingData, LendingPerson } from "@/types/lending"

const CUR = "2026-12"
const TODAY = "2026-12-14"
const at = "2026-01-01T00:00:00Z"
const person = (id: string, name: string): LendingPerson => ({ id, name, created_at: at, updated_at: at })
const lend = (id: string, person_id: string, amount: number, interest_rate: number, lent_on: string,
  closed_on: string | null = null, last_interest_month: string | null = null): Lending =>
  ({ id, person_id, amount, interest_rate, lent_on, note: null, closed_on, last_interest_month, created_at: at, updated_at: at })
const pay = (lending_id: string, month: string, amount: number): InterestPayment =>
  ({ id: `${lending_id}-${month}-${amount}`, lending_id, interest_month: `${month}-01`, amount, paid_on: `${month}-28`, created_at: at })

const l1 = lend("l1", "p1", 200000, 24, "2026-07-12")
const l2 = lend("l2", "p2", 100000, 30, "2026-09-03")
const l3 = lend("l3", "p3", 150000, 18, "2026-08-06", "2026-10-28", "2026-10-01")
const l4 = lend("l4", "p1", 75000, 20, "2026-11-08")
const l5 = lend("l5", "p4", 50000, 31.5, "2026-12-02")
const data: LendingData = {
  people: [person("p1", "Suresh Kumar"), person("p2", "Anitha R"), person("p3", "Lakshmi Traders"), person("p4", "Mohan Das")],
  lendings: [l1, l2, l3, l4, l5],
  repayments: [{ id: "r1", lending_id: "l2", amount: 40000, repaid_on: "2026-11-20", created_at: at }],
  payments: [
    ...["2026-07", "2026-08", "2026-09", "2026-10", "2026-11"].map((m) => pay("l1", m, 4000)),
    pay("l2", "2026-09", 2500), pay("l2", "2026-10", 2500), pay("l2", "2026-11", 1500),
    ...["2026-08", "2026-09", "2026-10"].map((m) => pay("l3", m, 2250)),
    pay("l4", "2026-11", 1250), pay("l5", "2026-12", 1313),
  ],
}
const withPayments = (...extra: InterestPayment[]): LendingData => ({ ...data, payments: [...data.payments, ...extra] })

describe("months", () => {
  it("reads the month from the date string", () => {
    expect(u.monthKey("2026-12-01")).toBe("2026-12")
    expect(u.monthStart("2026-12")).toBe("2026-12-01")
    expect(u.addMonths("2026-12", 1)).toBe("2027-01")
    expect(u.addMonths("2026-01", -1)).toBe("2025-12")
    expect(u.formatMonth("2026-12")).toBe("December 2026")
  })
  it("lists the months before the current one", () => {
    expect(u.monthsBefore("2026-10-10", CUR)).toEqual(["2026-10", "2026-11"])
    expect(u.monthsBefore("2026-12-02", CUR)).toEqual([])
  })
  it("finds the earliest month to step back to", () => {
    expect(u.earliestMonth(data, CUR)).toBe("2026-07")
    expect(u.earliestMonth({ ...data, lendings: [] }, CUR)).toBe(CUR)
  })
})

describe("monthlyInterest", () => {
  it("is balance x rate / 1200, rounded half up", () => {
    expect(u.monthlyInterest(200000, 24)).toBe(4000)
    expect(u.monthlyInterest(10000, 10)).toBe(83)
    expect(u.monthlyInterest(50000, 31.5)).toBe(1313) // 1312.5
    expect(u.monthlyInterest(42000, 0.7)).toBe(25) // 24.5, inexact in floating point
  })
})

describe("interestEntry", () => {
  it("charges the balance at the start of the month", () => {
    expect(u.interestEntry(l2, data, "2026-11", CUR)).toMatchObject({ balance: 100000, due: 2500, received: 1500, left: 1000, status: "partial" })
    expect(u.interestEntry(l2, data, "2026-12", CUR)).toMatchObject({ balance: 60000, due: 1500, received: 0, left: 1500, status: "unpaid" })
  })
  it("is zero outside the lending's interest months", () => {
    expect(u.interestEntry(l1, data, "2026-06", CUR).due).toBe(0)
    expect(u.interestEntry(l1, data, "2027-01", CUR).due).toBe(0)
    expect(u.interestEntry(l3, data, "2026-10", CUR)).toMatchObject({ due: 2250, status: "paid" })
    expect(u.interestEntry(l3, data, "2026-11", CUR).due).toBe(0)
  })
  it("treats an overpaid month as paid with nothing left", () => {
    const over = withPayments(pay("l2", "2026-12", 2500))
    expect(u.interestEntry(l2, over, "2026-12", CUR)).toMatchObject({ due: 1500, received: 2500, left: 0, status: "paid" })
    expect(u.monthTotals(over, "2026-12", CUR).realised).toBe(1313 + 2500)
  })
})

describe("lendingEntries", () => {
  it("lists every interest month, oldest first", () => {
    expect(u.lendingEntries(l2, data, CUR).map((e) => e.month)).toEqual(["2026-09", "2026-10", "2026-11", "2026-12"])
    expect(u.lendingEntries(l3, data, CUR).map((e) => e.month)).toEqual(["2026-08", "2026-09", "2026-10"])
  })
  it("stops before the closing month when it was not charged", () => {
    const closed = lend("x", "p1", 150000, 18, "2026-08-06", "2026-10-28", "2026-09-01")
    expect(u.lendingEntries(closed, data, CUR).map((e) => e.month)).toEqual(["2026-08", "2026-09"])
  })
  it("is empty for a lending that never earned interest", () => {
    const never = lend("y", "p1", 10000, 12, "2026-12-05", "2026-12-05", "2026-11-01")
    expect(u.lendingEntries(never, data, CUR)).toEqual([])
    expect(u.capitalOut(never, data)).toBe(0)
  })
})

describe("monthTotals", () => {
  it.each([
    ["2026-12", 8063, 1313, 50000],
    ["2026-11", 7750, 6750, 75000],
    ["2026-10", 8750, 8750, 0],
    ["2026-09", 8750, 8750, 100000],
    ["2026-08", 6250, 6250, 150000],
    ["2026-07", 4000, 4000, 200000],
  ])("%s", (month, incoming, realised, outgoing) => {
    expect(u.monthTotals(data, month, CUR)).toMatchObject({ incoming, realised, outgoing })
  })
  it("lists only lendings with interest due, and the lendings made that month", () => {
    const t = u.monthTotals(data, "2026-12", CUR)
    expect(t.entries.map((e) => e.lending.id)).toEqual(["l1", "l2", "l4", "l5"])
    expect(t.lent.map((l) => l.id)).toEqual(["l5"])
  })
  it("counts a payment for a month with no interest due", () => {
    expect(u.monthTotals(withPayments(pay("l3", "2026-11", 500)), "2026-11", CUR).realised).toBe(6750 + 500)
  })
})

describe("overdue and capital", () => {
  it("lists unpaid interest from before the current month", () => {
    expect(u.overdueEntries(data, CUR).map((e) => [e.lending.id, e.month, e.left])).toEqual([["l2", "2026-11", 1000]])
  })
  it("knows the capital still out", () => {
    expect(u.capitalOut(l2, data)).toBe(60000)
    expect(u.capitalOut(l3, data)).toBe(0)
  })
})

describe("people", () => {
  it("matches names without regard to case or spacing", () => {
    expect(u.normalizeName("  suresh   KUMAR ")).toBe("suresh KUMAR")
    expect(u.findPerson(data.people, "  suresh   KUMAR ")?.id).toBe("p1")
    expect(u.findPerson(data.people, "Suresh")).toBeUndefined()
  })
})

describe("capital actions", () => {
  it("validates a capital repayment", () => {
    expect(u.repaymentError(l2, data, 0, TODAY, TODAY)).toBe("Enter the amount returned.")
    expect(u.repaymentError(l2, data, 60000, TODAY, TODAY)).toBe("That is the full amount. Use Close lending instead.")
    expect(u.repaymentError(l2, data, 1000, "2026-09-02", TODAY)).toBe("Pick a date between the day you lent and today.")
    expect(u.repaymentError(l2, data, 1000, "2026-12-15", TODAY)).toBe("Pick a date between the day you lent and today.")
    expect(u.repaymentError(l2, data, 1000, TODAY, TODAY)).toBeNull()
  })
  it("finds the earliest date a lending can be closed", () => {
    expect(u.earliestCloseDate(l2, data)).toBe("2026-11-20") // latest repayment
    expect(u.earliestCloseDate(l1, data)).toBe("2026-11-01") // latest paid month
    expect(u.earliestCloseDate(l5, data)).toBe("2026-12-02") // lent date
    expect(u.closeError(l2, data, "2026-11-19", TODAY)).not.toBeNull()
    expect(u.closeError(l2, data, "2026-12-15", TODAY)).not.toBeNull()
    expect(u.closeError(l2, data, "2026-11-20", TODAY)).toBeNull()
  })
  it("works out the last interest month on closing", () => {
    expect(u.lastInterestMonthFor("2026-12-14", true)).toBe("2026-12-01")
    expect(u.lastInterestMonthFor("2026-12-14", false)).toBe("2026-11-01")
    expect(u.lastInterestMonthFor("2026-01-05", false)).toBe("2025-12-01")
    expect(u.mustIncludeClosingMonth(l5, data, "2026-12-14")).toBe(true)
    expect(u.mustIncludeClosingMonth(l1, data, "2026-12-14")).toBe(false)
  })
})

describe("formatting", () => {
  it("formats rupees and rates", () => {
    expect(u.formatRupees(100000)).toBe("₹1,00,000")
    expect(u.formatRupees(1312.5)).toBe("₹1,313")
    expect(u.formatRate(31.5)).toBe("31.5%")
    expect(u.formatRate(24)).toBe("24%")
  })

  it("counts things in words", () => {
    expect(u.countLabel(1, "lending")).toBe("1 lending")
    expect(u.countLabel(3, "lending")).toBe("3 lendings")
    expect(u.countLabel(0, "month")).toBe("0 months")
    expect(u.countLabel(1, "person", "people")).toBe("1 person")
    expect(u.countLabel(2, "person", "people")).toBe("2 people")
  })

  it("takes initials from a name", () => {
    expect(u.initials("Arun Kumar")).toBe("AK")
    expect(u.initials("  suresh  ")).toBe("S")
    expect(u.initials("Mary Ann Joseph")).toBe("MA")
    expect(u.initials("")).toBe("")
  })
})

describe("collectedPercent", () => {
  it("is the share of the month's interest that has come in", () => {
    expect(u.collectedPercent(u.monthTotals(data, "2026-12", CUR))).toBe(16)
    expect(u.collectedPercent(u.monthTotals(data, "2026-10", CUR))).toBe(100)
  })

  it("is 0 when nothing is due", () => {
    expect(u.collectedPercent(u.monthTotals(data, "2026-06", CUR))).toBe(0)
  })

  it("does not let one lending's overpayment hide what the others still owe", () => {
    const overpaid = u.monthTotals(withPayments(pay("l5", "2026-12", 99999)), "2026-12", CUR)
    expect(overpaid.realised).toBe(1313 + 99999)
    expect(overpaid.pending).toBe(4000 + 1500 + 1250)
    expect(u.collectedPercent(overpaid)).toBe(16)
  })
})

describe("pending", () => {
  it("is what is still left on the month's interest, lending by lending", () => {
    expect(u.monthTotals(data, "2026-12", CUR).pending).toBe(6750)
    expect(u.monthTotals(data, "2026-11", CUR).pending).toBe(1000)
    expect(u.monthTotals(data, "2026-10", CUR).pending).toBe(0)
  })

  it("stays owed when another lending was paid more than its due", () => {
    // l2 paid October's 2,500; a repayment backdated to September then lowers that due to 1,500.
    const backdated: LendingData = {
      ...data,
      repayments: [...data.repayments, { id: "r2", lending_id: "l2", amount: 40000, repaid_on: "2026-09-20", created_at: at }],
      payments: data.payments.filter((p) => !(p.lending_id === "l1" && p.interest_month === "2026-10-01")),
    }
    const october = u.monthTotals(backdated, "2026-10", CUR)
    expect(october.incoming).toBe(4000 + 1500 + 2250)
    expect(october.realised).toBe(2500 + 2250)
    expect(october.pending).toBe(4000)
    expect(u.collectedPercent(october)).toBe(48)
  })
})

describe("a repayment on the first of a month", () => {
  it("lowers the interest from the following month, not that one", () => {
    const first: LendingData = {
      ...data,
      repayments: [{ id: "r3", lending_id: "l1", amount: 100000, repaid_on: "2026-10-01", created_at: at }],
    }
    expect(u.interestEntry(l1, first, "2026-10", CUR).due).toBe(4000)
    expect(u.interestEntry(l1, first, "2026-11", CUR).due).toBe(2000)
  })
})

describe("amountDigits", () => {
  it("keeps the whole rupees of whatever was typed or pasted", () => {
    expect(u.amountDigits("1,00,000")).toBe("100000")
    expect(u.amountDigits("₹ 25,000")).toBe("25000")
    expect(u.amountDigits("007")).toBe("7")
    expect(u.amountDigits("")).toBe("")
    expect(u.amountDigits("abc")).toBe("")
  })

  it("drops paise instead of gluing them on", () => {
    expect(u.amountDigits("1500.50")).toBe("1500")
    expect(u.amountDigits("25,000.00")).toBe("25000")
    expect(u.amountDigits("1,500.")).toBe("1500")
    expect(u.amountDigits(".75")).toBe("")
  })

  it("stops at ten digits", () => {
    expect(u.amountDigits("123456789012")).toBe("1234567890")
  })
})

describe("lentOnError", () => {
  it("accepts a date from 2000 up to today", () => {
    expect(u.lentOnError("2026-12-14", TODAY)).toBeNull()
    expect(u.lentOnError("2000-01-01", TODAY)).toBeNull()
  })

  it("refuses a missing or future date", () => {
    expect(u.lentOnError("", TODAY)).toBe("Pick the date you lent the money. It cannot be in the future.")
    expect(u.lentOnError("2026-12-15", TODAY)).toBe("Pick the date you lent the money. It cannot be in the future.")
  })

  it("refuses a mistyped year", () => {
    expect(u.lentOnError("0202-12-14", TODAY)).toBe("Check the year in the date you lent the money.")
    expect(u.lentOnError("1999-12-31", TODAY)).toBe("Check the year in the date you lent the money.")
    expect(u.lentOnError("12026-01-01", TODAY)).toBe("Pick the date you lent the money. It cannot be in the future.")
  })
})

describe("interestRateError", () => {
  it("accepts zero and positive rates", () => {
    expect(u.interestRateError("0")).toBeNull()
    expect(u.interestRateError("0.0")).toBeNull()
    expect(u.interestRateError("24")).toBeNull()
    expect(u.interestRateError("31.5")).toBeNull()
  })

  it("refuses a blank rate, so an empty field is not treated as 0%", () => {
    expect(u.interestRateError("")).toBe("Enter the interest rate.")
    expect(u.interestRateError("   ")).toBe("Enter the interest rate.")
  })

  it("refuses a negative rate", () => {
    expect(u.interestRateError("-1")).toBe("Enter the interest rate.")
  })
})

describe("monthlyInterest at 0%", () => {
  it("is zero", () => {
    expect(u.monthlyInterest(200000, 0)).toBe(0)
  })
})

describe("addMonths with early years", () => {
  it("keeps four-digit years", () => {
    expect(u.addMonths("0999-12", 1)).toBe("1000-01")
    expect(u.addMonths("0202-01", 1)).toBe("0202-02")
  })
})
