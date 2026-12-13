/* Calculation engine. Shared by the browser pages and by scripts/test_calc.py.
   No dependencies. UMD so node can require it unchanged. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Calc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX = 1e15;

  function err(m) { return { ok: false, error: m }; }

  /* Parse one user supplied number. Rejects blanks, text, infinities and
     anything outside the allowed range instead of returning NaN downstream. */
  function num(v, name, opt) {
    opt = opt || {};
    if (v === null || v === undefined || v === '') return err(name + ' is required.');
    var n = typeof v === 'number' ? v : Number(String(v).replace(/[\s,]/g, ''));
    if (!isFinite(n)) return err(name + ' must be a number.');
    var min = opt.min === undefined ? -MAX : opt.min;
    var max = opt.max === undefined ? MAX : opt.max;
    if (n < min) return err(name + ' cannot be below ' + min + '.');
    if (n > max) return err(name + ' cannot be above ' + max + '.');
    return { ok: true, v: n };
  }

  /* Read several fields at once; first failure wins. */
  function fields(src, spec) {
    var out = {};
    for (var i = 0; i < spec.length; i++) {
      var s = spec[i];
      var r = num(src[s.k], s.name, s);
      if (!r.ok) return r;
      out[s.k] = r.v;
    }
    return { ok: true, v: out };
  }

  function round(x, dp) {
    var f = Math.pow(10, dp === undefined ? 2 : dp);
    return Math.round(x * f) / f;
  }

  /* Level payment on an amortising loan. */
  function pmt(P, i, n) {
    if (i === 0) return P / n;
    var f = Math.pow(1 + i, n);
    return P * i * f / (f - 1);
  }

  /* Months needed to clear a balance at a fixed payment. */
  function months(B, i, pay) {
    if (i === 0) return B / pay;
    return -Math.log(1 - B * i / pay) / Math.log(1 + i);
  }

  function rateErr(name) {
    return name + ' must be between 0 and 100 percent per year.';
  }

  /* ---------------------------------------------------------------- 1. EMI */
  function emi(inp) {
    var f = fields(inp, [
      { k: 'principal', name: 'Loan amount', min: 1, max: 1e13 },
      { k: 'annualRate', name: 'Interest rate', min: 0, max: 100 },
      { k: 'months', name: 'Term in months', min: 1, max: 600 }
    ]);
    if (!f.ok) return f;
    var P = f.v.principal, i = f.v.annualRate / 12 / 100, n = Math.round(f.v.months);
    var dp = inp.dp === undefined ? 2 : inp.dp;
    var exact = pmt(P, i, n);
    var pay = round(exact, dp);
    var totalPaid = round(pay * n, dp);
    /* The schedule amortises with the unrounded payment, otherwise the
       rounding residue shows up as a phantom extra year at the end. */
    var yearly = [], bal = P, y = 0;
    while (bal > 0.005 && y < 50) {
      var yInt = 0, yPrin = 0;
      for (var m = 0; m < 12 && bal > 0.005; m++) {
        var ic = bal * i;
        var pc = Math.min(exact - ic, bal);
        if (pc <= 0) break;
        yInt += ic; yPrin += pc; bal -= pc;
      }
      y++;
      yearly.push({ year: y, interest: round(yInt, dp), principal: round(yPrin, dp), balance: round(Math.max(bal, 0), dp) });
      if (yPrin === 0) break;
    }
    return {
      ok: true, payment: pay, totalPaid: totalPaid,
      totalInterest: round(pay * n - P, dp), schedule: yearly
    };
  }

  /* ------------------------------------------------- 2. Home affordability */
  function affordability(inp) {
    var f = fields(inp, [
      { k: 'annualIncome', name: 'Annual income', min: 1, max: 1e12 },
      { k: 'monthlyDebts', name: 'Other monthly debt payments', min: 0, max: 1e11 },
      { k: 'downPayment', name: 'Down payment', min: 0, max: 1e13 },
      { k: 'annualRate', name: 'Interest rate', min: 0, max: 100 },
      { k: 'months', name: 'Term in months', min: 1, max: 600 }
    ]);
    if (!f.ok) return f;
    var v = f.v, monthlyIncome = v.annualIncome / 12;
    var front = inp.frontDti === undefined ? 0.28 : inp.frontDti;
    var back = inp.backDti === undefined ? 0.36 : inp.backDti;
    var capFront = monthlyIncome * front;
    var capBack = monthlyIncome * back - v.monthlyDebts;
    var budget = Math.min(capFront, capBack);
    if (budget <= 0) return err('Existing debt payments already use the whole 36 percent allowance, so this method returns no housing budget.');
    var i = v.annualRate / 12 / 100, n = Math.round(v.months);
    var maxLoan = i === 0 ? budget * n : budget * (1 - Math.pow(1 + i, -n)) / i;
    return {
      ok: true,
      monthlyBudget: round(budget), maxLoan: round(maxLoan),
      maxHomePrice: round(maxLoan + v.downPayment),
      limitedBy: capFront <= capBack ? 'front-end 28% rule' : 'back-end 36% rule',
      dti: round((budget + v.monthlyDebts) / monthlyIncome * 100, 1)
    };
  }

  /* ------------------------------------------------- 3. Car lease vs buy */
  function leaseVsBuy(inp) {
    var f = fields(inp, [
      { k: 'capCost', name: 'Vehicle price', min: 1, max: 1e10 },
      { k: 'residual', name: 'Residual value', min: 0, max: 1e10 },
      { k: 'term', name: 'Lease term in months', min: 1, max: 120 },
      { k: 'apr', name: 'Lease APR', min: 0, max: 100 },
      { k: 'leaseDown', name: 'Lease amount due at signing', min: 0, max: 1e10 },
      { k: 'leaseTax', name: 'Monthly lease tax', min: 0, max: 1e8 },
      { k: 'buyDown', name: 'Purchase down payment', min: 0, max: 1e10 },
      { k: 'loanRate', name: 'Loan rate', min: 0, max: 100 },
      { k: 'loanTerm', name: 'Loan term in months', min: 1, max: 120 },
      { k: 'maintenance', name: 'Monthly maintenance', min: 0, max: 1e8 },
      { k: 'resale', name: 'Resale value at the end', min: 0, max: 1e10 },
      { k: 'horizon', name: 'Comparison window in months', min: 1, max: 240 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    if (v.residual > v.capCost) return err('Residual value cannot be higher than the vehicle price.');
    var mf = v.apr / 2400;
    var leaseMonthly = (v.capCost - v.residual) / v.term + (v.capCost + v.residual) * mf;
    var leaseTotal = v.leaseDown + (leaseMonthly + v.leaseTax + v.maintenance) * v.horizon;

    var loan = Math.max(v.capCost - v.buyDown, 0);
    var li = v.loanRate / 12 / 100;
    var loanPay = loan === 0 ? 0 : pmt(loan, li, Math.round(v.loanTerm));
    var paidMonths = Math.min(v.horizon, v.loanTerm);
    var buyTotal = v.buyDown + loanPay * paidMonths + v.maintenance * v.horizon - v.resale;

    var monthlyGap = (leaseTotal - buyTotal) / v.horizon;
    return {
      ok: true,
      leaseMonthly: round(leaseMonthly), leaseTotal: round(leaseTotal),
      buyMonthly: round(loanPay), buyTotal: round(buyTotal),
      moneyFactor: round(mf, 5),
      cheaper: buyTotal < leaseTotal ? 'buy' : (buyTotal > leaseTotal ? 'lease' : 'tie'),
      difference: round(Math.abs(leaseTotal - buyTotal)),
      monthlyDifference: round(Math.abs(monthlyGap))
    };
  }

  /* ------------------------------------------- 4/8. Loan payoff with extra */
  function payoff(inp) {
    var f = fields(inp, [
      { k: 'balance', name: 'Current balance', min: 1, max: 1e12 },
      { k: 'annualRate', name: 'Interest rate', min: 0, max: 100 },
      { k: 'payment', name: 'Monthly payment', min: 0.01, max: 1e11 },
      { k: 'extra', name: 'Extra monthly payment', min: 0, max: 1e11 }
    ]);
    if (!f.ok) return f;
    var B = f.v.balance, i = f.v.annualRate / 12 / 100, base = f.v.payment, extra = f.v.extra;
    var minInterest = B * i;
    if (base <= minInterest) {
      return {
        ok: true, neverPaysOff: true, monthlyInterest: round(minInterest),
        error: null,
        note: 'The payment does not cover the interest charged each month, so the balance does not go down.'
      };
    }
    var nBase = months(B, i, base);
    var nFast = months(B, i, base + extra);
    var intBase = base * nBase - B;
    var intFast = (base + extra) * nFast - B;
    return {
      ok: true, neverPaysOff: false,
      monthsBase: Math.ceil(nBase), monthsWithExtra: Math.ceil(nFast),
      monthsSaved: Math.ceil(nBase) - Math.ceil(nFast),
      interestBase: round(intBase), interestWithExtra: round(intFast),
      interestSaved: round(intBase - intFast),
      monthlyInterest: round(minInterest)
    };
  }

  /* ----------------------------------------------- 5. Life insurance need */
  function lifeInsurance(inp) {
    var f = fields(inp, [
      { k: 'debts', name: 'Debts other than the mortgage', min: 0, max: 1e12 },
      { k: 'income', name: 'Annual income to replace', min: 0, max: 1e11 },
      { k: 'years', name: 'Years of income to replace', min: 0, max: 60 },
      { k: 'mortgage', name: 'Mortgage balance', min: 0, max: 1e12 },
      { k: 'education', name: 'Education fund', min: 0, max: 1e12 },
      { k: 'assets', name: 'Existing cover and savings', min: 0, max: 1e12 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    var gross = v.debts + v.income * v.years + v.mortgage + v.education;
    var need = gross - v.assets;
    return {
      ok: true,
      debts: v.debts, incomeReplacement: round(v.income * v.years),
      mortgage: v.mortgage, education: v.education,
      gross: round(gross), existing: v.assets,
      need: round(Math.max(need, 0)),
      alreadyCovered: need <= 0,
      suggestedTermYears: Math.max(Math.ceil(v.years), 0)
    };
  }

  /* --------------------------------------------------------- 6. Compound */
  function compound(inp) {
    var f = fields(inp, [
      { k: 'principal', name: 'Starting amount', min: 0, max: 1e13 },
      { k: 'annualRate', name: 'Annual return', min: -100, max: 100 },
      { k: 'perYear', name: 'Compounding periods per year', min: 1, max: 365 },
      { k: 'years', name: 'Years', min: 0.01, max: 100 },
      { k: 'monthlyContribution', name: 'Monthly contribution', min: 0, max: 1e11 }
    ]);
    if (!f.ok) return f;
    var v = f.v, r = v.annualRate / 100, k = Math.round(v.perYear);
    var lump = v.principal * Math.pow(1 + r / k, k * v.years);
    var i = r / 12, N = Math.round(v.years * 12), contrib = 0;
    if (v.monthlyContribution > 0) {
      contrib = i === 0 ? v.monthlyContribution * N
        : v.monthlyContribution * (Math.pow(1 + i, N) - 1) / i;
    }
    var deposits = v.principal + v.monthlyContribution * N;
    var balance = lump + contrib;
    /* Year by year from the same two formulas evaluated at t = y, so the final
       row equals the headline balance instead of drifting away from it. A part
       year at the end keeps its own row rather than being rounded up. */
    var at = function (t) {
      var n = Math.round(t * 12);
      var l = v.principal * Math.pow(1 + r / k, k * t);
      var c = 0;
      if (v.monthlyContribution > 0) {
        c = i === 0 ? v.monthlyContribution * n
          : v.monthlyContribution * (Math.pow(1 + i, n) - 1) / i;
      }
      var paid = v.principal + v.monthlyContribution * n;
      return {
        year: round(t, 2), deposited: round(paid),
        interest: round(l + c - paid), balance: round(l + c)
      };
    };
    var yearly = [], y;
    for (y = 1; y <= Math.floor(v.years); y++) yearly.push(at(y));
    if (v.years - Math.floor(v.years) > 0.004) yearly.push(at(v.years));
    return {
      ok: true,
      balance: round(balance), fromPrincipal: round(lump),
      fromContributions: round(contrib), deposited: round(deposits),
      interest: round(balance - deposits),
      effectiveAnnualRate: round((Math.pow(1 + r / k, k) - 1) * 100, 3),
      yearly: yearly
    };
  }

  /* -------------------------------------------------------------- 7. SIP */
  function sip(inp) {
    var f = fields(inp, [
      { k: 'monthly', name: 'Monthly investment', min: 1, max: 1e11 },
      { k: 'annualRate', name: 'Expected annual return', min: 0, max: 100 },
      { k: 'years', name: 'Years', min: 0.1, max: 60 }
    ]);
    if (!f.ok) return f;
    var v = f.v, i = v.annualRate / 12 / 100, N = Math.round(v.years * 12);
    var fv = i === 0 ? v.monthly * N : v.monthly * ((Math.pow(1 + i, N) - 1) / i) * (1 + i);
    var invested = v.monthly * N;
    return {
      ok: true, futureValue: round(fv), invested: round(invested),
      gain: round(fv - invested),
      multiple: round(fv / invested, 2), months: N
    };
  }

  /* ----------------------------------------------- 9. Credit card payoff */
  function creditCard(inp) {
    var f = fields(inp, [
      { k: 'balance', name: 'Card balance', min: 1, max: 1e10 },
      { k: 'apr', name: 'APR', min: 0, max: 100 },
      { k: 'minPercent', name: 'Minimum payment percentage', min: 0.5, max: 25 },
      { k: 'minFloor', name: 'Minimum payment floor', min: 0, max: 1e7 },
      { k: 'fixedPayment', name: 'Fixed monthly payment', min: 0.01, max: 1e10 }
    ]);
    if (!f.ok) return f;
    var v = f.v, i = v.apr / 12 / 100;

    /* Minimum payment shrinks with the balance, so it has to be simulated. */
    var CAP = 1200;
    var bal = v.balance, paidMin = 0, mMin = 0, stalled = false;
    while (bal > 0.01 && mMin < CAP) {
      var due = Math.max(bal * v.minPercent / 100, v.minFloor);
      due = Math.min(due, bal + bal * i);
      var ic = bal * i;
      if (due <= ic) { stalled = true; break; }
      bal = bal + ic - due;
      paidMin += due; mMin++;
    }
    /* Hitting the cap is a real answer, not a rounding problem: at that
       minimum the card takes longer than a hundred years to clear. Say so
       instead of printing the cap as if it were the payoff month. */
    var capped = !stalled && mMin >= CAP && bal > 0.01;
    stalled = stalled || capped;
    var fixed = payoff({ balance: v.balance, annualRate: v.apr, payment: v.fixedPayment, extra: 0 });
    return {
      ok: true,
      minimumMonths: stalled ? null : mMin,
      minimumInterest: stalled ? null : round(paidMin - v.balance),
      minimumStalls: stalled, minimumCapped: capped, capMonths: CAP,
      fixedMonths: fixed.neverPaysOff ? null : fixed.monthsBase,
      fixedInterest: fixed.neverPaysOff ? null : fixed.interestBase,
      fixedStalls: !!fixed.neverPaysOff,
      monthsSaved: (stalled || fixed.neverPaysOff) ? null : mMin - fixed.monthsBase,
      interestSaved: (stalled || fixed.neverPaysOff) ? null : round((paidMin - v.balance) - fixed.interestBase),
      firstMinimumPayment: round(Math.max(v.balance * v.minPercent / 100, v.minFloor))
    };
  }

  /* ------------------------------------------------------- 10. Retirement */
  function retirement(inp) {
    var f = fields(inp, [
      { k: 'annualSpending', name: 'Annual spending in retirement', min: 1, max: 1e11 },
      { k: 'withdrawalRate', name: 'Withdrawal rate', min: 0.5, max: 20 },
      { k: 'currentSavings', name: 'Current savings', min: 0, max: 1e13 },
      { k: 'monthlySaving', name: 'Monthly saving', min: 0, max: 1e11 },
      { k: 'annualReturn', name: 'Expected annual return', min: 0, max: 100 },
      { k: 'years', name: 'Years until retirement', min: 0.1, max: 70 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    var target = v.annualSpending / (v.withdrawalRate / 100);
    var i = v.annualReturn / 12 / 100, N = Math.round(v.years * 12);
    var growth = Math.pow(1 + i, N);
    var projected = v.currentSavings * growth +
      (i === 0 ? v.monthlySaving * N : v.monthlySaving * (growth - 1) / i);
    var gap = target - projected;
    var needed = gap <= 0 ? 0
      : (i === 0 ? gap / N : gap * i / (growth - 1));
    return {
      ok: true,
      target: round(target), projected: round(projected),
      gap: round(Math.max(gap, 0)), onTrack: gap <= 0,
      extraMonthlyNeeded: round(needed),
      requiredMonthlyTotal: round(v.monthlySaving + needed),
      months: N
    };
  }

  /* ------------------------------------------------------------ 11. CAGR */
  function cagr(inp) {
    var f = fields(inp, [
      { k: 'begin', name: 'Starting value', min: 0.01, max: 1e13 },
      { k: 'end', name: 'Ending value', min: 0, max: 1e13 },
      { k: 'years', name: 'Years', min: 0.01, max: 100 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    if (v.end === 0) return err('An ending value of zero means a total loss, so a growth rate cannot be expressed as a percentage.');
    var rate = Math.pow(v.end / v.begin, 1 / v.years) - 1;
    return {
      ok: true,
      cagrPercent: round(rate * 100, 2),
      multiple: round(v.end / v.begin, 4),
      totalGrowthPercent: round((v.end / v.begin - 1) * 100, 2),
      doublingYears: rate > 0 ? round(Math.log(2) / Math.log(1 + rate), 1) : null
    };
  }

  /* ------------------------------------------------- 12. Freelance rate */
  function freelanceRate(inp) {
    var f = fields(inp, [
      { k: 'targetIncome', name: 'Target take-home income', min: 1, max: 1e11 },
      { k: 'businessExpenses', name: 'Annual business expenses', min: 0, max: 1e11 },
      { k: 'taxRate', name: 'Effective tax rate', min: 0, max: 90 },
      { k: 'workDays', name: 'Working days per year', min: 1, max: 366 },
      { k: 'hoursPerDay', name: 'Hours per working day', min: 0.5, max: 24 },
      { k: 'utilization', name: 'Billable share', min: 1, max: 100 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    var tax = v.taxRate / 100;
    var revenue = (v.targetIncome + v.businessExpenses) / (1 - tax);
    var billable = v.workDays * v.hoursPerDay * (v.utilization / 100);
    if (billable < 1) return err('Billable hours per year work out below one hour. Check the working days, hours and billable share.');
    return {
      ok: true,
      hourlyRate: round(revenue / billable),
      requiredRevenue: round(revenue),
      billableHours: round(billable, 1),
      taxAmount: round(revenue * tax),
      dayRate: round(revenue / billable * v.hoursPerDay),
      effectiveHoursPerWeek: round(billable / 52, 1)
    };
  }

  /* --------------------------------------------------------------- 13. FIRE */
  /* The target portfolio: spending divided by the rate you plan to withdraw. */
  function fireNumber(annualSpend, swr) {
    if (!(swr > 0)) return null;
    return annualSpend / (swr / 100);
  }

  /* Months of monthly compounding to get from current to target. Returns null
     when no finite number of months reaches it, rather than Infinity or NaN. */
  function yearsToFI(current, monthly, realReturn, target) {
    if (!(target > 0) || current >= target) return 0;
    var i = realReturn / 100 / 12;
    if (i === 0) return monthly > 0 ? (target - current) / monthly : null;
    var top = target * i + monthly, bottom = current * i + monthly;
    if (!(top > 0) || !(bottom > 0)) return null;
    var n = Math.log(top / bottom) / Math.log(1 + i);
    return isFinite(n) && n >= 0 ? n : null;
  }

  function fire(inp) {
    var f = fields(inp, [
      { k: 'annualSpend', name: 'Annual spending in retirement', min: 0, max: 1e11 },
      { k: 'withdrawalRate', name: 'Withdrawal rate', min: 0, max: 20 },
      { k: 'currentSavings', name: 'Current invested savings', min: 0, max: 1e13 },
      { k: 'monthlyContribution', name: 'Monthly contribution', min: 0, max: 1e11 },
      { k: 'realReturn', name: 'Real return after inflation', min: 0, max: 30 },
      { k: 'yearsToTarget', name: 'Years to your target date', min: 0, max: 70 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    if (v.withdrawalRate === 0) {
      return err('A withdrawal rate of zero has no target: spending divided by zero is undefined. Enter the rate you plan to withdraw, for example 4.');
    }
    var target = fireNumber(v.annualSpend, v.withdrawalRate);
    /* Spending of zero gives a target of zero, which is a degenerate plan
       rather than an instantly finished one, so the timeline is not reported. */
    var n = v.annualSpend === 0
      ? null
      : yearsToFI(v.currentSavings, v.monthlyContribution, v.realReturn, target);
    var r = v.realReturn / 100;
    var coast = target / Math.pow(1 + r, v.yearsToTarget);
    var i = r / 12, N = Math.round(v.yearsToTarget * 12), g = Math.pow(1 + i, N);
    var projected = v.currentSavings * g +
      (i === 0 ? v.monthlyContribution * N : v.monthlyContribution * (g - 1) / i);
    return {
      ok: true,
      fireNumber: round(target),
      monthsToFI: n === null ? null : Math.ceil(n),
      yearsToFI: n === null ? null : round(n / 12, 1),
      coastFireNumber: round(coast),
      coastReached: v.currentSavings >= coast,
      projectedAtTarget: round(projected),
      shortfallAtTarget: round(Math.max(target - projected, 0)),
      progressPercent: target > 0 ? round(v.currentSavings / target * 100, 1) : 0
    };
  }

  /* ------------------------------------------------------------ 14. AI ROI */
  function aiRoi(inp) {
    var f = fields(inp, [
      { k: 'seats', name: 'Seats', min: 0, max: 1e6 },
      { k: 'hoursSavedPerWeek', name: 'Hours saved per seat each week', min: 0, max: 80 },
      { k: 'hourlyCost', name: 'Loaded hourly cost', min: 0, max: 1e5 },
      { k: 'monthlyToolCost', name: 'Subscription cost per seat each month', min: 0, max: 1e5 },
      { k: 'implementationCost', name: 'One-off implementation cost', min: 0, max: 1e9 },
      { k: 'reworkRate', name: 'Share of output needing rework', min: 0, max: 100 },
      { k: 'incidentProbability', name: 'Annual probability of a data incident', min: 0, max: 100 },
      { k: 'incidentCost', name: 'Cost of one incident', min: 0, max: 1e10 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    var grossSaving = v.seats * v.hoursSavedPerWeek * 52 * v.hourlyCost;
    var netSaving = grossSaving * (1 - v.reworkRate / 100);
    var toolCost = v.seats * v.monthlyToolCost * 12;
    var expectedIncident = (v.incidentProbability / 100) * v.incidentCost;
    var annualNet = netSaving - toolCost - expectedIncident;
    var denom = v.implementationCost + toolCost;
    var roi = denom > 0 ? (annualNet - v.implementationCost) / denom * 100 : null;
    var payback = annualNet > 0 ? v.implementationCost / (annualNet / 12) : null;
    return {
      ok: true,
      grossSaving: round(grossSaving),
      reworkAdjustedSaving: round(netSaving),
      toolCost: round(toolCost),
      expectedIncidentCost: round(expectedIncident),
      annualNetBenefit: round(annualNet),
      roiPercent: roi === null ? null : round(roi, 1),
      paybackMonths: payback === null ? null : round(payback, 1),
      hoursSavedPerYear: round(v.seats * v.hoursSavedPerWeek * 52, 1),
      worthwhile: annualNet > 0
    };
  }

  /* -------------------------------------------- 15. Self-employment tax (US) */
  /* Social Security stops at the wage base; Medicare does not. The wage base
     is supplied by the caller because it changes every year. */
  function seTax(netEarnings, ssWageBase) {
    var base = netEarnings * 0.9235;
    var ss = Math.min(base, ssWageBase) * 0.124;
    var medicare = base * 0.029;
    return { base: base, socialSecurity: ss, medicare: medicare, total: ss + medicare };
  }

  function freelanceTax(inp) {
    var f = fields(inp, [
      { k: 'netEarnings', name: 'Net self-employment earnings', min: 0, max: 1e10 },
      { k: 'ssWageBase', name: 'Social Security wage base', min: 1, max: 1e9 },
      { k: 'incomeTaxRate', name: 'Your own income tax rate', min: 0, max: 90 },
      { k: 'billableHours', name: 'Billable hours a year', min: 1, max: 8760 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    var t = seTax(v.netEarnings, v.ssWageBase);
    var incomeTax = v.netEarnings * (v.incomeTaxRate / 100);
    var takeHome = v.netEarnings - t.total - incomeTax;
    return {
      ok: true,
      seBase: round(t.base),
      socialSecurity: round(t.socialSecurity),
      medicare: round(t.medicare),
      seTaxTotal: round(t.total),
      halfDeduction: round(t.total / 2),
      incomeTaxEntered: round(incomeTax),
      quarterlySetAside: round((t.total + incomeTax) / 4),
      takeHome: round(takeHome),
      effectiveHourly: round(takeHome / v.billableHours),
      wageBaseReached: t.base > v.ssWageBase
    };
  }

  /* ------------------------------------------------- 16. Marketplace fees */
  /* Every rate is an input: published fee schedules change and differ by
     country, shop and plan, so none of them is hard coded here. */
  function etsyFee(inp) {
    var f = fields(inp, [
      { k: 'itemPrice', name: 'Item price', min: 0.01, max: 1e7 },
      { k: 'quantity', name: 'Units in the order', min: 1, max: 10000 },
      { k: 'shippingCharged', name: 'Shipping you charge', min: 0, max: 1e6 },
      { k: 'listingFee', name: 'Listing fee', min: 0, max: 1000 },
      { k: 'transactionPercent', name: 'Transaction fee percentage', min: 0, max: 50 },
      { k: 'paymentPercent', name: 'Payment processing percentage', min: 0, max: 50 },
      { k: 'paymentFixed', name: 'Payment processing fixed fee', min: 0, max: 1000 },
      { k: 'adsPercent', name: 'Advertising fee percentage', min: 0, max: 50 },
      { k: 'unitCost', name: 'Cost per unit', min: 0, max: 1e7 },
      { k: 'shippingCost', name: 'What the shipping costs you', min: 0, max: 1e6 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    var gross = v.itemPrice * v.quantity + v.shippingCharged;
    var pctSum = (v.transactionPercent + v.paymentPercent + v.adsPercent) / 100;
    var transaction = gross * v.transactionPercent / 100;
    var payment = gross * v.paymentPercent / 100 + v.paymentFixed;
    var ads = gross * v.adsPercent / 100;
    var feeTotal = v.listingFee + transaction + payment + ads;
    var cost = v.unitCost * v.quantity + v.shippingCost;
    var profit = gross - feeTotal - cost;
    var fixedPart = v.listingFee + v.paymentFixed + cost;
    var breakEvenGross = pctSum >= 1 ? null : fixedPart / (1 - pctSum);
    /* What the same order earns at other item prices, so the fixed fees can be
       seen eating a cheap listing alive. Quantity, shipping and costs are held
       at the values entered; only the item price moves. */
    var ladder = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5].map(function (k) {
      var p = round(v.itemPrice * k);
      var g = p * v.quantity + v.shippingCharged;
      var fs = v.listingFee + g * pctSum + v.paymentFixed;
      var pf = g - fs - cost;
      return { price: p, fees: round(fs), payout: round(g - fs), profit: round(pf),
        margin: round(pf / g * 100, 1) };
    });
    return {
      ok: true,
      gross: round(gross),
      listingFee: round(v.listingFee),
      transactionFee: round(transaction),
      paymentFee: round(payment),
      advertisingFee: round(ads),
      feeTotal: round(feeTotal),
      feePercentOfGross: round(feeTotal / gross * 100, 2),
      payout: round(gross - feeTotal),
      productCost: round(cost),
      profit: round(profit),
      marginPercent: round(profit / gross * 100, 2),
      breakEvenPrice: breakEvenGross === null
        ? null : round(Math.max(breakEvenGross - v.shippingCharged, 0) / v.quantity),
      profitable: profit > 0,
      ladder: ladder
    };
  }

  function shopifyProfit(inp) {
    var f = fields(inp, [
      { k: 'price', name: 'Selling price per unit', min: 0.01, max: 1e7 },
      { k: 'unitsPerOrder', name: 'Units per order', min: 1, max: 1000 },
      { k: 'ordersPerMonth', name: 'Orders a month', min: 1, max: 1e6 },
      { k: 'unitCost', name: 'Cost per unit', min: 0, max: 1e7 },
      { k: 'shippingCharged', name: 'Shipping charged per order', min: 0, max: 1e6 },
      { k: 'shippingCost', name: 'Shipping cost per order', min: 0, max: 1e6 },
      { k: 'paymentPercent', name: 'Payment processing percentage', min: 0, max: 50 },
      { k: 'paymentFixed', name: 'Payment processing fixed fee', min: 0, max: 1000 },
      { k: 'transactionPercent', name: 'Platform transaction percentage', min: 0, max: 50 },
      { k: 'adCostPerOrder', name: 'Advertising cost per order', min: 0, max: 1e6 },
      { k: 'monthlyFixed', name: 'Fixed costs a month', min: 0, max: 1e7 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    var revenue = v.price * v.unitsPerOrder + v.shippingCharged;
    var fees = revenue * (v.paymentPercent + v.transactionPercent) / 100 + v.paymentFixed;
    var variable = v.unitCost * v.unitsPerOrder + v.shippingCost + v.adCostPerOrder;
    var contribution = revenue - fees - variable;
    var monthlyRevenue = revenue * v.ordersPerMonth;
    var monthlyProfit = contribution * v.ordersPerMonth - v.monthlyFixed;
    return {
      ok: true,
      revenuePerOrder: round(revenue),
      feesPerOrder: round(fees),
      variableCostPerOrder: round(variable),
      contributionPerOrder: round(contribution),
      contributionMarginPercent: round(contribution / revenue * 100, 2),
      monthlyRevenue: round(monthlyRevenue),
      monthlyProfit: round(monthlyProfit),
      netMarginPercent: round(monthlyProfit / monthlyRevenue * 100, 2),
      breakEvenOrders: contribution > 0 ? Math.ceil(v.monthlyFixed / contribution) : null,
      profitable: monthlyProfit > 0
    };
  }

  /* ------------------------------------------- 18. SaaS MRR, churn, valuation */
  /* Each month keeps the opening customers less churn, then adds the new ones.
     Churn is applied to the opening count, so a month that wins and loses the
     same number of customers comes out flat rather than growing. */
  function saasMrr(inp) {
    var f = fields(inp, [
      { k: 'arpu', name: 'Average revenue per customer each month', min: 0.01, max: 1e6 },
      { k: 'customers', name: 'Customers today', min: 0, max: 1e7 },
      { k: 'newPerMonth', name: 'New customers a month', min: 0, max: 1e6 },
      { k: 'churnPercent', name: 'Monthly churn', min: 0, max: 100 },
      { k: 'grossMarginPercent', name: 'Gross margin', min: 0, max: 100 },
      { k: 'cac', name: 'Cost to acquire one customer', min: 0, max: 1e7 },
      { k: 'arrMultipleLow', name: 'Lower ARR multiple', min: 0, max: 100 },
      { k: 'arrMultipleHigh', name: 'Upper ARR multiple', min: 0, max: 100 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    if (v.arrMultipleHigh < v.arrMultipleLow) {
      return err('The upper ARR multiple cannot be below the lower one.');
    }
    var churn = v.churnPercent / 100;
    var margin = v.grossMarginPercent / 100;
    var curve = [];
    var c = v.customers;
    for (var m = 1; m <= 12; m++) {
      c = c - c * churn + v.newPerMonth;
      if (c < 0) c = 0;
      curve.push({ month: m, customers: round(c, 1), mrr: round(c * v.arpu) });
    }
    var mrrNow = v.customers * v.arpu;
    var mrr12 = c * v.arpu;
    /* Lifetime value takes the margin on the revenue rather than the revenue
       itself; 1/churn is the expected number of months a customer stays. */
    var ltv = churn > 0 ? v.arpu * margin / churn : null;
    return {
      ok: true,
      mrrNow: round(mrrNow),
      mrrMonth12: round(mrr12),
      arrMonth12: round(mrr12 * 12),
      customersMonth12: round(c, 1),
      growthPercent: mrrNow > 0 ? round((mrr12 / mrrNow - 1) * 100, 1) : null,
      churnedMrrFirstMonth: round(v.customers * churn * v.arpu),
      netNewMrrFirstMonth: round(curve[0].mrr - mrrNow),
      ltv: ltv === null ? null : round(ltv),
      lifetimeMonths: churn > 0 ? round(1 / churn, 1) : null,
      ltvToCac: (ltv !== null && v.cac > 0) ? round(ltv / v.cac, 2) : null,
      cacPaybackMonths: (v.arpu * margin) > 0 ? round(v.cac / (v.arpu * margin), 1) : null,
      valuationLow: round(mrr12 * 12 * v.arrMultipleLow),
      valuationHigh: round(mrr12 * 12 * v.arrMultipleHigh),
      growing: mrr12 > mrrNow,
      curve: curve
    };
  }

  /* ---------------------------------------- 19. YouTube and Shorts ad revenue */
  /* RPM is revenue per thousand monetised views after the platform has taken
     its share, so these ranges are already net to the channel. Shorts are paid
     from a pool and land an order of magnitude below long-form. */
  var RPM = {
    longform: {
      finance: [8, 29], tech: [4, 14], education: [3, 11],
      entertainment: [1.5, 6], other: [2, 8]
    },
    shorts: {
      finance: [0.1, 0.35], tech: [0.06, 0.2], education: [0.05, 0.18],
      entertainment: [0.03, 0.12], other: [0.04, 0.15]
    }
  };
  var GEO = { us: 1, kr: 0.45, global: 0.3 };

  function youtubeRpm(inp) {
    var f = fields(inp, [
      { k: 'longformViews', name: 'Long-form views a month', min: 0, max: 1e10 },
      { k: 'shortsViews', name: 'Shorts views a month', min: 0, max: 1e10 },
      { k: 'monetisedPercent', name: 'Share of views that can be monetised', min: 0, max: 100 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    var cat = String(inp.category === undefined ? 'other' : inp.category).toLowerCase();
    var geoKey = String(inp.country === undefined ? 'global' : inp.country).toLowerCase();
    if (!RPM.longform[cat]) return err('Pick one of the listed content categories.');
    if (!GEO[geoKey]) return err('Pick one of the listed audience regions.');
    var geo = GEO[geoKey];
    var share = v.monetisedPercent / 100;
    var lk = v.longformViews * share / 1000;
    var sk = v.shortsViews * share / 1000;
    var lRpmLow = RPM.longform[cat][0] * geo, lRpmHigh = RPM.longform[cat][1] * geo;
    var sRpmLow = RPM.shorts[cat][0] * geo, sRpmHigh = RPM.shorts[cat][1] * geo;
    var low = lk * lRpmLow + sk * sRpmLow;
    var high = lk * lRpmHigh + sk * sRpmHigh;
    var mid = (low + high) / 2;
    var totalViews = v.longformViews + v.shortsViews;
    return {
      ok: true,
      monthlyLow: round(low),
      monthlyHigh: round(high),
      monthlyMid: round(mid),
      annualLow: round(low * 12),
      annualHigh: round(high * 12),
      annualMid: round(mid * 12),
      longformLow: round(lk * lRpmLow),
      longformHigh: round(lk * lRpmHigh),
      shortsLow: round(sk * sRpmLow),
      shortsHigh: round(sk * sRpmHigh),
      longformRpmLow: round(lRpmLow, 2),
      longformRpmHigh: round(lRpmHigh, 2),
      shortsRpmLow: round(sRpmLow, 3),
      shortsRpmHigh: round(sRpmHigh, 3),
      blendedRpm: totalViews > 0 ? round(mid / (totalViews / 1000), 2) : null,
      monetisedViews: round(totalViews * share, 0)
    };
  }

  /* ------------------------------------------- 20. Card processing fees */
  /* Every rate is an input. Published card schedules differ by country, by
     account and by month, so nothing is hard coded: the page ships the common
     figures as defaults and the arithmetic stays correct when they change.
     The extra percentages are additive on the same charge amount, which is how
     the large processors state them. */
  function paymentFee(inp) {
    var f = fields(inp, [
      { k: 'amount', name: 'Charge amount', min: 0.01, max: 1e7 },
      { k: 'percentFee', name: 'Percentage fee', min: 0, max: 50 },
      { k: 'fixedFee', name: 'Fixed fee per charge', min: 0, max: 1000 },
      { k: 'intlPercent', name: 'International card surcharge', min: 0, max: 50 },
      { k: 'conversionPercent', name: 'Currency conversion fee', min: 0, max: 50 },
      { k: 'transactionsPerMonth', name: 'Charges a month', min: 1, max: 1e6 },
      { k: 'targetNet', name: 'Amount you want to keep', min: 0, max: 1e7 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    var card = String(inp.cardType === undefined ? 'domestic' : inp.cardType).toLowerCase();
    var conv = String(inp.currencyConvert === undefined ? 'no' : inp.currencyConvert).toLowerCase();
    if (card !== 'domestic' && card !== 'international') {
      return err('Pick either a domestic or an international card.');
    }
    if (conv !== 'yes' && conv !== 'no') {
      return err('Say yes or no to currency conversion.');
    }
    var pct = v.percentFee
      + (card === 'international' ? v.intlPercent : 0)
      + (conv === 'yes' ? v.conversionPercent : 0);
    var percentPart = v.amount * pct / 100;
    var feeTotal = percentPart + v.fixedFee;
    var net = v.amount - feeTotal;
    /* Grossing up: to keep T after a percentage and a fixed cut, charge
       (T + fixed) / (1 - percentage). Impossible once the percentage reaches
       100, because no charge is large enough. */
    var gross = null;
    if (v.targetNet > 0 && pct < 100) gross = (v.targetNet + v.fixedFee) / (1 - pct / 100);
    return {
      ok: true,
      effectivePercent: round(pct, 3),
      percentFeeAmount: round(percentPart),
      fixedFeeAmount: round(v.fixedFee),
      feeTotal: round(feeTotal),
      net: round(net),
      feePercentOfCharge: round(feeTotal / v.amount * 100, 2),
      loses: net < 0,
      monthlyVolume: round(v.amount * v.transactionsPerMonth),
      monthlyFees: round(feeTotal * v.transactionsPerMonth),
      monthlyNet: round(net * v.transactionsPerMonth),
      annualFees: round(feeTotal * v.transactionsPerMonth * 12),
      grossToCharge: gross === null ? null : round(gross),
      feeOnGrossedCharge: gross === null ? null : round(gross - v.targetNet),
      markupPercent: (gross === null || v.targetNet === 0)
        ? null : round((gross / v.targetNet - 1) * 100, 2)
    };
  }

  /* ------------------------------- 21. Hourly, daily, monthly and annual pay */
  /* Unpaid days off are the part people leave out. An hourly worker is paid for
     the hours worked, so every unpaid day removes a day of pay from the year
     while the headline rate stays the same. */
  function hourlyToSalary(inp) {
    var f = fields(inp, [
      { k: 'hourlyRate', name: 'Hourly rate', min: 0.01, max: 1e6 },
      { k: 'hoursPerWeek', name: 'Hours a week', min: 0.1, max: 168 },
      { k: 'daysPerWeek', name: 'Days a week', min: 0.1, max: 7 },
      { k: 'weeksPerYear', name: 'Weeks a year', min: 1, max: 53 },
      { k: 'unpaidDaysOff', name: 'Unpaid days off a year', min: 0, max: 365 },
      { k: 'taxPercent', name: 'Tax and deductions', min: 0, max: 90 },
      { k: 'targetAnnual', name: 'Annual pay you are aiming at', min: 0, max: 1e9 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    var hoursPerDay = v.hoursPerWeek / v.daysPerWeek;
    if (hoursPerDay > 24) return err('Hours a week divided by days a week cannot exceed 24.');
    var paidWeeks = v.weeksPerYear - v.unpaidDaysOff / v.daysPerWeek;
    if (paidWeeks <= 0) return err('Unpaid days off remove the whole working year.');
    var paidHours = v.hoursPerWeek * paidWeeks;
    var keep = 1 - v.taxPercent / 100;
    var annual = v.hourlyRate * paidHours;
    var weekly = v.hourlyRate * v.hoursPerWeek;
    var daily = v.hourlyRate * hoursPerDay;
    var scheduledHours = v.hoursPerWeek * v.weeksPerYear;
    var breakdown = [
      { period: 'Hour', gross: round(v.hourlyRate), net: round(v.hourlyRate * keep) },
      { period: 'Day', gross: round(daily), net: round(daily * keep) },
      { period: 'Week', gross: round(weekly), net: round(weekly * keep) },
      { period: 'Month', gross: round(annual / 12), net: round(annual / 12 * keep) },
      { period: 'Year', gross: round(annual), net: round(annual * keep) }
    ];
    return {
      ok: true,
      annualGross: round(annual),
      annualNet: round(annual * keep),
      monthlyGross: round(annual / 12),
      monthlyNet: round(annual / 12 * keep),
      weeklyGross: round(weekly),
      weeklyNet: round(weekly * keep),
      dailyGross: round(daily),
      dailyNet: round(daily * keep),
      hoursPerDay: round(hoursPerDay, 2),
      paidWeeks: round(paidWeeks, 2),
      paidHours: round(paidHours, 1),
      taxAmount: round(annual - annual * keep),
      netHourly: round(v.hourlyRate * keep),
      /* What an employer quoting a salary is really paying per scheduled hour
         once the unpaid days are counted back in. */
      effectiveHourlyOverYear: round(annual / scheduledHours, 2),
      unpaidDaysCost: round(v.unpaidDaysOff * daily),
      requiredHourly: v.targetAnnual > 0 ? round(v.targetAnnual / paidHours) : null,
      targetGap: v.targetAnnual > 0 ? round(v.targetAnnual - annual) : null,
      meetsTarget: v.targetAnnual > 0 ? annual >= v.targetAnnual : null,
      breakdown: breakdown
    };
  }

  /* ------------------------------------- 22. Margin, markup and break-even */
  /* Margin is profit over the selling price, markup is profit over the cost.
     They are different numbers from the same trade and mixing them is how a
     listing ends up priced below cost: a 40 per cent markup is a 28.6 per cent
     margin, so pricing "at 40 per cent" means two very different things. */
  function marginMarkup(inp) {
    var f = fields(inp, [
      { k: 'unitCost', name: 'Cost of one unit', min: 0.01, max: 1e9 },
      { k: 'shippingCost', name: 'Shipping and packing you pay', min: 0, max: 1e9 },
      { k: 'sellPrice', name: 'Selling price', min: 0.01, max: 1e9 },
      { k: 'feePercent', name: 'Fees as a share of the price', min: 0, max: 99 },
      { k: 'feeFixed', name: 'Fixed fee per order', min: 0, max: 1e7 },
      { k: 'targetMarginPercent', name: 'Margin you are aiming at', min: 0, max: 95 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    var fee = v.feePercent / 100;
    var landed = v.unitCost + v.shippingCost;
    var feesTotal = v.sellPrice * fee + v.feeFixed;
    var profit = v.sellPrice - feesTotal - landed;
    /* Break-even solves price - price*fee - feeFixed - landed = 0 for price. */
    var breakEven = (landed + v.feeFixed) / (1 - fee);
    var head = 1 - fee - v.targetMarginPercent / 100;
    var targetPrice = head > 0.0001 ? (landed + v.feeFixed) / head : null;
    var margin = round(profit / v.sellPrice * 100, 2);
    var ladder = [];
    [10, 15, 20, 25, 30, 35, 40].forEach(function (m) {
      var h = 1 - fee - m / 100;
      if (h <= 0.0001) return;
      var p = (landed + v.feeFixed) / h;
      ladder.push({
        margin: m, price: round(p), markup: round((p * (1 - fee) - v.feeFixed) / landed * 100 - 100, 1),
        profit: round(p - (p * fee + v.feeFixed) - landed)
      });
    });
    return {
      ok: true,
      profitPerUnit: round(profit),
      marginPercent: margin,
      markupPercent: round(profit / landed * 100, 2),
      landedCost: round(landed),
      feesTotal: round(feesTotal),
      breakEvenPrice: round(breakEven),
      headroom: round(v.sellPrice - breakEven),
      targetPrice: targetPrice === null ? null : round(targetPrice),
      targetGap: targetPrice === null ? null : round(targetPrice - v.sellPrice),
      marginOfTargetMarkup: round(v.targetMarginPercent / (100 + v.targetMarginPercent) * 100, 2),
      profitable: profit > 0,
      note: profit > 0
        ? 'Every unit covers its cost and its fees at this price.'
        : 'At this price each unit loses money once fees and shipping are counted.',
      ladder: ladder
    };
  }

  /* -------------------------------------- 23. Break-even and target ROAS */
  /* Ad platforms report ROAS as revenue divided by spend, which says nothing
     about whether the order made money until the margin is known. The ceiling
     for ad spend on one order is its contribution: order value less goods,
     fulfillment and fees, with returns counted first because a refunded order
     keeps none of its revenue. */
  function roasBreakEven(inp) {
    var f = fields(inp, [
      { k: 'price', name: 'Order value', min: 0.01, max: 1e7 },
      { k: 'unitCost', name: 'Product cost per order', min: 0, max: 1e7 },
      { k: 'fulfillment', name: 'Shipping and packing you pay', min: 0, max: 1e6 },
      { k: 'feePercent', name: 'Payment and platform fee', min: 0, max: 50 },
      { k: 'feeFixed', name: 'Fixed fee per order', min: 0, max: 100 },
      { k: 'returnRate', name: 'Share of orders returned', min: 0, max: 90 },
      { k: 'targetMargin', name: 'Margin you want after ads', min: 0, max: 90 }
    ]);
    if (!f.ok) return f;
    var v = f.v, r = v.returnRate / 100, kept = 1 - r;
    /* Revenue and goods cost are counted only on orders that stay sold. Fees
       are charged on every order placed, including the ones refunded, which is
       how most processors treat a refunded percentage. */
    var revenue = v.price * kept;
    var goods = v.unitCost * kept;
    var fees = v.price * v.feePercent / 100 + v.feeFixed;
    var contribution = revenue - goods - v.fulfillment - fees;
    var margin = revenue > 0 ? contribution / revenue * 100 : null;
    var beRoas = contribution > 0 ? revenue / contribution : null;
    var beCpa = contribution > 0 ? contribution : 0;
    var allowedAdSpend = revenue - goods - v.fulfillment - fees - v.targetMargin / 100 * revenue;
    var targetRoas = allowedAdSpend > 0 ? revenue / allowedAdSpend : null;
    var bands = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8];
    var sim = bands.map(function (x) {
      var spend = revenue / x;
      var profit = contribution - spend;
      return { roas: x, adSpend: round(spend), profit: round(profit),
        margin: round(profit / revenue * 100, 1), perThousand: round(profit * 1000) };
    });
    return {
      ok: true,
      orderValue: round(v.price),
      keptRevenue: round(revenue),
      returnLoss: round(r * (v.price - v.unitCost)),
      feesPerOrder: round(fees),
      fulfillmentPerOrder: round(v.fulfillment),
      contributionPerOrder: round(contribution),
      contributionMarginPercent: margin === null ? null : round(margin, 2),
      breakEvenRoas: beRoas === null ? null : round(beRoas, 2),
      breakEvenRoasPercent: beRoas === null ? null : round(beRoas * 100, 1),
      breakEvenCpa: round(beCpa),
      profitableBeforeAds: contribution > 0,
      targetAdSpendPerOrder: round(allowedAdSpend),
      targetRoas: targetRoas === null ? null : round(targetRoas, 2),
      targetRoasPercent: targetRoas === null ? null : round(targetRoas * 100, 1),
      targetReachable: targetRoas !== null,
      /* What no advertising can fix: the order loses money on its own costs. */
      note: contribution > 0
        ? 'Each order leaves this much to spend on acquiring it.'
        : 'At these costs every order loses money before any ad spend, so no ROAS makes it profitable.',
      simulation: sim
    };
  }

  /* ---------------------------------------------------------------- dates
     Only the ISO form a date input produces is accepted. Parsed in UTC so the
     reader's timezone cannot shift a day count by one. */
  var ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
  var DAY_MS = 86400000;

  function day(v, name) {
    if (v === null || v === undefined || v === '') return err(name + ' is required.');
    var m = ISO.exec(String(v).trim());
    if (!m) return err(name + ' must be a date in the form YYYY-MM-DD.');
    var y = +m[1], mo = +m[2], d = +m[3];
    var t = Date.UTC(y, mo - 1, d);
    var back = new Date(t);
    /* Rejects 31 February and friends, which Date.UTC rolls over silently. */
    if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) {
      return err(name + ' is not a real date.');
    }
    return { ok: true, v: t };
  }

  function todayUtc() {
    var n = new Date();
    return Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate());
  }

  function isoOf(t) {
    return new Date(t).toISOString().slice(0, 10);
  }

  /* Interest on an invoice paid after its due date, plus the wording of a
     reminder. Simple interest is the common statutory default; monthly
     compounding is offered because some contracts specify it. */
  function latePaymentInterest(inp) {
    var f = fields(inp, [
      { k: 'amount', name: 'Invoice amount', min: 0.01, max: 1e9 },
      { k: 'annualRate', name: 'Annual interest rate', min: 0, max: 100 },
      { k: 'graceDays', name: 'Grace days before interest starts', min: 0, max: 365 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    var due = day(inp.dueDate, 'Due date');
    if (!due.ok) return due;
    var raw = inp.paidDate;
    var paid = (raw === null || raw === undefined || raw === '')
      ? { ok: true, v: todayUtc() }
      : day(raw, 'Date paid or today');
    if (!paid.ok) return paid;
    if (paid.v < due.v) {
      return err('That date is before the due date, so no interest is owed yet.');
    }
    var monthly = String(inp.compounding || 'simple') === 'monthly';
    var elapsed = Math.round((paid.v - due.v) / DAY_MS);
    var chargeable = Math.max(0, elapsed - v.graceDays);
    var rate = v.annualRate / 100;

    function accrued(days) {
      if (days <= 0 || rate === 0) return 0;
      /* Monthly basis: the annual rate split into twelve periods, a part
         month counted pro rata rather than rounded up to a whole one. */
      if (monthly) return v.amount * (Math.pow(1 + rate / 12, days * 12 / 365) - 1);
      return v.amount * rate * days / 365;
    }

    var interest = accrued(chargeable);
    var total = v.amount + interest;
    var perDay = accrued(chargeable + 1) - interest;
    var marks = [7, 14, 30, 60, 90, 180, 365].filter(function (d) { return d < chargeable; });
    marks.push(chargeable);
    var schedule = marks.map(function (d) {
      var a = accrued(d);
      return { days: d, interest: round(a), total: round(v.amount + a),
        sharePercent: round(a / v.amount * 100, 2) };
    });

    function money(x) { return x.toFixed(2); }
    var ref = String(inp.invoiceRef || '').trim().slice(0, 60) || 'the invoice below';
    var first = 'Subject: Payment reminder - ' + ref + '\n\n'
      + 'Hello,\n\n'
      + 'My records show ' + ref + ' for ' + money(v.amount) + ', due on '
      + isoOf(due.v) + ', is still open as of ' + isoOf(paid.v) + ' ('
      + elapsed + ' days).\n\n'
      + 'If payment has already gone out, please ignore this note and send me the '
      + 'date it left your account so I can match it off.\n\n'
      + 'If it has not, the amount outstanding is ' + money(total) + ': '
      + money(v.amount) + ' for the invoice and ' + money(interest)
      + ' in interest at ' + v.annualRate + ' per cent a year'
      + (v.graceDays ? ' after the ' + v.graceDays + '-day grace period' : '') + '.\n\n'
      + 'Could you confirm a payment date? I am happy to resend the invoice or the '
      + 'bank details if that would help.\n\n'
      + 'Kind regards,';
    var second = 'Subject: Second reminder - ' + ref + ', ' + elapsed + ' days past due\n\n'
      + 'Hello,\n\n'
      + 'I wrote about this invoice earlier and have not had a reply, so I am '
      + 'following it up once more.\n\n'
      + 'The invoice (' + ref + ') for ' + money(v.amount) + ' fell due on '
      + isoOf(due.v) + ' and is now ' + elapsed + ' days past that date. Interest '
      + 'of ' + money(interest) + ' has accrued at ' + v.annualRate
      + ' per cent a year, which brings the balance to ' + money(total)
      + ' and adds about ' + money(perDay) + ' a day while it stays open.\n\n'
      + 'Could you reply with either a payment date or, if something is holding '
      + 'the invoice up, what you need from me to release it? If one line is in '
      + 'question, tell me which and I will put the rest through separately.\n\n'
      + 'Kind regards,';

    return {
      ok: true,
      principal: round(v.amount),
      dueDate: isoOf(due.v),
      asOfDate: isoOf(paid.v),
      daysElapsed: elapsed,
      daysCharged: chargeable,
      interest: round(interest),
      totalOwed: round(total),
      interestPerDay: round(perDay, 4),
      interestSharePercent: round(interest / v.amount * 100, 2),
      dailyRatePercent: round(rate / 365 * 100, 4),
      basis: monthly ? 'monthly compounding' : 'simple interest',
      firstReminder: first,
      secondReminder: second,
      note: chargeable === 0
        ? 'Nothing is chargeable yet: the delay is still inside the grace period you entered.'
        : 'These figures are arithmetic on the rate you typed. Whether you may charge '
          + 'that rate comes from the contract or from local statute, not from this page.',
      schedule: schedule
    };
  }

  /* What a return rate takes out of a per-order margin once the refund, the
     advertising already spent and the round-trip postage are all counted. */
  function returnRateImpact(inp) {
    var f = fields(inp, [
      { k: 'price', name: 'Selling price', min: 0.01, max: 1e7 },
      { k: 'unitCost', name: 'Product cost', min: 0, max: 1e7 },
      { k: 'feePercent', name: 'Platform and payment fee', min: 0, max: 50 },
      { k: 'cpa', name: 'Advertising cost per order', min: 0, max: 1e6 },
      { k: 'returnRate', name: 'Share of orders returned', min: 0, max: 90 },
      { k: 'returnShipping', name: 'Round-trip shipping on a return', min: 0, max: 1e5 },
      { k: 'resaleRate', name: 'Share of returned stock resold', min: 0, max: 100 },
      { k: 'monthlyOrders', name: 'Orders a month', min: 1, max: 1e6 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    var r = v.returnRate / 100, resale = v.resaleRate / 100;
    var fee = v.price * v.feePercent / 100;
    /* An order that sticks. */
    var kept = v.price - v.unitCost - fee - v.cpa;
    /* An order that comes back: the sale is refunded, the percentage fee and
       the advertising are already spent, postage goes out and back, and only
       the resold share of the goods is recovered. */
    var returned = -(fee + v.cpa + v.returnShipping + v.unitCost * (1 - resale));
    var blended = (1 - r) * kept + r * returned;
    var gap = kept - blended;
    var breakEvenRate = kept > 0 ? kept / (kept - returned) * 100 : 0;

    var bands = [0, 5, 10, 15, 20, 25, 30, 40, 50];
    if (bands.indexOf(v.returnRate) === -1) bands.push(v.returnRate);
    bands.sort(function (a, b) { return a - b; });
    var sim = bands.map(function (x) {
      var net = (1 - x / 100) * kept + (x / 100) * returned;
      return { rate: x, netPerOrder: round(net),
        marginPercent: round(net / v.price * 100, 2),
        monthlyProfit: round(net * v.monthlyOrders),
        monthlyLoss: round((kept - net) * v.monthlyOrders) };
    });

    return {
      ok: true,
      feePerOrder: round(fee),
      marginBeforeReturns: round(kept),
      marginBeforeReturnsPercent: round(kept / v.price * 100, 2),
      lossOnOneReturn: round(-returned),
      marginAfterReturns: round(blended),
      marginAfterReturnsPercent: round(blended / v.price * 100, 2),
      marginLostPerOrder: round(gap),
      marginLostSharePercent: kept > 0 ? round(gap / kept * 100, 2) : null,
      monthlyProfitBefore: round(kept * v.monthlyOrders),
      monthlyProfitAfter: round(blended * v.monthlyOrders),
      hiddenMonthlyLoss: round(gap * v.monthlyOrders),
      annualHiddenLoss: round(gap * v.monthlyOrders * 12),
      breakEvenReturnRatePercent: round(breakEvenRate, 2),
      stillProfitable: blended > 0,
      headroomPoints: round(breakEvenRate - v.returnRate, 2),
      note: kept <= 0
        ? 'Before a single return the order already loses money on goods, fees and '
          + 'advertising, so there is no return rate it survives.'
        : (blended > 0
          ? 'The order still earns at this return rate; the threshold above is where it stops.'
          : 'At this return rate the product loses money across every order sold.'),
      simulation: sim
    };
  }

  /* ------------------------------- 26. Employee total cost (employer view) */
  /* What one employee costs the business in a year, not what the payslip
     says: salary plus the employer share of payroll taxes and social
     insurance, pension or severance accrual, benefits and the overhead that
     follows a seat. Paid leave does not add cost (it is inside the salary)
     but it removes working hours, so the cost per productive hour rises. The
     contractor line prices the same productive hours at an hourly rate. */
  function employeeTotalCost(inp) {
    var f = fields(inp, [
      { k: 'baseSalary', name: 'Annual base salary', min: 1, max: 1e9 },
      { k: 'payrollTaxPercent', name: 'Employer payroll taxes and insurance', min: 0, max: 100 },
      { k: 'retirementPercent', name: 'Pension or severance accrual', min: 0, max: 100 },
      { k: 'benefitsAnnual', name: 'Benefits per year', min: 0, max: 1e9 },
      { k: 'overheadAnnual', name: 'Equipment, software and space per year', min: 0, max: 1e9 },
      { k: 'workDays', name: 'Paid working days in a year', min: 1, max: 366 },
      { k: 'leaveDays', name: 'Paid days not worked', min: 0, max: 365 },
      { k: 'hoursPerDay', name: 'Hours in a working day', min: 0.5, max: 24 },
      { k: 'contractorRate', name: 'Contractor hourly rate to compare', min: 0, max: 1e6 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    if (v.leaveDays >= v.workDays) return err('Paid days not worked must be fewer than the paid working days.');
    var taxes = v.baseSalary * v.payrollTaxPercent / 100;
    var retire = v.baseSalary * v.retirementPercent / 100;
    var total = v.baseSalary + taxes + retire + v.benefitsAnnual + v.overheadAnnual;
    var days = v.workDays - v.leaveDays;
    var hours = days * v.hoursPerDay;
    var contractor = v.contractorRate * hours;
    var parts = [
      ['Base salary', v.baseSalary], ['Employer payroll taxes and insurance', taxes],
      ['Pension or severance accrual', retire], ['Benefits', v.benefitsAnnual],
      ['Equipment, software and space', v.overheadAnnual]
    ];
    return {
      ok: true,
      totalCost: round(total),
      monthlyCost: round(total / 12),
      costMultiplier: round(total / v.baseSalary, 2),
      onCostPercent: round((total - v.baseSalary) / v.baseSalary * 100, 1),
      employerTaxes: round(taxes),
      retirementCost: round(retire),
      productiveDays: round(days, 1),
      productiveHours: round(hours, 1),
      costPerHour: round(total / hours),
      leavePay: round(v.baseSalary / v.workDays * v.leaveDays),
      contractorAnnual: v.contractorRate > 0 ? round(contractor) : null,
      contractorDifference: v.contractorRate > 0 ? round(contractor - total) : null,
      contractorCheaper: v.contractorRate > 0 ? contractor < total : null,
      note: v.contractorRate > 0
        ? (contractor < total
          ? 'At this rate a contractor working the same productive hours costs less than the employee.'
          : 'At this rate a contractor working the same productive hours costs more than the employee.')
        : 'Enter a contractor hourly rate to compare the same hours bought by the hour.',
      breakdown: parts.map(function (p) {
        return { item: p[0], annual: round(p[1]), share: round(p[1] / total * 100, 1) };
      })
    };
  }

  /* ------------------------------------- 27. Import landed cost and margin */
  /* Customs value here is CIF: goods at the origin price plus international
     freight plus insurance, which is the basis most customs authorities use.
     Duty is charged on that value, and import VAT or GST on value plus duty.
     Enter 0 for the import tax when it is reclaimed, because a reclaimed tax
     is a cash-flow timing issue, not a cost. Every shipment-level charge is
     spread evenly over the units in it. */
  function importLandedCost(inp) {
    var f = fields(inp, [
      { k: 'unitPrice', name: 'Price per unit from the supplier', min: 0.0001, max: 1e9 },
      { k: 'quantity', name: 'Units in the shipment', min: 1, max: 1e9 },
      { k: 'freight', name: 'International freight for the shipment', min: 0, max: 1e10 },
      { k: 'insurancePercent', name: 'Cargo insurance', min: 0, max: 100 },
      { k: 'dutyPercent', name: 'Import duty rate', min: 0, max: 1000 },
      { k: 'importTaxPercent', name: 'Import VAT or GST you cannot reclaim', min: 0, max: 100 },
      { k: 'brokerage', name: 'Customs broker and port fees', min: 0, max: 1e10 },
      { k: 'domesticFreight', name: 'Freight from port to your warehouse', min: 0, max: 1e10 },
      { k: 'sellPrice', name: 'Selling price per unit', min: 0.01, max: 1e9 },
      { k: 'sellFeePercent', name: 'Selling fees as a share of the price', min: 0, max: 99 },
      { k: 'targetMarginPercent', name: 'Margin you want to reach', min: 0, max: 95 }
    ]);
    if (!f.ok) return f;
    var v = f.v;
    var goods = v.unitPrice * v.quantity;
    var insurance = goods * v.insurancePercent / 100;
    var customsValue = goods + v.freight + insurance;
    var duty = customsValue * v.dutyPercent / 100;
    var tax = (customsValue + duty) * v.importTaxPercent / 100;
    var landedTotal = customsValue + duty + tax + v.brokerage + v.domesticFreight;
    var unit = landedTotal / v.quantity;
    var fee = v.sellFeePercent / 100;
    var feeUnit = v.sellPrice * fee;
    var profit = v.sellPrice - feeUnit - unit;
    var head = 1 - fee - v.targetMarginPercent / 100;
    var target = head > 0.0001 ? unit / head : null;
    var parts = [
      ['Goods at the supplier price', goods], ['International freight', v.freight], ['Insurance', insurance],
      ['Import duty', duty], ['Import VAT or GST not reclaimed', tax],
      ['Broker and port fees', v.brokerage], ['Port to warehouse freight', v.domesticFreight]
    ];
    return {
      ok: true,
      landedPerUnit: round(unit),
      landedTotal: round(landedTotal),
      customsValue: round(customsValue),
      dutyTotal: round(duty),
      importTaxTotal: round(tax),
      landedMultiplier: round(unit / v.unitPrice, 2),
      sellFeePerUnit: round(feeUnit),
      profitPerUnit: round(profit),
      marginPercent: round(profit / v.sellPrice * 100, 2),
      shipmentProfit: round(profit * v.quantity),
      breakEvenPrice: round(unit / (1 - fee)),
      targetPrice: target === null ? null : round(target),
      profitable: profit > 0,
      note: profit > 0
        ? 'Each unit covers its landed cost and its selling fees at this price.'
        : 'At this price each unit loses money once duty, freight and fees are counted.',
      breakdown: parts.map(function (p) {
        return { item: p[0], total: round(p[1]), perUnit: round(p[1] / v.quantity), share: round(p[1] / landedTotal * 100, 1) };
      })
    };
  }

  return {
    _helpers: { pmt: pmt, months: months, round: round, num: num, day: day },
    _fire: { fireNumber: fireNumber, yearsToFI: yearsToFI, seTax: seTax },
    _rpm: { table: RPM, geo: GEO },
    emi: emi,
    affordability: affordability,
    leaseVsBuy: leaseVsBuy,
    payoff: payoff,
    autoPayoff: payoff,
    studentLoan: payoff,
    lifeInsurance: lifeInsurance,
    compound: compound,
    sip: sip,
    creditCard: creditCard,
    retirement: retirement,
    cagr: cagr,
    freelanceRate: freelanceRate,
    fire: fire,
    aiRoi: aiRoi,
    freelanceTax: freelanceTax,
    etsyFee: etsyFee,
    shopifyProfit: shopifyProfit,
    saasMrr: saasMrr,
    youtubeRpm: youtubeRpm,
    paymentFee: paymentFee,
    hourlyToSalary: hourlyToSalary,
    marginMarkup: marginMarkup,
    employeeTotalCost: employeeTotalCost,
    importLandedCost: importLandedCost,
    roasBreakEven: roasBreakEven,
    latePaymentInterest: latePaymentInterest,
    returnRateImpact: returnRateImpact
  };
});
