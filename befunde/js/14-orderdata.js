// =====================================================================
// 14-orderdata – Auftragsdaten vom Stundennachweis übernehmen
// Kunde, Schiff und Motoren (Bezeichnung, Fabrikat, Typ, Motornummer, Betriebsstunden)
// aus Auftrag und Montagezetteln des Stundennachweises (IndexedDB `zettel-job`, nur lesend)
// in Befunde-Aufträge mit gleicher Auftragsnummer. Nur leere Felder werden gefüllt.
// Die Gegenrichtung (Befunde → Stundennachweis) erledigt zettel/js/19-orderdata.
// =====================================================================

const bfOdKey = no => String(no || '').trim().toLowerCase();
const bfOdNum = v => String(v || '').toLowerCase().replace(/[^a-z0-9äöü]/g, '');
const bfOdHasData = e => !!(e && (e.name || e.make || e.model || e.number || e.hours));

function bfOdHours(v) {
  const s = String(v || '').replace(/\s|h|bh/gi, '');
  if (!s) return null;
  const n = parseFloat(s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return isNaN(n) ? null : n;
}

// Gegenstück: gleiche Motornummer, sonst gleiche Position ohne andere Nummer
// (gleiche Regeln wie odMatchEngine im Stundennachweis: Nummer, dann Bezeichnung, dann Position)
function bfOdMatch(list, src, i) {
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

// Stand je Auftragsnummer aus dem Stundennachweis: Auftrag zuerst, dann Zettel (neueste zuerst);
// Betriebsstunden = höchster Stand
function zettelOrderInfo(data) {
  const map = new Map();
  if (!data) return map;
  const add = src => {
    const k = bfOdKey(src.orderNo);
    if (!k) return;
    if (!map.has(k)) map.set(k, { customer: '', vessel: '', engines: [] });
    const info = map.get(k);
    if (!info.customer && src.customer) info.customer = src.customer;
    if (!info.vessel && src.vessel) info.vessel = src.vessel;
    (src.engines || []).forEach((e, i) => {
      if (!bfOdHasData(e)) return;
      let j = bfOdMatch(info.engines, e, i);
      if (j < 0) {
        // nur anhängen, wenn diese Quelle mehr Motoren hat; unklare Motoren nicht doppelt anlegen
        if (i < info.engines.length || info.engines.length >= 4) return;
        info.engines.push({});
        j = info.engines.length - 1;
      }
      const t = info.engines[j];
      ['name', 'make', 'model', 'number'].forEach(f => { if (!t[f] && e[f]) t[f] = e[f]; });
      const h = bfOdHours(e.hours);
      if (h != null && (bfOdHours(t.hours) == null || h > bfOdHours(t.hours))) t.hours = e.hours;
    });
  };
  (data.jobs || []).forEach(j => add(j));
  // Zettel mit mehr Motoren zuerst (ein Zettel nur für den StB-Motor wird dann über die Nummer zugeordnet), sonst neueste zuerst
  const filled = s => (s.engines || []).filter(bfOdHasData).length;
  (data.sheets || []).filter(s => s.type === 'montage')
    .sort((a, b) => (filled(b) - filled(a)) || String((b.days && b.days[0] && b.days[0].date) || '').localeCompare(String((a.days && a.days[0] && a.days[0].date) || '')))
    .forEach(s => add(s));
  map.forEach(info => { info.engines = info.engines.filter(bfOdHasData); });
  return map;
}

// Einen Motor ergänzen; „MTU“ ist bei leeren Befunde-Motoren nur Vorgabe und darf ersetzt werden
function bfOdFillEngine(e, z) {
  let changed = false;
  const blank = !e.model && !e.number;
  ['name', 'model', 'number', 'hours'].forEach(f => { if (!e[f] && z[f]) { e[f] = z[f]; changed = true; } });
  if (z.make && e.make !== z.make && (!e.make || blank)) { e.make = z.make; changed = true; }
  if (blank && e.model) Object.assign(e, guessLayout(e.model)); // „16V 4000“ → V-Motor, 16 Zyl.
  return changed;
}

function bfOdFillOrder(order, info) {
  let changed = false;
  if (!order.customer && info.customer) { order.customer = info.customer; changed = true; }
  if (!order.vessel && info.vessel) { order.vessel = info.vessel; changed = true; }
  if (!info.engines.length) return changed;
  if (order.engines.every(e => !e.model && !e.number && !e.name)) {
    // noch keine Motordaten → alle Motoren aus dem Stundennachweis
    info.engines.forEach((z, i) => {
      if (!order.engines[i]) order.engines.push(newEngine());
      if (bfOdFillEngine(order.engines[i], z)) changed = true;
    });
  } else {
    info.engines.forEach((z, i) => {
      const j = bfOdMatch(order.engines, z, i);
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

// Alle Aufträge mit dem Stundennachweis abgleichen; true = etwas ergänzt
async function refreshFromZettel() {
  if (!appData) return false;
  const map = zettelOrderInfo(await readZettelData());
  let n = 0;
  appData.orders.forEach(o => {
    if (o.demo) return;
    const info = map.get(bfOdKey(o.orderNo));
    if (info && bfOdFillOrder(o, info)) { touchOrder(o); n++; }
  });
  if (n) {
    saveData(true);
    if (currentView === 'order') renderOrder();
    else if (currentView === 'orders' && typeof renderOrders === 'function') renderOrders();
  }
  return n > 0;
}
