// =====================================================================
// 14-orderdata – Auftragsdaten mit dem Stundennachweis gleich halten
// Kunde, Schiff und Motoren (Bezeichnung, Fabrikat, Typ, Motornummer, Betriebsstunden)
// aus Auftrag und Montagezetteln des Stundennachweises (IndexedDB `zettel-job`, nur lesend)
// in Befunde-Aufträge mit gleicher Auftragsnummer. Die Gegenrichtung erledigt zettel/js/19-orderdata.
// Gleiche Regeln wie dort: Eingaben von Hand tragen einen Zeitstempel je Feld (`odT`, `bfOdStamp`),
// die neueste Eingabe gilt; ohne Zeitstempel werden nur leere Felder gefüllt. Motoren werden über
// die gemeinsame Kennung `eid` (vom Stundennachweis vergeben), Motornummer, Bezeichnung oder Position zugeordnet.
// =====================================================================

const BF_OD_KEYS = ['name', 'make', 'model', 'number'];
const bfOdKey = no => String(no || '').trim().toLowerCase();
const bfOdNum = v => String(v || '').toLowerCase().replace(/[^a-z0-9äöü]/g, '');
const bfOdHasData = e => !!(e && (e.name || e.make || e.model || e.number || e.hours));
const bfOdT = (x, k) => (x && x.odT && x.odT[k]) || '';

function bfOdHours(v) {
  const s = String(v || '').replace(/\s|h|bh/gi, '');
  if (!s) return null;
  const n = parseFloat(s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return isNaN(n) ? null : n;
}

// Eingabe von Hand: Zeitstempel für das Feld (bind = 'customer' | 'engines.1.number' …)
function bfOdStamp(obj, bind) {
  const now = new Date().toISOString();
  let m = /^(customer|vessel)$/.exec(bind);
  if (m) { obj.odT = Object.assign({}, obj.odT, { [m[1]]: now }); return; }
  m = /^engines\.(\d+)\.(name|make|model|number|hours)$/.exec(bind);
  if (m && obj.engines && obj.engines[+m[1]]) {
    const e = obj.engines[+m[1]];
    e.odT = Object.assign({}, e.odT, { [m[2]]: now });
  }
}

// Gegenstück: Kennung, Motornummer, Bezeichnung, sonst Position ohne andere Nummer
function bfOdMatch(list, src, i) {
  if (src.eid) {
    const j = list.findIndex(e => e && e.eid === src.eid);
    if (j >= 0) return j;
  }
  const num = bfOdNum(src.number);
  if (num) {
    const j = list.findIndex(e => e && bfOdNum(e.number) === num);
    if (j >= 0) return j;
  }
  const name = bfOdNum(src.name);
  if (name) {
    const j = list.findIndex(e => e && bfOdNum(e.name) === name && (!num || !bfOdNum(e.number)));
    if (j >= 0) return j;
  }
  const t = list[i];
  if (t && (!num || !bfOdNum(t.number))) return i;
  return -1;
}

// Wert in den Gesamtstand: leer → füllen, neuerer Zeitstempel → ersetzen
function bfOdTake(info, src, k) {
  const v = src[k];
  if (!v) return;
  const t = bfOdT(src, k);
  if (!info[k] || t > bfOdT(info, k)) {
    info[k] = v;
    if (t) info.odT = Object.assign({}, info.odT, { [k]: t });
  }
}

// Stand je Auftragsnummer aus dem Stundennachweis: Auftrag zuerst, dann Zettel (mit mehr Motoren zuerst,
// dann neueste zuerst); Betriebsstunden: neuester Zeitstempel, sonst höchster Stand
function zettelOrderInfo(data) {
  const map = new Map();
  if (!data) return map;
  const add = src => {
    const k = bfOdKey(src.orderNo);
    if (!k) return;
    if (!map.has(k)) map.set(k, { customer: '', vessel: '', odT: {}, engines: [] });
    const info = map.get(k);
    bfOdTake(info, src, 'customer');
    bfOdTake(info, src, 'vessel');
    (src.engines || []).forEach((e, i) => {
      if (!bfOdHasData(e)) return;
      let j = bfOdMatch(info.engines, e, i);
      if (j < 0) {
        // nur anhängen, wenn diese Quelle mehr Motoren hat; unklare Motoren nicht doppelt anlegen
        if (i < info.engines.length || info.engines.length >= 4) return;
        info.engines.push({ odT: {} });
        j = info.engines.length - 1;
      }
      const t = info.engines[j];
      if (!t.eid && e.eid) t.eid = e.eid;
      BF_OD_KEYS.forEach(f => bfOdTake(t, e, f));
      const h = bfOdHours(e.hours);
      if (h == null) return;
      const et = bfOdT(e, 'hours'), tt = bfOdT(t, 'hours');
      if (et || tt) { if (et > tt) { t.hours = e.hours; t.odT = Object.assign({}, t.odT, { hours: et }); } }
      else if (bfOdHours(t.hours) == null || h > bfOdHours(t.hours)) t.hours = e.hours;
    });
  };
  (data.jobs || []).forEach(j => add(j));
  const filled = s => (s.engines || []).filter(bfOdHasData).length;
  (data.sheets || []).filter(s => s.type === 'montage')
    .sort((a, b) => (filled(b) - filled(a)) || String((b.days && b.days[0] && b.days[0].date) || '').localeCompare(String((a.days && a.days[0] && a.days[0].date) || '')))
    .forEach(s => add(s));
  map.forEach(info => { info.engines = info.engines.filter(bfOdHasData); });
  return map;
}

// Wert in den Befunde-Auftrag schreiben (gleiche Regel); true = geändert
function bfOdPut(target, info, k) {
  const v = info[k];
  if (!v || target[k] === v) return false;
  if (target[k] && !(bfOdT(info, k) > bfOdT(target, k))) return false;
  target[k] = v;
  if (bfOdT(info, k)) target.odT = Object.assign({}, target.odT, { [k]: bfOdT(info, k) });
  return true;
}

// Einen Motor ergänzen; „MTU“ ist bei leeren Befunde-Motoren nur Vorgabe und darf ersetzt werden
function bfOdFillEngine(e, z) {
  let changed = false;
  const blank = !e.model && !e.number && !e.name;
  if (z.eid && e.eid !== z.eid) { e.eid = z.eid; changed = true; }
  ['name', 'model', 'number'].forEach(f => { if (bfOdPut(e, z, f)) changed = true; });
  if (z.make && e.make !== z.make && (blank || !e.make || bfOdT(z, 'make') > bfOdT(e, 'make'))) {
    e.make = z.make;
    if (bfOdT(z, 'make')) e.odT = Object.assign({}, e.odT, { make: bfOdT(z, 'make') });
    changed = true;
  }
  if (z.hours && e.hours !== z.hours && (!e.hours || bfOdT(z, 'hours') > bfOdT(e, 'hours')
    || (!bfOdT(z, 'hours') && !bfOdT(e, 'hours') && bfOdHours(z.hours) > bfOdHours(e.hours)))) {
    e.hours = z.hours;
    if (bfOdT(z, 'hours')) e.odT = Object.assign({}, e.odT, { hours: bfOdT(z, 'hours') });
    changed = true;
  }
  if (blank && e.model) Object.assign(e, guessLayout(e.model)); // „16V 4000“ → V-Motor, 16 Zyl.
  return changed;
}

function bfOdFillOrder(order, info) {
  let changed = false;
  if (bfOdPut(order, info, 'customer')) changed = true;
  if (bfOdPut(order, info, 'vessel')) changed = true;
  if (!info.engines.length) return changed;
  if (order.engines.every(e => !e.model && !e.number && !e.name)) {
    // noch keine Motordaten → alle Motoren aus dem Stundennachweis
    info.engines.forEach((z, i) => {
      if (!order.engines[i]) order.engines.push(newEngine());
      if (bfOdFillEngine(order.engines[i], z)) changed = true;
    });
  } else {
    info.engines.forEach((z, i) => {
      let j = bfOdMatch(order.engines, z, i);
      if (j < 0 && i >= order.engines.length && order.engines.length < 4) { order.engines.push(newEngine()); j = order.engines.length - 1; }
      if (j >= 0 && bfOdFillEngine(order.engines[j], z)) changed = true;
    });
  }
  return changed;
}

async function readZettelData() {
  try {
    if (!indexedDB.databases || !(await indexedDB.databases()).some(d => d.name === 'zettel-job')) return null;
    const db = await new Promise((res, rej) => { const r = indexedDB.open('zettel-job'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    if (!db.objectStoreNames.contains('store')) { db.close(); return null; }
    const data = await new Promise((res, rej) => { const r = db.transaction('store', 'readonly').objectStore('store').get('appData'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    db.close();
    return data || null;
  } catch (e) { return null; }
}

// Alle Aufträge (oder nur einen) mit dem Stundennachweis abgleichen; true = etwas ergänzt
async function refreshFromZettel(onlyOrder) {
  if (!appData) return false;
  const map = zettelOrderInfo(await readZettelData());
  let n = 0;
  appData.orders.forEach(o => {
    if (o.demo || (onlyOrder && o !== onlyOrder)) return;
    const info = map.get(bfOdKey(o.orderNo));
    if (info && bfOdFillOrder(o, info)) { touchOrder(o); n++; }
  });
  if (n) {
    saveData(true);
    const a = document.activeElement;
    const typing = a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
    if (currentView === 'order') typing ? rerenderOrderKeepFocus() : renderOrder();
    else if (currentView === 'orders' && typeof renderOrders === 'function') renderOrders();
  }
  return n > 0;
}
