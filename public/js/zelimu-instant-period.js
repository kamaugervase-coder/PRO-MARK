/* ZELIMU CBC — instant academic period.
   Shows the school's current academic year and term in the top bar as soon as
   a person signs in, instead of waiting for the whole portal to finish loading.
   The last known period is remembered on the device so it appears at once. */
(function (root) {
  'use strict';
  var day = function (v) { return v ? String(v).slice(0, 10) : ''; };
  var isOn = function (row) {
    var s = String((row && (row.status || row.state)) || '').toUpperCase();
    return s === 'ACTIVE' || s === 'CURRENT';
  };
  var inside = function (row, today) {
    var a = day(row.start_date || row.opening_date), b = day(row.end_date || row.closing_date);
    return Boolean(a && b && a <= today && today <= b);
  };
  function pickYear(years, today) {
    years = years || [];
    var y = today.slice(0, 4);
    return years.find(isOn) || years.find(function (r) { return inside(r, today); }) ||
      years.find(function (r) { return String(r.year_label || '').indexOf(y) !== -1; }) || years[0] || null;
  }
  function pickTerm(terms, today) {
    terms = terms || [];
    var started = terms.filter(function (r) { var a = day(r.start_date || r.opening_date); return a && a <= today; });
    return terms.find(isOn) || terms.find(function (r) { return inside(r, today); }) ||
      started[started.length - 1] || terms[0] || null;
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { pickYear: pickYear, pickTerm: pickTerm }; return; }

  var doc = root.document, $ = function (id) { return doc.getElementById(id); };
  var user = {}; try { user = JSON.parse(localStorage.getItem('user') || '{}'); } catch (e) {}
  var sid = new URLSearchParams(location.search).get('school_id') || user.school_id;
  var token = localStorage.getItem('token') || '';
  if (!sid || !token) return;
  var key = 'z_period_' + sid, want = null, userChose = false, applied = false, ticks = 0;

  function fill(select, rows, label, value, first) {
    if (!select || !rows.length) return;
    var fingerprint = rows.map(function (row) { return String(row.id) + ':' + label(row); }).join('|');
    if (select.dataset.periodFingerprint !== fingerprint) {
      select.replaceChildren.apply(select, [new Option(first, '')].concat(rows.map(function (r) { return new Option(label(r), r.id); })));
      select.dataset.periodFingerprint = fingerprint;
    }
    var has = [].some.call(select.options, function (o) { return o.value === String(value); });
    if (has) select.value = String(value);
    else if (select.options.length > 1) select.selectedIndex = 1;
    select.disabled = false;
  }
  function show() {
    if (!want || userChose) return;
    fill($('z7YearSelect'), want.years, function (r) { return r.year_label; }, want.yearId, 'Academic year');
    fill($('z7TermSelect'), want.terms, function (r) { return r.name || 'Term ' + (r.term_no || ''); }, want.termId, 'Current term');
  }
  /* Once the rest of the portal has its year list, point every page at the same period. */
  function applyEverywhere() {
    if (applied || userChose || !want) return;
    var src = $('reportYear') || $('mYear') || $('resYear');
    if (!src || ![].some.call(src.options, function (o) { return o.value === String(want.yearId); })) return;
    applied = true;
    root.dispatchEvent(new CustomEvent('zelimu:academic-period-change', { detail: { yearId: String(want.yearId), termId: String(want.termId || '') } }));
    var again = $('z7Refresh'); if (again) setTimeout(function () { again.click(); }, 150);
  }
  function get(path) {
    return fetch(path, { cache: 'no-store', headers: { Authorization: 'Bearer ' + token } })
      .then(function (r) { if (!r.ok) throw new Error('period ' + r.status); return r.json(); });
  }

  try { want = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { want = null; }
  show();
  ['z7YearSelect', 'z7TermSelect'].forEach(function (id) {
    var el = $(id); if (el) el.addEventListener('change', function (ev) { if (ev.isTrusted) userChose = true; });
  });
  var timer = setInterval(function () {
    ticks++; show(); applyEverywhere();
    if (userChose || applied && ticks > 20 || ticks > 240) clearInterval(timer);
  }, 250);

  var now = new Date(), today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  var base = '/api/school/' + encodeURIComponent(sid);
  get(base + '/academic-years').then(function (years) {
    var year = pickYear(years, today); if (!year) return;
    return get(base + '/terms/' + encodeURIComponent(year.id)).then(function (terms) {
      var term = pickTerm(terms, today);
      var fresh = {
        years: years.map(function (r) { return { id: r.id, year_label: r.year_label, status: r.status }; }),
        terms: terms.map(function (r) { return { id: r.id, name: r.name, term_no: r.term_no, status: r.status }; }),
        yearId: year.id, termId: term ? term.id : ''
      };
      var changed = !want || String(want.yearId) !== String(fresh.yearId) || String(want.termId) !== String(fresh.termId);
      want = fresh;
      try { localStorage.setItem(key, JSON.stringify(fresh)); } catch (e) {}
      if (changed) applied = false;
      show(); applyEverywhere();
    });
  }).catch(function (e) { console.warn('Instant academic period unavailable:', e.message); });
})(typeof window !== 'undefined' ? window : this);
