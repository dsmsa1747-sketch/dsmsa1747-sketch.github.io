"""Unit tests for assets/calc/core.js.

Run:  PYTHONUTF8=1 python scripts/test_calc.py
Exit: 0 all passed, 1 one or more failed, 2 engine unavailable.

The expected values marked SPEC come from the command document's test table
and are treated as fixed anchors: if one of these fails, suspect the inputs or
the rounding, not the formula.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import engine  # noqa: E402

PASS, FAIL = [], []


def check(name, cond, detail=""):
    (PASS if cond else FAIL).append(name)
    print(("  ok   " if cond else "  FAIL ") + name + (("  " + detail) if (detail and not cond) else ""))


def near(got, want, tol):
    return got is not None and abs(got - want) <= tol


# ---------------------------------------------------------------- run batch
CASES = [
    ("emi", {"principal": 30000000, "annualRate": 6, "months": 240, "dp": 0}),
    ("emi", {"principal": 250000, "annualRate": 7.5, "months": 360}),
    ("emi", {"principal": 10000000, "annualRate": 0, "months": 100, "dp": 0}),
    ("compound", {"principal": 1000, "annualRate": 5, "perYear": 1, "years": 10, "monthlyContribution": 0}),
    ("compound", {"principal": 1000, "annualRate": 5, "perYear": 12, "years": 10, "monthlyContribution": 0}),
    ("sip", {"monthly": 10000, "annualRate": 12, "years": 10}),
    ("cagr", {"begin": 100, "end": 250, "years": 5}),
    ("cagr", {"begin": 250, "end": 100, "years": 5}),
    ("payoff", {"balance": 20000000, "annualRate": 6, "payment": 500000, "extra": 0}),
    ("studentLoan", {"balance": 50000, "annualRate": 12, "payment": 400, "extra": 0}),
    ("affordability", {"annualIncome": 120000, "monthlyDebts": 500, "downPayment": 50000, "annualRate": 6, "months": 360}),
    ("leaseVsBuy", {"capCost": 35000, "residual": 21000, "term": 36, "apr": 6, "leaseDown": 2000,
                    "leaseTax": 40, "buyDown": 5000, "loanRate": 7, "loanTerm": 60, "maintenance": 60,
                    "resale": 18000, "horizon": 60}),
    ("autoPayoff", {"balance": 28000, "annualRate": 6.5, "payment": 400, "extra": 100}),
    ("lifeInsurance", {"debts": 20000, "income": 70000, "years": 10, "mortgage": 250000,
                       "education": 80000, "assets": 150000}),
    ("compound", {"principal": 10000, "annualRate": 7, "perYear": 12, "years": 20, "monthlyContribution": 300}),
    ("sip", {"monthly": 500, "annualRate": 9, "years": 15}),
    ("creditCard", {"balance": 8000, "apr": 22.9, "minPercent": 2, "minFloor": 25, "fixedPayment": 300}),
    ("retirement", {"annualSpending": 48000, "withdrawalRate": 4, "currentSavings": 120000,
                    "monthlySaving": 800, "annualReturn": 6, "years": 25}),
    ("cagr", {"begin": 15000, "end": 42000, "years": 7}),
    ("freelanceRate", {"targetIncome": 90000, "businessExpenses": 12000, "taxRate": 28,
                       "workDays": 230, "hoursPerDay": 8, "utilization": 65}),
    ("lifeInsurance", {"debts": 0, "income": 50000, "years": 5, "mortgage": 0, "education": 0, "assets": 900000}),
    ("lifeInsurance", {"debts": 0, "income": 0, "years": 0, "mortgage": 0, "education": 0, "assets": 0}),
    ("emi", {"principal": "30,000,000", "annualRate": 6, "months": 240, "dp": 0}),
    # ---- inputs that must be rejected, never crash
    ("emi", {"principal": "", "annualRate": 6, "months": 240}),
    ("emi", {"principal": "abc", "annualRate": 6, "months": 240}),
    ("emi", {"principal": 100000, "annualRate": -2, "months": 240}),
    ("emi", {"principal": 100000, "annualRate": 6, "months": 0}),
    ("emi", {"principal": 100000, "annualRate": 6, "months": 601}),
    ("emi", {"principal": "Infinity", "annualRate": 6, "months": 240}),
    ("cagr", {"begin": 1000, "end": 0, "years": 5}),
    ("cagr", {"begin": 0, "end": 1000, "years": 5}),
    ("cagr", {"begin": 1000, "end": 2000, "years": 0}),
    ("affordability", {"annualIncome": 36000, "monthlyDebts": 1100, "downPayment": 0, "annualRate": 6, "months": 360}),
    ("leaseVsBuy", {"capCost": 20000, "residual": 25000, "term": 36, "apr": 6, "leaseDown": 0,
                    "leaseTax": 0, "buyDown": 0, "loanRate": 7, "loanTerm": 60, "maintenance": 0,
                    "resale": 0, "horizon": 36}),
    ("payoff", {"balance": 10000, "annualRate": 6, "payment": 0, "extra": 0}),
    ("freelanceRate", {"targetIncome": 90000, "businessExpenses": 0, "taxRate": 28,
                       "workDays": 230, "hoursPerDay": 8, "utilization": 0}),
    ("freelanceRate", {"targetIncome": 90000, "businessExpenses": 0, "taxRate": 95,
                       "workDays": 230, "hoursPerDay": 8, "utilization": 65}),
    ("retirement", {"annualSpending": 48000, "withdrawalRate": 0, "currentSavings": 0,
                    "monthlySaving": 500, "annualReturn": 6, "years": 20}),
    ("compound", {"principal": 1000, "annualRate": 5, "perYear": 1, "years": 0, "monthlyContribution": 0}),
    ("sip", {"monthly": 0, "annualRate": 9, "years": 10}),
    ("creditCard", {"balance": 8000, "apr": 22.9, "minPercent": 0.1, "minFloor": 25, "fixedPayment": 300}),
    ("notAnEngine", {"x": 1}),
    # ---- 2026-12-01 additions: FIRE, AI ROI, self-employment tax, marketplace fees
    ("fire", {"annualSpend": 40000, "withdrawalRate": 4, "currentSavings": 200000,
              "monthlyContribution": 1500, "realReturn": 5, "yearsToTarget": 15}),
    ("fire", {"annualSpend": 0, "withdrawalRate": 4, "currentSavings": 0,
              "monthlyContribution": 500, "realReturn": 5, "yearsToTarget": 10}),
    ("fire", {"annualSpend": 40000, "withdrawalRate": 0, "currentSavings": 0,
              "monthlyContribution": 500, "realReturn": 5, "yearsToTarget": 10}),
    ("fire", {"annualSpend": 40000, "withdrawalRate": 4, "currentSavings": 0,
              "monthlyContribution": 0, "realReturn": 0, "yearsToTarget": 10}),
    ("aiRoi", {"seats": 5, "hoursSavedPerWeek": 3, "hourlyCost": 40, "monthlyToolCost": 30,
               "implementationCost": 2000, "reworkRate": 10,
               "incidentProbability": 5, "incidentCost": 20000}),
    ("aiRoi", {"seats": 5, "hoursSavedPerWeek": 0, "hourlyCost": 40, "monthlyToolCost": 0,
               "implementationCost": 2000, "reworkRate": 0,
               "incidentProbability": 0, "incidentCost": 0}),
    ("freelanceTax", {"netEarnings": 80000, "ssWageBase": 168600, "incomeTaxRate": 12,
                      "billableHours": 1200}),
    ("freelanceTax", {"netEarnings": 400000, "ssWageBase": 168600, "incomeTaxRate": 24,
                      "billableHours": 1500}),
    ("freelanceTax", {"netEarnings": 80000, "ssWageBase": 0, "incomeTaxRate": 12,
                      "billableHours": 1200}),
    ("etsyFee", {"itemPrice": 48, "quantity": 1, "shippingCharged": 6, "listingFee": 0.2,
                 "transactionPercent": 6.5, "paymentPercent": 3, "paymentFixed": 0.25,
                 "adsPercent": 0, "unitCost": 14, "shippingCost": 5.4}),
    ("etsyFee", {"itemPrice": 48, "quantity": 1, "shippingCharged": 6, "listingFee": 0.2,
                 "transactionPercent": 50, "paymentPercent": 50, "paymentFixed": 0.25,
                 "adsPercent": 10, "unitCost": 14, "shippingCost": 5.4}),
    ("shopifyProfit", {"price": 59, "unitsPerOrder": 1, "ordersPerMonth": 180, "unitCost": 21,
                       "shippingCharged": 0, "shippingCost": 6.2, "paymentPercent": 2.9,
                       "paymentFixed": 0.3, "transactionPercent": 0, "adCostPerOrder": 11,
                       "monthlyFixed": 105}),
    ("shopifyProfit", {"price": 10, "unitsPerOrder": 1, "ordersPerMonth": 100, "unitCost": 9,
                       "shippingCharged": 0, "shippingCost": 5, "paymentPercent": 2.9,
                       "paymentFixed": 0.3, "transactionPercent": 0, "adCostPerOrder": 4,
                       "monthlyFixed": 500}),
    ("fire", {"annualSpend": "", "withdrawalRate": 4, "currentSavings": 0,
              "monthlyContribution": 500, "realReturn": 5, "yearsToTarget": 10}),
    ("aiRoi", {"seats": "many", "hoursSavedPerWeek": 3, "hourlyCost": 40, "monthlyToolCost": 30,
               "implementationCost": 2000, "reworkRate": 10,
               "incidentProbability": 5, "incidentCost": 20000}),
    ("freelanceTax", {"netEarnings": 80000, "ssWageBase": 168600, "incomeTaxRate": 12,
                      "billableHours": 0}),
    ("etsyFee", {"itemPrice": 0, "quantity": 1, "shippingCharged": 6, "listingFee": 0.2,
                 "transactionPercent": 6.5, "paymentPercent": 3, "paymentFixed": 0.25,
                 "adsPercent": 0, "unitCost": 14, "shippingCost": 5.4}),
    ("shopifyProfit", {"price": 59, "unitsPerOrder": 1, "ordersPerMonth": 0, "unitCost": 21,
                       "shippingCharged": 0, "shippingCost": 6.2, "paymentPercent": 2.9,
                       "paymentFixed": 0.3, "transactionPercent": 0, "adCostPerOrder": 11,
                       "monthlyFixed": 105}),
    # ---- 2026-12-01 additions: SaaS MRR, YouTube and Shorts revenue
    ("saasMrr", {"arpu": 49, "customers": 120, "newPerMonth": 25, "churnPercent": 4,
                 "grossMarginPercent": 80, "cac": 180, "arrMultipleLow": 3, "arrMultipleHigh": 5}),
    ("saasMrr", {"arpu": 49, "customers": 120, "newPerMonth": 25, "churnPercent": 2,
                 "grossMarginPercent": 80, "cac": 180, "arrMultipleLow": 3, "arrMultipleHigh": 5}),
    # churn 0: nobody leaves, so the base grows by the full intake and the
    # lifetime is unbounded rather than a very large number.
    ("saasMrr", {"arpu": 50, "customers": 100, "newPerMonth": 10, "churnPercent": 0,
                 "grossMarginPercent": 80, "cac": 100, "arrMultipleLow": 3, "arrMultipleHigh": 3}),
    # churn 100 with no intake empties the base in the first month.
    ("saasMrr", {"arpu": 50, "customers": 100, "newPerMonth": 0, "churnPercent": 100,
                 "grossMarginPercent": 80, "cac": 100, "arrMultipleLow": 3, "arrMultipleHigh": 5}),
    ("youtubeRpm", {"longformViews": 250000, "shortsViews": 1500000, "monetisedPercent": 60,
                    "country": "us", "category": "finance"}),
    ("youtubeRpm", {"longformViews": 250000, "shortsViews": 1500000, "monetisedPercent": 60,
                    "country": "us", "category": "entertainment"}),
    ("youtubeRpm", {"longformViews": 0, "shortsViews": 3000000, "monetisedPercent": 60,
                    "country": "global", "category": "entertainment"}),
    ("youtubeRpm", {"longformViews": 100000, "shortsViews": 0, "monetisedPercent": 0,
                    "country": "us", "category": "finance"}),
    # ---- rejected: multiples inverted, unknown category, unknown region, text arpu
    ("saasMrr", {"arpu": 49, "customers": 120, "newPerMonth": 25, "churnPercent": 4,
                 "grossMarginPercent": 80, "cac": 180, "arrMultipleLow": 6, "arrMultipleHigh": 3}),
    ("saasMrr", {"arpu": "lots", "customers": 120, "newPerMonth": 25, "churnPercent": 4,
                 "grossMarginPercent": 80, "cac": 180, "arrMultipleLow": 3, "arrMultipleHigh": 5}),
    ("youtubeRpm", {"longformViews": 250000, "shortsViews": 0, "monetisedPercent": 60,
                    "country": "us", "category": "cooking"}),
    ("youtubeRpm", {"longformViews": 250000, "shortsViews": 0, "monetisedPercent": 60,
                    "country": "mars", "category": "finance"}),
    ("youtubeRpm", {"longformViews": "", "shortsViews": 0, "monetisedPercent": 60,
                    "country": "us", "category": "finance"}),
    # ---- 2026-12-02 additions: card processing fees, hourly to salary.
    # Indices from here are offset by FEE_BASE so the block can move as a unit.
    ("paymentFee", {"amount": 100, "percentFee": 2.9, "fixedFee": 0.3, "intlPercent": 1.5,
                    "conversionPercent": 2, "transactionsPerMonth": 120, "targetNet": 100,
                    "cardType": "domestic", "currencyConvert": "no"}),
    ("paymentFee", {"amount": 100, "percentFee": 2.9, "fixedFee": 0.3, "intlPercent": 1.5,
                    "conversionPercent": 2, "transactionsPerMonth": 120, "targetNet": 100,
                    "cardType": "international", "currencyConvert": "yes"}),
    # A small charge: the fixed fee, not the percentage, is what hurts.
    ("paymentFee", {"amount": 5, "percentFee": 2.9, "fixedFee": 0.3, "intlPercent": 0,
                    "conversionPercent": 0, "transactionsPerMonth": 1, "targetNet": 0,
                    "cardType": "domestic", "currencyConvert": "no"}),
    # Percentages summing to 100: no charge is large enough to clear the target.
    ("paymentFee", {"amount": 100, "percentFee": 50, "fixedFee": 0.3, "intlPercent": 50,
                    "conversionPercent": 0, "transactionsPerMonth": 1, "targetNet": 100,
                    "cardType": "international", "currencyConvert": "no"}),
    ("hourlyToSalary", {"hourlyRate": 35, "hoursPerWeek": 40, "daysPerWeek": 5,
                        "weeksPerYear": 52, "unpaidDaysOff": 10, "taxPercent": 22,
                        "targetAnnual": 80000}),
    ("hourlyToSalary", {"hourlyRate": 35, "hoursPerWeek": 40, "daysPerWeek": 5,
                        "weeksPerYear": 52, "unpaidDaysOff": 0, "taxPercent": 0,
                        "targetAnnual": 0}),
    # ---- rejected: unknown card type, blank amount, a year of unpaid leave,
    #      a day longer than 24 hours, text hourly rate
    ("paymentFee", {"amount": 100, "percentFee": 2.9, "fixedFee": 0.3, "intlPercent": 0,
                    "conversionPercent": 0, "transactionsPerMonth": 1, "targetNet": 0,
                    "cardType": "amex-ish", "currencyConvert": "no"}),
    ("paymentFee", {"amount": "", "percentFee": 2.9, "fixedFee": 0.3, "intlPercent": 0,
                    "conversionPercent": 0, "transactionsPerMonth": 1, "targetNet": 0,
                    "cardType": "domestic", "currencyConvert": "no"}),
    ("hourlyToSalary", {"hourlyRate": 35, "hoursPerWeek": 40, "daysPerWeek": 5,
                        "weeksPerYear": 52, "unpaidDaysOff": 365, "taxPercent": 22,
                        "targetAnnual": 0}),
    ("hourlyToSalary", {"hourlyRate": 35, "hoursPerWeek": 168, "daysPerWeek": 1,
                        "weeksPerYear": 52, "unpaidDaysOff": 0, "taxPercent": 0,
                        "targetAnnual": 0}),
    ("hourlyToSalary", {"hourlyRate": "forty", "hoursPerWeek": 40, "daysPerWeek": 5,
                        "weeksPerYear": 52, "unpaidDaysOff": 0, "taxPercent": 0,
                        "targetAnnual": 0}),
]
# First index of the 2026-12-02 block above.
FEE_BASE = len(CASES) - 11

# ---- 2026-12-03: margin, markup and break-even. Kept in their own list so the
# index constants above stay valid whatever this block grows to.
MARGIN_CASES = [
    ("marginMarkup", {"unitCost": 24, "shippingCost": 6, "sellPrice": 49, "feePercent": 13,
                      "feeFixed": 0.5, "targetMarginPercent": 40}),
    ("marginMarkup", {"unitCost": 10, "shippingCost": 0, "sellPrice": 25, "feePercent": 0,
                      "feeFixed": 0, "targetMarginPercent": 60}),
    ("marginMarkup", {"unitCost": 20, "shippingCost": 5, "sellPrice": 26, "feePercent": 15,
                      "feeFixed": 0.3, "targetMarginPercent": 30}),
    ("marginMarkup", {"unitCost": 12, "shippingCost": 2, "sellPrice": 44, "feePercent": 40,
                      "feeFixed": 0, "targetMarginPercent": 60}),
    # ---- rejected: no cost, no price, a fee rate that leaves nothing, a target
    #      above the limit the field allows
    ("marginMarkup", {"unitCost": 0, "shippingCost": 6, "sellPrice": 49, "feePercent": 13,
                      "feeFixed": 0.5, "targetMarginPercent": 40}),
    ("marginMarkup", {"unitCost": 24, "shippingCost": 6, "sellPrice": "", "feePercent": 13,
                      "feeFixed": 0.5, "targetMarginPercent": 40}),
    ("marginMarkup", {"unitCost": 24, "shippingCost": 6, "sellPrice": 49, "feePercent": 100,
                      "feeFixed": 0.5, "targetMarginPercent": 40}),
    ("marginMarkup", {"unitCost": 24, "shippingCost": 6, "sellPrice": 49, "feePercent": 13,
                      "feeFixed": 0.5, "targetMarginPercent": 96})
]
MARGIN_BASE = len(CASES)
CASES.extend(MARGIN_CASES)

# ---- 2026-12-03 additions: the Etsy price ladder and break-even ROAS.
# Kept in their own list like the margin block so earlier indices do not move.
ROAS_CASES = [
    # A cheap listing where the fixed fees dominate.
    ("etsyFee", {"itemPrice": 12, "quantity": 1, "shippingCharged": 4, "listingFee": 0.2,
                 "transactionPercent": 6.5, "paymentPercent": 3, "paymentFixed": 0.25,
                 "adsPercent": 0, "unitCost": 5, "shippingCost": 3.4}),
    # 60 order, 22 goods, 7 fulfilment, 5 per cent plus 0.30, one in ten returned.
    ("roasBreakEven", {"price": 60, "unitCost": 22, "fulfillment": 7, "feePercent": 5,
                       "feeFixed": 0.3, "returnRate": 10, "targetMargin": 15}),
    # No returns and a target of zero, which asks for break-even itself.
    ("roasBreakEven", {"price": 40, "unitCost": 18, "fulfillment": 6, "feePercent": 5,
                       "feeFixed": 0.3, "returnRate": 0, "targetMargin": 0}),
    # Costs above the order value: no ROAS rescues this.
    ("roasBreakEven", {"price": 25, "unitCost": 20, "fulfillment": 8, "feePercent": 5,
                       "feeFixed": 0.3, "returnRate": 0, "targetMargin": 10}),
    # Half the orders returned on a thin margin.
    ("roasBreakEven", {"price": 50, "unitCost": 20, "fulfillment": 6, "feePercent": 5,
                       "feeFixed": 0.3, "returnRate": 50, "targetMargin": 20}),
    # ---- rejected: blank order value, fee above the field limit, return rate
    #      above the limit, target above the limit, order value of zero
    ("roasBreakEven", {"price": "", "unitCost": 20, "fulfillment": 6, "feePercent": 5,
                       "feeFixed": 0.3, "returnRate": 10, "targetMargin": 15}),
    ("roasBreakEven", {"price": 40, "unitCost": 20, "fulfillment": 6, "feePercent": 60,
                       "feeFixed": 0.3, "returnRate": 10, "targetMargin": 15}),
    ("roasBreakEven", {"price": 40, "unitCost": 20, "fulfillment": 6, "feePercent": 5,
                       "feeFixed": 0.3, "returnRate": 95, "targetMargin": 15}),
    ("roasBreakEven", {"price": 40, "unitCost": 20, "fulfillment": 6, "feePercent": 5,
                       "feeFixed": 0.3, "returnRate": 10, "targetMargin": 95}),
    ("roasBreakEven", {"price": 0, "unitCost": 20, "fulfillment": 6, "feePercent": 5,
                       "feeFixed": 0.3, "returnRate": 10, "targetMargin": 15})
]
ROAS_BASE = len(CASES)
CASES.extend(ROAS_CASES)

# ---- 2026-12-08 additions: overdue invoice interest and the return-rate hit.
# Dates are passed as fixed strings so these cases do not drift with the clock.
NICHE_CASES = [
    # 4,800 due 15 Oct, still open 8 Dec: 54 days at 8 per cent simple.
    ("latePaymentInterest", {"amount": 4800, "dueDate": "2026-10-15", "paidDate": "2026-12-08",
                             "annualRate": 8, "graceDays": 0, "compounding": "simple",
                             "invoiceRef": "INV-2041"}),
    # Same invoice with a 10-day grace clause: 54 elapsed, 44 chargeable.
    ("latePaymentInterest", {"amount": 4800, "dueDate": "2026-10-15", "paidDate": "2026-12-08",
                             "annualRate": 8, "graceDays": 10, "compounding": "simple"}),
    # A full year at 12 per cent, compounded monthly, is the 12.68 per cent AER.
    ("latePaymentInterest", {"amount": 1000, "dueDate": "2025-12-08", "paidDate": "2026-12-08",
                             "annualRate": 12, "graceDays": 0, "compounding": "monthly"}),
    # A zero rate accrues nothing however long the delay runs.
    ("latePaymentInterest", {"amount": 2500, "dueDate": "2026-01-01", "paidDate": "2026-12-08",
                             "annualRate": 0, "graceDays": 0, "compounding": "simple"}),
    # 48 price, 17 goods, 8 per cent fee, 9 ad cost, 12 per cent returned.
    ("returnRateImpact", {"price": 48, "unitCost": 17, "feePercent": 8, "cpa": 9,
                          "returnRate": 12, "returnShipping": 11, "resaleRate": 70,
                          "monthlyOrders": 1000}),
    # No returns at all: the blended margin is the margin on one kept order.
    ("returnRateImpact", {"price": 48, "unitCost": 17, "feePercent": 8, "cpa": 9,
                          "returnRate": 0, "returnShipping": 11, "resaleRate": 70,
                          "monthlyOrders": 1000}),
    # Thin-margin apparel past its own threshold.
    ("returnRateImpact", {"price": 32, "unitCost": 13, "feePercent": 10, "cpa": 8,
                          "returnRate": 30, "returnShipping": 10, "resaleRate": 60,
                          "monthlyOrders": 1000}),
    # Loses money before any return, so no rate rescues it.
    ("returnRateImpact", {"price": 20, "unitCost": 14, "feePercent": 10, "cpa": 9,
                          "returnRate": 5, "returnShipping": 8, "resaleRate": 80,
                          "monthlyOrders": 500}),
    # ---- rejected: a missing due date, a date that is not a date, 31 February,
    #      a payment before the due date, a blank price, a resale share over 100
    ("latePaymentInterest", {"amount": 4800, "dueDate": "", "paidDate": "2026-12-08",
                             "annualRate": 8, "graceDays": 0}),
    ("latePaymentInterest", {"amount": 4800, "dueDate": "15/10/2026", "paidDate": "2026-12-08",
                             "annualRate": 8, "graceDays": 0}),
    ("latePaymentInterest", {"amount": 4800, "dueDate": "2026-02-31", "paidDate": "2026-12-08",
                             "annualRate": 8, "graceDays": 0}),
    ("latePaymentInterest", {"amount": 4800, "dueDate": "2026-12-08", "paidDate": "2026-10-15",
                             "annualRate": 8, "graceDays": 0}),
    ("returnRateImpact", {"price": "", "unitCost": 17, "feePercent": 8, "cpa": 9,
                          "returnRate": 12, "returnShipping": 11, "resaleRate": 70,
                          "monthlyOrders": 1000}),
    ("returnRateImpact", {"price": 48, "unitCost": 17, "feePercent": 8, "cpa": 9,
                          "returnRate": 12, "returnShipping": 11, "resaleRate": 140,
                          "monthlyOrders": 1000})
]
NICHE_BASE = len(CASES)
CASES.extend(NICHE_CASES)

# ---- 2026-12-13 additions: employee total cost and import landed cost.
# Own list again so every index above stays where it was.
PAYROLL_CASES = [
    ("employeeTotalCost", {"baseSalary": 50000, "payrollTaxPercent": 7.65, "retirementPercent": 3,
                           "benefitsAnnual": 6000, "overheadAnnual": 4000, "workDays": 260,
                           "leaveDays": 25, "hoursPerDay": 8, "contractorRate": 45}),
    ("employeeTotalCost", {"baseSalary": 36000, "payrollTaxPercent": 10, "retirementPercent": 8.33,
                           "benefitsAnnual": 0, "overheadAnnual": 0, "workDays": 250,
                           "leaveDays": 15, "hoursPerDay": 8, "contractorRate": 0}),
    ("importLandedCost", {"unitPrice": 8, "quantity": 500, "freight": 600, "insurancePercent": 0.5,
                          "dutyPercent": 12, "importTaxPercent": 10, "brokerage": 150,
                          "domesticFreight": 200, "sellPrice": 29, "sellFeePercent": 15,
                          "targetMarginPercent": 30}),
    ("importLandedCost", {"unitPrice": 10, "quantity": 100, "freight": 0, "insurancePercent": 0,
                          "dutyPercent": 0, "importTaxPercent": 0, "brokerage": 0,
                          "domesticFreight": 0, "sellPrice": 9, "sellFeePercent": 50,
                          "targetMarginPercent": 60}),
    # ---- rejected: leave as long as the year, blank salary, zero units, blank price
    ("employeeTotalCost", {"baseSalary": 50000, "payrollTaxPercent": 7.65, "retirementPercent": 3,
                           "benefitsAnnual": 0, "overheadAnnual": 0, "workDays": 260,
                           "leaveDays": 260, "hoursPerDay": 8, "contractorRate": 0}),
    ("employeeTotalCost", {"baseSalary": "", "payrollTaxPercent": 7.65, "retirementPercent": 3,
                           "benefitsAnnual": 0, "overheadAnnual": 0, "workDays": 260,
                           "leaveDays": 20, "hoursPerDay": 8, "contractorRate": 0}),
    ("importLandedCost", {"unitPrice": 8, "quantity": 0, "freight": 600, "insurancePercent": 0.5,
                          "dutyPercent": 12, "importTaxPercent": 10, "brokerage": 150,
                          "domesticFreight": 200, "sellPrice": 29, "sellFeePercent": 15,
                          "targetMarginPercent": 30}),
    ("importLandedCost", {"unitPrice": 8, "quantity": 500, "freight": 600, "insurancePercent": 0.5,
                          "dutyPercent": 12, "importTaxPercent": 10, "brokerage": 150,
                          "domesticFreight": 200, "sellPrice": "", "sellFeePercent": 15,
                          "targetMarginPercent": 30}),
]
PAYROLL_BASE = len(CASES)
CASES.extend(PAYROLL_CASES)

try:
    R = engine.run([{"engine": e, "input": i} for e, i in CASES])
except engine.EngineUnavailable as e:
    print("ENGINE UNAVAILABLE:", e)
    sys.exit(2)

r = dict(enumerate(R))

print("SPEC anchors")
check("EMI-1 payment 214,929", near(r[0].get("payment"), 214929, 1), str(r[0]))
check("EMI-1 total interest 21,582,960", near(r[0].get("totalInterest"), 21582960, 1))
check("EMI-2 payment 1,748.04", near(r[1].get("payment"), 1748.04, 0.01))
check("EMI-2 total interest 379,294", near(r[1].get("totalInterest"), 379294, 1))
check("EMI-3 zero rate payment 100,000", near(r[2].get("payment"), 100000, 1))
check("EMI-3 zero rate interest 0", near(r[2].get("totalInterest"), 0, 0.01))
check("Compound-1 annual 1,628.89", near(r[3].get("balance"), 1628.89, 0.01))
check("Compound-2 monthly 1,646.85 +/-1", near(r[4].get("balance"), 1646.85, 1))
check("SIP-1 2,323,391 +/-5,000", near(r[5].get("futureValue"), 2323391, 5000))
check("CAGR-1 20.11%", near(r[6].get("cagrPercent"), 20.11, 0.01))
check("CAGR-2 -16.74%", near(r[7].get("cagrPercent"), -16.74, 0.01))
check("Payoff 45 months +/-1", near(r[8].get("monthsBase"), 45, 1))
check("Student loan never pays off flag", r[9].get("neverPaysOff") is True)

print("engine anchors")
check("Affordability budget 2,800", near(r[10].get("monthlyBudget"), 2800, 1))
check("Affordability max loan 467,016.52", near(r[10].get("maxLoan"), 467016.52, 0.5))
check("Affordability limited by front-end rule", r[10].get("limitedBy") == "front-end 28% rule")
check("Lease monthly 528.89", near(r[11].get("leaseMonthly"), 528.89, 0.01))
check("Lease vs buy picks buy", r[11].get("cheaper") == "buy")
check("Lease vs buy gap 13,491.18", near(r[11].get("difference"), 13491.18, 0.5))
check("Auto payoff base 89 months", r[12].get("monthsBase") == 89)
check("Auto payoff with extra 67 months", r[12].get("monthsWithExtra") == 67)
check("Auto payoff interest saved 1,842.44", near(r[12].get("interestSaved"), 1842.44, 0.5))
check("Life insurance need 900,000", near(r[13].get("need"), 900000, 1))
check("Life insurance gross 1,050,000", near(r[13].get("gross"), 1050000, 1))
check("Compound with contributions 196,665.39", near(r[14].get("balance"), 196665.39, 0.5))
check("SIP 15y 190,621.91", near(r[15].get("futureValue"), 190621.91, 0.5))
check("Card fixed payment 38 months", r[16].get("fixedMonths") == 38)
check("Card minimum exceeds the 1,200 month cap", r[16].get("minimumCapped") is True)
check("Card minimum months reported as unknown when capped", r[16].get("minimumMonths") is None)
check("Retirement target 1,200,000", near(r[17].get("target"), 1200000, 1))
check("Retirement gap 109,808.45", near(r[17].get("gap"), 109808.45, 0.5))
check("Retirement extra monthly 158.46", near(r[17].get("extraMonthlyNeeded"), 158.46, 0.5))
check("CAGR 15.85%", near(r[18].get("cagrPercent"), 15.85, 0.01))
check("CAGR doubling 4.7 years", near(r[18].get("doublingYears"), 4.7, 0.1))
check("Freelance rate 118.45", near(r[19].get("hourlyRate"), 118.45, 0.5))
check("Freelance revenue 141,666.67", near(r[19].get("requiredRevenue"), 141666.67, 0.5))

print("derived properties")
sched = r[0].get("schedule") or []
check("EMI schedule has 20 years", len(sched) == 20, f"got {len(sched)}")
check("EMI schedule ends at zero balance", bool(sched) and sched[-1]["balance"] == 0)
check("EMI schedule principal sums to the loan",
      near(sum(y["principal"] for y in sched), 30000000, 5))
check("Compound deposited = start + contributions",
      near(r[14].get("deposited"), 10000 + 300 * 240, 1))
check("SIP multiple above 1", (r[15].get("multiple") or 0) > 1)
check("Affordability price = loan + down payment",
      near(r[10].get("maxHomePrice"), r[10].get("maxLoan") + 50000, 0.01))
check("Life insurance already covered when assets exceed need", r[20].get("alreadyCovered") is True)
check("Life insurance need floors at zero", r[20].get("need") == 0)
check("Life insurance all zeros gives zero need", r[21].get("need") == 0)
check("Thousands separators parse", near(r[22].get("payment"), 214929, 1))

print("SPEC anchors added 2026-12-01")
check("FIRE number 40,000 at 4% = 1,000,000", near(r[42].get("fireNumber"), 1000000, 1), str(r[42]))
check("FIRE months to target 214 +/-1", near(r[42].get("monthsToFI"), 214, 1), str(r[42]))
check("FIRE years to target 17.8", near(r[42].get("yearsToFI"), 17.8, 0.1))
check("FIRE coast number 481,017.10", near(r[42].get("coastFireNumber"), 481017.10, 0.5))
check("FIRE progress 20%", near(r[42].get("progressPercent"), 20, 0.1))
check("FIRE zero spending gives a zero target", r[43].get("fireNumber") == 0)
check("FIRE zero spending reports no timeline", r[43].get("monthsToFI") is None)
check("FIRE zero withdrawal rate is rejected",
      r[44].get("ok") is False and bool(r[44].get("error")))
check("FIRE unreachable plan reports no timeline", r[45].get("monthsToFI") is None)
check("FIRE unreachable plan still gives the target", near(r[45].get("fireNumber"), 1000000, 1))
check("AI ROI gross saving 31,200", near(r[46].get("grossSaving"), 31200, 0.01), str(r[46]))
check("AI ROI rework adjusted 28,080", near(r[46].get("reworkAdjustedSaving"), 28080, 0.01))
check("AI ROI tool cost 1,800", near(r[46].get("toolCost"), 1800, 0.01))
check("AI ROI expected incident 1,000", near(r[46].get("expectedIncidentCost"), 1000, 0.01))
check("AI ROI annual net benefit 25,280", near(r[46].get("annualNetBenefit"), 25280, 0.01))
check("AI ROI one year return 612.6%", near(r[46].get("roiPercent"), 612.6, 0.1))
check("AI ROI payback 0.9 months", near(r[46].get("paybackMonths"), 0.9, 0.05))
check("AI ROI zero saving gives zero benefit", r[47].get("annualNetBenefit") == 0)
check("AI ROI zero saving returns -100%", near(r[47].get("roiPercent"), -100, 0.01))
check("AI ROI zero saving reports no payback", r[47].get("paybackMonths") is None)
check("SE base 80,000 x 0.9235 = 73,880", near(r[48].get("seBase"), 73880, 0.01), str(r[48]))
check("SE Social Security 9,161.12", near(r[48].get("socialSecurity"), 9161.12, 0.01))
check("SE Medicare 2,142.52", near(r[48].get("medicare"), 2142.52, 0.01))
check("SE tax total 11,303.64", near(r[48].get("seTaxTotal"), 11303.64, 0.01))
check("SE half deduction 5,651.82", near(r[48].get("halfDeduction"), 5651.82, 0.01))
check("SE wage base not reached at 80,000", r[48].get("wageBaseReached") is False)
check("SE wage base caps Social Security at 20,906.40",
      near(r[49].get("socialSecurity"), 20906.40, 0.01), str(r[49]))
check("SE wage base reached at 400,000", r[49].get("wageBaseReached") is True)
check("SE wage base below one is rejected", r[50].get("ok") is False)
check("Etsy gross 54.00", near(r[51].get("gross"), 54, 0.01), str(r[51]))
check("Etsy fee total 5.58", near(r[51].get("feeTotal"), 5.58, 0.01))
check("Etsy payout 48.42", near(r[51].get("payout"), 48.42, 0.01))
check("Etsy profit 29.02", near(r[51].get("profit"), 29.02, 0.01))
check("Etsy break-even price 15.93", near(r[51].get("breakEvenPrice"), 15.93, 0.01))
check("Etsy fees over 100% report no break-even", r[52].get("breakEvenPrice") is None, str(r[52]))
check("Shopify contribution 18.79", near(r[53].get("contributionPerOrder"), 18.79, 0.01), str(r[53]))
check("Shopify monthly profit 3,277.02", near(r[53].get("monthlyProfit"), 3277.02, 0.01))
check("Shopify break-even 6 orders", r[53].get("breakEvenOrders") == 6)
check("Shopify loss-making order reports no break-even", r[54].get("breakEvenOrders") is None)
check("Shopify loss-making order is flagged", r[54].get("profitable") is False)

print("SaaS MRR and YouTube revenue, added 2026-12-01")
check("MRR now 120 x 49 = 5,880", near(r[60].get("mrrNow"), 5880, 0.01), str(r[60]))
check("MRR month twelve 15,463.50", near(r[60].get("mrrMonth12"), 15463.50, 0.01))
check("MRR customers month twelve 315.6", near(r[60].get("customersMonth12"), 315.6, 0.1))
check("MRR churned revenue next month 235.20", near(r[60].get("churnedMrrFirstMonth"), 235.20, 0.01))
check("MRR net new revenue next month 989.80", near(r[60].get("netNewMrrFirstMonth"), 989.80, 0.01))
check("MRR lifetime 25 months at 4 per cent churn", near(r[60].get("lifetimeMonths"), 25, 0.05))
check("MRR lifetime value 49 x 0.8 / 0.04 = 980", near(r[60].get("ltv"), 980, 0.01))
check("MRR lifetime value against CAC 5.44", near(r[60].get("ltvToCac"), 5.44, 0.01))
check("MRR acquisition payback 4.6 months", near(r[60].get("cacPaybackMonths"), 4.6, 0.05))
check("MRR valuation at 3x ARR 556,685.89", near(r[60].get("valuationLow"), 556685.89, 0.5))
check("MRR valuation at 5x ARR 927,809.82", near(r[60].get("valuationHigh"), 927809.82, 0.5))
check("MRR curve has 12 months", len(r[60].get("curve") or []) == 12)
check("MRR curve is monotonic while intake beats churn",
      all(c["mrr"] >= p["mrr"] for p, c in zip(r[60]["curve"], r[60]["curve"][1:])))
check("MRR halving churn raises month twelve to 17,800.24",
      near(r[61].get("mrrMonth12"), 17800.24, 0.01), str(r[61]))
check("MRR halving churn doubles the lifetime to 50 months",
      near(r[61].get("lifetimeMonths"), 50, 0.05))
check("MRR zero churn reports no finite lifetime", r[62].get("lifetimeMonths") is None, str(r[62]))
check("MRR zero churn reports no lifetime value", r[62].get("ltv") is None)
check("MRR zero churn grows by the full intake", near(r[62].get("customersMonth12"), 220, 0.05))
check("MRR total churn empties the base", r[63].get("mrrMonth12") == 0, str(r[63]))
check("MRR total churn is not growing", r[63].get("growing") is False)
check("MRR total churn reports -100 per cent", near(r[63].get("growthPercent"), -100, 0.01))
check("YouTube finance low end 1,290", near(r[64].get("monthlyLow"), 1290, 0.01), str(r[64]))
check("YouTube finance high end 4,665", near(r[64].get("monthlyHigh"), 4665, 0.01))
check("YouTube long-form high end 4,350", near(r[64].get("longformHigh"), 4350, 0.01))
check("YouTube Shorts high end 315", near(r[64].get("shortsHigh"), 315, 0.01))
check("YouTube annual middle 35,730", near(r[64].get("annualMid"), 35730, 0.01))
check("YouTube monetised views 1,050,000", near(r[64].get("monetisedViews"), 1050000, 1))
check("YouTube blended RPM 1.70", near(r[64].get("blendedRpm"), 1.70, 0.01))
check("YouTube Shorts earn far less per view than long-form",
      r[64]["shortsRpmHigh"] * 30 < r[64]["longformRpmHigh"])
check("YouTube entertainment middle 630", near(r[65].get("monthlyMid"), 630, 0.01), str(r[65]))
check("YouTube category change cuts the estimate by more than half",
      r[65]["monthlyMid"] * 2 < r[64]["monthlyMid"])
check("YouTube Shorts only, global, middle 40.50", near(r[66].get("monthlyMid"), 40.50, 0.01), str(r[66]))
check("YouTube Shorts only earns nothing from long-form", r[66].get("longformHigh") == 0)
check("YouTube zero monetised share earns nothing", r[67].get("monthlyHigh") == 0, str(r[67]))
check("YouTube zero monetised share still reports the RPM used",
      near(r[67].get("longformRpmHigh"), 29, 0.01))

print("card fees and hourly pay, added 2026-12-02")
_f = FEE_BASE
check("Fee 2.9% + 0.30 on 100 = 3.20", near(r[_f].get("feeTotal"), 3.20, 0.01), str(r[_f]))
check("Fee leaves 96.80", near(r[_f].get("net"), 96.80, 0.01))
check("Fee is 3.20% of the charge", near(r[_f].get("feePercentOfCharge"), 3.20, 0.01))
check("Fee 120 charges a month costs 384", near(r[_f].get("monthlyFees"), 384, 0.01))
check("Fee annual cost 4,608", near(r[_f].get("annualFees"), 4608, 0.01))
check("Fee charge 103.30 to keep 100", near(r[_f].get("grossToCharge"), 103.30, 0.01))
check("Fee grossing up adds 3.30%", near(r[_f].get("markupPercent"), 3.30, 0.01))
check("Fee international plus conversion is 6.4%",
      near(r[_f + 1].get("effectivePercent"), 6.4, 0.001), str(r[_f + 1]))
check("Fee international plus conversion takes 6.70", near(r[_f + 1].get("feeTotal"), 6.70, 0.01))
check("Fee international charge 107.16 to keep 100",
      near(r[_f + 1].get("grossToCharge"), 107.16, 0.01))
check("Fee on a 5 charge is 8.90% of it",
      near(r[_f + 2].get("feePercentOfCharge"), 8.90, 0.01), str(r[_f + 2]))
check("Fee small charge keeps 4.56", near(r[_f + 2].get("net"), 4.56, 0.01))
check("Fee no target reports no grossed charge", r[_f + 2].get("grossToCharge") is None)
check("Fee at 100% leaves the charge short", r[_f + 3].get("loses") is True, str(r[_f + 3]))
check("Fee at 100% cannot be grossed up", r[_f + 3].get("grossToCharge") is None)
check("Pay 35 x 2,000 paid hours = 70,000", near(r[_f + 4].get("annualGross"), 70000, 0.01),
      str(r[_f + 4]))
check("Pay 10 unpaid days leave 50 paid weeks", near(r[_f + 4].get("paidWeeks"), 50, 0.01))
check("Pay 2,000 paid hours", near(r[_f + 4].get("paidHours"), 2000, 0.01))
check("Pay after 22% tax 54,600", near(r[_f + 4].get("annualNet"), 54600, 0.01))
check("Pay monthly gross 5,833.33", near(r[_f + 4].get("monthlyGross"), 5833.33, 0.01))
check("Pay daily gross 280", near(r[_f + 4].get("dailyGross"), 280, 0.01))
check("Pay effective rate over the whole year 33.65",
      near(r[_f + 4].get("effectiveHourlyOverYear"), 33.65, 0.01))
check("Pay 10 unpaid days cost 2,800", near(r[_f + 4].get("unpaidDaysCost"), 2800, 0.01))
check("Pay 80,000 target needs 40 an hour", near(r[_f + 4].get("requiredHourly"), 40, 0.01))
check("Pay target gap 10,000", near(r[_f + 4].get("targetGap"), 10000, 0.01))
check("Pay target not met at 35 an hour", r[_f + 4].get("meetsTarget") is False)
check("Pay breakdown has five periods", len(r[_f + 4].get("breakdown") or []) == 5)
check("Pay no unpaid days gives 2,080 hours",
      near(r[_f + 5].get("paidHours"), 2080, 0.01), str(r[_f + 5]))
check("Pay no unpaid days gives 72,800", near(r[_f + 5].get("annualGross"), 72800, 0.01))
check("Pay zero tax leaves gross and net equal",
      r[_f + 5].get("annualGross") == r[_f + 5].get("annualNet"))
check("Pay no target reports no required rate", r[_f + 5].get("requiredHourly") is None)

print("margin, markup and break-even, added 2026-12-03")
_m = MARGIN_BASE
check("Margin landed cost 24 + 6 = 30", near(r[_m].get("landedCost"), 30, 0.01), str(r[_m]))
check("Margin fees 49 x 13% + 0.50 = 6.87", near(r[_m].get("feesTotal"), 6.87, 0.01))
check("Margin profit per unit 12.13", near(r[_m].get("profitPerUnit"), 12.13, 0.01))
check("Margin 12.13 / 49 = 24.76%", near(r[_m].get("marginPercent"), 24.76, 0.01))
check("Markup 12.13 / 30 = 40.43%", near(r[_m].get("markupPercent"), 40.43, 0.01))
check("Margin break-even 30.50 / 0.87 = 35.06", near(r[_m].get("breakEvenPrice"), 35.06, 0.01))
check("Margin headroom 13.94", near(r[_m].get("headroom"), 13.94, 0.01))
check("Margin target price 30.50 / 0.47 = 64.89", near(r[_m].get("targetPrice"), 64.89, 0.01))
check("Margin target gap 15.89", near(r[_m].get("targetGap"), 15.89, 0.01))
check("Margin of a 40% markup is 28.57%", near(r[_m].get("marginOfTargetMarkup"), 28.57, 0.01))
check("Margin profitable at this price", r[_m].get("profitable") is True)
check("Margin ladder has seven target rows", len(r[_m].get("ladder") or []) == 7,
      str(len(r[_m].get("ladder") or [])))
check("Margin ladder starts at 10% and ends at 40%",
      [_row["margin"] for _row in r[_m]["ladder"]] == [10, 15, 20, 25, 30, 35, 40])
check("Margin ladder 10% row prices at 39.61", near(r[_m]["ladder"][0]["price"], 39.61, 0.01))
check("Margin ladder 40% row prices at 64.89", near(r[_m]["ladder"][-1]["price"], 64.89, 0.01))
check("Margin ladder profit rises with the margin",
      all(_a["profit"] < _b["profit"] for _a, _b in zip(r[_m]["ladder"], r[_m]["ladder"][1:])))
check("No fees: profit 15 on a 25 price", near(r[_m + 1].get("profitPerUnit"), 15, 0.01))
check("No fees: margin and markup split 60 / 150",
      near(r[_m + 1].get("marginPercent"), 60, 0.01) and
      near(r[_m + 1].get("markupPercent"), 150, 0.01), str(r[_m + 1]))
check("No fees: break-even is the landed cost", near(r[_m + 1].get("breakEvenPrice"), 10, 0.01))
check("No fees: the target price is the price already charged",
      near(r[_m + 1].get("targetGap"), 0, 0.01))
check("Loss-making price reports a negative profit", r[_m + 2].get("profitPerUnit") < 0,
      str(r[_m + 2]))
check("Loss-making price is not profitable", r[_m + 2].get("profitable") is False)
check("Loss-making price still reports break-even",
      near(r[_m + 2].get("breakEvenPrice"), 29.76, 0.01), str(r[_m + 2]))
check("Fee plus target at 100% leaves no target price", r[_m + 3].get("targetPrice") is None,
      str(r[_m + 3]))
check("Fee plus target at 100% still reports the ladder rows that resolve",
      len(r[_m + 3].get("ladder") or []) == 7)

print("Etsy price ladder and break-even ROAS, added 2026-12-03")
_lad = r[51].get("ladder") or []
check("Etsy ladder has seven price bands", len(_lad) == 7, str(len(_lad)))
check("Etsy ladder prices scale with the item price",
      [row["price"] for row in _lad] == [24, 36, 48, 60, 72, 96, 120],
      str([row["price"] for row in _lad]))
check("Etsy ladder middle row repeats the headline profit",
      near(_lad[2]["profit"], 29.02, 0.01), str(_lad[2]))
check("Etsy ladder middle row repeats the fees", near(_lad[2]["fees"], 5.58, 0.01))
check("Etsy ladder middle row repeats the payout", near(_lad[2]["payout"], 48.42, 0.01))
check("Etsy ladder profit rises with the price",
      all(a["profit"] < b["profit"] for a, b in zip(_lad, _lad[1:])))
check("Etsy ladder margin rises with the price",
      all(a["margin"] < b["margin"] for a, b in zip(_lad, _lad[1:])))
check("Etsy ladder cheapest band is the thinnest at 24.3%", near(_lad[0]["margin"], 24.3, 0.01))
check("Etsy cheap item pays 1.97 in fees", near(r[ROAS_BASE].get("feeTotal"), 1.97, 0.01), str(r[ROAS_BASE]))
check("Etsy cheap item loses 12.31% of the order to fees",
      near(r[ROAS_BASE].get("feePercentOfGross"), 12.31, 0.01))
check("Etsy cheap item profit 5.63", near(r[ROAS_BASE].get("profit"), 5.63, 0.01))
check("Etsy cheap item break-even price 5.78",
      near(r[ROAS_BASE].get("breakEvenPrice"), 5.78, 0.01))
check("Etsy sale is flagged as profitable", r[51].get("profitable") is True, str(r[51].get("profitable")))
check("Etsy sale buried in fees is not profitable", r[52].get("profitable") is False, str(r[52].get("profitable")))
check("Etsy cheap ladder starts almost at cost",
      near(r[ROAS_BASE]["ladder"][0]["profit"], 0.2, 0.01), str(r[ROAS_BASE]["ladder"][0]))
check("Doubling the cheap item price nearly triples the profit",
      r[ROAS_BASE]["ladder"][2]["profit"] > 2.5 * r[ROAS_BASE]["ladder"][0]["profit"])

_roas = r[ROAS_BASE + 1]
check("ROAS keeps 54 of a 60 order after 10% returns",
      near(_roas.get("keptRevenue"), 54, 0.01), str(_roas))
check("ROAS fees on the order are 3.30", near(_roas.get("feesPerOrder"), 3.3, 0.01))
check("ROAS contribution per order 23.90",
      near(_roas.get("contributionPerOrder"), 23.9, 0.01))
check("ROAS contribution margin 44.26%",
      near(_roas.get("contributionMarginPercent"), 44.26, 0.01))
check("ROAS break-even multiple 2.26", near(_roas.get("breakEvenRoas"), 2.26, 0.01))
check("ROAS break-even percentage 225.9",
      near(_roas.get("breakEvenRoasPercent"), 225.9, 0.1))
check("ROAS break-even CPA equals the contribution",
      near(_roas.get("breakEvenCpa"), 23.9, 0.01))
check("ROAS target spend per order 15.80",
      near(_roas.get("targetAdSpendPerOrder"), 15.8, 0.01))
check("ROAS for a 15% target margin is 3.42", near(_roas.get("targetRoas"), 3.42, 0.01))
check("ROAS target is reachable", _roas.get("targetReachable") is True)
check("ROAS return loss 3.80", near(_roas.get("returnLoss"), 3.8, 0.01))
check("ROAS costs are covered before ads", _roas.get("profitableBeforeAds") is True)
_sim = _roas.get("simulation") or []
check("ROAS simulation has nine bands", len(_sim) == 9, str(len(_sim)))
check("ROAS simulation starts at 1x and ends at 8x",
      [_row["roas"] for _row in _sim] == [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8])
check("ROAS simulation at 1x spends the whole revenue",
      near(_sim[0]["adSpend"], 54, 0.01) and near(_sim[0]["profit"], -30.1, 0.01))
check("ROAS simulation profit rises with ROAS",
      all(a["profit"] < b["profit"] for a, b in zip(_sim, _sim[1:])))
check("ROAS simulation crosses zero between 2x and 2.5x, matching 2.26x",
      _sim[2]["profit"] < 0 < _sim[3]["profit"], str([_sim[2], _sim[3]]))
check("ROAS simulation profit on 1,000 orders is the profit times 1,000",
      near(_sim[4]["perThousand"], _sim[4]["profit"] * 1000, 0.5))
check("ROAS break-even times the contribution gives the revenue",
      near(_roas["breakEvenRoas"] * _roas["contributionPerOrder"], _roas["keptRevenue"], 0.05))
_roas0 = r[ROAS_BASE + 2]
check("ROAS with no returns keeps the whole 40",
      near(_roas0.get("keptRevenue"), 40, 0.01), str(_roas0))
check("ROAS with no returns leaves 13.70",
      near(_roas0.get("contributionPerOrder"), 13.7, 0.01))
check("ROAS with no returns breaks even at 2.92", near(_roas0.get("breakEvenRoas"), 2.92, 0.01))
check("ROAS target of zero repeats the break-even line",
      near(_roas0.get("targetRoas"), _roas0.get("breakEvenRoas"), 0.01))
check("ROAS with no returns loses nothing to returns", _roas0.get("returnLoss") == 0)
_roasn = r[ROAS_BASE + 3]
check("ROAS order that loses money before ads is flagged",
      _roasn.get("profitableBeforeAds") is False, str(_roasn))
check("ROAS order that loses money has a negative contribution",
      near(_roasn.get("contributionPerOrder"), -4.55, 0.01))
check("ROAS order that loses money reports no break-even ROAS",
      _roasn.get("breakEvenRoas") is None)
check("ROAS order that loses money reports no break-even CPA",
      _roasn.get("breakEvenCpa") == 0)
check("ROAS order that loses money reports no target", _roasn.get("targetReachable") is False)
check("ROAS order that loses money loses at every band",
      all(_row["profit"] < 0 for _row in _roasn["simulation"]))
_roash = r[ROAS_BASE + 4]
check("ROAS with half the orders returned keeps 25 of 50",
      near(_roash.get("keptRevenue"), 25, 0.01), str(_roash))
check("ROAS with half the orders returned loses 15 to returns",
      near(_roash.get("returnLoss"), 15, 0.01))
check("ROAS with half the orders returned breaks even at 4.03",
      near(_roash.get("breakEvenRoas"), 4.03, 0.01))
check("ROAS high returns push the target to 20.83", near(_roash.get("targetRoas"), 20.83, 0.01))
check("ROAS high returns leave only 1.20 for ads at the target",
      near(_roash.get("targetAdSpendPerOrder"), 1.2, 0.01))
check("ROAS higher returns give a worse break-even than the clean order",
      _roash["breakEvenRoas"] > _roas0["breakEvenRoas"])

print("employee total cost and import landed cost anchors")
_emp = r[PAYROLL_BASE]
# 50,000 + 3,825 tax + 1,500 pension + 6,000 benefits + 4,000 overhead = 65,325
check("Employee total cost 65,325", near(_emp.get("totalCost"), 65325, 0.01), str(_emp))
check("Employee cost is 1.31 x salary", near(_emp.get("costMultiplier"), 1.31, 0.001))
# 260 - 25 days = 235 days x 8 h = 1,880 h; 65,325 / 1,880 = 34.75
check("Employee productive hours 1,880", near(_emp.get("productiveHours"), 1880, 0.01))
check("Employee cost per productive hour 34.75", near(_emp.get("costPerHour"), 34.75, 0.01))
check("Employee leave pay 4,807.69", near(_emp.get("leavePay"), 4807.69, 0.01))
# 45 x 1,880 = 84,600, which is 19,275 more than the employee
check("Contractor same hours 84,600", near(_emp.get("contractorAnnual"), 84600, 0.01))
check("Contractor costs 19,275 more", near(_emp.get("contractorDifference"), 19275, 0.01)
      and _emp.get("contractorCheaper") is False)
check("Employee breakdown shares add to 100", near(sum(b["share"] for b in _emp["breakdown"]), 100, 0.2))
_emp2 = r[PAYROLL_BASE + 1]
check("Employee without contractor rate leaves the comparison blank",
      _emp2.get("contractorAnnual") is None and _emp2.get("ok") is True, str(_emp2))
check("Employee 36,000 + 10% + 8.33% = 42,598.80", near(_emp2.get("totalCost"), 42598.8, 0.01))
_imp = r[PAYROLL_BASE + 2]
# goods 4,000; insurance 20; CIF 4,620; duty 554.40; tax 517.44; + 150 + 200 = 6,041.84
check("Import customs value 4,620", near(_imp.get("customsValue"), 4620, 0.01), str(_imp))
check("Import duty 554.40", near(_imp.get("dutyTotal"), 554.4, 0.01))
check("Import VAT on value plus duty 517.44", near(_imp.get("importTaxTotal"), 517.44, 0.01))
check("Import landed total 6,041.84", near(_imp.get("landedTotal"), 6041.84, 0.01))
check("Import landed per unit 12.08", near(_imp.get("landedPerUnit"), 12.08, 0.01))
check("Import profit per unit 12.57", near(_imp.get("profitPerUnit"), 12.57, 0.01))
check("Import margin 43.33%", near(_imp.get("marginPercent"), 43.33, 0.01))
check("Import break-even price 14.22", near(_imp.get("breakEvenPrice"), 14.22, 0.01))
check("Import price for 30% margin 21.97", near(_imp.get("targetPrice"), 21.97, 0.01))
check("Import breakdown shares add to 100", near(sum(b["share"] for b in _imp["breakdown"]), 100, 0.2))
_imp2 = r[PAYROLL_BASE + 3]
check("Import loss case is flagged and target is impossible",
      _imp2.get("profitable") is False and _imp2.get("targetPrice") is None, str(_imp2))

print("late payment interest anchors")
_late = r[NICHE_BASE]
check("Late 15 Oct to 8 Dec is 54 days", _late.get("daysElapsed") == 54, str(_late))
# 4800 x 0.08 x 54 / 365 = 56.8109...
check("Late 4,800 at 8 per cent for 54 days accrues 56.81",
      near(_late.get("interest"), 56.81, 0.01))
check("Late total owed is the invoice plus the interest",
      near(_late.get("totalOwed"), 4856.81, 0.01))
check("Late one more day adds 1.05", near(_late.get("interestPerDay"), 1.0521, 0.001))
check("Late reminder names the invoice reference",
      "INV-2041" in str(_late.get("firstReminder", "")))
check("Late second reminder states the days overdue",
      "54 days past that date" in str(_late.get("secondReminder", "")))
check("Late schedule ends on the chargeable day count",
      _late["schedule"][-1]["days"] == 54, str(_late["schedule"][-1]))
_lateg = r[NICHE_BASE + 1]
check("Late grace leaves the elapsed days alone", _lateg.get("daysElapsed") == 54, str(_lateg))
check("Late grace charges 44 of those days", _lateg.get("daysCharged") == 44)
check("Late grace accrues less than no grace", _lateg["interest"] < _late["interest"])
_latec = r[NICHE_BASE + 2]
# (1 + 0.12/12) ^ 12 - 1 = 12.6825 per cent on 1,000.
check("Late monthly compounding over a year gives 126.83",
      near(_latec.get("interest"), 126.83, 0.02), str(_latec))
check("Late monthly compounding is labelled as such",
      _latec.get("basis") == "monthly compounding")
_latez = r[NICHE_BASE + 3]
check("Late zero rate accrues nothing", _latez.get("interest") == 0, str(_latez))
check("Late zero rate still owes the invoice", near(_latez.get("totalOwed"), 2500, 0.01))

print("return rate impact anchors")
_ret = r[NICHE_BASE + 4]
# kept = 48 - 17 - 3.84 - 9 = 18.16
check("Returns kept order earns 18.16", near(_ret.get("marginBeforeReturns"), 18.16, 0.01), str(_ret))
# returned = -(3.84 + 9 + 11 + 17 x 0.30) = -28.94
check("Returns one refund costs 28.94", near(_ret.get("lossOnOneReturn"), 28.94, 0.01))
# 0.88 x 18.16 + 0.12 x -28.94 = 12.5080
check("Returns blended margin is 12.51", near(_ret.get("marginAfterReturns"), 12.51, 0.01))
check("Returns cost 5.65 of margin per order", near(_ret.get("marginLostPerOrder"), 5.65, 0.01))
# 18.16 / (18.16 + 28.94) = 38.5563 per cent
check("Returns break even at 38.56 per cent",
      near(_ret.get("breakEvenReturnRatePercent"), 38.56, 0.01))
check("Returns hidden monthly cost is 5,652 on 1,000 orders",
      near(_ret.get("hiddenMonthlyLoss"), 5652, 1))
check("Returns annual figure is twelve monthly ones",
      near(_ret.get("annualHiddenLoss"), _ret["hiddenMonthlyLoss"] * 12, 1))
check("Returns product still pays at 12 per cent", _ret.get("stillProfitable") is True)
_ret0 = r[NICHE_BASE + 5]
check("Returns at zero per cent leave the margin untouched",
      near(_ret0.get("marginAfterReturns"), _ret0.get("marginBeforeReturns"), 0.01), str(_ret0))
check("Returns at zero per cent cost nothing", _ret0.get("hiddenMonthlyLoss") == 0)
_reta = r[NICHE_BASE + 6]
# kept 7.80, returned -26.40, 30 per cent returned = -2.46
check("Returns thin apparel loses 2.46 an order",
      near(_reta.get("marginAfterReturns"), -2.46, 0.01), str(_reta))
check("Returns thin apparel is flagged unprofitable", _reta.get("stillProfitable") is False)
check("Returns thin apparel breaks even at 22.81 per cent",
      near(_reta.get("breakEvenReturnRatePercent"), 22.81, 0.01))
check("Returns thin apparel has negative headroom", _reta["headroomPoints"] < 0)
_retl = r[NICHE_BASE + 7]
check("Returns order that loses money before returns is flagged",
      _retl.get("stillProfitable") is False, str(_retl))
check("Returns no rate rescues a loss-making order",
      _retl.get("breakEvenReturnRatePercent") == 0)
check("Returns loss-making order reports no margin share lost",
      _retl.get("marginLostSharePercent") is None)

print("no NaN or Infinity anywhere in the results")
_bad = []
for _idx, _res in r.items():
    for _k, _v in (_res or {}).items():
        if isinstance(_v, float) and (_v != _v or _v in (float("inf"), float("-inf"))):
            _bad.append(f"case {_idx} field {_k}")
check("every numeric output is finite", not _bad, ", ".join(_bad))

print("rejected inputs")
REJECT = {
    23: "blank loan amount", 24: "text loan amount", 25: "negative rate",
    26: "zero term", 27: "term above limit", 28: "infinite amount",
    29: "ending value of zero", 30: "starting value of zero", 31: "zero years",
    32: "debt uses whole allowance", 33: "residual above price", 34: "zero payment",
    35: "zero billable share", 36: "tax rate above limit", 37: "zero withdrawal rate",
    38: "zero years compounding", 39: "zero monthly investment",
    40: "minimum percentage below limit", 41: "unknown engine",
    55: "blank annual spending", 56: "text seat count", 57: "zero billable hours",
    58: "zero item price", 59: "zero orders a month",
    68: "an upper ARR multiple below the lower one", 69: "text customer revenue",
    70: "an unlisted content category", 71: "an unlisted audience region",
    72: "blank long-form views",
    FEE_BASE + 6: "an unlisted card type",
    FEE_BASE + 7: "a blank charge amount",
    FEE_BASE + 8: "a year of unpaid leave",
    FEE_BASE + 9: "a working day longer than 24 hours",
    FEE_BASE + 10: "a text hourly rate",
    MARGIN_BASE + 4: "a cost of zero",
    MARGIN_BASE + 5: "a blank selling price",
    MARGIN_BASE + 6: "a fee rate of everything",
    MARGIN_BASE + 7: "a target margin above the field limit",
    ROAS_BASE + 5: "a blank order value",
    ROAS_BASE + 6: "a fee above the field limit",
    ROAS_BASE + 7: "a return rate above the field limit",
    ROAS_BASE + 8: "a target margin above the field limit",
    ROAS_BASE + 9: "an order value of zero",
    NICHE_BASE + 8: "a missing due date",
    NICHE_BASE + 9: "a due date that is not in ISO form",
    NICHE_BASE + 10: "the 31st of February",
    NICHE_BASE + 11: "a payment made before the due date",
    NICHE_BASE + 12: "a blank selling price on the return page",
    NICHE_BASE + 13: "a resale share above everything returned",
    PAYROLL_BASE + 4: "leave days as long as the working year",
    PAYROLL_BASE + 5: "a blank salary",
    PAYROLL_BASE + 6: "a shipment of zero units",
    PAYROLL_BASE + 7: "a blank selling price on the import page",
}
for idx, label in REJECT.items():
    res = r[idx]
    check("rejects " + label, res.get("ok") is False and bool(res.get("error")), str(res))

print(f"\n{len(PASS)} passed, {len(FAIL)} failed, {len(PASS) + len(FAIL)} cases")
if FAIL:
    print("failed: " + ", ".join(FAIL))
sys.exit(1 if FAIL else 0)
