// =====================================================================
// MTU-Decoder – Motorbezeichnung eingeben → Daten als Karte
// Daten: mtu-motoren.json, Logik: mtu-decoder.js (MTUDecoder). Liest die Datenbanken
// `zettel-job` und `befunde` nur lesend (Theme, Motortypen aus den eigenen Aufträgen), legt nie eine an.
// Werte mit Sicherheit „mittel“/„niedrig“ oder aus der Bezeichnung berechnet → als Richtwert gekennzeichnet.
// Direktlink: mtu/#12V4000M70, Vergleich: mtu/#vergleich=12V4000M70,16V2000M96L
// =====================================================================

const MTU_RECENT_KEY = 'serviceApp.mtu.recent';
const MTU_CMP_KEY = 'serviceApp.mtu.compare';
const MTU_CMP_MAX = 4;
let mtuDec = null;

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (n, d) => n == null || n === '' ? '' : Number(n).toLocaleString('de-DE', { maximumFractionDigits: d == null ? 1 : d });

function readDb(name, store, key) {
  return new Promise(resolve => {
    try {
      const r = indexedDB.open(name);
      r.onupgradeneeded = () => { r.transaction.abort(); resolve(null); }; // gibt es nicht → nicht anlegen
      r.onerror = () => resolve(null);
      r.onsuccess = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains(store)) { db.close(); resolve(null); return; }
        const req = db.transaction(store, 'readonly').objectStore(store).get(key);
        req.onsuccess = () => { db.close(); resolve(req.result || null); };
        req.onerror = () => { db.close(); resolve(null); };
      };
    } catch (e) { resolve(null); }
  });
}

function applyTheme(t) {
  const dark = t === 'dark' || (t !== 'light' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = dark ? '#10243a' : '#3aa8e6';
}

// „12V4000M70“ → „12V 4000 M70“
function prettyName(r) {
  if (r.modell && r.modell.bezeichnung) return r.modell.bezeichnung;
  const m = String(r.normalisiert || '').match(/^(\d{1,2}[VR])(\d{3,4})(.+)$/);
  return m ? `${m[1]} ${m[2]} ${m[3]}` : r.normalisiert || r.eingabe;
}

// ---------- Bausteine der Karte ----------
const RW = '<span class="rw-pill" title="Richtwert: Datenbank-/Händlerangabe oder aus der Bezeichnung berechnet">Richtwert</span>';

function valBox(label, value, sub, rw) {
  if (value == null || value === '') return '';
  return `<div class="mtu-val${rw ? ' rw' : ''}"><small>${esc(label)}${rw ? RW : ''}</small><b>${rw ? '≈ ' : ''}${esc(value)}</b>${sub ? `<em>${esc(sub)}</em>` : ''}</div>`;
}

function rowsHtml(rows) {
  const list = rows.filter(r => r && r[1]);
  if (!list.length) return '';
  return `<dl class="mtu-rows">${list.map(([k, v, rw]) => `<dt>${esc(k)}</dt><dd>${esc(v)}${rw ? RW : ''}</dd>`).join('')}</dl>`;
}

function section(title, body) {
  return body ? `<section class="mtu-sec"><h3>${esc(title)}</h3>${body}</section>` : '';
}

function grid(boxes) {
  const b = boxes.filter(Boolean).join('');
  return b ? `<div class="mtu-grid">${b}</div>` : '';
}

const unsure = s => s === 'mittel' || s === 'niedrig';

function militaryCard(r) {
  const e = r.militaer;
  return `<article class="mtu-card">
    <div class="mtu-head">${cmpBtnHtml(r)}<h2>${esc(e.name)}</h2><div class="sub">Militärmotor</div>
      <div class="mtu-tags"><span class="mtu-tag">${esc(e.zylinder)} Zyl. ${e.bauform === 'V' ? 'V-Motor' : esc(e.bauform)}</span><span class="mtu-tag">${esc(e.status || '')}</span></div></div>
    ${section('Leistung', grid([valBox('Leistung', e.leistung_kw ? num(e.leistung_kw, 0) + ' kW' : '', e.leistung_kw ? num(Math.round(e.leistung_kw / 0.7355), 0) + ' PS' : '', unsure(e.sicherheit))]))}
    ${section('Einsatz', rowsHtml([['Einsatz', e.einsatz], ['Status', e.status]]))}
    ${section('Hinweise', `<ul class="mtu-notes">${r.hinweise.map(h => `<li>${esc(h)}</li>`).join('')}</ul>`)}
  </article>`;
}

function resultCard(r) {
  if (r.typ === 'militaer') return militaryCard(r);
  const m = r.modell, L = r.leistung, t = r.technik || {}, g = r.generation, s = r.baureihe;
  const rwPower = L ? unsure(L.sicherheit) : false;
  const rwCalc = t.quelle === 'berechnet';
  const rwGen = !g || unsure(g.sicherheit);

  const tags = [
    `${r.zylinder} Zyl. ${r.bauform}${r.bauform === 'V-Motor' && s.vWinkel ? ' (' + s.vWinkel.replace(/^V\s*/, '') + ')' : ''}`,
    r.anwendung && r.anwendung.name,
    m ? (m.sicherheit === 'hoch' ? 'Herstellerdaten' : 'Datenbank-Eintrag') : 'nicht in der Tabelle'
  ].filter(Boolean);

  const power = L ? grid([
    valBox('Leistung', num(L.kw, 0) + ' kW', `${num(L.ps, 0)} PS · ${num(L.bhp, 0)} bhp`, rwPower),
    valBox('Nenndrehzahl', L.drehzahl_rpm ? num(L.drehzahl_rpm, 0) + ' 1/min' : '', '', rwPower),
    valBox('Leistung je Zylinder', num(L.kw_pro_zylinder) + ' kW', '', rwPower),
    valBox('Literleistung', L.kw_pro_liter ? num(L.kw_pro_liter) + ' kW/l' : '', 'berechnet', true),
    valBox('Drehmoment', L.drehmoment_nm ? num(L.drehmoment_nm, 0) + ' Nm' : '', 'bei Nenndrehzahl, berechnet', true)
  ]) : '';

  const tech = grid([
    valBox('Bohrung / Hub', t.bohrung_mm ? `${num(t.bohrung_mm)} / ${num(t.hub_mm)} mm` : '', '', rwGen),
    valBox('Hubraum gesamt', t.hubraum_gesamt_l ? num(t.hubraum_gesamt_l) + ' l' : '', t.quelle === 'tabelle' ? 'laut Datenblatt' : 'aus Zylinderhubraum', rwCalc),
    valBox('Hubraum je Zylinder', t.hubraum_zyl_l ? num(t.hubraum_zyl_l, 2) + ' l' : '', '', rwCalc || rwGen),
    valBox('Verdichtung', t.verdichtung || '', '', rwGen),
    valBox('Kolbengeschwindigkeit', t.kolbengeschwindigkeit_ms ? num(t.kolbengeschwindigkeit_ms) + ' m/s' : '', 'mittlere, berechnet', true),
    valBox('Gewicht trocken', m && m.gewicht_trocken_kg ? num(m.gewicht_trocken_kg, 0) + ' kg' : '', '', m && unsure(m.sicherheit))
  ]);

  const code = rowsHtml([
    ['Baureihe', `${s.name}${s.hersteller ? ' – ' + s.hersteller : ''}`],
    ['Anwendung', r.anwendung ? `${r.anwendung.buchstabe} = ${r.anwendung.name}${r.anwendung.beschreibung ? ' (' + r.anwendung.beschreibung + ')' : ''}` : ''],
    r.typ === 'modern' ? ['Segment / Stand', `Segment ${r.segment}, Entwicklungsstand ${r.designIndex}`] : null,
    ...(r.zusatz || []).map(z => ['Zusatz ' + z.buchstabe, z.bedeutung]),
    r.anwendungsgruppe ? ['Anwendungsgruppe', `${r.anwendungsgruppe.code} – ${r.anwendungsgruppe.bedeutung}`] : null,
    g ? ['Generation', g.id + (g.merkmale ? ' · ' + g.merkmale : ''), unsure(g.sicherheit)] : null,
    ['Bauzeitraum', r.bauzeitraum, g && unsure(g.sicherheit)],
    ['Status', r.status]
  ]);

  const series = rowsHtml([
    ['Einsatz', s.einsatz],
    ['Leistungsbereich', s.leistungsbereich_kw ? `ca. ${num(s.leistungsbereich_kw[0], 0)} – ${num(s.leistungsbereich_kw[1], 0)} kW` : ''],
    ['Zylinder', s.zylinderVarianten ? s.zylinderVarianten.join(', ') : ''],
    ['Basis', s.basis],
    ['Besonderheiten', s.besonderheiten]
  ]);

  const notes = r.hinweise.length ? `<ul class="mtu-notes">${r.hinweise.map(h => `<li>${esc(h)}</li>`).join('')}</ul>` : '';
  const similar = (r.aehnlich || []).length ? `<div class="pick-row">${r.aehnlich.map(x =>
    `<button class="pick" type="button" data-q="${esc(x.schluessel)}">${esc(x.bezeichnung)}${x.leistung_kw ? ' · ' + num(x.leistung_kw, 0) + ' kW' : ''}</button>`).join('')}</div>` : '';
  const src = m ? `<div class="mtu-src">Quelle: ${esc(m.quelle || '–')} · Sicherheit: ${esc(m.sicherheit || '–')}</div>` : '';

  return `<article class="mtu-card">
    <div class="mtu-head">
      ${cmpBtnHtml(r)}
      <h2>${esc(prettyName(r))}</h2>
      <div class="sub">${esc(s.name)}</div>
      <div class="mtu-tags">${tags.map(x => `<span class="mtu-tag">${esc(x)}</span>`).join('')}</div>
    </div>
    ${section('Leistung', power)}
    ${section('Technik', tech)}
    ${section('Bezeichnung entschlüsselt', code)}
    ${section('Baureihe ' + s.name, series)}
    ${section('Hinweise', notes)}
    ${section('Ähnliche Modelle', similar)}
    ${src ? `<section class="mtu-sec">${src}</section>` : ''}
  </article>`;
}

// ---------- Ablauf ----------
function recentList() {
  try { const l = JSON.parse(localStorage.getItem(MTU_RECENT_KEY) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; }
}
function rememberRecent(name) {
  try {
    const key = MTUDecoder.normalize(name);
    const l = recentList().filter(x => MTUDecoder.normalize(x) !== key);
    l.unshift(name);
    localStorage.setItem(MTU_RECENT_KEY, JSON.stringify(l.slice(0, 8)));
  } catch (e) { /* ohne Speicher geht es auch */ }
}

function showMtu(q, opts = {}) {
  const out = document.getElementById('mtu-result');
  q = String(q || '').trim();
  if (!q) { out.innerHTML = ''; return; }
  document.getElementById('mtu-input').value = q;
  if (!mtuDec) { out.innerHTML = '<div class="mtu-error">Motordaten werden geladen …</div>'; return; }
  const r = mtuDec.decode(q);
  if (!r.ok) {
    const hits = mtuDec.search(q).slice(0, 8);
    out.innerHTML = `<div class="mtu-error"><b>${esc(r.fehler || 'Nicht erkannt')}</b>${hits.length ? `<div class="pick-row" style="margin-top:10px">${hits.map(x =>
      `<button class="pick" type="button" data-q="${esc(x.schluessel)}">${esc(x.bezeichnung)}</button>`).join('')}</div>` : ''}</div>`;
    return;
  }
  out.innerHTML = resultCard(r);
  const name = prettyName(r);
  rememberRecent(name);
  if (!opts.fromHash) history.replaceState(null, '', '#' + encodeURIComponent(r.normalisiert));
  renderPicks();
  renderCmpBar();
}

// ---------- Vergleich ----------
function cmpList() {
  try { const l = JSON.parse(localStorage.getItem(MTU_CMP_KEY) || '[]'); return Array.isArray(l) ? l.slice(0, MTU_CMP_MAX) : []; } catch (e) { return []; }
}
function cmpSave(l) {
  try { localStorage.setItem(MTU_CMP_KEY, JSON.stringify(l.slice(0, MTU_CMP_MAX))); } catch (e) { /* ohne Speicher nur bis zum Neuladen */ }
  cmpMemory = l.slice(0, MTU_CMP_MAX);
}
let cmpMemory = null;
const cmpGet = () => cmpMemory || (cmpMemory = cmpList());

function cmpBtnHtml(r) {
  const on = cmpGet().includes(r.normalisiert);
  return `<button class="cmp-btn${on ? ' on' : ''}" type="button" data-cmp-toggle="${esc(r.normalisiert)}">${on ? '✓ im Vergleich' : '＋ Vergleichen'}</button>`;
}

function cmpToggle(key) {
  let l = cmpGet().slice();
  if (l.includes(key)) l = l.filter(x => x !== key);
  else {
    if (l.length >= MTU_CMP_MAX) { alert(`Höchstens ${MTU_CMP_MAX} Motoren vergleichen – bitte erst einen entfernen.`); return; }
    l.push(key);
  }
  cmpSave(l);
  document.querySelectorAll('[data-cmp-toggle]').forEach(b => {
    const on = l.includes(b.dataset.cmpToggle);
    b.classList.toggle('on', on);
    b.textContent = on ? '✓ im Vergleich' : '＋ Vergleichen';
  });
  renderCmpBar();
  if (location.hash.startsWith('#vergleich')) showCompare();
}

function renderCmpBar() {
  const el = document.getElementById('mtu-cmpbar');
  const l = cmpGet();
  if (!l.length || !mtuDec) { el.innerHTML = ''; return; }
  const names = l.map(k => { const r = mtuDec.decode(k); return r.ok ? (r.typ === 'militaer' ? r.militaer.name : prettyName(r)) : k; });
  el.innerHTML = `<div class="cmp-bar"><span class="pick-title">Vergleich:</span>${names.map((n, i) =>
    `<span class="cmp-chip">${esc(n)}<button type="button" aria-label="entfernen" data-cmp-toggle="${esc(l[i])}">×</button></span>`).join('')}
    <button class="btn primary cmp-go" type="button" data-cmp-show ${l.length < 2 ? 'disabled title="Mindestens 2 Motoren vormerken"' : ''}>Vergleichen (${l.length})</button></div>`;
}

// Werte je Motor für die Tabelle: [Gruppe, Bezeichnung, Text, Zahl für ±%, Richtwert]
function mtuFacts(r) {
  if (r.typ === 'militaer') {
    const e = r.militaer, rw = unsure(e.sicherheit);
    return { name: e.name, rows: {
      zyl: [`${e.zylinder} Zyl. ${e.bauform === 'V' ? 'V-Motor' : e.bauform}`], app: ['Militär'], kw: [e.leistung_kw ? num(e.leistung_kw, 0) + ' kW' : '', e.leistung_kw, rw],
      ps: [e.leistung_kw ? num(Math.round(e.leistung_kw / 0.7355), 0) + ' PS' : '', e.leistung_kw ? Math.round(e.leistung_kw / 0.7355) : null, rw], status: [e.status || ''] } };
  }
  const m = r.modell, L = r.leistung, t = r.technik || {}, g = r.generation, s = r.baureihe;
  const rwP = L ? unsure(L.sicherheit) : false, rwGen = !g || unsure(g.sicherheit), rwCalc = t.quelle === 'berechnet';
  return { name: prettyName(r), rows: {
    series: [s.name],
    zyl: [`${r.zylinder} Zyl. ${r.bauform}`],
    app: [r.anwendung ? r.anwendung.name : ''],
    kw: [L ? num(L.kw, 0) + ' kW' : '', L && L.kw, rwP],
    ps: [L ? num(L.ps, 0) + ' PS' : '', L && L.ps, rwP],
    rpm: [L && L.drehzahl_rpm ? num(L.drehzahl_rpm, 0) + ' 1/min' : '', L && L.drehzahl_rpm, rwP],
    kwz: [L ? num(L.kw_pro_zylinder) + ' kW' : '', L && L.kw_pro_zylinder, rwP],
    kwl: [L && L.kw_pro_liter ? num(L.kw_pro_liter) + ' kW/l' : '', L && L.kw_pro_liter, true],
    nm: [L && L.drehmoment_nm ? num(L.drehmoment_nm, 0) + ' Nm' : '', L && L.drehmoment_nm, true],
    bore: [t.bohrung_mm ? `${num(t.bohrung_mm)} / ${num(t.hub_mm)} mm` : '', null, rwGen],
    vol: [t.hubraum_gesamt_l ? num(t.hubraum_gesamt_l) + ' l' : '', t.hubraum_gesamt_l, rwCalc],
    volz: [t.hubraum_zyl_l ? num(t.hubraum_zyl_l, 2) + ' l' : '', t.hubraum_zyl_l, rwCalc || rwGen],
    piston: [t.kolbengeschwindigkeit_ms ? num(t.kolbengeschwindigkeit_ms) + ' m/s' : '', t.kolbengeschwindigkeit_ms, true],
    weight: [m && m.gewicht_trocken_kg ? num(m.gewicht_trocken_kg, 0) + ' kg' : '', m && m.gewicht_trocken_kg, m && unsure(m.sicherheit)],
    gen: [g ? g.id : '', null, g && unsure(g.sicherheit)],
    built: [r.bauzeitraum || '', null, g && unsure(g.sicherheit)],
    status: [r.status || ''],
    src: [m ? `${m.sicherheit === 'hoch' ? 'Hersteller' : 'Datenbank'}` : 'nicht in der Tabelle']
  } };
}

const CMP_ROWS = [
  ['Allgemein', [['series', 'Baureihe'], ['zyl', 'Zylinder / Bauform'], ['app', 'Anwendung']]],
  ['Leistung', [['kw', 'Leistung'], ['ps', 'PS'], ['rpm', 'Nenndrehzahl'], ['kwz', 'kW je Zylinder'], ['kwl', 'Literleistung'], ['nm', 'Drehmoment (Nenndrehzahl)']]],
  ['Technik', [['bore', 'Bohrung / Hub'], ['vol', 'Hubraum gesamt'], ['volz', 'Hubraum je Zylinder'], ['piston', 'Kolbengeschwindigkeit'], ['weight', 'Gewicht trocken']]],
  ['Herkunft', [['gen', 'Generation'], ['built', 'Bauzeitraum'], ['status', 'Status'], ['src', 'Daten']]]
];

function showCompare(opts = {}) {
  const out = document.getElementById('mtu-result');
  const l = cmpGet();
  if (!opts.fromHash) history.replaceState(null, '', '#vergleich=' + l.map(encodeURIComponent).join(','));
  if (l.length < 2) {
    out.innerHTML = '<div class="mtu-error"><b>Mindestens 2 Motoren vormerken.</b> Motor anzeigen und auf der Karte „＋ Vergleichen“ tippen.</div>';
    return;
  }
  const facts = l.map(k => mtuDec.decode(k)).filter(r => r.ok).map(mtuFacts);
  const head = `<tr><th></th>${facts.map((f, i) => `<th><button class="cmp-name" type="button" data-q="${esc(l[i])}">${esc(f.name)}</button>
    <button class="cmp-x" type="button" aria-label="entfernen" data-cmp-toggle="${esc(l[i])}">×</button></th>`).join('')}</tr>`;
  const body = CMP_ROWS.map(([grp, rows]) => {
    const lines = rows.map(([k, label]) => {
      const cells = facts.map(f => f.rows[k] || ['']);
      if (cells.every(c => !c[0])) return '';
      const same = cells.every(c => c[0] === cells[0][0]);
      const nums = cells.map(c => typeof c[1] === 'number' ? c[1] : null);
      const max = Math.max(...nums.filter(x => x != null));
      const base = nums[0];
      return `<tr class="${same ? 'same' : ''}"><th>${esc(label)}</th>${cells.map((c, i) => {
        if (!c[0]) return '<td class="empty">–</td>';
        const n = nums[i];
        const delta = !same && i > 0 && n != null && base ? Math.round((n / base - 1) * 100) : null;
        const top = !same && n != null && n === max && nums.filter(x => x != null).length > 1 && k !== 'weight';
        return `<td class="${c[2] ? 'rw' : ''}${top ? ' top' : ''}">${c[2] ? '≈ ' : ''}${esc(c[0])}${delta != null && delta !== 0 ? `<em>${delta > 0 ? '+' : ''}${delta} %</em>` : ''}</td>`;
      }).join('')}</tr>`;
    }).join('');
    return lines ? `<tr class="grp"><th colspan="${facts.length + 1}">${esc(grp)}</th></tr>${lines}` : '';
  }).join('');
  out.innerHTML = `<article class="mtu-card cmp-card">
    <div class="mtu-head"><h2>Vergleich</h2><div class="sub">${facts.length} Motoren · ± % zum ersten Motor · höchster Wert fett</div></div>
    <div class="cmp-wrap"><table class="cmp"><thead>${head}</thead><tbody>${body}</tbody></table></div>
    <section class="mtu-sec mtu-src"><span class="rw-pill">Richtwert</span> mit „≈“ und gelbem Strich – grau = bei allen gleich. Auf dem Handy seitlich wischen.</section>
  </article>`;
}

let ownModels = [];
async function loadOwnModels() {
  const [zj, bf] = await Promise.all([readDb('zettel-job', 'store', 'appData'), readDb('befunde', 'store', 'appData')]);
  applyTheme(zj && zj.settings && zj.settings.theme);
  const seen = new Set(), list = [];
  const add = e => {
    const v = e && String(e.model || '').trim();
    if (!v || !mtuDec) return;
    const r = mtuDec.decode(v);
    if (!r.ok || seen.has(r.normalisiert)) return;
    seen.add(r.normalisiert);
    list.push(prettyName(r));
  };
  if (zj) {
    (zj.jobs || []).forEach(j => (j.engines || []).forEach(add));
    (zj.sheets || []).forEach(s => (s.engines || (s.engine ? [s.engine] : [])).forEach(add));
  }
  if (bf) (bf.orders || []).filter(o => !o.demo).forEach(o => (o.engines || []).forEach(add));
  ownModels = list.slice(0, 10);
}

function renderPicks() {
  const row = (title, list) => list.length ? `<div class="pick-row"><span class="pick-title">${esc(title)}</span>${list.map(x =>
    `<button class="pick" type="button" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : '';
  document.getElementById('mtu-picks').innerHTML = row('Aus deinen Aufträgen:', ownModels) + row('Zuletzt:', recentList());
}

function fromHash() {
  const h = decodeURIComponent(location.hash.replace(/^#/, ''));
  const v = /^vergleich(?:=(.*))?$/.exec(h);
  if (v) {
    if (v[1]) cmpSave(v[1].split(',').map(x => MTUDecoder.normalize(x)).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i));
    renderCmpBar();
    showCompare({ fromHash: true });
    return;
  }
  if (h) showMtu(h, { fromHash: true });
}

async function initMtu() {
  applyTheme('auto');
  document.getElementById('mtu-form').addEventListener('submit', e => { e.preventDefault(); showMtu(document.getElementById('mtu-input').value); document.activeElement.blur(); });
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-cmp-toggle]');
    if (t) { cmpToggle(t.dataset.cmpToggle); return; }
    if (e.target.closest('[data-cmp-show]')) { showCompare(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const b = e.target.closest('[data-q]');
    if (b) { showMtu(b.dataset.q); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  });
  window.addEventListener('hashchange', fromHash);
  try {
    const data = await fetch('mtu-motoren.json').then(r => r.json());
    mtuDec = MTUDecoder.create(data);
    document.getElementById('mtu-list').innerHTML = data.modelle.map(m => `<option value="${esc(m.bezeichnung)}">`).join('');
    document.getElementById('mtu-legend').innerHTML = `<span class="rw-pill">Richtwert</span> = Angabe aus Händler-/Yacht-Datenbanken (Sicherheit „mittel“) oder aus der Bezeichnung berechnet – vor Verwendung mit Datenblatt/Typenschild prüfen. `
      + `Datenstand ${esc(data.meta.stand || '')}, ${data.modelle.length} Modelle. ${esc(data.meta.hinweis || '')}`;
  } catch (e) {
    document.getElementById('mtu-result').innerHTML = '<div class="mtu-error"><b>Motordaten konnten nicht geladen werden.</b> Bitte einmal mit Internet öffnen.</div>';
    return;
  }
  await loadOwnModels();
  renderPicks();
  renderCmpBar();
  fromHash();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('../sw.js').catch(() => {});
}

document.addEventListener('DOMContentLoaded', initMtu);
window.addEventListener('pageshow', e => { if (e.persisted) loadOwnModels().then(renderPicks); });
