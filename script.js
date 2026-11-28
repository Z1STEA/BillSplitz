/*
 * BillSplitz page code: reads the form, shows the results and handles the
 * buttons. All the money maths is in calculator.js (window.BillSplitz).
 */
(function () {
  'use strict';

  const {
    DEFAULT_GST_RATE,
    DEFAULT_SERVICE_RATE,
    MIN_PEOPLE,
    MAX_PEOPLE,
    toNumber,
    formatMoney,
    formatPercent,
    parseRate,
    stepRate,
    chooseTip,
    calculateSplit,
    settleUp,
    buildSummary,
  } = window.BillSplitz;

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => document.querySelectorAll(selector);

  const THEME_STORAGE_KEY = 'billsplitz-theme';

  // ---- State ---------------------------------------------------------------
  // Everything else (bill, toggles, rates, custom tip) is read straight from
  // the form each time.

  const state = {
    mode: 'equal', // 'equal' or 'individual'
    people: 2,
    tipPreset: 0,
    nextPersonId: 3,
    personEntries: startingPeople(),
    // Who paid the whole bill, remembered separately for each mode:
    // equal mode stores a position (0 = Person 1), by-person mode a person's id.
    // null means "Not set".
    paidBy: { equal: null, individual: null },
  };

  function startingPeople() {
    return [
      { id: 1, name: 'You', amount: '' },
      { id: 2, name: 'Friend', amount: '' },
    ];
  }

  // ---- Reading the form ----------------------------------------------------

  function readGstRate() {
    return parseRate($('#gstRate').value, DEFAULT_GST_RATE);
  }

  function readServiceRate() {
    return parseRate($('#serviceRate').value, DEFAULT_SERVICE_RATE);
  }

  function defaultRateFor(rateInputId) {
    return rateInputId === 'gstRate' ? DEFAULT_GST_RATE : DEFAULT_SERVICE_RATE;
  }

  function readInputs() {
    return {
      mode: state.mode,
      bill: Math.max(0, toNumber($('#billAmount').value)),
      nett: $('#nettToggle').checked,
      serviceOn: $('#serviceToggle').checked,
      gstOn: $('#gstToggle').checked,
      serviceRate: readServiceRate(),
      gstRate: readGstRate(),
      tip: chooseTip($('#customTip').value, state.tipPreset),
      people: state.people,
      personEntries: state.personEntries,
    };
  }

  // ---- Showing the results -------------------------------------------------

  /** Escape text before putting it inside HTML, so names like "<b>" show as typed. */
  function escapeText(value) {
    const replacements = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(value).replace(/[&<>"']/g, (char) => replacements[char]);
  }

  /** Recalculate and redraw everything. Called after any change. */
  function update() {
    // Any change makes an old "Copied!" or warning message out of date.
    $('#feedback').textContent = '';

    const input = readInputs();
    const result = calculateSplit(input);

    showExtrasControls(input);
    showBreakdown(input, result);
    showPeopleCounter();

    if (state.mode === 'equal') {
      showEqualResult(result);
    } else {
      showByPersonResult(result);
    }

    showPayerOptions(result);
    result.settlement = settleUp(result, payerIndex());
    showSettlement(result.settlement);

    return result;
  }

  // ---- Who paid ------------------------------------------------------------

  /** Position of the payer in the list of shares, or null if nobody is picked. */
  function payerIndex() {
    if (state.mode === 'equal') {
      const index = state.paidBy.equal;
      return index !== null && index < state.people ? index : null;
    }
    const index = state.personEntries.findIndex((person) => person.id === state.paidBy.individual);
    return index === -1 ? null : index;
  }

  /** Keep the "Who paid" dropdown in step with the people (and their names). */
  function showPayerOptions(result) {
    const select = $('#paidBy');
    const values = state.mode === 'equal'
      ? result.shares.map((_, index) => String(index))
      : state.personEntries.map((person) => String(person.id));
    const options = [{ value: '', label: 'Not set' }]
      .concat(result.shares.map((share, index) => ({ value: values[index], label: share.name })));

    // Only rebuild when the list changed, so an open dropdown isn't disturbed.
    const signature = JSON.stringify(options);
    if (select.dataset.signature !== signature) {
      select.innerHTML = options
        .map((option) => `<option value="${escapeText(option.value)}">${escapeText(option.label)}</option>`)
        .join('');
      select.dataset.signature = signature;
    }

    const index = payerIndex();
    if (index === null) {
      // The payer was removed (or there are fewer people now): back to "Not set".
      state.paidBy[state.mode] = null;
    }
    select.value = index === null ? '' : values[index];
  }

  function onPayerChange() {
    const value = $('#paidBy').value;
    state.paidBy[state.mode] = value === '' ? null : Number(value);
    update();
  }

  /** The "Amy paid … / Ben owes Amy …" box in the results card. */
  function showSettlement(settlement) {
    $('#settleUp').hidden = !settlement;
    if (!settlement) return;

    const { payerName, paid, payerShare, owes, owedToPayer } = settlement;
    $('#settleTitle').textContent = `${payerName} paid ${formatMoney(paid)}`;
    $('#settleRows').innerHTML = owes
      .map((debt) => `<div class="settle-row"><span>${escapeText(debt.name)} owes ${escapeText(payerName)}</span><b>${formatMoney(debt.amount)}</b></div>`)
      .join('');
    $('#settleNote').textContent = owes.length
      ? `${payerName} gets back ${formatMoney(owedToPayer)} in total. Their own share was ${formatMoney(payerShare)}.`
      : `Nobody else owes anything; ${payerName} covered only their own share.`;
  }

  /** Grey out GST/service controls for nett prices and keep the rate labels current. */
  function showExtrasControls({ nett, gstRate, serviceRate }) {
    $('#gstToggle').disabled = nett;
    $('#serviceToggle').disabled = nett;
    $('#gstRate').disabled = nett;
    $('#serviceRate').disabled = nett;

    $$('[data-rate]').forEach((button) => {
      const rate = button.dataset.rate === 'gstRate' ? gstRate : serviceRate;
      const lowering = Number(button.dataset.step) < 0;
      button.disabled = nett || (lowering ? rate <= 0 : rate >= 100);
    });

    $('#gstRateLabel').textContent = formatPercent(gstRate);
    $('#serviceRateLabel').textContent = formatPercent(serviceRate);
    $('#gstLineLabel').textContent = `GST (${formatPercent(gstRate)})`;
    $('#serviceLineLabel').textContent = `Service (${formatPercent(serviceRate)})`;
  }

  /** The subtotal / GST / service / tip / total lines in the results card. */
  function showBreakdown({ nett, gstOn, serviceOn }, result) {
    $('#gstLine').hidden = nett || !gstOn;
    $('#serviceLine').hidden = nett || !serviceOn;
    $('#subtotalLabel').textContent = nett ? 'Nett total' : 'Food subtotal';

    $('#subtotal').textContent = formatMoney(result.bill);
    $('#gstAmount').textContent = formatMoney(result.gst);
    $('#serviceAmount').textContent = formatMoney(result.service);
    $('#tipAmount').textContent = formatMoney(result.tip);
    $('#totalBill').textContent = formatMoney(result.total);
  }

  function showPeopleCounter() {
    $('#peopleNumber').textContent = state.people;
    $('#minusPeople').disabled = state.people <= MIN_PEOPLE;
    $('#plusPeople').disabled = state.people >= MAX_PEOPLE;
  }

  function showEqualResult(result) {
    $('#perPerson').textContent = formatMoney(result.eachPays);
    $('#resultMeta').textContent = result.bill > 0
      ? `Split between ${state.people} people`
      : 'Enter the bill total';
    $('#individualBreakdown').hidden = true;
  }

  function showByPersonResult(result) {
    $('#assignedTotal').textContent = formatMoney(result.foodEntered);
    $('#remainingHint').textContent = describeFoodAmounts(result);
    $('#remainingHint').classList.toggle('warning', !result.amountsMatch);

    $('#perPerson').textContent = `${state.personEntries.length} people`;
    $('#resultMeta').textContent = result.amountsMatch
      ? 'Extras are shared by food cost'
      : 'Make food amounts match the bill';

    $('#individualBreakdown').hidden = false;
    $('#individualBreakdown').innerHTML = result.shares
      .map((share) => `<div class="individual-row"><span>${escapeText(share.name)}</span><b>${formatMoney(share.total)}</b></div>`)
      .join('');
  }

  /** The hint under the by-person rows: do the food amounts add up to the bill? */
  function describeFoodAmounts({ bill, foodEntered, amountsMatch }) {
    if (bill === 0) return 'Enter the bill total first';
    if (amountsMatch) return 'Amounts match the bill';

    const difference = bill - foodEntered;
    return difference > 0
      ? `${formatMoney(difference)} left to assign`
      : `${formatMoney(Math.abs(difference))} over the bill`;
  }

  /** Rebuild the by-person rows (name, food amount, remove button). */
  function renderPeople() {
    $('#personRows').innerHTML = state.personEntries.map((person) => `<div class="person-row">
    <label><span>NAME</span><input type="text" maxlength="22" value="${escapeText(person.name)}" data-name="${person.id}"></label>
    <label><span>FOOD (S$)</span><input type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" value="${person.amount}" data-person-amount="${person.id}"></label>
    <button type="button" class="remove-person" data-remove="${person.id}" aria-label="Remove person">×</button></div>`).join('');
    update();
  }

  // ---- Split mode ----------------------------------------------------------

  function setMode(nextMode) {
    state.mode = nextMode;
    $$('[data-mode]').forEach((button) => {
      const active = button.dataset.mode === nextMode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    $('#equalControls').hidden = nextMode !== 'equal';
    $('#individualControls').hidden = nextMode !== 'individual';
    $('#resultCaption').textContent = nextMode === 'equal' ? 'EACH PERSON PAYS' : 'PERSONAL TOTALS';
    update();
  }

  // ---- Tip -----------------------------------------------------------------

  function chooseTipPreset(button) {
    state.tipPreset = Number(button.dataset.tip);
    $('#customTip').value = '';
    $$('[data-tip]').forEach((option) => option.classList.toggle('selected', option === button));
    update();
  }

  /** While a custom tip is typed, no preset is highlighted; clearing it brings the preset back. */
  function onCustomTipInput() {
    const typing = $('#customTip').value !== '';
    $$('[data-tip]').forEach((option) => {
      option.classList.toggle('selected', !typing && Number(option.dataset.tip) === state.tipPreset);
    });
    update();
  }

  // ---- People (by-person mode) ---------------------------------------------

  function addPerson() {
    state.personEntries.push({
      id: state.nextPersonId++,
      name: `Person ${state.personEntries.length + 1}`,
      amount: '',
    });
    renderPeople();
  }

  function onPersonRowInput(event) {
    const field = event.target;
    const id = Number(field.dataset.name || field.dataset.personAmount);
    const person = state.personEntries.find((entry) => entry.id === id);
    if (!person) return;

    if (field.dataset.name) {
      person.name = field.value;
    } else {
      person.amount = field.value;
    }
    update();
  }

  function onPersonRowClick(event) {
    const removeButton = event.target.closest('[data-remove]');
    if (!removeButton || state.personEntries.length <= 1) return;

    const id = Number(removeButton.dataset.remove);
    state.personEntries = state.personEntries.filter((entry) => entry.id !== id);
    renderPeople();
  }

  // ---- Copy summary --------------------------------------------------------

  async function copySummary() {
    const result = update();
    if (result.bill <= 0) {
      $('#feedback').textContent = 'Enter a bill total first';
      return;
    }
    if (!result.amountsMatch) {
      $('#feedback').textContent = 'Check the food amounts';
      return;
    }

    await copyText(buildSummary(result, result.settlement));
    $('#feedback').textContent = 'Copied!';
  }

  /** Copy to the clipboard, with an older fallback for browsers that block the clipboard API. */
  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      textarea.remove();
    }
  }

  // ---- Reset ---------------------------------------------------------------

  function resetAll() {
    $('#billAmount').value = '';
    $('#gstToggle').checked = false;
    $('#serviceToggle').checked = false;
    $('#nettToggle').checked = false;
    $('#gstRate').value = DEFAULT_GST_RATE;
    $('#serviceRate').value = DEFAULT_SERVICE_RATE;
    $('#customTip').value = '';

    state.people = 2;
    state.tipPreset = 0;
    state.nextPersonId = 3;
    state.personEntries = startingPeople();
    state.paidBy = { equal: null, individual: null };

    $$('[data-tip]').forEach((option) => option.classList.toggle('selected', option.dataset.tip === '0'));
    $('#feedback').textContent = '';
    setMode('equal');
    renderPeople();
  }

  // ---- Light / dark theme --------------------------------------------------

  function setTheme(theme) {
    document.body.classList.toggle('dark-theme', theme === 'dark');
    $$('[data-theme]').forEach((option) => {
      const selected = option.dataset.theme === theme;
      option.classList.toggle('active', selected);
      option.setAttribute('aria-pressed', String(selected));
    });
  }

  /** Remember the theme in this browser. Storage can be blocked (private mode), so failures are ignored. */
  function saveTheme(theme) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {}
  }

  function loadSavedTheme() {
    try {
      if (localStorage.getItem(THEME_STORAGE_KEY) === 'dark') setTheme('dark');
    } catch {}
  }

  // ---- Wire up the buttons and inputs --------------------------------------

  $$('[data-mode]').forEach((button) => {
    button.addEventListener('click', () => setMode(button.dataset.mode));
  });

  ['billAmount', 'gstToggle', 'serviceToggle', 'nettToggle', 'customTip', 'gstRate', 'serviceRate'].forEach((id) => {
    $('#' + id).addEventListener('input', update);
  });

  // − / + beside the GST and service rate boxes move the rate by 1%.
  $$('[data-rate]').forEach((button) => {
    button.addEventListener('click', () => {
      const id = button.dataset.rate;
      const current = parseRate($('#' + id).value, defaultRateFor(id));
      $('#' + id).value = stepRate(current, Number(button.dataset.step));
      update();
    });
  });

  $('#minusPeople').addEventListener('click', () => {
    if (state.people > MIN_PEOPLE) {
      state.people--;
      update();
    }
  });
  $('#plusPeople').addEventListener('click', () => {
    if (state.people < MAX_PEOPLE) {
      state.people++;
      update();
    }
  });

  // +$20 / +$50 / +$100 add to whatever is already in the bill box.
  $$('[data-amount]').forEach((button) => {
    button.addEventListener('click', () => {
      const newBill = toNumber($('#billAmount').value) + Number(button.dataset.amount);
      $('#billAmount').value = newBill.toFixed(2);
      update();
    });
  });
  $('#clearAmount').addEventListener('click', () => {
    $('#billAmount').value = '';
    update();
  });

  $$('[data-tip]').forEach((button) => {
    button.addEventListener('click', () => chooseTipPreset(button));
  });
  $('#customTip').addEventListener('input', onCustomTipInput);

  $('#addPerson').addEventListener('click', addPerson);
  $('#personRows').addEventListener('input', onPersonRowInput);
  $('#personRows').addEventListener('click', onPersonRowClick);

  $('#copyButton').addEventListener('click', copySummary);
  $('#resetButton').addEventListener('click', resetAll);
  $('#paidBy').addEventListener('change', onPayerChange);

  $$('[data-theme]').forEach((button) => {
    button.addEventListener('click', () => {
      setTheme(button.dataset.theme);
      saveTheme(button.dataset.theme);
    });
  });

  // ---- Start-up ------------------------------------------------------------

  loadSavedTheme();
  $('#gstRate').value = DEFAULT_GST_RATE;
  $('#serviceRate').value = DEFAULT_SERVICE_RATE;
  renderPeople();
})();
