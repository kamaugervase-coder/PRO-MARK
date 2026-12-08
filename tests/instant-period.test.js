const test = require('node:test');
const assert = require('node:assert');
const { pickYear, pickTerm } = require('../public/js/zelimu-instant-period.js');

test('the year marked active is chosen over the newest year', () => {
  const years = [{ id: 'b', year_label: '2027', status: 'PLANNED' }, { id: 'a', year_label: '2026', status: 'ACTIVE' }];
  assert.strictEqual(pickYear(years, '2026-12-08').id, 'a');
});
test('without an active year, the year matching today is chosen', () => {
  const years = [{ id: 'b', year_label: '2027' }, { id: 'a', year_label: '2026' }];
  assert.strictEqual(pickYear(years, '2026-12-08').id, 'a');
});
test('the term whose dates contain today is chosen', () => {
  const terms = [
    { id: 1, term_no: 1, opening_date: '2026-01-05', closing_date: '2026-04-03' },
    { id: 2, term_no: 2, opening_date: '2026-05-04', closing_date: '2026-08-07' },
    { id: 3, term_no: 3, opening_date: '2026-08-31', closing_date: '2026-10-30' }];
  assert.strictEqual(pickTerm(terms, '2026-06-01').id, 2);
});
test('the term marked current in academic setup takes precedence over date inference', () => {
  const terms = [
    { id: 1, term_no: 1, status: 'ACTIVE', opening_date: '2026-01-05', closing_date: '2026-04-03' },
    { id: 2, term_no: 2, status: 'PLANNED', opening_date: '2026-05-04', closing_date: '2026-08-07' }];
  assert.strictEqual(pickTerm(terms, '2026-06-01').id, 1);
});
test('during a holiday the most recently opened term is chosen', () => {
  const terms = [
    { id: 1, term_no: 1, opening_date: '2026-01-05', closing_date: '2026-04-03' },
    { id: 2, term_no: 2, opening_date: '2026-05-04', closing_date: '2026-08-07' },
    { id: 3, term_no: 3, opening_date: '2026-08-31', closing_date: '2026-10-30' }];
  assert.strictEqual(pickTerm(terms, '2026-08-15').id, 2);
});
test('terms without dates fall back to the first term', () => {
  assert.strictEqual(pickTerm([{ id: 1 }, { id: 2 }], '2026-06-01').id, 1);
});
