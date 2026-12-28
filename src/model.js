// All counts are bounded integers. Only monetary amounts need BigInt.
const Plan = (() => {
  'use strict';
  const limits = { pages: 100000, copies: 10000, ranges: 100, length: 1000 };
  const layouts = [1, 2, 4, 6, 8, 9, 16];
  function check(condition, error) {
    if (!condition) throw new RangeError(error);
  }

  function count(text, key) {
    check(text.length <= 12 && /^\d+$/.test(text.trim()), key);
    const n = Number(text);
    check(n >= 1 && n <= limits[key], key);
    return n;
  }

  function selectPages(text, pages) {
    check(text.length <= limits.length, 'limit');
    if (!text.trim()) return { length: pages, first: 1, last: pages };
    const items = text.split(',');
    check(items.length <= limits.ranges, 'limit');
    const spans = items.map(item => {
      const range = /^\s*(\d{1,6})(?:\s*[-–]\s*(\d{1,6}))?\s*$/.exec(item);
      check(range, 'syntax');
      const from = Number(range[1]), to = Number(range[2] ?? from);
      check(from >= 1 && to <= pages && from <= to, 'bounds');
      return { from, to };
    });
    const sorted = spans.slice().sort((a,b) => a.from - b.from);
    for (let i = 1; i < sorted.length; i++) {
      check(sorted[i].from > sorted[i-1].to, 'overlap');
    }
    return { length: spans.reduce((n, r) => n + r.to - r.from + 1, 0),
             first: spans[0].from, last: spans[spans.length - 1].to };
  }

  function money(raw) {
    check(raw.length <= 16, 'money');
    const match = /^(\d{1,6})(?:[.,](\d{1,2}))?$/.exec(raw.trim());
    check(match, 'money');
    return 100n * BigInt(match[1]) + BigInt((match[2] || '').padEnd(2, '0'));
  }

  function currency(raw) {
    const label = raw.trim();
    check(raw.length <= 12 && /^(?:[a-zA-Z]{3}|[a-zA-Z]{0,3}\p{Sc})$/u.test(label), 'currency');
    return label.toUpperCase();
  }

  // A full input snapshot is revalidated on every change. No last-good totals.
  function evaluate(data) {
    const errors = {};
    function read(key, fn) {
      try { return fn(data[key]); }
      catch (err) {
        if (!(err instanceof RangeError)) throw err;
        errors[key] = err.message;
        return null;
      }
    }
    const pages = read('pages', s => count(s, 'pages'));
    const copies = read('copies', s => count(s, 'copies'));
    const selection = pages && read('range', s => selectPages(s, pages));
    const nup = read('nup', s => {
      check(layouts.some(n => String(n) === s), 'layout');
      return Number(s);
    });
    const mode = read('mode', s => {
      check(s === 'duplex' || s === 'simplex', 'layout');
      return s;
    });
    let job = null;
    if (selection && copies && nup && mode) {
      // A separate copy always starts on a fresh sheet, even for an odd side count.
      const placements = selection.length;
      const occupied = Math.ceil(placements / nup);
      const sheets = mode === 'duplex' ? Math.ceil(occupied / 2) : occupied;
      const all = sheets * 2;
      const per = { placements, occupied, sheets, backs: all - occupied, all };
      const total = Object.fromEntries(Object.entries(per).map(([k,v]) => [k, v * copies]));
      job = { pages, copies, nup, mode, selection, per, total };
    }

    function quote(id) {
      const label = read(id+'Currency', currency);
      const basis = read(id+'Basis', s => {
        check(['occupied', 'sheets', 'all', 'unknown'].includes(s), 'basis');
        return s;
      });
      const rate = read(id+'Rate', money);
      const bind = read(id+'Bind', money);
      const fee = read(id+'Fee', money);
      if (!job || !basis || basis === 'unknown' || !label || [rate, bind, fee].includes(null)) return null;
      const units = job.total[basis];
      const print = rate * BigInt(units), binding = bind * BigInt(copies);
      return { id, label, basis, rate, bind, fee, units, print, binding, total: print + binding + fee };
    }
    const a = quote('a'), b = quote('b');
    const status = Object.keys(errors).length ? 'invalid' :
      !a || !b ? 'unknown' : a.label !== b.label ? 'mismatch' : 'ready';
    const comparison = status === 'ready' ? {
      winner: a.total === b.total ? null : a.total < b.total ? 'a' : 'b',
      difference: a.total > b.total ? a.total - b.total : b.total - a.total
    } : null;
    return { errors, job, a, b, status, comparison };
  }
  return { evaluate, layouts, limits };
})();
if (typeof module !== 'undefined') module.exports = Plan;
