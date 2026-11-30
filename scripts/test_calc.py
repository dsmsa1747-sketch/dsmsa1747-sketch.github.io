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
]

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

print("rejected inputs")
REJECT = {
    23: "blank loan amount", 24: "text loan amount", 25: "negative rate",
    26: "zero term", 27: "term above limit", 28: "infinite amount",
    29: "ending value of zero", 30: "starting value of zero", 31: "zero years",
    32: "debt uses whole allowance", 33: "residual above price", 34: "zero payment",
    35: "zero billable share", 36: "tax rate above limit", 37: "zero withdrawal rate",
    38: "zero years compounding", 39: "zero monthly investment",
    40: "minimum percentage below limit", 41: "unknown engine",
}
for idx, label in REJECT.items():
    res = r[idx]
    check("rejects " + label, res.get("ok") is False and bool(res.get("error")), str(res))

print(f"\n{len(PASS)} passed, {len(FAIL)} failed, {len(PASS) + len(FAIL)} cases")
if FAIL:
    print("failed: " + ", ".join(FAIL))
sys.exit(1 if FAIL else 0)
