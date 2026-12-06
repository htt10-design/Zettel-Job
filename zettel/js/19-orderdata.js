// =====================================================================
// 19-orderdata – Auftragsdaten überall gleich halten
// Kunde, Schiff und Motoren (Bezeichnung, Fabrikat, Typ, Motornummer, Betriebsstunden)
// eines Auftrags werden zwischen Auftrag, Montagezetteln mit gleicher Auftragsnummer und
// dem Bereich Befunde (nur lesend) abgeglichen.
// Regeln: nur LEERE Felder werden gefüllt, Eingetragenes wird nie überschrieben.
// Vom Kunden unterschriebene Zettel bleiben unverändert; Büro ändert keine Zettel,
// Monteur nur eigene. Betriebsstunden: gilt der höchste bekannte Stand; im Auftrag wird er
// nachgezogen, in Zetteln und Befunde nur in leere Felder eingetragen.
// =====================================================================

const OD_ENGINE_KEYS = ['name', 'make', 'model', 'number'];

const odKey = no => String(no || '').trim().toLowerCase();
// Motornummer/Bezeichnung ohne Leerzeichen, Striche, Punkte („5362 001-234“ = „5362001234“)
const odNum = v => String(v || '').toLowerCase().replace(/[^a-z0-9äöü]/g, '');

// Betriebsstunden als Zahl ("15.120" / "15120 h" / "15120,5" → 15120 / 15120,5)
function odHours(v) {
  const s = String(v || '').replace(/\s|h|bh/gi, '');
  if (!s) return null;
  const n = parseFloat(s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return isNaN(n) ? null : n;
}

// Gegenstück eines Motors in einer Liste: gleiche Motornummer, sonst gleiche Bezeichnung (BB/StB …),
// sonst gleiche Position, sofern dort keine andere Motornummer steht (Bezeichnungen sind Freitext und sperren nicht). -1 = kein Gegenstück
function odMatchEngine(list, src, i) {
  const num = odNum(src.number);
  if (num) {
    const j = list.findIndex(e => e && odNum(e.number) === num);
    if (j >= 0) return j;
  }
  const name = odNum(src.name);
  if (name) {
    const j = list.findIndex(e => e && odNum(e.name) === name && (!num || !odNum(e.number)));
    if (j >= 0) return j;
  }
  const t = list[i];
  if (t && (!num || !odNum(t.number))) return i;
  return -1;
}

// Doppelte Motoren (gleiche Motornummer) zusammenlegen – räumt Aufträge auf, bei denen früher
// durch unterschiedliche Schreibweise der Nummer Motoren doppelt angehängt wurden
function odDedupeEngines(list) {
  if (!Array.isArray(list)) return false;
  let changed = false;
  for (let a = 0; a < list.length; a++) {
    const num = odNum(list[a] && list[a].number);
    if (!num) continue;
    for (let b = list.length - 1; b > a; b--) {
      if (odNum(list[b] && list[b].number) !== num) continue;
      const t = list[a], s = list[b];
      OD_ENGINE_KEYS.forEach(k => { if (!t[k] && s[k]) t[k] = s[k]; });
      const hs = odHours(s.hours), ht = odHours(t.hours);
      if (hs != null && (ht == null || hs > ht)) t.hours = s.hours;
      list.splice(b, 1);
      changed = true;
    }
  }
  return changed;
}

// Leere Motorfelder in target.engines aus der Quelle füllen.
// opts.grow: fehlende Motoren anhängen (max. 4); opts.hours: leere Betriebsstunden mit füllen
function odFillEngines(target, source, opts = {}) {
  const src = (source || []).map((e, i) => [e, i]).filter(([e]) => engineHasData(e));
  if (!src.length) return false;
  if (!Array.isArray(target.engines) || !target.engines.some(engineHasData)) {
    target.engines = src.map(([e]) => ({
      name: e.name || '', make: e.make || '', model: e.model || '', number: e.number || '', hours: opts.hours ? (e.hours || '') : ''
    }));
    return true;
  }
  let changed = false;
  src.forEach(([s, i]) => {
    let j = odMatchEngine(target.engines, s, i);
    if (j < 0) {
      // Nur anhängen, wenn die Quelle mehr Motoren hat – ein Motor, der nicht eindeutig passt
      // (z.B. abweichende Nummer), wird übersprungen statt doppelt angelegt
      if (!opts.grow || i < target.engines.length || target.engines.length >= 4) return;
      target.engines.push({ name: '', make: '', model: '', number: '', hours: '' });
      j = target.engines.length - 1;
    }
    const t = target.engines[j];
    OD_ENGINE_KEYS.forEach(k => { if (!t[k] && s[k]) { t[k] = s[k]; changed = true; } });
    if (opts.hours && !t.hours && s.hours) { t.hours = s.hours; changed = true; }
  });
  return changed;
}

// Auftrag aus Befunde (nur gelesen) mit gleicher Auftragsnummer
function odBefundeOrder(no) {
  const k = odKey(no);
  if (!k || typeof befundeCache === 'undefined' || !befundeCache) return null;
  const o = befundeCache.orders.find(x => odKey(x.orderNo) === k);
  if (!o) return null;
  // Befunde setzt bei leeren Motoren „MTU“ vor → nur Motoren mit Typ oder Nummer zählen
  const engines = (o.engines || []).map(e => (e && (e.model || e.number))
    ? { name: e.name || '', make: e.make || '', model: e.model || '', number: e.number || '', hours: e.hours || '' } : {});
  return { customer: o.customer || '', vessel: o.vessel || '', engines };
}

// Einen Auftrag abgleichen. Ergebnis: Anzahl geänderter Einträge (Auftrag/Zettel)
function syncOrderData(no) {
  if (!odKey(no)) return 0;
  const job = jobForOrder(no);
  const sheets = orderSheets(no); // Montagezettel, älteste zuerst
  const bf = odBefundeOrder(no);
  // 1) Gesamtstand: Auftrag, dann Zettel (neueste zuerst), dann Befunde.
  // Für die Motoren zuerst die vollständigen Quellen (mehr Motoren), damit ein Zettel, der nur
  // einen von zwei Motoren nennt (z.B. nur StB), über die Motornummer richtig zugeordnet wird.
  const info = { customer: '', vessel: '', country: '', engines: [] };
  const filled = x => (x.engines || []).filter(engineHasData).length;
  [job, ...[...sheets.slice().reverse(), bf].filter(Boolean).map((x, n) => [x, n]).sort((a, b) => (filled(b[0]) - filled(a[0])) || a[1] - b[1]).map(x => x[0])].filter(Boolean).forEach(src => {
    if (!info.customer && src.customer) info.customer = src.customer;
    if (!info.vessel && src.vessel) info.vessel = src.vessel;
    if (!info.country && src.country) info.country = src.country;
    odFillEngines(info, src.engines, { grow: true });
  });
  // Betriebsstunden: höchster bekannter Stand je Motor
  [job, ...sheets, bf].filter(Boolean).forEach(src => (src.engines || []).forEach((e, i, all) => {
    const h = odHours(e && e.hours);
    const j = h == null ? -1 : odMatchEngine(info.engines, e, i);
    if (j < 0) return;
    const cur = odHours(info.engines[j].hours);
    if (cur == null || h > cur) info.engines[j].hours = e.hours;
  }));
  const now = new Date().toISOString();
  let n = 0;
  const fillHead = x => {
    let c = false;
    if (!x.customer && info.customer) { x.customer = info.customer; c = true; }
    if (!x.vessel && info.vessel) { x.vessel = info.vessel; c = true; }
    if (!x.country && info.country) { x.country = info.country; c = true; }
    return c;
  };
  // 2) Auftrag: alles Fehlende, Motoren anhängen, Betriebsstunden = höchster Stand
  if (job) {
    let c = odDedupeEngines(job.engines);
    if (fillHead(job)) c = true;
    if (odFillEngines(job, info.engines, { grow: true })) c = true;
    [...sheets, bf].filter(Boolean).forEach(src => (src.engines || []).forEach((e, i, all) => {
      const h = odHours(e && e.hours);
      if (h == null) return;
      const j = odMatchEngine(job.engines, e, i);
      if (j < 0) return;
      const cur = odHours(job.engines[j].hours);
      if (cur == null || h > cur) { job.engines[j].hours = e.hours; c = true; }
    }));
    if (c) { job.updatedAt = now; n++; }
  }
  // 3) Zettel: nur offene, eigene (Monteur); Büro verändert keine Zettel
  if (!isOffice()) sheets.forEach(s => {
    if (isSigned(s) || !isOwnSheet(s)) return;
    let c = fillHead(s);
    if (odFillEngines(s, info.engines, { grow: false, hours: true })) c = true;
    if (c) { s.updatedAt = now; n++; }
  });
  return n;
}

// Alle Aufträge abgleichen (Start, nach dem Abgleich mit dem Server)
function syncAllOrderData() {
  if (!appData || !appData.role) return 0;
  const seen = new Set();
  let n = 0;
  appData.jobs.map(j => j.orderNo).concat(appData.sheets.filter(s => s.type === 'montage').map(s => s.orderNo)).forEach(no => {
    const k = odKey(no);
    if (!k || seen.has(k)) return;
    seen.add(k);
    n += syncOrderData(no);
  });
  return n;
}

// Start: Befunde lesen, alles abgleichen, bei Änderungen speichern und neu zeichnen
async function refreshOrderData() {
  if (typeof loadBefundeData === 'function') await loadBefundeData(true);
  if (syncAllOrderData()) { saveData(true); rerenderOrderViews(); }
}

function rerenderOrderViews() {
  if (currentView === 'job' && typeof renderJob === 'function') renderJob();
  else if (currentView === 'jobs' && typeof renderJobs === 'function') renderJobs();
  else if (currentView === 'sheets' && typeof renderSheetList === 'function') renderSheetList();
}

// Nach einer Eingabe (Zettel oder Auftrag) die anderen Stellen nachziehen
function orderDataChanged(no) {
  if (syncOrderData(no)) saveData();
}
