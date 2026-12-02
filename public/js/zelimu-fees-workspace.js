/* ZELIMU CBC - School Fees & Receipts workspace organiser.
   Splits the long fees screen into clear tabs, links the tabs to each other,
   and makes the "owed" and "paid in advance" totals agree with the learner
   balances list. It only rearranges what the fees screen already draws. */
(function (root) {
  'use strict';

  // Totals taken from the learner balances list, so the summary tiles and the
  // list always agree. One learner's advance payment never hides another's debt.
  function feeTotals(balances) {
    var owed = 0, credit = 0, owing = 0, inCredit = 0, cleared = 0;
    (balances || []).forEach(function (row) {
      var cents = Math.round((Number(row && row.balance) || 0) * 100);
      if (cents > 0) { owed += cents; owing += 1; }
      else if (cents < 0) { credit -= cents; inCredit += 1; }
      else cleared += 1;
    });
    return { owed: owed / 100, credit: credit / 100, owing: owing, inCredit: inCredit, cleared: cleared };
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { feeTotals: feeTotals }; return; }
  if (!root.document) return;

  var doc = root.document;
  var TABS = [
    ['overview', 'Overview'],
    ['setup', 'Fee setup'],
    ['pay', 'Receive payment'],
    ['balances', 'Balances & statements'],
    ['receipts', 'Receipts'],
    ['expenses', 'Expenses'],
    ['reports', 'Reports']
  ];
  var ACTIONS = [
    ['pay', 'Receive a payment', 'Record money paid for a learner and issue the receipt.'],
    ['balances', 'See who owes', 'Balances for every learner, with printable statements.'],
    ['setup', 'Set up fees', 'Create a fee, then charge it to a whole class.'],
    ['receipts', 'Find a receipt', 'Reprint a receipt or cancel one entered by mistake.'],
    ['expenses', 'Record an expense', 'Money the school has spent, with approval status.'],
    ['reports', 'Money in and out', 'Receipts less paid expenses for any period.']
  ];
  var MARKERS = [
    ['#sfStructureForm,#sfAssignStructure,#sfStructures', 'setup'],
    ['#sfPaymentForm', 'pay'],
    ['#sfCharges,#sfLearnerBalances', 'balances'],
    ['#sfPayments', 'receipts'],
    ['#sfExpenseForm,#sfExpenseList', 'expenses'],
    ['#sfCashFlowRun', 'reports']
  ];
  var active = 'overview', overview = null, queued = false;

  var money = function (v) {
    return 'KES ' + Number(v || 0).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  var el = function (tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  };
  var box = function () { return doc.getElementById('pm24Data'); };

  function show(tab) {
    var b = box();
    if (!b) return;
    active = tab;
    b.querySelectorAll('[data-sfw-panel]').forEach(function (p) {
      p.classList.toggle('sfw-off', p.getAttribute('data-sfw-panel') !== tab);
    });
    b.querySelectorAll('.sfw-tab').forEach(function (t) {
      var on = t.getAttribute('data-sfw-go') === tab;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  function build(b) {
    var panel = b.querySelector('.analytics-panel');
    var summary = doc.getElementById('sfSummary');
    if (!panel || !summary) return;
    b.classList.add('sfw');

    var tabs = el('div', 'sfw-tabs');
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Fees sections');
    TABS.forEach(function (t) {
      var btn = el('button', 'sfw-tab', t[1]);
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('data-sfw-go', t[0]);
      tabs.appendChild(btn);
    });
    panel.insertBefore(tabs, summary);

    summary.setAttribute('data-sfw-panel', 'overview');
    var note = el('p', 'sfw-note');
    note.id = 'sfwNote';
    note.setAttribute('data-sfw-panel', 'overview');
    summary.after(note);

    var home = el('div', 'sfw-home');
    home.setAttribute('data-sfw-panel', 'overview');
    home.appendChild(el('h4', '', 'What would you like to do?'));
    var grid = el('div', 'sfw-actions');
    ACTIONS.forEach(function (a) {
      var card = el('button', 'sfw-action');
      card.type = 'button';
      card.setAttribute('data-sfw-go', a[0]);
      card.appendChild(el('strong', '', a[1]));
      card.appendChild(el('span', '', a[2]));
      grid.appendChild(card);
    });
    home.appendChild(grid);
    home.appendChild(el('p', 'sfw-flow', 'How fees flow: 1. Set up a fee  →  2. Charge it to a class  →  3. Receive payments  →  4. Balances, statements and receipts update by themselves.'));
    note.after(home);

    b.querySelectorAll('.card-subsection').forEach(function (section) {
      for (var i = 0; i < MARKERS.length; i += 1) {
        if (section.querySelector(MARKERS[i][0])) { section.setAttribute('data-sfw-panel', MARKERS[i][1]); break; }
      }
    });
    show(active);
  }

  function fixTotals() {
    var summary = doc.getElementById('sfSummary');
    var note = doc.getElementById('sfwNote');
    if (!summary || !overview || !Array.isArray(overview.balances)) return;
    var t = feeTotals(overview.balances);
    summary.querySelectorAll('.analytics-kpi').forEach(function (tile) {
      var label = tile.querySelector('span'), value = tile.querySelector('strong');
      if (!label || !value) return;
      var wanted = null, name = label.textContent.trim();
      if (name === 'Outstanding balance' || name === 'Owed by learners') { wanted = money(t.owed); name = 'Owed by learners'; }
      if (name === 'Prepaid credit' || name === 'Paid in advance') { wanted = money(t.credit); name = 'Paid in advance'; }
      if (wanted === null) return;
      if (label.textContent !== name) label.textContent = name;
      if (value.textContent !== wanted) value.textContent = wanted;
    });
    if (note) {
      var text = t.owing + ' learner(s) owe fees · ' + t.cleared + ' fully paid · ' + t.inCredit + ' paid in advance. These totals match the Balances & statements list.';
      if (note.textContent !== text) note.textContent = text;
    }
  }

  function learnerClass(id) {
    var row = overview && (overview.balances || []).find(function (r) { return String(r.learner_id) === String(id); });
    if (row) return row.class_id || '__unassigned__';
    try {
      var found = (state.learners || []).find(function (l) { return String(l.id) === String(id); });
      return found ? (found.class_id || '__unassigned__') : '';
    } catch (e) { return ''; }
  }

  function addPayButtons() {
    doc.querySelectorAll('#sfLearnerBalances .sfPrintStatement').forEach(function (print) {
      if (print.parentElement.querySelector('.sfwPay')) return;
      var pay = el('button', 'btn primary sfwPay', 'RECEIVE PAYMENT');
      pay.type = 'button';
      pay.setAttribute('data-learner-id', print.getAttribute('data-learner-id'));
      print.parentElement.classList.add('sfw-row-actions');
      print.before(pay);
    });
  }

  function addAfterPaymentLinks() {
    var msg = doc.getElementById('sfPaymentMsg');
    if (!msg || msg.querySelector('.sfw-links') || msg.textContent.indexOf('Receipt ') !== 0) return;
    var links = el('span', 'sfw-links');
    [['receipts', 'PRINT THE RECEIPT'], ['balances', 'SEE UPDATED BALANCES']].forEach(function (l) {
      var btn = el('button', 'btn secondary', l[1]);
      btn.type = 'button';
      btn.setAttribute('data-sfw-go', l[0]);
      links.appendChild(btn);
    });
    msg.appendChild(links);
  }

  function startPayment(learnerId) {
    var cls = doc.getElementById('sfPaymentClass'), learner = doc.getElementById('sfPaymentLearner');
    var form = doc.getElementById('sfPaymentForm'), msg = doc.getElementById('sfPaymentMsg');
    show('pay');
    if (!cls || !learner || !form) return;
    var classId = learnerClass(learnerId);
    if (classId) {
      cls.value = classId;
      cls.dispatchEvent(new Event('change', { bubbles: true }));
      learner.value = learnerId;
    }
    var row = overview && (overview.balances || []).find(function (b) { return String(b.learner_id) === String(learnerId); });
    if (msg && row) {
      var bal = Number(row.balance) || 0;
      msg.textContent = bal > 0 ? 'This learner owes ' + money(bal) + '.' : bal < 0 ? 'This learner has paid ' + money(-bal) + ' in advance.' : 'This learner has no balance owing.';
    }
    form.scrollIntoView({ block: 'start' });
    if (form.elements.amount) form.elements.amount.focus();
  }

  function refresh() {
    queued = false;
    var b = box();
    if (!b) return;
    if (!doc.getElementById('sfSummary')) { b.classList.remove('sfw'); return; }
    if (!b.querySelector('.sfw-tabs')) build(b);
    fixTotals();
    addPayButtons();
    addAfterPaymentLinks();
  }
  function schedule() {
    if (queued) return;
    queued = true;
    root.requestAnimationFrame(refresh);
  }

  doc.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    var pay = e.target.closest('.sfwPay');
    if (pay) { startPayment(pay.getAttribute('data-learner-id')); return; }
    var go = e.target.closest('#pm24Data [data-sfw-go]');
    if (go) {
      show(go.getAttribute('data-sfw-go'));
      var tabs = doc.querySelector('#pm24Data .sfw-tabs');
      if (tabs && !go.classList.contains('sfw-tab')) tabs.scrollIntoView({ block: 'start' });
    }
  });

  // Watch (without changing) the fees figures the screen already downloads.
  var realFetch = root.fetch;
  if (typeof realFetch === 'function') {
    root.fetch = function (input) {
      var pending = realFetch.apply(this, arguments);
      try {
        var url = typeof input === 'string' ? input : (input && input.url) || '';
        if (/\/api\/finance\/[^/]+\/overview(\?|$)/.test(url)) {
          pending.then(function (res) { return res.ok ? res.clone().json() : null; })
            .then(function (data) { if (data) { overview = data; schedule(); } })
            .catch(function () {});
        }
      } catch (e) { /* never block the real request */ }
      return pending;
    };
  }

  function watch() {
    new MutationObserver(schedule).observe(doc.getElementById('pm24_workspace') || doc.body, { childList: true, subtree: true, characterData: true });
    schedule();
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', watch); else watch();
})(typeof window !== 'undefined' ? window : globalThis);
