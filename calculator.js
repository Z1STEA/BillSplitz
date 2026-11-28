/*
 * BillSplitz maths.
 *
 * Everything in this file is plain calculation: it never touches the page.
 * That keeps the money logic in one place and lets the tests in tests/ run it
 * directly with Node. The page code lives in script.js.
 */
(function (root) {
  'use strict';

  // Default rates in percent. Change these if Singapore's GST or the usual
  // service charge changes; the page and the tests both read them from here.
  const DEFAULT_GST_RATE = 9;
  const DEFAULT_SERVICE_RATE = 10;

  const MIN_PEOPLE = 1;
  const MAX_PEOPLE = 30;

  // ---- Small helpers -------------------------------------------------------

  /** Round an amount in dollars to the nearest cent. */
  function roundToCents(amount) {
    return Math.round(amount * 100) / 100;
  }

  /** Turn whatever was typed into a number, treating blanks and junk as 0. */
  function toNumber(value) {
    return Number(value) || 0;
  }

  /** "S$12.50" */
  function formatMoney(amount) {
    return 'S$' + amount.toFixed(2);
  }

  /** "9%", "12.5%" (no trailing zeros). */
  function formatPercent(rate) {
    return `${Number(rate.toFixed(2))}%`;
  }

  /**
   * Read a rate typed into a box. An empty or invalid box falls back to the
   * default, and the result is kept between 0 and 100.
   */
  function parseRate(text, fallback) {
    if (text === '') return fallback;
    const rate = Number(text);
    if (!Number.isFinite(rate)) return fallback;
    return Math.min(100, Math.max(0, rate));
  }

  /** Move a rate up or down by `step` percent, staying between 0 and 100. */
  function stepRate(rate, step) {
    return Math.min(100, Math.max(0, roundToCents(rate + step)));
  }

  /**
   * Work out the tip. A typed custom tip (even 0) wins; an empty box falls
   * back to the preset button that was chosen.
   */
  function chooseTip(customTipText, presetTip) {
    if (customTipText !== '') return Math.max(0, toNumber(customTipText));
    return presetTip;
  }

  // ---- Charges -------------------------------------------------------------

  /**
   * Service charge and GST, rounded the way a receipt does it.
   *
   * We work in whole cents so that half a cent always rounds up, and round
   * each charge before adding it, so the lines on screen always add up to the
   * total. In Singapore, GST is charged on the food plus the (rounded) service
   * charge. A nett price already includes both, so nothing is added.
   */
  function calculateCharges({ bill, nett, serviceOn, gstOn, serviceRate, gstRate }) {
    if (nett) return { service: 0, gst: 0 };

    const billCents = Math.round(bill * 100);
    const serviceCents = serviceOn ? Math.round(billCents * serviceRate / 100) : 0;
    const gstCents = gstOn ? Math.round((billCents + serviceCents) * gstRate / 100) : 0;

    return { service: serviceCents / 100, gst: gstCents / 100 };
  }

  // ---- Shares --------------------------------------------------------------

  /** Equal mode: everyone pays the same, named "Person 1", "Person 2", ... */
  function equalShares(total, people) {
    return Array.from({ length: people }, (_, index) => ({
      name: `Person ${index + 1}`,
      total: total / people,
    }));
  }

  /**
   * By-person mode: each person pays for their own food plus a share of the
   * extras (GST, service, tip) in proportion to how much food they had.
   */
  function sharesByFood(personEntries, bill, extras) {
    return personEntries.map((person) => {
      const food = toNumber(person.amount);
      const shareOfExtras = bill > 0 ? extras * food / bill : 0;
      return {
        name: person.name.trim() || 'Unnamed',
        total: food + shareOfExtras,
      };
    });
  }

  /**
   * Round every share to the cent, then give any leftover cent (up or down) to
   * the last person so the shares add up to exactly the total.
   */
  function roundShares(shares, roundedTotal, fixLeftoverCents) {
    const rounded = shares.map((share) => ({ ...share, total: roundToCents(share.total) }));
    if (rounded.length === 0 || !fixLeftoverCents) return rounded;

    const sumOfShares = rounded.reduce((sum, share) => sum + share.total, 0);
    const leftover = roundToCents(roundedTotal - sumOfShares);
    const last = rounded[rounded.length - 1];
    last.total = roundToCents(last.total + leftover);
    return rounded;
  }

  // ---- The whole calculation -----------------------------------------------

  /**
   * Work out the full split.
   *
   * input:
   *   mode           'equal' or 'individual' (by person)
   *   bill           food total, in dollars
   *   nett           true if GST and service are already included
   *   serviceOn      service charge switched on
   *   gstOn          GST switched on
   *   serviceRate    percent, e.g. 10
   *   gstRate        percent, e.g. 9
   *   tip            tip in dollars
   *   people         number of people (equal mode)
   *   personEntries  [{ name, amount }] (by-person mode)
   */
  function calculateSplit(input) {
    const { mode, bill, tip, people, personEntries } = input;
    const { service, gst } = calculateCharges(input);

    const extras = gst + service + tip;
    const total = bill + extras;
    const roundedTotal = roundToCents(total);

    const isByPerson = mode === 'individual';
    const foodEntered = isByPerson
      ? personEntries.reduce((sum, person) => sum + toNumber(person.amount), 0)
      : bill;
    // In by-person mode the food amounts must add up to the bill (to the cent).
    const amountsMatch = !isByPerson || Math.abs(foodEntered - bill) < 0.005;

    const rawShares = isByPerson
      ? sharesByFood(personEntries, bill, extras)
      : equalShares(total, people);
    const shares = roundShares(rawShares, roundedTotal, amountsMatch);

    return {
      bill,
      service,
      gst,
      tip,
      serviceRate: input.serviceRate,
      gstRate: input.gstRate,
      total: roundedTotal,
      eachPays: total / people, // equal mode headline figure
      foodEntered,
      amountsMatch,
      shares,
    };
  }

  // ---- Who paid ------------------------------------------------------------

  /**
   * When one person paid the whole bill, work out who owes them what.
   *
   * The payer is not left out of the split: they still pay their own share,
   * they have just paid it already. Everyone else owes the payer their share.
   * People whose share is S$0.00 owe nothing and are left off the list.
   *
   * payerIndex is the payer's position in result.shares, or null for "not set".
   * Returns null when there is nothing to settle.
   */
  function settleUp(result, payerIndex) {
    const payer = payerIndex === null || payerIndex === undefined ? null : result.shares[payerIndex];
    if (!payer || result.total <= 0 || !result.amountsMatch) return null;

    const owes = result.shares
      .filter((share, index) => index !== payerIndex && share.total > 0)
      .map((share) => ({ name: share.name, amount: share.total }));

    return {
      payerName: payer.name,
      paid: result.total,
      payerShare: payer.total,
      owes,
      // What the payer gets back in total (everyone else's shares).
      owedToPayer: roundToCents(owes.reduce((sum, debt) => sum + debt.amount, 0)),
    };
  }

  /**
   * The text the "Copy split summary" button puts on the clipboard.
   * With a settlement (from settleUp), it lists who owes the payer instead of
   * plain shares.
   */
  function buildSummary(result, settlement) {
    const shareLines = settlement
      ? [
        ...settlement.owes.map((debt) => `${debt.name} owes ${settlement.payerName}: ${formatMoney(debt.amount)}`),
        `${settlement.payerName}'s own share: ${formatMoney(settlement.payerShare)}`,
      ]
      : result.shares.map((share) => `${share.name}: ${formatMoney(share.total)}`);
    const totalLine = settlement
      ? `Total: ${formatMoney(result.total)} (paid by ${settlement.payerName})`
      : `Total: ${formatMoney(result.total)}`;
    const breakdown = [
      `Food: ${formatMoney(result.bill)}`,
      `GST (${formatPercent(result.gstRate)}): ${formatMoney(result.gst)}`,
      `Service (${formatPercent(result.serviceRate)}): ${formatMoney(result.service)}`,
      `Tip: ${formatMoney(result.tip)}`,
    ].join(' | ');

    return ['BillSplitz', totalLine, '', ...shareLines, '', breakdown].join('\n');
  }

  const BillSplitz = {
    DEFAULT_GST_RATE,
    DEFAULT_SERVICE_RATE,
    MIN_PEOPLE,
    MAX_PEOPLE,
    roundToCents,
    toNumber,
    formatMoney,
    formatPercent,
    parseRate,
    stepRate,
    chooseTip,
    calculateCharges,
    equalShares,
    sharesByFood,
    roundShares,
    calculateSplit,
    settleUp,
    buildSummary,
  };

  // In the browser this becomes window.BillSplitz; in Node (the tests) it is
  // what require('../calculator.js') returns.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = BillSplitz;
  } else {
    root.BillSplitz = BillSplitz;
  }
})(this);
