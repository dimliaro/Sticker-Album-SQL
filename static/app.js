'use strict';
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const app = $('#app'), dlg = $('#dlg');
const mod = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl';
let B, S;
// Η έτοιμη ρύθμιση δεν χρωματίζει τις λέξεις των window functions και των CTE.
const sqlMode = {...CodeMirror.resolveMode('text/x-sqlite')};
sqlMode.keywords = {...sqlMode.keywords, ...Object.fromEntries('with recursive over partition rows range preceding following unbounded current row window intersect except full nulls first last row_number rank dense_rank lag lead ntile coalesce round strftime'.split(' ').map(k => [k, true]))};
const store = {
  get(k) { try { return localStorage.getItem('sql-album:' + k) || ''; } catch { return ''; } },
  set(k, v) { try { v ? localStorage.setItem('sql-album:' + k, v) : localStorage.removeItem('sql-album:' + k); } catch {} },
  clear() { try { Object.keys(localStorage).filter(k => k.startsWith('sql-album:')).forEach(k => localStorage.removeItem(k)); } catch {} }
};
async function api(path, body = {}) {
  try {
    const r = await fetch('/api/' + path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
    if (!r.ok) throw 0;
    return await r.json();
  } catch { return {error: 'Η εφαρμογή δεν απαντάει. Έλεγξε ότι το παράθυρο του τερματικού είναι ακόμα ανοιχτό και ξαναδοκίμασε.'}; }
}
const prob = id => B.problems.find(p => p.id === id);
const inLevel = n => B.problems.filter(p => p.level === n);
const starText = n => `<span class="stars" role="img" aria-label="${n} από 3 αστέρια">${'★'.repeat(n)}${'☆'.repeat(3 - n)}</span>`;
const fmt = v => typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(+v.toFixed(6))) : v;
const nice = v => Number(v).toLocaleString('el-GR', {maximumFractionDigits: 2});
const dmy = iso => iso.split('-').reverse().map(Number).join('/');
const lines = n => n === 1 ? '1 γραμμή' : nice(n) + ' γραμμές';

function table(cols, rows, cls = () => '') {
  const cell = v => v === null ? '<td class="nul">NULL</td>' : typeof v === 'number' ? `<td class="num">${fmt(v)}</td>` : `<td>${esc(v)}</td>`;
  return `<div class="scroll" style="max-height:460px" tabindex="0" role="region" aria-label="Πίνακας αποτελεσμάτων"><table><thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r, i) => `<tr class="${cls(i)}">${r.map(cell).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/* ── κεφαλίδα ── */
function drawTop() {
  const r = S.rank, pct = r.at ? (S.xp - r.from) / (r.at - r.from) * 100 : 100, h = location.hash || '#/';
  const a = (href, t) => `<a href="${href}" ${h === href ? 'aria-current="page"' : ''}>${t}</a>`;
  $('#top').innerHTML = `<div class="bar"><a class="home" href="#/">SQL Άλμπουμ</a><nav>${a('#/', 'Άλμπουμ')}${a('#/free', 'Ελεύθερο query')}${a('#/progress', 'Πρόοδος')}</nav>
    <span class="stat"><b>${S.streak}</b> ${S.streak === 1 ? 'μέρα' : 'μέρες'} σερί</span>
    <div class="rank"><span>${r.name}, <b>${S.xp} XP</b>${r.next ? `. ${r.next} στα ${r.at}` : ''}</span><div class="meter"><i style="width:${pct}%"></i></div></div></div>`;
}

/* ── άλμπουμ ── */
function slot(p) {
  const v = S.solved[p.id];
  return `<a class="slot" href="#/p/${p.id}">${v ? sticker(B.stickers[p.id], p.level, v.stars) : `<span class="hole">${ghost}<b>${p.n}</b></span>`}
    <span class="t">${p.title}</span><span class="s">${v ? starText(v.stars) : p.points + ' XP'}</span></a>`;
}
function home() {
  const nxt = B.problems.find(p => !S.solved[p.id]), n = Object.keys(S.solved).length;
  const hero = nxt ? `<div class="next"><div><h1>${n ? nxt.title : 'Γέμισε το άλμπουμ γράφοντας SQL'}</h1>
      <p>${n ? `Είναι η επόμενη άσκηση, στο level ${nxt.level}. Έχεις κολλήσει ${n} από τα ${B.problems.length} αυτοκόλλητα.` : `Κάθε άσκηση που λύνεις κολλάει έναν παίκτη. ${B.problems.length} ασκήσεις σε ${B.levels.length} levels, από το πρώτο SELECT μέχρι window functions.`}</p>
      <div class="acts"><a class="btn go" href="#/p/${nxt.id}">${n ? 'Λύσε την' : 'Λύσε την πρώτη άσκηση'}</a><a class="btn" href="#/level/${nxt.level}">Διάβασε τη θεωρία</a></div></div>
      <a class="slot" href="#/p/${nxt.id}" tabindex="-1" aria-hidden="true"><span class="hole">${ghost}<b>${nxt.n}</b></span></a></div>`
    : `<div class="next"><div><h1>Το άλμπουμ γέμισε</h1><p>Έλυσες και τις ${B.problems.length} ασκήσεις. Κράτα τη μνήμη ζεστή με τις επαναλήψεις και πάρε τρία αστέρια παντού.</p></div></div>`;
  const due = S.due.length ? `<section class="due"><h2>Για επανάληψη σήμερα: ${S.due.length}</h2><p style="margin:0">Γράψε τες ξανά από την αρχή. Έτσι μένουν.</p><ul>${S.due.slice(0, 6).map(i => `<li><a class="btn" href="#/p/${i}">${prob(i).title}</a></li>`).join('')}</ul></section>` : '';
  app.innerHTML = `<div class="wrap">${hero}${due}${B.levels.map(l => {
    const ps = inLevel(l.n), k = ps.filter(p => S.solved[p.id]).length;
    return `<section class="spread" style="${teamVars(l.n)}"><div class="side">${crest(l.n, B.teams[l.n - 1])}<h2>${l.n}. ${l.title}</h2><p>${B.teams[l.n - 1]}, ${k} από ${ps.length} αυτοκόλλητα</p><a href="#/level/${l.n}">Θεωρία και παραδείγματα</a></div><div class="slots">${ps.map(slot).join('')}</div></section>`;
  }).join('')}</div>`;
}

/* ── editor και αποτελέσματα ── */
function editor(host, value, opts = {}) {
  const tables = Object.fromEntries(B.schema.map(t => [t.name, t.columns.map(c => c.name)]));
  const cm = CodeMirror(host, {value, mode: sqlMode, lineNumbers: true, lineWrapping: true, matchBrackets: true, autoCloseBrackets: true, indentUnit: 2, tabSize: 2,
    placeholder: 'SELECT ...', hintOptions: {tables, completeSingle: false},
    extraKeys: {'Ctrl-Space': 'autocomplete', Tab: c => c.somethingSelected() ? c.indentSelection('add') : c.replaceSelection('  '), 'Shift-Tab': 'indentLess', Esc: c => c.getInputField().blur(),
      'Ctrl-Enter': opts.run, 'Cmd-Enter': opts.run, 'Shift-Ctrl-Enter': opts.submit || opts.run, 'Shift-Cmd-Enter': opts.submit || opts.run}});
  cm.getInputField().setAttribute('aria-label', 'Επεξεργαστής SQL. Esc για έξοδο με το πληκτρολόγιο.');
  cm.on('inputRead', (c, ch) => { if (/^[\w.]$/.test(ch.text[0]) && c.getTokenTypeAt(c.getCursor()) !== 'string' && c.getTokenTypeAt(c.getCursor()) !== 'comment') c.showHint(); });
  return cm;
}
function xrayHTML(d) {
  return `<p class="muted">Η βάση δεν διαβάζει το query με τη σειρά που το γράφεις. Αυτή είναι η σειρά που σκέφτεται.</p><ol class="steps">${d.steps.map(s => {
    const max = s.groups ? Math.max(...s.rows.map(r => r[0])) : 0;
    return `<li class="step"><div class="n"><b>${nice(s.total)}</b><span>${s.total === 1 ? 'γραμμή' : 'γραμμές'}</span></div><div><h3>${s.clause}</h3><pre>${esc(s.code)}</pre><p>${s.text}${s.keep ? ` Πέρασαν ${nice(s.total)} από ${nice(s.before)}.` : ''}</p>
      ${s.keep ? `<div class="flow"><i style="width:${s.before ? s.total / s.before * 100 : 0}%"></i></div>` : ''}
      ${s.groups ? `<svg viewBox="0 0 420 ${s.rows.length * 20}" style="max-width:420px;display:block;margin-bottom:.6rem" role="img" aria-label="Μέγεθος ομάδων">${s.rows.map((r, i) => `<rect y="${i * 20 + 2}" width="${Math.max(4, r[0] / max * 300)}" height="15" rx="2" fill="#137a4b"/><text x="${Math.max(4, r[0] / max * 300) + 7}" y="${i * 20 + 15}" style="font:13px Sofia;fill:#1a2660">${esc(r[1] === null || r[1] === undefined ? 'NULL' : fmt(r[1]))}: ${r[0]}</text>`).join('')}</svg>` : ''}
      ${s.rows.length ? table(s.columns, s.rows, i => s.keep && !s.keep[i] ? 'out' : '') + ((s.before || s.total) > s.rows.length ? '<p class="muted">Δείγμα γραμμών.</p>' : '') : '<p class="muted">Δεν έμεινε καμία γραμμή.</p>'}</div></li>`;
  }).join('')}</ol>`;
}
function chart(el, d) {
  const isNum = i => d.rows.some(r => r[i] !== null) && d.rows.every(r => r[i] === null || typeof r[i] === 'number');
  const nums = d.columns.map((_, i) => i).filter(isNum);
  if (d.rows.length < 2 || !nums.length) { el.innerHTML = '<p>Για γράφημα χρειάζονται τουλάχιστον δύο γραμμές και μία στήλη με αριθμούς.</p>'; return; }
  const texts = d.columns.map((_, i) => i).filter(i => !isNum(i));
  const timey = d.columns.findIndex(c => /matchday|month|date|minute|day/i.test(c));
  let x = timey >= 0 ? timey : texts.length ? texts[texts.length - 1] : 0, y = [...nums].reverse().find(i => i !== x && !/_id$/.test(d.columns[i])) ?? nums[nums.length - 1];
  let kind = timey >= 0 ? 'line' : 'bar';
  const draw = () => {
    const cap = kind === 'bar' ? 25 : 300;
    let rows = d.rows.filter(r => r[y] !== null && (kind !== 'dot' || typeof r[x] === 'number')).slice(0, cap);
    const opt = (sel, list) => list.map(i => `<option value="${i}" ${i === sel ? 'selected' : ''}>${esc(d.columns[i])}</option>`).join('');
    const ctl = `<div class="chartbar"><label>Τύπος <select data-c="kind">${[['bar', 'Μπάρες'], ['line', 'Γραμμή'], ['dot', 'Σημεία']].map(([k, t]) => `<option value="${k}" ${k === kind ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Ετικέτα <select data-c="x">${opt(x, d.columns.map((_, i) => i))}</select></label><label>Τιμή <select data-c="y">${opt(y, nums)}</select></label></div>`;
    const vals = rows.map(r => r[y]); let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals); if (lo === hi) hi = lo + 1;
    const lab = r => r[x] === null ? 'NULL' : typeof r[x] === 'number' ? nice(r[x]) : String(r[x]), cut = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
    let svg = '';
    if (!rows.length) svg = '<p>Τα σημεία θέλουν αριθμούς και στις δύο στήλες. Άλλαξε την ετικέτα.</p>';
    else if (kind === 'bar') {
      const W = 800, L = 190, h = 26, sx = v => L + (v - lo) / (hi - lo) * (W - L - 90);
      svg = `<svg class="chart" viewBox="0 0 ${W} ${rows.length * h + 8}" role="img" aria-label="Μπάρες: ${esc(d.columns[y])}">${rows.map((r, i) => { const a = sx(Math.min(0, r[y])), b = sx(Math.max(0, r[y]));
        return `<text x="${L - 9}" y="${i * h + 19}" text-anchor="end">${esc(cut(lab(r), 26))}</text><rect class="bar1" x="${a}" y="${i * h + 5}" width="${Math.max(1.5, b - a)}" height="${h - 7}" rx="2" fill="#1f4fa8"><title>${esc(lab(r))}: ${nice(r[y])}</title></rect><text x="${b + 7}" y="${i * h + 19}">${nice(r[y])}</text>`; }).join('')}</svg>`;
    } else {
      const W = 800, H = 340, L = 74, R = 20, Bm = 46, T = 14, dot = kind === 'dot';
      const xs = rows.map((r, i) => dot ? r[x] : i); let x0 = Math.min(...xs), x1 = Math.max(...xs); if (x0 === x1) x1++;
      if (Math.min(...vals) > 0 && !dot) lo = 0;
      const sx = v => L + (v - x0) / (x1 - x0) * (W - L - R), sy = v => T + (hi - v) / (hi - lo) * (H - T - Bm);
      const grid = [0, 1, 2, 3, 4].map(k => lo + (hi - lo) * k / 4).map(v => `<path d="M${L} ${sy(v)}H${W - R}" stroke="#d3deea"/><text x="${L - 9}" y="${sy(v) + 4}" text-anchor="end">${nice(v)}</text>`).join('');
      const every = Math.ceil(rows.length / 10);
      const ax = dot ? [0, 1, 2, 3, 4].map(k => x0 + (x1 - x0) * k / 4).map(v => `<text x="${sx(v)}" y="${H - 26}" text-anchor="middle">${nice(v)}</text>`).join('') : rows.map((r, i) => i % every ? '' : `<text x="${sx(i)}" y="${H - 26}" text-anchor="middle">${esc(cut(lab(r), 10))}</text>`).join('');
      svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(d.columns[y])} ως προς ${esc(d.columns[x])}">${grid}${ax}<text x="${(L + W) / 2}" y="${H - 5}" text-anchor="middle" style="font-weight:700">${esc(d.columns[x])}</text>
        ${dot ? '' : `<path d="M${rows.map((r, i) => sx(i) + ' ' + sy(r[y])).join('L')}" fill="none" stroke="#1f4fa8" stroke-width="3" stroke-linejoin="round"/>`}${rows.map((r, i) => `<circle cx="${sx(xs[i])}" cy="${sy(r[y])}" r="4.5" fill="#1f4fa8" ${dot ? 'fill-opacity=".65"' : ''}><title>${esc(lab(r))}: ${nice(r[y])}</title></circle>`).join('')}</svg>`;
    }
    const note = d.rows.length > cap ? `<p class="muted">Φαίνονται οι πρώτες ${cap} γραμμές.</p>` : '';
    el.innerHTML = ctl + svg + note;
    $$('select', el).forEach(s => s.onchange = () => { const c = s.dataset.c; if (c === 'kind') kind = s.value; else if (c === 'x') x = +s.value; else y = +s.value; draw(); $(`[data-c=${c}]`, el).focus(); });
  };
  draw();
}
/* Κοινός πίνακας εργασίας: editor, κουμπιά, καρτέλες αποτελεσμάτων */
function bench(host, {key, submit, value}) {
  host.innerHTML = `<div class="ed"></div><div class="tools"><button class="btn" data-a="run">Τρέξε το</button>${submit ? '<button class="btn go" data-a="submit">Έλεγξε τη λύση</button>' : ''}<span class="muted">${mod}+Enter τρέχει${submit ? `, ${mod}+Shift+Enter ελέγχει` : ''}</span></div>
    <div class="tabs" role="tablist">${[['rows', 'Αποτέλεσμα'], ['xray', 'Ακτινογραφία'], ['chart', 'Γράφημα']].map(([k, t]) => `<button role="tab" data-t="${k}">${t}</button>`).join('')}</div><div class="out" aria-live="polite"></div>`;
  let tab = 'rows', last = null, head = '', ran = '', busy = false;
  const out = $('.out', host);
  const show = async () => {
    $$('[data-t]', host).forEach(b => b.setAttribute('aria-selected', b.dataset.t === tab));
    if (!last && !head) { out.innerHTML = '<p class="muted">Τρέξε ένα query για να δεις εδώ το αποτέλεσμα, τα βήματα που ακολουθεί η βάση και ένα γράφημα.</p>'; return; }
    if (tab === 'rows' || !last) out.innerHTML = head + (last ? `<p class="muted">${lines(last.total)}${last.ms !== undefined ? ` σε ${nice(last.ms)} ms` : ''}${last.total > last.rows.length ? `, φαίνονται οι πρώτες ${last.rows.length}` : ''}</p>` + table(last.columns, last.rows) : '');
    else if (tab === 'chart') chart(out, last);
    else { out.innerHTML = '<p class="muted">Σπάω το query σε βήματα…</p>'; const q = ran, d = await api('xray', {sql: q}); if (tab === 'xray' && q === ran) out.innerHTML = d.error ? `<div class="msg bad">${esc(d.error)}</div>` : xrayHTML(d); }
  };
  const go = async what => {
    if (busy) return; busy = true;
    $$('[data-a]', host).forEach(b => b.disabled = true);
    ran = cm.getValue();
    const d = what === 'submit' ? await submit(ran) : await api('run', {sql: ran});
    busy = false; $$('[data-a]', host).forEach(b => b.disabled = false);
    if (!host.isConnected) return;
    if (d.error) { last = null; head = `<div class="msg bad">${esc(d.error)}</div>`; tab = 'rows'; }
    else if (what === 'submit') { last = d.result; head = d.ok ? '<div class="msg good">Σωστό. Δοκιμάστηκε και σε δεύτερη σεζόν με άλλα δεδομένα.</div>' : diffHTML(d.diff); tab = 'rows'; }
    else { last = d; head = ''; }
    show();
  };
  const cm = editor($('.ed', host), value ?? store.get(key), {run: () => go('run'), submit: submit && (() => go('submit'))});
  cm.on('change', () => store.set(key, cm.getValue()));
  $$('[data-a]', host).forEach(b => b.onclick = () => go(b.dataset.a));
  $$('[data-t]', host).forEach(b => b.onclick = () => { tab = b.dataset.t; show(); });
  show();
  return cm;
}
function diffHTML(d) {
  const side = (t, rows, n, cls) => rows && rows.length ? `<div><h3>${t} (${n})</h3>${table(d.columns, rows, () => cls)}</div>` : '';
  const a = side('Λείπουν', d.missing, d.missingTotal, 'add'), b = side('Περισσεύουν', d.extra, d.extraTotal, 'del');
  return `<div class="msg bad">${esc(d.reason)}</div>${a || b ? `<div class="diff">${a}${b}</div>` : ''}`;
}
const schemaHTML = () => B.schema.map((t, i) => `<details class="tbl" ${i < 2 ? 'open' : ''}><summary>${t.name}<span>${lines(t.count)}</span></summary><ul>${t.columns.map(c => `<li>${c.name}<span>${c.pk ? 'κλειδί' : c.fk ? 'δείχνει στο ' + c.fk : c.type.toLowerCase()}${c.nullable ? ', έχει NULL' : ''}</span></li>`).join('')}</ul><button class="link" data-s="${t.name}">Δείξε 5 γραμμές</button></details>`).join('');
function bindSchema(el) {
  $$('[data-s]', el).forEach(b => b.onclick = () => { const t = B.schema.find(t => t.name === b.dataset.s); modal(`<div class="plain"><h2>${t.name}</h2>${table(t.columns.map(c => c.name), t.sample)}<p></p><button class="btn go" data-x>Κλείσε</button></div>`); });
}
function modal(html) {
  dlg.innerHTML = html; $$('[data-x]', dlg).forEach(b => b.onclick = () => dlg.close());
  if (!dlg.open) dlg.showModal();
}

/* ── άσκηση ── */
function solvePage(id) {
  const p = prob(id); if (!p) return home();
  const lv = B.levels[p.level - 1], due = S.due.includes(id);
  if (due && store.get('rev:' + id) !== S.today) { store.set('q:' + id, ''); store.set('rev:' + id, S.today); }
  app.innerHTML = `<div class="solve" style="${teamVars(p.level)}"><section class="pane"><div class="crumb"><a href="#/level/${p.level}">Level ${p.level}, ${lv.title}</a><span>${p.points} XP</span></div>
    <div class="tabs" role="tablist"><button role="tab" data-l="task">Εκφώνηση</button><button role="tab" data-l="schema">Πίνακες</button><button role="tab" data-l="theory">Θεωρία</button></div><div class="body"></div></section><section class="pane bench"></section></div>`;
  const body = $('.body');
  let tab = 'task';
  const render = () => {
    $$('[data-l]').forEach(b => b.setAttribute('aria-selected', b.dataset.l === tab));
    if (tab === 'schema') { body.innerHTML = schemaHTML(); return bindSchema(body); }
    if (tab === 'theory') { body.innerHTML = lv.lesson.map(s => `<h3>${s.h}</h3><p>${s.p}</p><pre>${esc(s.sql)}</pre>`).join('') + `<p><a href="#/level/${p.level}">Άνοιξε τη θεωρία με παραδείγματα που τρέχουν</a></p>`; return; }
    const h = B.help[id] || {hints: [], solution: false}, v = S.solved[id];
    const now = h.solution || h.hints.length >= 3 ? 1 : h.hints.length ? 2 : 3;
    body.innerHTML = `<h1>${p.n}. ${p.title}</h1>${due ? '<p><b>Επανάληψη.</b> Την έχεις ξαναλύσει, γράψε τη χωρίς να κοιτάξεις.</p>' : ''}<p>${p.prompt}</p>
      <h3>Έτσι αρχίζει το σωστό αποτέλεσμα</h3>${table(p.columns, p.sample)}<p class="muted" style="margin-top:.5rem">Σύνολο ${lines(p.total)}. ${p.ordered ? 'Η σειρά μετράει.' : 'Η σειρά δεν μετράει.'} Τα ονόματα των στηλών είναι ελεύθερα.</p>
      <h3>Βοήθεια</h3>${h.hints.map(t => `<div class="hint">${t}</div>`).join('')}
      ${h.solution ? `<pre>${esc(h.solution)}</pre><div class="why"><p>${h.why || ''}</p></div>` : ''}
      <div class="acts">${h.hints.length < p.hintCount ? `<button class="btn" data-h>${h.hints.length ? 'Επόμενο hint' : 'Δώσε μου ένα hint'}</button>` : ''}${h.solution ? '' : '<button class="link" data-sol>Δείξε τη λύση</button>'}</div>
      <p class="muted" style="margin-top:.7rem">${v ? `Την έχεις λύσει με ${starText(v.stars)}. ` : ''}Αν τη λύσεις τώρα παίρνεις ${starText(now)}. ${now < 3 ? 'Αύριο η βοήθεια μηδενίζεται και μπορείς να πάρεις και τα τρία.' : ''}</p>`;
    const hb = $('[data-h]', body), sb = $('[data-sol]', body);
    if (hb) hb.onclick = async () => { const d = await api('hint', {id}); if (d.error) return alertBox(d.error); B.help[id] = {...h, hints: d.hints}; render(); $('[data-h],[data-sol]', body)?.focus(); };
    if (sb) sb.onclick = () => {
      modal(`<div class="plain"><h2>Να δεις τη λύση;</h2><p>Αν τη λύσεις σήμερα θα πάρεις ένα αστέρι. Αύριο θα εμφανιστεί για επανάληψη και μπορείς να τη γράψεις καθαρά.</p><div class="acts"><button class="btn go" data-y>Δείξε τη λύση</button><button class="btn" data-x>Θα προσπαθήσω κι άλλο</button></div></div>`);
      $('[data-y]', dlg).onclick = async () => { dlg.close(); const d = await api('solution', {id}); if (d.error) return alertBox(d.error); B.help[id] = {...h, solution: d.solution, why: d.why}; render(); };
    };
  };
  $$('[data-l]').forEach(b => b.onclick = () => { tab = b.dataset.l; render(); });
  render();
  const cm = bench($('.bench'), {key: 'q:' + id, submit: async sql => {
    const d = await api('submit', {id, sql});
    if (d.ok) { S = d.state; drawTop(); render(); win(p, d); }
    return d;
  }});
  if (innerWidth > 940) cm.focus();
}
const alertBox = t => modal(`<div class="plain"><h2>Κάτι πήγε στραβά</h2><p>${esc(t)}</p><button class="btn go" data-x>Κλείσε</button></div>`);
function win(p, d) {
  const r = d.reward, s = B.stickers[p.id], nxt = B.problems.find(q => q.n > p.n && !S.solved[q.id]) || B.problems.find(q => !S.solved[q.id]);
  const extra = [r.rankUp && `Ανέβηκες κατηγορία: ${r.rankUp}.`, r.pageDone && `Συμπλήρωσες τη σελίδα της ${B.teams[p.level - 1]}.`, ...r.cups.map(c => `Κέρδισες κύπελλο: ${c.name}.`)].filter(Boolean);
  const age = new Date().getFullYear() - +s.born.slice(0, 4);
  modal(`<div class="win" style="${teamVars(p.level)}"><div class="art">${sticker(s, p.level, S.solved[p.id].stars)}</div><div class="txt"><h2>${r.isNew ? 'Κόλλησε ο ' + s.name : r.review ? 'Το θυμόσουν' : 'Σωστό ξανά'}</h2>
    <p class="big">${starText(r.stars)} ${r.gained ? '+' + r.gained + ' XP' : ''}</p>${extra.map(t => `<p><b>${t}</b></p>`).join('')}
    ${r.isNew ? `<p class="muted">${POS[s.position]}, ${NAT[s.nationality]}, περίπου ${age} ετών. ${s.shots ? `${s.goals} γκολ σε ${s.shots} σουτ` : 'Χωρίς σουτ'} φέτος.</p>` : ''}
    <div class="why"><p>${d.why}</p></div><details><summary style="cursor:pointer;font-weight:600">Σύγκρινε με μια πρότυπη λύση</summary><pre>${esc(d.solution)}</pre></details>
    ${r.isNew || r.review ? `<p class="muted" style="margin-top:.8rem">Θα σου την ξαναφέρω για επανάληψη στις ${dmy(r.due)}.</p>` : ''}
    <div class="acts" style="margin-top:1rem">${nxt ? `<a class="btn go" href="#/p/${nxt.id}">Επόμενη: ${nxt.title}</a>` : '<a class="btn go" href="#/">Δες το άλμπουμ</a>'}<button class="btn" data-x>Μείνε εδώ</button></div></div></div>`);
}

/* ── θεωρία ── */
function lessonPage(n) {
  const l = B.levels[n - 1]; if (!l) return home();
  const first = inLevel(n).find(p => !S.solved[p.id]) || inLevel(n)[0];
  app.innerHTML = `<div style="${teamVars(n)}"><header class="lhead"><div>${crest(n, B.teams[n - 1])}<div><h1>${l.title}</h1><p>Level ${n}. Άλλαξε τα παραδείγματα και ξανατρέξε τα.</p></div></div></header><div class="lesson">
    ${l.demo ? '<section class="demo"></section>' : ''}${l.lesson.map((s, i) => `<section data-i="${i}"><h2>${s.h}</h2><p>${s.p}</p><div class="ed"></div><p></p><div class="acts"><button class="btn go" data-r>Τρέξε το</button><button class="btn" data-xr>Δες τα βήματα</button></div><div class="out" aria-live="polite"></div></section>`).join('')}
    <section><h2>Στα Pandas</h2><p>Η ίδια ιδέα, αν τη σκέφτεσαι πιο εύκολα με DataFrame:</p><pre>${esc(l.pandas)}</pre></section>
    <a class="btn go" href="#/p/${first.id}">Πάμε στην άσκηση: ${first.title}</a></div></div>`;
  if (l.demo) DEMOS[l.demo]($('.demo'));
  $$('.lesson [data-i]').forEach(sec => {
    const out = $('.out', sec), bad = d => out.innerHTML = `<div class="msg bad">${esc(d.error)}</div>`;
    const run = async () => { const d = await api('run', {sql: cm.getValue()}); d.error ? bad(d) : out.innerHTML = `<p class="muted">${lines(d.total)}${d.total > 12 ? ', φαίνονται οι πρώτες 12' : ''}</p>` + table(d.columns, d.rows.slice(0, 12)); };
    const cm = editor($('.ed', sec), l.lesson[sec.dataset.i].sql, {run}); cm.getWrapperElement().classList.add('small'); cm.refresh();
    $('[data-r]', sec).onclick = run;
    $('[data-xr]', sec).onclick = async () => { const d = await api('xray', {sql: cm.getValue()}); d.error ? bad(d) : out.innerHTML = xrayHTML(d); };
  });
}

/* ── ελεύθερο και πρόοδος ── */
function freePage() {
  app.innerHTML = `<div class="playground"><section class="pane"><div class="body"><h1>Οι πίνακες</h1>${schemaHTML()}</div></section><section class="pane bench"></section></div>`;
  bindSchema(app);
  bench($('.bench'), {key: 'free', value: store.get('free') || 'SELECT t.name, SUM(s.is_goal) AS goals\nFROM shots s\nJOIN players p ON p.player_id = s.player_id\nJOIN teams t ON t.team_id = p.team_id\nWHERE s.minute > 75\nGROUP BY t.name\nORDER BY goals DESC'}).focus();
}
function progressPage() {
  const weeks = 18, [y, m, d0] = S.today.split('-').map(Number), now = new Date(Date.UTC(y, m - 1, d0)), dow = (now.getUTCDay() + 6) % 7;
  let cells = '', c = 18;
  for (let i = 0; i < weeks * 7; i++) {
    const off = (weeks - 1) * 7 + dow - i; if (off < 0) break;
    const iso = new Date(now - off * 864e5).toISOString().slice(0, 10), k = S.days[iso] || 0;
    cells += `<rect x="${Math.floor(i / 7) * c}" y="${i % 7 * c}" width="15" height="15" rx="2" fill="${['#dbe5f0', '#8fc3a6', '#4a9d74', '#137a4b'][Math.min(3, k > 4 ? 3 : k > 1 ? 2 : k)]}"><title>${dmy(iso)}: ${k} λύσεις</title></rect>`;
  }
  const total = Object.values(S.days).reduce((a, b) => a + b, 0);
  app.innerHTML = `<div class="wrap prog"><h1>Η πρόοδός σου</h1>
    <section class="box"><h2>Πόσο καλά ξέρεις κάθε level</h2>${B.levels.map(l => { const ps = inLevel(l.n), st = ps.reduce((a, p) => a + (S.solved[p.id]?.stars || 0), 0);
      return `<div class="lv" style="${teamVars(l.n)}"><a href="#/level/${l.n}">${l.n}. ${l.title}</a><div class="m" aria-hidden="true">${ps.map(p => `<i style="--w:${(S.solved[p.id]?.stars || 0) / 3 * 100}%" title="${p.title}"></i>`).join('')}</div><span>${st} από 15 ★</span></div>`; }).join('')}</section>
    <section class="box"><h2>Οι μέρες που έπαιξες</h2><svg class="cal" width="${weeks * c}" viewBox="0 0 ${weeks * c} ${7 * c}" role="img" aria-label="Ημερολόγιο ${weeks} εβδομάδων">${cells}</svg><p class="muted" style="margin:.8rem 0 0">${total === 1 ? '1 λύση' : total + ' λύσεις'} και ${S.reviews === 1 ? '1 επανάληψη' : S.reviews + ' επαναλήψεις'} συνολικά.</p></section>
    <section class="box"><h2>Κύπελλα</h2><ul class="cups">${S.cups.map(k => `<li>${cup(k.won)}<div><b>${k.name}</b><span>${k.how}${k.won ? '. Στις ' + dmy(k.won) : ''}</span></div></li>`).join('')}</ul></section>
    <section class="box"><h2>Σε άλλον υπολογιστή</h2><p>${B.synced ? `Η πρόοδος μένει στον κοινό φάκελο <code>${esc(B.synced)}</code>.` : 'Κατέβασε την πρόοδο από τον έναν υπολογιστή και φόρτωσέ την στον άλλον. Ό,τι έχεις λύσει και στους δύο ενώνεται, δεν χάνεται τίποτα.'}</p>
      <div class="acts"><button class="btn" data-exp>Κατέβασε την πρόοδο</button><button class="btn" data-imp>Φόρτωσε πρόοδο από αρχείο</button><input type="file" accept=".json,application/json" hidden></div></section>
    <button class="link" data-reset>Ξεκίνα από την αρχή</button></div>`;
  $('[data-exp]').onclick = async () => {
    const d = await api('export'); if (d.error) return alertBox(d.error);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 1)], {type: 'application/json'}));
    a.download = `sql-album-progress-${S.today}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const file = $('input[type=file]', app);
  $('[data-imp]').onclick = () => file.click();
  file.onchange = async () => {
    const f = file.files[0]; if (!f) return; let progress = null;
    try { progress = JSON.parse(await f.text()); } catch {}
    file.value = '';
    const d = await api('import', {progress}); if (d.error) return alertBox(d.error);
    const b = await api('boot'); if (b.error) return alertBox(b.error);
    B = b; S = b.state; progressPage(); drawTop();
    modal(`<div class="plain"><h2>Η πρόοδος φορτώθηκε</h2><p>${d.added === 1 ? 'Προστέθηκε 1 αυτοκόλλητο' : `Προστέθηκαν ${d.added} αυτοκόλλητα`}. Τώρα έχεις ${d.total} από τα ${B.problems.length}.</p><a class="btn go" href="#/">Δες το άλμπουμ</a></div>`);
  };
  $('[data-reset]').onclick = () => {
    modal(`<div class="plain"><h2>Να αδειάσει το άλμπουμ;</h2><p>Σβήνονται αυτοκόλλητα, XP και πρόχειρα. Ένα αντίγραφο της προόδου μένει δίπλα στο αρχείο της.</p><div class="acts"><button class="btn" data-y>Άδειασε το άλμπουμ</button><button class="btn go" data-x>Άκυρο</button></div></div>`);
    $('[data-y]', dlg).onclick = async () => { const d = await api('reset'); if (d.error) return alertBox(d.error); store.clear(); S = d.state; B.help = {}; dlg.close(); location.hash = '#/'; };
  };
}

/* ── πλοήγηση ── */
async function route() {
  if (dlg.open) dlg.close();
  const [, page, arg] = (location.hash || '#/').split('/');
  ({p: () => solvePage(arg), level: () => lessonPage(+arg), free: freePage, progress: progressPage}[page] || home)();
  drawTop(); scrollTo(0, 0);
  document.title = (page === 'p' && prob(arg) ? prob(arg).title + ' | ' : '') + 'SQL Άλμπουμ';
}
(async () => {
  const d = await api('boot');
  if (d.error) { app.innerHTML = `<p class="loading">${d.error}</p>`; return; }
  B = d; S = d.state;
  addEventListener('hashchange', route);
  // Αν άλλαξε η μέρα όσο ήταν ανοιχτό, ξαναφορτώνουμε για τις επαναλήψεις.
  document.addEventListener('visibilitychange', () => { const t = new Date(), iso = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; if (!document.hidden && iso !== S.today) location.reload(); });
  await document.fonts.load('800 20px SofiaX', 'Αa'); route();
})();
