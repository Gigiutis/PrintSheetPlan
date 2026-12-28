(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const form = $('controls');
  let language = 0, sample = true, revision = 0, report = '';
  const touched = new Set();
  const t = key => messages[key][language];
  const times = ' × ', sum = ' + ';
  const count = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
  const money = (code, cents) => code + (/^[A-Z]+$/.test(code) ? '\u00a0' : '') +
    count(cents / 100n) + (language ? ',' : '.') + String(cents % 100n).padStart(2, '0');
  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function labelNode(tag, key) {
    const node = el(tag);
    node.dataset.i = key;
    return node;
  }

  function field(parent, id, key, type) {
    const label = labelNode('label', key);
    label.htmlFor = id;
    const input = el(Array.isArray(type) ? 'select' : 'input');
    input.name = input.id = id;
    if (Array.isArray(type)) {
      for (const value of type) {
        const option = typeof value === 'number' ? el('option', String(value)) : labelNode('option', value);
        option.value = String(value);
        input.append(option);
      }
    } else {
      input.inputMode = type;
      input.spellcheck = false;
      input.autocomplete = 'off';
      input.required = id !== 'range';
    }
    const error = el('small', '', 'error');
    error.id = id + 'Error';
    input.setAttribute('aria-describedby', error.id);
    parent.append(label, input, error);
  }
  field($('pagesField'), 'pages', 'pages', 'numeric');
  field($('rangeField'), 'range', 'range', 'text');
  field($('copiesField'), 'copies', 'copies', 'numeric');
  field($('nupField'), 'nup', 'nup', Plan.layouts);
  for (const id of ['a', 'b']) {
    const group = el('fieldset');
    const legend = el('legend');
    legend.append(el('b', id.toUpperCase(), 'badge '+id), labelNode('span','quote'),
                  document.createTextNode(' '+id.toUpperCase()));
    const inputs = el('div', null, 'grid inputs');
    group.append(legend, inputs);
    for (const [key, type] of Object.entries({
      basis: ['occupied', 'sheets', 'all', 'unknown'], currency: 'text',
      rate: 'decimal', bind: 'decimal', fee: 'decimal'
    })) {
      const container = el('div', null, key);
      field(container, id + key[0].toUpperCase() + key.slice(1), key, type);
      inputs.append(container);
    }
    $('offers').append(group);
  }

  function applyExample(useSample) {
    sample = useSample;
    touched.clear();
    const values = {
      pages: sample ? '5' : '', range: '', copies: sample ? '2' : '1',
      nup: sample ? '2' : '1', mode: sample ? 'duplex' : 'simplex'
    };
    for (const id of ['a', 'b']) {
      values[id+'Basis'] = sample ? (id === 'a' ? 'occupied' : 'sheets') : 'unknown';
      values[id+'Currency'] = sample ? 'RD$' : '';
      values[id+'Rate'] = sample ? (id === 'a' ? '3' : '4') : '';
      values[id+'Bind'] = sample ? '10' : '0';
      values[id+'Fee'] = '0';
    }
    for (const [key, value] of Object.entries(values)) form.elements.namedItem(key).value = value;
    translate();
  }

  function translate() {
    document.documentElement.lang = language ? 'es' : 'en';
    document.title = 'PrintSheetPlan · ' + t('title');
    for (const node of document.querySelectorAll('[data-i]')) node.textContent = t(node.dataset.i);
    for (const id of ['en','es']) $(id).setAttribute('aria-pressed', String(id === document.documentElement.lang));
    $('range').placeholder = t('rangeHint');
    $('manual').setAttribute('aria-label', t('manual'));
    $('intro').textContent = t(sample ? 'sample' : 'intro');
    $('example').textContent = t(sample ? 'clear' : 'load');
    render();
  }

  // Show occupied fronts and backs for the first and last sheet of a single copy.
  // Never render a node per source page or per copy.
  function drawSheet(job, index) {
    const paper = el('div', null, 'sheet');
    paper.append(el('b', t('sheet')+' '+count(index+1)));
    for (const offset of [0,1]) {
      const position = job.mode === 'duplex' ? index*2+offset : offset ? -1 : index;
      const used = position >= 0 && position < job.per.occupied;
      const side = el('span', null, used ? 'ink' : 'blank');
      side.append(el('span', used ? t(offset ? 'back' : 'front') : t('blank')));
      paper.append(side);
    }
    return paper;
  }
  const metrics = { placements: 'placements', occupied: 'countOccupied', sheets: 'countSheets', backs: 'backs' };
  function breakdown(job) {
    const area = $('breakdown');
    area.replaceChildren();
    $('copiesTag').textContent = job ? t('preview')+' × '+count(job.copies) : '';
    if (!job) { area.append(el('p', t('pending'), 'hint')); return; }
    const diagram = el('div', null, 'diagram');
    diagram.append(drawSheet(job, 0));
    if (job.per.sheets > 2) {
      const dots = el('span', '…');
      dots.setAttribute('aria-label', t('omitted'));
      diagram.append(dots);
    }
    if (job.per.sheets > 1) diagram.append(drawSheet(job, job.per.sheets-1));
    const table = el('table');
    table.setAttribute('aria-label', t('paper'));
    const heading = table.createTHead().insertRow();
    heading.append(el('th', ''), el('th', t('per')), el('th', t('total')));
    const body = table.createTBody();
    for (const [metric, key] of Object.entries(metrics)) {
      const row = body.insertRow();
      row.id = 'metric-'+metric;
      row.append(el('th',t(key)), el('td',count(job.per[metric])), el('td',count(job.total[metric])));
    }
    const text = t('rounding')+' · '+rounding(job);
    area.append(diagram, table, el('p', text, 'hint'));
  }
  function rounding(job) {
    const { placements, occupied, sheets } = job.per;
    const faces = job.mode === 'duplex' ? 2 : 1;
    return '⌈'+count(placements)+' ÷ '+job.nup+'⌉ = '+count(occupied)+' '+t(occupied === 1 ? 'occupied' : 'units_occupied').toLowerCase()+
      ' · ⌈'+count(occupied)+' ÷ '+faces+'⌉ = '+count(sheets)+' '+t(sheets === 1 ? 'sheets' : 'units_sheets').toLowerCase();
  }
  function unitText(q) {
    return count(q.units)+' '+t(q.units === 1 ? q.basis : 'units_'+q.basis).toLowerCase();
  }
  function arithmetic(q, job) {
    const cash = n => money(q.label,n);
    return unitText(q)+times+cash(q.rate)+sum+count(job.copies)+times+cash(q.bind)+' ('+t('binding')+')'+
      sum+cash(q.fee)+' ('+t('fixed')+')';
  }
  function heading(q) { return t('quote')+' '+q.id.toUpperCase(); }
  function amount(q, job) {
    const row = el('div', null, 'amount');
    const title = el('div', null, 'topline');
    const label = el('div', heading(q));
    label.prepend(el('b',q.id.toUpperCase(),'badge '+q.id));
    const total = el('strong',money(q.label,q.total));
    total.id = q.id+'Total';
    title.append(label, total);
    row.append(title, el('p',arithmetic(q,job)));
    if (q.basis === 'all') row.append(el('p',count(job.total.sheets)+times+'2 = '+unitText(q)));
    return row;
  }
  function makeReport(job, data, a, b, verdict, line) {
    const lines = [
      'PrintSheetPlan · '+t('estimate'), sample && !touched.size ? t('sample').split('.')[0]+'.' : '',
      t('pages')+' '+count(job.pages)+' · '+t('selected')+' '+(data.range.trim() || t('allPages')),
      t('copies')+' '+count(job.copies)+' · '+t('nup')+' '+job.nup+' · '+t(job.mode),
      t('separate').split('.')[0]+'.', t('rounding')+' · '+rounding(job)
    ];
    for (const [metric, key] of Object.entries(metrics)) {
      lines.push(t(key)+'  '+count(job.per[metric])+times+count(job.copies)+' = '+count(job.total[metric]));
    }
    lines.push(t('sides')+'  '+count(job.total.sheets)+times+'2 = '+count(job.total.all), '');
    for (const q of [a,b]) lines.push(heading(q)+' · '+t(q.basis), arithmetic(q,job)+' = '+money(q.label,q.total), '');
    lines.push(verdict, line, '', t('notice')+' '+t('scope'));
    return lines.join('\n');
  }

  function render() {
    revision++;
    const data = Object.fromEntries(new FormData(form));
    const { errors, job, a, b, status, comparison } = Plan.evaluate(data);
    let visibleErrors = false;
    for (const field of form.querySelectorAll('[aria-describedby]')) {
      const code = errors[field.name];
      const show = code && (touched.has(field.name) || field.value.length > 0);
      field.setAttribute('aria-invalid', String(Boolean(show)));
      $(field.id+'Error').textContent = show ? t('err_'+code) : '';
      if (show) visibleErrors = true;
    }
    breakdown(job);
    $('manual').hidden = true;
    $('manual').value = $('copyStatus').textContent = report = '';
    $('copy').disabled = !comparison;
    $('amounts').replaceChildren();
    $('outcome').classList.toggle('warning', !comparison);
    if (comparison) {
      const { winner, difference } = comparison;
      const cash = n => money(a.label,n);
      const verdict = winner ? heading(winner === 'a' ? a : b)+' '+t('lower')+' '+cash(difference) : t('equal');
      const line = cash(winner === 'a' ? b.total : a.total)+' − '+cash(winner === 'a' ? a.total : b.total)+' = '+cash(difference);
      $('outcome').replaceChildren(el('strong',verdict),el('p',line));
      report = makeReport(job,data,a,b,verdict,line);
    } else {
      const title = status === 'invalid' ? (visibleErrors ? 'invalid' : 'incomplete') : 'blocked';
      const reason = status === 'invalid' ? 'missing' : status === 'unknown' ? 'unknownReason' : 'mismatch';
      $('outcome').replaceChildren(el('strong',t(title)),el('p',t(reason)));
    }
    for (const q of [a,b]) if (q) $('amounts').append(amount(q,job));
    $('printout').textContent = report || $('outcome').innerText;
  }

  form.addEventListener('submit', event => event.preventDefault());
  form.addEventListener('input', event => { touched.add(event.target.name); render(); });
  form.addEventListener('focusout', event => {
    if (event.target.required && !event.target.value) { touched.add(event.target.name); render(); }
  });
  $('example').addEventListener('click', () => { applyExample(!sample); $('pages').focus(); });
  $('en').addEventListener('click', () => { language = 0; translate(); });
  $('es').addEventListener('click', () => { language = 1; translate(); });
  $('copy').addEventListener('click', async () => {
    if (!report) return;
    const requested = revision;
    try {
      await navigator.clipboard.writeText(report);
      if (requested === revision) $('copyStatus').textContent = t('copied');
    } catch {
      if (requested !== revision) return;
      $('copyStatus').textContent = t('manual');
      $('manual').hidden = false;
      $('manual').value = report;
      $('manual').focus();
      $('manual').select();
    }
  });
  applyExample(true);
})();
