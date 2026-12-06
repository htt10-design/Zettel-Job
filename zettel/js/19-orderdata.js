// =====================================================================
// 19-orderdata – Auftragsdaten überall gleich halten
// Kunde, Schiff, Einsatzland und Motoren (Bezeichnung, Fabrikat, Typ, Motornummer, Betriebsstunden)
// eines Auftrags werden zwischen Auftrag, Montagezetteln mit gleicher Auftragsnummer und
// dem Bereich Befunde (nur lesend; Befunde holt sich die Daten selbst über befunde/14-orderdata) abgeglichen.
//
// Regeln:
// - Jede Eingabe von Hand bekommt einen Zeitstempel je Feld (`odT` am Auftrag/Zettel bzw. am Motor, `odStamp`).
//   Die NEUESTE Eingabe gilt überall – so kommen auch Korrekturen (z.B. falsche Motornummer) überall an.
// - Felder ohne Zeitstempel (ältere Daten) werden nur in leere Felder übernommen.
// - Motoren tragen eine gemeinsame Kennung `eid` (wird hier vergeben und von Befunde übernommen) – so bleibt die
//   Zuordnung auch nach einer korrigierten Motornummer erhalten. Sonst: Motornummer, Bezeichnung, Position.
// - Vom Kunden unterschriebene Zettel bleiben unverändert; Büro ändert keine Zettel, Monteur nur eigene.
//   Betriebsstunden in Zetteln sind der Stand dieses Tages und werden nur gefüllt, nie überschrieben.
// - Auftrag nur in Befunde angelegt (offen, letzte 90 Tage) → Auftrag im Stundennachweis wird angelegt (`fromBefunde`);
//   gelöschte merkt sich `appData.odSkip`, damit sie nicht wiederkommen.
// =====================================================================

const OD_HEAD_KEYS = ['customer', 'vessel', 'country'];
const OD_ENGINE_KEYS = ['name', 'make', 'model', 'number'];

const odKey = no => String(no || '').trim().toLowerCase();
// Motornummer/Bezeichnung ohne Leerzeichen, Striche, Punkte („5362 001-234“ = „5362001234“)
const odNum = v => String(v || '').toLowerCase().replace(/[^a-z0-9äöü]/g, '');
const odT = (x, k) => (x && x.odT && x.odT[k]) || '';

// Betriebsstunden als Zahl ("15.120" / "15120 h" / "15120,5" → 15120 / 15120,5)
function odHours(v) {
  const s = String(v || '').replace(/\s|h|bh/gi, '');
  if (!s) return null;
  const n = parseFloat(s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return isNaN(n) ? null : n;
}

// Eingabe von Hand: Zeitstempel für das Feld setzen (bind = 'customer' | 'engines.1.number' …)
function odStamp(obj, bind) {
  const now = new Date().toISOString();
  let m = /^(customer|vessel|country)$/.exec(bind);
  if (m) { obj.odT = Object.assign({}, obj.odT, { [m[1]]: now }); return; }
  m = /^engines\.(\d+)\.(name|make|model|number|hours)$/.exec(bind);
  if (m && obj.engines && obj.engines[+m[1]]) {
    const e = obj.engines[+m[1]];
    e.odT = Object.assign({}, e.odT, { [m[2]]: now });
  }
}

// Gegenstück eines Motors in einer Liste: gleiche Kennung, gleiche Motornummer, gleiche Bezeichnung (BB/StB …),
// sonst gleiche Position, sofern dort keine andere Motornummer steht (Bezeichnungen sind Freitext und sperren nicht).
// -1 = kein Gegenstück
function odMatchEngine(list, src, i) {
  if (src.eid) {
    const j = list.findIndex(e => e && e.eid === src.eid);
    if (j >= 0) return j;
  }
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
      OD_ENGINE_KEYS.concat('hours').forEach(k => { if ((!t[k] && s[k]) || (s[k] && odT(s, k) > odT(t, k))) { t[k] = s[k]; if (odT(s, k)) t.odT = Object.assign({}, t.odT, { [k]: odT(s, k) }); } });
      if (!t.eid && s.eid) t.eid = s.eid;
      list.splice(b, 1);
      changed = true;
    }
  }
  return changed;
}

// Wert aus einer Quelle in den Gesamtstand übernehmen: leer → füllen; neuerer Zeitstempel → ersetzen
function odTake(info, src, k) {
  const v = src[k];
  if (!v) return;
  const t = odT(src, k);
  if (!info[k] || t > odT(info, k)) {
    info[k] = v;
    if (t) info.odT = Object.assign({}, info.odT, { [k]: t });
  }
}

// Wert aus dem Gesamtstand in ein Ziel schreiben (gleiche Regel); true = geändert
function odPut(target, info, k) {
  const v = info[k];
  if (!v || target[k] === v) return false;
  if (target[k] && !(odT(info, k) > odT(target, k))) return false;
  target[k] = v;
  if (odT(info, k)) target.odT = Object.assign({}, target.odT, { [k]: odT(info, k) });
  return true;
}

// Betriebsstunden in den Gesamtstand: neuester Zeitstempel gewinnt, ohne Zeitstempel der höchste Stand
function odTakeHours(ie, e) {
  const h = odHours(e.hours);
  if (h == null) return;
  const t = odT(e, 'hours'), cur = odT(ie, 'hours');
  if (t || cur) {
    if (t > cur) { ie.hours = e.hours; ie.odT = Object.assign({}, ie.odT, { hours: t }); }
    return;
  }
  const c = odHours(ie.hours);
  if (c == null || h > c) ie.hours = e.hours;
}

// Motoren einer Quelle in den Gesamtstand übernehmen
function odTakeEngines(info, engines) {
  (engines || []).forEach((e, i) => {
    if (!engineHasData(e)) return;
    let j = odMatchEngine(info.engines, e, i);
    if (j < 0) {
      // nur anhängen, wenn die Quelle mehr Motoren hat – unklare Motoren nicht doppelt anlegen
      if (i < info.engines.length || info.engines.length >= 4) return;
      info.engines.push({ odT: {} });
      j = info.engines.length - 1;
    }
    const ie = info.engines[j];
    if (!ie.eid && e.eid) ie.eid = e.eid;
    OD_ENGINE_KEYS.forEach(k => odTake(ie, e, k));
    odTakeHours(ie, e);
  });
}

// Gesamtstand in die Motoren eines Ziels schreiben.
// opts.grow: fehlende Motoren anhängen · opts.sheet: Betriebsstunden nur füllen (Tagesstand)
function odPutEngines(target, info, opts) {
  let changed = false;
  if (!Array.isArray(target.engines)) target.engines = [];
  if (!target.engines.some(engineHasData)) {
    // noch keine Motordaten → alle Motoren übernehmen
    if (!info.engines.length) return false;
    target.engines = info.engines.map(ie => ({ name: '', make: '', model: '', number: '', hours: '' }));
    changed = true;
  }
  info.engines.forEach((ie, n) => {
    let j = odMatchEngine(target.engines, ie, n);
    if (j < 0) {
      if (!opts.grow || n < target.engines.length || target.engines.length >= 4) return;
      target.engines.push({ name: '', make: '', model: '', number: '', hours: '' });
      j = target.engines.length - 1;
      changed = true;
    }
    const t = target.engines[j];
    if (ie.eid && t.eid !== ie.eid) { t.eid = ie.eid; changed = true; }
    OD_ENGINE_KEYS.forEach(k => { if (odPut(t, ie, k)) changed = true; });
    if (ie.hours && t.hours !== ie.hours) {
      if (opts.sheet) { if (!t.hours) { t.hours = ie.hours; changed = true; } }
      else if (!t.hours || odT(ie, 'hours') > odT(t, 'hours') || (!odT(ie, 'hours') && !odT(t, 'hours') && odHours(ie.hours) > odHours(t.hours))) {
        t.hours = ie.hours;
        if (odT(ie, 'hours')) t.odT = Object.assign({}, t.odT, { hours: odT(ie, 'hours') });
        changed = true;
      }
    }
  });
  return changed;
}

// Leere/ältere Motorfelder eines Ziels aus einer Motorliste füllen (neuer Zettel aus Auftrag, fillFromOrder …)
function odFillEngines(target, source, opts = {}) {
  const info = { engines: [] };
  odTakeEngines(info, source);
  return odPutEngines(target, info, { grow: !!opts.grow, sheet: true });
}

// Auftrag aus Befunde (nur gelesen) mit gleicher Auftragsnummer
function odBefundeOrder(no) {
  const k = odKey(no);
  if (!k || typeof befundeCache === 'undefined' || !befundeCache) return null;
  const o = befundeCache.orders.find(x => !x.demo && odKey(x.orderNo) === k);
  if (!o) return null;
  // Befunde setzt bei leeren Motoren „MTU“ vor → nur Motoren mit Typ, Nummer oder Bezeichnung zählen
  const engines = (o.engines || []).map(e => (e && (e.model || e.number || e.name))
    ? { name: e.name || '', make: e.make || '', model: e.model || '', number: e.number || '', hours: e.hours || '', eid: e.eid || '', odT: e.odT || {} } : {});
  return { customer: o.customer || '', vessel: o.vessel || '', odT: o.odT || {}, engines };
}

// Einen Auftrag abgleichen. Ergebnis: Anzahl geänderter Einträge (Auftrag/Zettel)
function syncOrderData(no) {
  if (!odKey(no)) return 0;
  const job = jobForOrder(no);
  const sheets = orderSheets(no); // Montagezettel, älteste zuerst
  const bf = odBefundeOrder(no);
  const now = new Date().toISOString();
  let n = 0;
  if (job && odDedupeEngines(job.engines)) { job.updatedAt = now; n++; }

  // 1) Gesamtstand: Auftrag, dann Zettel (neueste zuerst) und Befunde – die mit mehr Motoren zuerst,
  //    damit ein Zettel, der nur einen von zwei Motoren nennt (z.B. nur StB), über die Nummer richtig landet
  const info = { customer: '', vessel: '', country: '', odT: {}, engines: [] };
  const filled = x => (x.engines || []).filter(engineHasData).length;
  const rest = [...sheets.slice().reverse(), bf].filter(Boolean).map((x, i) => [x, i])
    .sort((a, b) => (filled(b[0]) - filled(a[0])) || a[1] - b[1]).map(x => x[0]);
  [job, ...rest].filter(Boolean).forEach(src => {
    OD_HEAD_KEYS.forEach(k => odTake(info, src, k));
    odTakeEngines(info, src.engines);
  });
  // gemeinsame Kennung für jeden Motor
  info.engines.forEach(ie => { if (!ie.eid) ie.eid = 'e' + uid(); });

  // 2) Auftrag: alles übernehmen, fehlende Motoren anhängen
  if (job) {
    let c = false;
    OD_HEAD_KEYS.forEach(k => { if (odPut(job, info, k)) c = true; });
    if (odPutEngines(job, info, { grow: true })) c = true;
    if (c) { job.updatedAt = now; n++; }
  }
  // 3) Zettel: nur offene, eigene (Monteur); Büro verändert keine Zettel
  if (!isOffice()) sheets.forEach(s => {
    if (isSigned(s) || !isOwnSheet(s)) return;
    let c = false;
    OD_HEAD_KEYS.forEach(k => { if (odPut(s, info, k)) c = true; });
    if (odPutEngines(s, info, { sheet: true })) c = true;
    if (c) { s.updatedAt = now; n++; }
  });
  return n;
}

// Aufträge, die es nur in Befunde gibt, im Stundennachweis anlegen
function odCreateJobsFromBefunde() {
  if (typeof befundeCache === 'undefined' || !befundeCache || (typeof isDemo === 'function' && isDemo())) return 0;
  const skip = new Set((appData.odSkip || []).map(odKey));
  const since = new Date(Date.now() - 90 * 864e5).toISOString();
  let n = 0;
  befundeCache.orders.forEach(o => {
    const k = odKey(o.orderNo);
    if (!k || o.demo || o.status === 'fertig' || skip.has(k) || jobForOrder(o.orderNo)) return;
    if ((o.updated || o.created || '') < since) return;
    appData.jobs.push({
      id: uid(), createdAt: new Date().toISOString(),
      createdBy: (isOffice() ? appData.settings.officeName : appData.settings.name) || '',
      orderNo: o.orderNo, customer: '', vessel: '', engines: [{}], description: o.reason || '', files: [],
      status: 'offen', kind: 'montage',
      assigned: !isOffice() && appData.settings.name ? [appData.settings.name] : [],
      planFrom: '', planTo: '', slots: [], fromBefunde: o.id
    });
    n++;
  });
  return n;
}

// Gelöschter Auftrag soll nicht aus Befunde wiederkommen
function odForgetJob(job) {
  if (!job || !job.orderNo) return;
  appData.odSkip = [...new Set([...(appData.odSkip || []), odKey(job.orderNo)])];
}

// Alle Aufträge abgleichen (Start, nach dem Abgleich mit dem Server)
function syncAllOrderData() {
  if (!appData || !appData.role) return 0;
  let n = odCreateJobsFromBefunde();
  const seen = new Set();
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
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return; // nicht mitten in einer Eingabe neu zeichnen
  if (currentView === 'job' && typeof renderJob === 'function') renderJob();
  else if (currentView === 'jobs' && typeof renderJobs === 'function') renderJobs();
  else if (currentView === 'sheets' && typeof renderSheetList === 'function') renderSheetList();
}

// Nach einer Eingabe (Zettel oder Auftrag) die anderen Stellen nachziehen
function orderDataChanged(no) {
  if (syncOrderData(no)) saveData();
}
