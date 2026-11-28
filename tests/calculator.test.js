// Tests for the BillSplitz maths in calculator.js.
// Run them with:  npm test     (or:  node --test)
// Needs Node.js 18 or newer; nothing to install.

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DEFAULT_GST_RATE,
  DEFAULT_SERVICE_RATE,
  parseRate,
  stepRate,
  chooseTip,
  formatPercent,
  formatMoney,
  calculateCharges,
  calculateSplit,
  settleUp,
  buildSummary,
} = require('../calculator.js');

/** Inputs for calculateSplit, with GST and service on at the default rates. */
function splitInput(overrides) {
  return {
    mode: 'equal',
    bill: 0,
    nett: false,
    serviceOn: true,
    gstOn: true,
    serviceRate: DEFAULT_SERVICE_RATE,
    gstRate: DEFAULT_GST_RATE,
    tip: 0,
    people: 2,
    personEntries: [],
    ...overrides,
  };
}

const sum = (numbers) => Math.round(numbers.reduce((a, b) => a + b, 0) * 100) / 100;
const shareTotals = (result) => result.shares.map((share) => share.total);

// ---- Charges ---------------------------------------------------------------

test('default rates are 9% GST and 10% service', () => {
  assert.equal(DEFAULT_GST_RATE, 9);
  assert.equal(DEFAULT_SERVICE_RATE, 10);
});

test('GST is charged on food plus service charge', () => {
  // 100 + 10 service = 110, and 9% of 110 is 9.90
  const charges = calculateCharges(splitInput({ bill: 100 }));
  assert.deepEqual(charges, { service: 10, gst: 9.9 });
});

test('service charge is rounded to the cent before GST is worked out (like a receipt)', () => {
  // Service 9.154 -> 9.15; GST on 91.54 + 9.15 = 100.69 -> 9.0621 -> 9.06
  const result = calculateSplit(splitInput({ bill: 91.54 }));
  assert.equal(result.service, 9.15);
  assert.equal(result.gst, 9.06);
  assert.equal(result.total, 109.75);
});

test('half a cent rounds up', () => {
  // 403.55 x 10% = 40.355 -> 40.36 (plain floating-point maths would give 40.35)
  assert.equal(calculateCharges(splitInput({ bill: 403.55, gstOn: false })).service, 40.36);
  // 60.65 x 10% = 6.065 -> 6.07
  assert.equal(calculateCharges(splitInput({ bill: 60.65, gstOn: false })).service, 6.07);
});

test('custom rates are used', () => {
  // 100 x 12.5% = 12.50; (100 + 12.50) x 8% = 9.00
  const charges = calculateCharges(splitInput({ bill: 100, serviceRate: 12.5, gstRate: 8 }));
  assert.deepEqual(charges, { service: 12.5, gst: 9 });
});

test('GST only, service only, or neither', () => {
  assert.deepEqual(calculateCharges(splitInput({ bill: 100, serviceOn: false })), { service: 0, gst: 9 });
  assert.deepEqual(calculateCharges(splitInput({ bill: 100, gstOn: false })), { service: 10, gst: 0 });
  assert.deepEqual(calculateCharges(splitInput({ bill: 100, gstOn: false, serviceOn: false })), { service: 0, gst: 0 });
});

test('a nett price adds no GST or service', () => {
  const result = calculateSplit(splitInput({ bill: 100, nett: true, tip: 5 }));
  assert.equal(result.service, 0);
  assert.equal(result.gst, 0);
  assert.equal(result.total, 105);
});

// ---- Equal split -----------------------------------------------------------

test('equal split, 4 people, total divides evenly', () => {
  // 91.54 -> total 109.75 -> 27.4375 each -> 27.44 x 3 and 27.43 for the last person
  const result = calculateSplit(splitInput({ bill: 91.54, people: 4 }));
  assert.deepEqual(shareTotals(result), [27.44, 27.44, 27.44, 27.43]);
  assert.equal(sum(shareTotals(result)), result.total);
});

test('equal split, 4 people, leftover cent goes to the last person', () => {
  // 50 + 5.00 + 4.95 = 59.95 -> 14.9875 each
  const result = calculateSplit(splitInput({ bill: 50, people: 4 }));
  assert.equal(result.total, 59.95);
  assert.deepEqual(shareTotals(result), [14.99, 14.99, 14.99, 14.98]);
  assert.equal(result.eachPays, 14.9875);
});

test('equal split names people "Person 1", "Person 2", ...', () => {
  const result = calculateSplit(splitInput({ bill: 30, people: 3 }));
  assert.deepEqual(result.shares.map((share) => share.name), ['Person 1', 'Person 2', 'Person 3']);
});

test('tip is added to the total and split too', () => {
  const result = calculateSplit(splitInput({ bill: 100, people: 2, tip: 5 }));
  assert.equal(result.total, 124.9); // 100 + 10 + 9.90 + 5
  assert.deepEqual(shareTotals(result), [62.45, 62.45]);
});

// ---- By-person split -------------------------------------------------------

test('by person: extras are shared in proportion to food', () => {
  // The worked example: bill 60.65, extras 6.07 + 6.00 = 12.07, total 72.72
  const result = calculateSplit(splitInput({
    mode: 'individual',
    bill: 60.65,
    personEntries: [
      { name: 'Amy', amount: '25.00' },
      { name: 'Ben', amount: '12.90' },
      { name: 'Chloe', amount: '11.42' },
      { name: 'Dev', amount: '11.33' },
    ],
  }));
  assert.equal(result.total, 72.72);
  assert.equal(result.amountsMatch, true);
  assert.deepEqual(result.shares, [
    { name: 'Amy', total: 29.98 },
    { name: 'Ben', total: 15.47 },
    { name: 'Chloe', total: 13.69 },
    { name: 'Dev', total: 13.58 },
  ]);
});

test('by person: amounts that do not add up to the bill are flagged', () => {
  const result = calculateSplit(splitInput({
    mode: 'individual',
    bill: 50,
    personEntries: [{ name: 'Amy', amount: '20' }, { name: 'Ben', amount: '20' }],
  }));
  assert.equal(result.amountsMatch, false);
  assert.equal(result.foodEntered, 40);
});

test('by person: blank names become "Unnamed" and blank amounts count as 0', () => {
  const result = calculateSplit(splitInput({
    mode: 'individual',
    bill: 10,
    gstOn: false,
    serviceOn: false,
    personEntries: [{ name: '  ', amount: '10' }, { name: 'Ben', amount: '' }],
  }));
  assert.deepEqual(result.shares, [{ name: 'Unnamed', total: 10 }, { name: 'Ben', total: 0 }]);
});

// ---- Inputs ----------------------------------------------------------------

test('rate boxes: empty falls back to the default, values stay between 0 and 100', () => {
  assert.equal(parseRate('', 9), 9);
  assert.equal(parseRate('8', 9), 8);
  assert.equal(parseRate('12.5', 10), 12.5);
  assert.equal(parseRate('150', 9), 100);
  assert.equal(parseRate('-3', 9), 0);
});

test('rate − / + buttons move by 1% and stop at 0 and 100', () => {
  assert.equal(stepRate(9, 1), 10);
  assert.equal(stepRate(12.5, 1), 13.5);
  assert.equal(stepRate(0.5, -1), 0);
  assert.equal(stepRate(100, 1), 100);
});

test('custom tip: a typed value (even 0) wins, an empty box uses the preset', () => {
  assert.equal(chooseTip('3', 5), 3);
  assert.equal(chooseTip('0', 5), 0);
  assert.equal(chooseTip('', 5), 5);
  assert.equal(chooseTip('-2', 5), 0);
});

test('money and percent formatting', () => {
  assert.equal(formatMoney(12.5), 'S$12.50');
  assert.equal(formatPercent(9), '9%');
  assert.equal(formatPercent(12.5), '12.5%');
});

// ---- Copied summary --------------------------------------------------------

test('copied summary text', () => {
  const result = calculateSplit(splitInput({ bill: 50, people: 4 }));
  assert.equal(buildSummary(result), [
    'BillSplitz',
    'Total: S$59.95',
    '',
    'Person 1: S$14.99',
    'Person 2: S$14.99',
    'Person 3: S$14.99',
    'Person 4: S$14.98',
    '',
    'Food: S$50.00 | GST (9%): S$4.95 | Service (10%): S$5.00 | Tip: S$0.00',
  ].join('\n'));
});

// ---- Who paid --------------------------------------------------------------

const amyBenChloeDev = () => calculateSplit(splitInput({
  mode: 'individual',
  bill: 60.65,
  personEntries: [
    { name: 'Amy', amount: '25.00' },
    { name: 'Ben', amount: '12.90' },
    { name: 'Chloe', amount: '11.42' },
    { name: 'Dev', amount: '11.33' },
  ],
}));

test('who paid: everyone else owes the payer their share', () => {
  const settlement = settleUp(amyBenChloeDev(), 0); // Amy paid
  assert.equal(settlement.payerName, 'Amy');
  assert.equal(settlement.paid, 72.72);
  assert.equal(settlement.payerShare, 29.98);
  assert.deepEqual(settlement.owes, [
    { name: 'Ben', amount: 15.47 },
    { name: 'Chloe', amount: 13.69 },
    { name: 'Dev', amount: 13.58 },
  ]);
  // What Amy gets back plus her own share is exactly what she paid.
  assert.equal(settlement.owedToPayer, 42.74);
  assert.equal(sum([settlement.owedToPayer, settlement.payerShare]), settlement.paid);
});

test('who paid: works when the payer is not first, and in equal mode', () => {
  const byPerson = settleUp(amyBenChloeDev(), 2); // Chloe paid
  assert.deepEqual(byPerson.owes.map((debt) => debt.name), ['Amy', 'Ben', 'Dev']);

  const equal = settleUp(calculateSplit(splitInput({ bill: 50, people: 4 })), 3); // Person 4 paid
  assert.equal(equal.payerShare, 14.98);
  assert.deepEqual(equal.owes.map((debt) => debt.amount), [14.99, 14.99, 14.99]);
});

test('who paid: nothing to settle when no payer, no bill, or the food amounts do not match', () => {
  assert.equal(settleUp(amyBenChloeDev(), null), null);
  assert.equal(settleUp(calculateSplit(splitInput({ bill: 0, people: 3 })), 0), null);
  const mismatch = calculateSplit(splitInput({
    mode: 'individual',
    bill: 50,
    personEntries: [{ name: 'Amy', amount: '20' }, { name: 'Ben', amount: '20' }],
  }));
  assert.equal(settleUp(mismatch, 0), null);
});

test('who paid: people whose share is S$0.00 are left off the list', () => {
  const result = calculateSplit(splitInput({
    mode: 'individual',
    bill: 20,
    personEntries: [{ name: 'Amy', amount: '20' }, { name: 'Ben', amount: '' }],
  }));
  assert.deepEqual(settleUp(result, 0).owes, []);
});

test('copied summary with who paid', () => {
  const result = amyBenChloeDev();
  assert.equal(buildSummary(result, settleUp(result, 0)), [
    'BillSplitz',
    'Total: S$72.72 (paid by Amy)',
    '',
    'Ben owes Amy: S$15.47',
    'Chloe owes Amy: S$13.69',
    'Dev owes Amy: S$13.58',
    "Amy's own share: S$29.98",
    '',
    'Food: S$60.65 | GST (9%): S$6.00 | Service (10%): S$6.07 | Tip: S$0.00',
  ].join('\n'));
});

// ---- Random sweep ----------------------------------------------------------
// Thousands of random bills, each checked against a receipt-style calculation
// done in whole cents. Uses a fixed seed so every run checks the same bills.

function seededRandom(seed) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

test('20,000 random bills: lines add up, totals match a receipt, shares and who-paid add up to the total', () => {
  const random = seededRandom(2026);
  const tips = [0, 2, 5, 10];

  for (let i = 0; i < 20000; i++) {
    const billCents = 1 + Math.floor(random() * 100000); // S$0.01 to S$1000
    const bill = billCents / 100;
    const tip = tips[i % tips.length];
    const people = 1 + Math.floor(random() * 10);
    const result = calculateSplit(splitInput({ bill, tip, people }));

    // Receipt-style reference, in whole cents.
    const serviceCents = Math.round(billCents * 0.10 + 1e-9);
    const gstCents = Math.round((billCents + serviceCents) * 0.09 + 1e-9);
    const expectedTotalCents = billCents + serviceCents + gstCents + tip * 100;
    const label = `bill S$${bill.toFixed(2)}, tip ${tip}, ${people} people`;

    assert.equal(Math.round(result.total * 100), expectedTotalCents, `total wrong for ${label}`);
    assert.equal(sum([result.bill, result.service, result.gst, result.tip]), result.total, `lines do not add up for ${label}`);
    assert.equal(sum(shareTotals(result)), result.total, `shares do not add up for ${label}`);

    // Same bill, split by person into random food amounts that add up to it.
    const cuts = Array.from({ length: Math.min(people, billCents) - 1 }, () => 1 + Math.floor(random() * (billCents - 1)))
      .sort((a, b) => a - b);
    const edges = [0, ...cuts, billCents];
    const personEntries = edges.slice(1).map((edge, k) => ({ name: `P${k + 1}`, amount: ((edge - edges[k]) / 100).toFixed(2) }));
    const byPerson = calculateSplit(splitInput({ mode: 'individual', bill, tip, personEntries }));

    assert.equal(byPerson.amountsMatch, true, `food amounts should match for ${label}`);
    assert.equal(sum(shareTotals(byPerson)), byPerson.total, `by-person shares do not add up for ${label}`);

    // Whoever paid gets back exactly the bill minus their own share.
    for (const split of [result, byPerson]) {
      const payer = Math.floor(random() * split.shares.length);
      const settlement = settleUp(split, payer);
      assert.equal(sum([settlement.owedToPayer, settlement.payerShare]), split.total, `who-paid does not add up for ${label}`);
    }
  }
});
