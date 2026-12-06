// Test: Auftragsdaten über alle Eingabewege gleich halten (Stundennachweis-Auftrag, Montagezettel, Befunde-Auftrag),
// mit echter Bedienung (eintippen, Seite wechseln) – auch Korrekturen, gelöschte Aufträge, kein Hin-und-Her.
// Aufruf: node tools/orderdata-flows-test.js
const http = require('http');
const fs = require('fs');
const path = require('path');
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = require(path.join(require('child_process').execSync('npm root -g').toString().trim(), 'playwright'))); }

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

const errors = [];
const check = (ok, msg) => { if (!ok) errors.push(msg); console.log((ok ? '✓ ' : '✗ ') + msg); };

(async () => {
  await new Promise(r => server.listen(0, r));
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(() => { navigator.serviceWorker && (navigator.serviceWorker.register = () => Promise.resolve()); });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('JS: ' + e.message));
  page.on('dialog', d => d.accept());

  const zettel = async () => {
    await page.goto(base + '/zettel/index.html');
    await page.waitForFunction(() => typeof appData !== 'undefined' && appData && typeof syncOrderData === 'function');
    await page.waitForTimeout(400); // refreshOrderData (Befunde lesen) läuft beim Start
    await page.evaluate(() => typeof closeModal === 'function' && closeModal());
  };
  const befunde = async () => {
    await page.goto(base + '/befunde/index.html');
    await page.waitForFunction(() => typeof appData !== 'undefined' && appData && typeof refreshFromZettel === 'function');
    await page.waitForTimeout(400);
    await page.evaluate(() => typeof closeModal === 'function' && closeModal());
  };
  // Tippen wie ein Mensch: Feld antippen, Text, nächstes Feld (kein extra „change“)
  const type = async (sel, text) => { await page.click(sel); await page.fill(sel, text); };
  const home = async () => { await page.click('#btn-home'); await page.waitForURL(u => !/(zettel|befunde)\//.test(String(u))); };
  const job = no => page.evaluate(no => { const j = jobForOrder(no); return j && { customer: j.customer, vessel: j.vessel, engines: j.engines.map(e => [e.name || '', e.model || '', e.number || '', e.hours || ''].join('/')) }; }, no);
  const bfo = no => page.evaluate(no => { const o = appData.orders.find(x => x.orderNo === no); return o && { customer: o.customer, vessel: o.vessel, engines: o.engines.map(e => [e.name || '', e.model || '', e.number || '', e.hours || ''].join('/')) }; }, no);

  // ---------- Start: Monteur Max ----------
  await zettel();
  await page.evaluate(async () => { appData.role = 'tech'; appData.settings.name = 'Max'; await saveData(true); });

  // F1: Auftrag nur in Befunde angelegt → erscheint im Stundennachweis unter „Aufträge“ mit allen Daten
  await befunde();
  await page.evaluate(() => openNewOrderModal());
  await page.waitForSelector('#no-orderno');
  await type('#no-orderno', '501');
  await type('#no-customer', 'Reederei Ost');
  await type('#no-vessel', 'MS Delphin');
  await page.click('.modal-actions .btn-primary');
  await page.waitForSelector('[data-bind="engines.0.model"]');
  await page.click('button:has-text("weiteren Motor")');
  await page.waitForSelector('[data-bind="engines.1.model"]');
  await type('[data-bind="engines.0.name"]', 'BB-Motor');
  await type('[data-bind="engines.0.model"]', '12V 4000 M53');
  await type('[data-bind="engines.0.number"]', '5361000001');
  await type('[data-bind="engines.0.hours"]', '20000');
  await type('[data-bind="engines.1.name"]', 'StB-Motor');
  await type('[data-bind="engines.1.model"]', '12V 4000 M53');
  await type('[data-bind="engines.1.number"]', '5361000002');
  await home();
  await zettel();
  let j = await job('SR26/000501');
  check(j && j.customer === 'Reederei Ost' && j.vessel === 'MS Delphin', 'F1 Auftrag nur in Befunde → im Stundennachweis angelegt mit Kunde/Schiff: ' + JSON.stringify(j));
  check(j && j.engines.join('|') === 'BB-Motor/12V 4000 M53/5361000001/20000|StB-Motor/12V 4000 M53/5361000002/', 'F1 beide Motoren mit Bezeichnung/Typ/Nummer/BH: ' + (j && j.engines));
  await page.evaluate(() => showView('jobs'));
  const listed = await page.evaluate(() => document.getElementById('view-jobs').textContent.includes('SR26/000501'));
  check(listed, 'F1 Auftrag steht im Reiter „Aufträge“');

  // F2: Zettel für den Auftrag anlegen (aus Auftrag), BH im Zettel eintragen → Auftrag + Befunde
  const sheetId = await page.evaluate(() => { createSheetFromJob(jobForOrder('SR26/000501').id, 'montage'); return getActiveSheet().id; });
  await page.waitForSelector('#editor-body [data-bind="engines.1.hours"]');
  const sh = await page.evaluate(() => { const s = getActiveSheet(); return [s.customer, s.vessel, s.engines.map(e => e.number + '/' + e.hours).join('|')]; });
  check(sh.join('#') === 'Reederei Ost#MS Delphin#5361000001/20000|5361000002/', 'F2 neuer Zettel aus Auftrag hat alle Daten: ' + sh.join('#'));
  await type('#editor-body [data-bind="engines.1.hours"]', '19500');
  await home();
  await zettel();
  j = await job('SR26/000501');
  check(j.engines[1].endsWith('/19500'), 'F2 BH aus dem Zettel → Auftrag: ' + j.engines);
  await befunde();
  let o = await bfo('SR26/000501');
  check(o.engines[1].endsWith('/19500'), 'F2 BH aus dem Zettel → Befunde: ' + o.engines);

  // F3: Korrektur in Befunde (Kunde, Motornummer) → Auftrag und offener Zettel werden korrigiert
  await page.evaluate(() => openOrder(appData.orders.find(x => x.orderNo === 'SR26/000501').id));
  await page.waitForSelector('[data-bind="engines.0.number"]');
  await page.evaluate(() => document.querySelectorAll('#order-body details').forEach(d => { d.open = true; }));
  await type('[data-bind="customer"]', 'Reederei Ost GmbH');
  await type('[data-bind="engines.0.number"]', '5361000011');
  await home();
  await zettel();
  j = await job('SR26/000501');
  const s3 = await page.evaluate(id => { const s = appData.sheets.find(x => x.id === id); return [s.customer, s.engines[0].number]; }, sheetId);
  check(j.customer === 'Reederei Ost GmbH' && j.engines[0].includes('/5361000011/') && j.engines.length === 2, 'F3 Korrektur in Befunde → Auftrag (Kunde, Motornummer, weiter 2 Motoren): ' + JSON.stringify(j));
  check(s3.join('|') === 'Reederei Ost GmbH|5361000011', 'F3 Korrektur in Befunde → offener Zettel: ' + s3);

  // F4: Korrektur im Stundennachweis-Auftrag (Schiff, Typ) → Befunde und Zettel
  await page.evaluate(() => openJob(jobForOrder('SR26/000501').id, true));
  await page.waitForSelector('#job-body [data-bind="vessel"]');
  await type('#job-body [data-bind="vessel"]', 'MS Delfin');
  await type('#job-body [data-bind="engines.1.model"]', '12V 4000 M63');
  await home();
  await befunde();
  o = await bfo('SR26/000501');
  check(o.vessel === 'MS Delfin' && o.engines[1].startsWith('StB-Motor/12V 4000 M63/5361000002'), 'F4 Korrektur im Auftrag → Befunde: ' + JSON.stringify(o));
  await zettel();
  const s4 = await page.evaluate(id => { const s = appData.sheets.find(x => x.id === id); return [s.vessel, s.engines[1].model]; }, sheetId);
  check(s4.join('|') === 'MS Delfin|12V 4000 M63', 'F4 Korrektur im Auftrag → offener Zettel: ' + s4);

  // F5: Unterschriebener Zettel bleibt, wie er ist
  await page.evaluate(async id => { const s = appData.sheets.find(x => x.id === id); s.signCustomer = { img: 'data:image/png;base64,x' }; await saveData(true); }, sheetId);
  await page.evaluate(() => openJob(jobForOrder('SR26/000501').id, true));
  await page.waitForSelector('#job-body [data-bind="vessel"]');
  await type('#job-body [data-bind="vessel"]', 'MS Delfin II');
  await page.press('#job-body [data-bind="vessel"]', 'Tab');
  const s5 = await page.evaluate(id => appData.sheets.find(x => x.id === id).vessel, sheetId);
  check(s5 === 'MS Delfin', 'F5 unterschriebener Zettel bleibt unverändert: ' + s5);

  // F6: Auftrag im Stundennachweis zuerst, danach in Befunde mit gleicher Nummer neu anlegen → sofort gefüllt
  await page.evaluate(() => { createJob(); });
  await page.waitForSelector('#job-body [data-bind="orderNo"]');
  await type('#job-body [data-bind="orderNo"]', '502');
  await type('#job-body [data-bind="customer"]', 'Fischerei Nord');
  await type('#job-body [data-bind="engines.0.model"]', '8V 2000 M72');
  await type('#job-body [data-bind="engines.0.number"]', '777-888');
  await home();
  await befunde();
  await page.evaluate(() => openNewOrderModal());
  await page.waitForSelector('#no-orderno');
  await type('#no-orderno', '502');
  await page.click('.modal-actions .btn-primary');
  await page.waitForFunction(() => { const o = appData.orders.find(x => x.orderNo === 'SR26/000502'); return o && o.customer; }, null, { timeout: 4000 }).catch(() => {});
  o = await bfo('SR26/000502');
  check(o && o.customer === 'Fischerei Nord' && o.engines[0] === '/8V 2000 M72/777-888/', 'F6 neuer Befunde-Auftrag mit bekannter Nummer sofort gefüllt: ' + JSON.stringify(o));

  // F7: Auftragsnummer im Befunde-Auftrag nachträglich eintragen → sofort gefüllt
  await page.evaluate(() => { const o = newOrder({ orderNo: '' }); openOrder(o.id); });
  await page.waitForSelector('[data-bind="orderNo"]');
  await type('[data-bind="orderNo"]', '501');
  await page.press('[data-bind="orderNo"]', 'Tab');
  await page.waitForFunction(() => appData.orders.filter(x => x.orderNo === 'SR26/000501').length === 2 && appData.orders.filter(x => x.orderNo === 'SR26/000501').every(x => x.customer), null, { timeout: 4000 }).catch(() => {});
  const f7 = await page.evaluate(() => { const o = appData.orders.filter(x => x.orderNo === 'SR26/000501').pop(); return [o.customer, o.engines.length, o.engines.map(e => e.number).join(',')]; });
  check(f7.join('|') === 'Reederei Ost GmbH|2|5361000011,5361000002', 'F7 Auftragsnummer nachträglich → Daten sofort da: ' + f7);
  await page.evaluate(async () => { const o = appData.orders.filter(x => x.orderNo === 'SR26/000501').pop(); appData.orders = appData.orders.filter(x => x !== o); await saveData(true); });

  // F8: Kein Hin-und-Her: mehrmals hin und her wechseln ändert nichts mehr
  await zettel();
  const n1 = await page.evaluate(() => syncAllOrderData());
  const snapZ = await page.evaluate(() => JSON.stringify(appData.jobs.map(j => [j.orderNo, j.customer, j.vessel, j.engines])));
  await befunde();
  const nb = await page.evaluate(() => refreshFromZettel());
  await zettel();
  const n2 = await page.evaluate(() => syncAllOrderData());
  const snapZ2 = await page.evaluate(() => JSON.stringify(appData.jobs.map(j => [j.orderNo, j.customer, j.vessel, j.engines])));
  check(n1 === 0 && !nb && n2 === 0 && snapZ === snapZ2, `F8 stabil, keine weiteren Änderungen (${n1}/${nb}/${n2})`);

  // F9: gelöschter Auftrag kommt nicht aus Befunde zurück
  await page.evaluate(async () => { confirmDialog = async () => true; await deleteJob(jobForOrder('SR26/000501').id); }); // Rückfrage bestätigen
  await page.waitForTimeout(300);
  await zettel();
  check(!(await page.evaluate(() => !!jobForOrder('SR26/000501'))), 'F9 gelöschter Auftrag wird nicht neu angelegt');

  // F10: Büro: Auftrag wird abgeglichen, Zettel nicht verändert
  const f10 = await page.evaluate(() => {
    appData.role = 'office';
    const s = normalizeSheet({ id: uid(), type: 'montage', orderNo: 'SR26/000502', worker: 'Max', days: [{ date: todayISO(), entries: [] }], engines: [{ number: '777888', hours: '3000', odT: { hours: new Date().toISOString() } }] });
    appData.sheets.push(s);
    syncAllOrderData();
    const j = jobForOrder('SR26/000502');
    return [s.customer, j.engines.length, j.engines[0].hours];
  });
  check(f10.join('|') === '|1|3000', 'F10 Büro: Zettel unverändert, Auftrag bekommt BH (gleiche Nummer, andere Schreibweise, kein 2. Motor): ' + f10);

  await browser.close();
  server.close();
  if (errors.length) { console.error('\nFEHLER:\n' + errors.join('\n')); process.exit(1); }
  console.log('\nOK – Auftragsdaten sind über alle Eingabewege gleich.');
})();
