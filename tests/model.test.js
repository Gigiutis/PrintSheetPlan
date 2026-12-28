'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Plan = require('../src/model.js');
const sample = {
  pages: '5', range: '', copies: '2', nup: '2', mode: 'duplex',
  aCurrency: 'RD$', aBasis: 'occupied', aRate: '3', aBind: '10', aFee: '0',
  bCurrency: 'RD$', bBasis: 'sheets', bRate: '4', bBind: '10', bFee: '0'
};
const run = patch => Plan.evaluate({ ...sample, ...patch });
const one = pages => run({ pages: String(pages), nup: '1', copies: '1' });

test('separate 5-page 2-up duplex copies and RD$ example', () => {
  const { job, a, b, comparison } = run();
  assert.deepEqual(job.per, { placements: 5, occupied: 3, sheets: 2, backs: 1, all: 4 });
  assert.deepEqual(job.total, { placements: 10, occupied: 6, sheets: 4, backs: 2, all: 8 });
  assert.deepEqual([a.units, a.total, b.units, b.total], [6, 3800n, 4, 3600n]);
  assert.deepEqual(comparison, { winner: 'b', difference: 200n });
});

test('even and odd duplex counts, with no sharing across copies', () => {
  assert.equal(one(36).job.total.sheets, 18);
  assert.equal(one(288).job.total.sheets, 144);
  assert.equal(one(37).job.total.backs, 1);
  assert.equal(one(37).job.total.sheets, 19);
  const { total } = run({ pages: '1', copies: '3' }).job;
  assert.deepEqual(total, { placements: 3, occupied: 3, sheets: 3, backs: 3, all: 6 });
});

test('simplex, every unused back and explicit blank-side billing', () => {
  const r = run({ mode: 'simplex', bBasis: 'all' });
  assert.deepEqual(r.job.total, { placements: 10, occupied: 6, sheets: 6, backs: 6, all: 12 });
  assert.equal(r.b.total, 6800n);
  assert.equal(run({ aBasis: 'all' }).a.total, 4400n);
});

test('valid noncontiguous ranges with spaces, en dashes and unsorted spans', () => {
  const r = run({ pages: '12', range: ' 12, 2 – 4, 8-9 ' });
  assert.equal(r.job.per.placements, 6);
  assert.equal(r.job.total.sheets, 4);
});

test('malformed, repeated, overlapping, excessive and out-of-bounds ranges', () => {
  for (const range of ['0', '1-', '-2', '2-1', '1,', ',3', '2,,3', '2.5', '6', '1-6',
    '1,1', '1-3,3-4', '1-5,2', '3-4,1-4', '1 2', 'x', '1e2', '1;2', ' '.repeat(1001),
    Array.from({length:101}, (_,i) => i+1).join(',')]) {
    const r = run({ range });
    assert.ok(r.errors.range, range);
    assert.equal(r.job, null);
    assert.equal(r.comparison, null);
  }
});

test('invalid or excessive dimensions, rates, fees, labels and selectors', () => {
  const bad = { pages: ['0', '', '-1', '100001', '1.5', '1e2'], copies: ['0', '10001', '1.1'],
    nup: ['3', '0', '-1'], mode: ['unknown'], bBasis: ['bogus'],
    aCurrency: ['', '1', '<img>', 'USD EUR'], aRate: ['-1', '.5', '1,000', '1e2',
    '1.234', '12.', '0000000', '1000000', '', 'NaN', 'Infinity'], bBind: ['-0.01'], bFee: [''] };
  for (const [key, values] of Object.entries(bad)) for (const v of values) {
    const r = run({ [key]: v });
    assert.ok(r.errors[key], key+' '+v);
    assert.equal(r.comparison, null);
  }
});

test('zero amounts, ties and exact fractional rates with per-copy and job fees', () => {
  const free = run({ aRate: '0', bRate: '0.00', aBind: '0', bBind: '0' });
  assert.deepEqual(free.comparison, { winner: null, difference: 0n });
  const r = run({ aRate: '0.10', aBind: '0,20', aFee: '0.01', bCurrency: 'rd$' });
  assert.equal(r.a.total, 101n);
  assert.deepEqual(r.comparison, { winner: 'a', difference: 3499n });
});

test('different currency labels and unknown units cannot produce a winner', () => {
  const r = run({ bCurrency: 'USD' });
  assert.equal(r.status, 'mismatch');
  assert.equal(r.comparison, null);
  const u = run({ aBasis: 'unknown' });
  assert.equal(u.status, 'unknown');
  assert.equal(u.a, null);
  assert.equal(u.b.total, 3600n);
  assert.equal(u.comparison, null);
});

test('maximal cents exceed Number precision and retain every cent', () => {
  const r = run({ pages: '100000', copies: '10000', mode: 'simplex', nup: '1',
    aRate: '999999.99', aBasis: 'all', aBind: '0', aFee: '0.01' });
  assert.equal(r.a.total, 199999998000000001n);
});

test('independent sheet-filling simulation over every supported N-up setting', () => {
  for (const nup of Plan.layouts) for (const mode of ['simplex','duplex']) {
    for (let pages = 1; pages <= 73; pages++) for (const copies of [1, 2, 7]) {
      const { total } = run({ nup: String(nup), pages: String(pages), copies: String(copies), mode }).job;
      let sheets = 0, sides = 0;
      for (let c = 0; c < copies; c++) {
        let left = pages;
        while (left > 0) {
          sheets++; sides++; left -= nup;
          if (mode === 'duplex' && left > 0) { sides++; left -= nup; }
        }
      }
      assert.deepEqual(total, { placements: pages*copies, occupied: sides, sheets, backs: 2*sheets-sides, all: 2*sheets });
    }
  }
});

test('standalone has the tested model inline with no external assets or persistence', () => {
  const html = fs.readFileSync(process.env.APP || 'dist/PrintSheetPlan.html','utf8');
  assert.ok(html.includes(fs.readFileSync('src/model.js','utf8')));
  assert.match(html, /connect-src 'none'/);
  assert.doesNotMatch(html, /<[^>]+\s(?:src|action)=|href=["'](?!#)|localStorage|sessionStorage|indexedDB|fetch\(|XMLHttpRequest|sendBeacon|WebSocket|type=["']file/);
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.doesNotThrow(() => new Function(script));
});
