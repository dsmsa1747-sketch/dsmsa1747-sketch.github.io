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
    return {
      ok: true,
      balance: round(balance), fromPrincipal: round(lump),
      fromContributions: round(contrib), deposited: round(deposits),
      interest: round(balance - deposits),
      effectiveAnnualRate: round((Math.pow(1 + r / k, k) - 1) * 100, 3)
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

  return {
    _helpers: { pmt: pmt, months: months, round: round, num: num },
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
    freelanceRate: freelanceRate
  };
});
