// Test: Auftragsdaten (Kunde, Schiff, Motoren) werden überall übernommen –
// Auftrag ↔ Montagezettel im Stundennachweis und Stundennachweis ↔ Befunde (gleiches Gerät/Browser).
// Aufruf: node tools/orderdata-test.js
const http = require('http');
const fs = require('fs');
const path = require('path');
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = require(path.join(require('child_process').execSync('npm root -g').toString().trim(), 'playwright'))); }

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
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

  // ---------- Stundennachweis: Auftrag ↔ Zettel ----------
  await page.goto(base + '/zettel/index.html');
  await page.waitForFunction(() => typeof appData !== 'undefined' && appData);
  const r1 = await page.evaluate(async () => {
    closeModal();
    appData.role = 'tech';
    appData.settings.name = 'Max';
    const sheet = (date, extra) => normalizeSheet(Object.assign({ id: uid(), type: 'montage', orderNo: 'SR26/000300', worker: 'Max', customer: '', vessel: '', days: [{ date, entries: [] }], engines: [{}] }, extra));
    appData.jobs.push({ id: uid(), orderNo: 'SR26/000300', customer: 'Reederei Nord', vessel: '', engines: [{ make: 'MTU', model: '16V 4000 M63', number: '', hours: '' }, { make: 'MTU', model: '16V 4000 M63', number: '', hours: '' }], files: [], status: 'offen', kind: 'montage', assigned: ['Max'], slots: [] });
    const s1 = sheet('2026-12-01');
    const s2 = sheet('2026-12-02', { engines: [{ number: '5362001234', hours: '15.120' }] });
    const s3 = sheet('2026-11-30', { signCustomer: { img: 'data:image/png;base64,x' } });
    const s4 = sheet('2026-12-03', { worker: 'Anderer' });
    appData.sheets.push(s1, s2, s3, s4);
    syncAllOrderData();
    await saveData(true);
    const job = jobForOrder('SR26/000300');
    return { job: job.engines.map(e => e.number + '/' + e.hours), s1: [s1.customer, s1.engines.length, s1.engines[0].model, s1.engines[0].number, s1.engines[0].hours],
      s2: [s2.customer, s2.engines[0].model, s2.engines[0].hours], s3: [s3.customer, s3.engines[0].model || ''], s4: s4.customer, ids: [s1.id] };
  });
  check(r1.job[0] === '5362001234/15.120', 'Auftrag bekommt Motornummer und Betriebsstunden aus dem Zettel: ' + r1.job);
  check(r1.s1.join('|') === 'Reederei Nord|2|16V 4000 M63|5362001234|15.120', 'leerer Zettel bekommt Kunde, beide Motoren, Nummer und Betriebsstunden: ' + r1.s1);
  check(r1.s2.join('|') === 'Reederei Nord|16V 4000 M63|15.120', 'Zettel mit Nummer bekommt Kunde und Motortyp, eigene Betriebsstunden bleiben: ' + r1.s2);
  check(r1.s3.join('|') === '|', 'unterschriebener Zettel bleibt unverändert: ' + r1.s3);
  check(r1.s4 === '', 'Zettel eines anderen Monteurs bleibt unverändert');

  // Eingabe im Zettel-Editor → Auftrag (Schiff) und höhere Betriebsstunden
  await page.evaluate(id => openEditor(id), r1.ids[0]);
  await page.waitForSelector('[data-bind="vessel"]');
  await page.fill('[data-bind="vessel"]', 'MS Möwe');
  await page.$eval('[data-bind="vessel"]', el => el.dispatchEvent(new Event('change', { bubbles: true })));
  await page.fill('[data-bind="engines.0.hours"]', '15200');
  await page.$eval('[data-bind="engines.0.hours"]', el => el.dispatchEvent(new Event('change', { bubbles: true })));
  const r2 = await page.evaluate(() => { const j = jobForOrder('SR26/000300'); const s2 = appData.sheets.find(s => s.days[0].date === '2026-12-02'); return [j.vessel, j.engines[0].hours, s2.vessel, s2.engines[0].hours]; });
  check(r2.join('|') === 'MS Möwe|15200|MS Möwe|15.120', 'Editor: Schiff → Auftrag + anderer Zettel, Auftrag zeigt höchsten BH-Stand, eingetragene BH bleiben: ' + r2);

  // Eingabe im Auftrag → Zettel
  await page.evaluate(() => { openJob(jobForOrder('SR26/000300').id, true); });
  await page.waitForSelector('#job-body [data-bind="engines.1.number"]');
  await page.fill('#job-body [data-bind="engines.1.number"]', '5362009999');
  await page.$eval('#job-body [data-bind="engines.1.number"]', el => el.dispatchEvent(new Event('change', { bubbles: true })));
  const r3 = await page.evaluate(() => appData.sheets.find(s => s.days[0].date === '2026-12-01').engines[1].number);
  check(r3 === '5362009999', 'Auftrag: Motornummer → offene Zettel: ' + r3);
  // Zweiter Auftrag nur im Stundennachweis, Motordaten kommen später aus Befunde
  await page.evaluate(async () => {
    appData.jobs.push({ id: uid(), orderNo: 'SR26/000301', customer: '', vessel: 'MS Hai', engines: [{}], files: [], status: 'offen', kind: 'montage', assigned: [], slots: [] });
    await saveData(true);
  });
  await page.waitForTimeout(300);

  // ---------- Befunde ← Stundennachweis ----------
  await page.goto(base + '/befunde/index.html');
  await page.waitForFunction(() => typeof appData !== 'undefined' && appData && typeof refreshFromZettel === 'function');
  const r4 = await page.evaluate(async () => {
    closeModal && closeModal();
    const a = newOrder({ orderNo: 'sr26/000300' });               // leer, Kleinschreibung
    const b = newOrder({ orderNo: 'SR26/000301', engines: [Object.assign(newEngine(), { make: 'MAN', model: '12V 175D', number: 'BF-777', hours: '8000', power: '3000' })] });
    const c = newOrder({ orderNo: 'SR26/000300X', customer: 'Fremd' }); // andere Nummer
    await refreshFromZettel();
    const e = a.engines;
    return { a: [a.customer, a.vessel, e.length, e[0].make, e[0].model, e[0].number, e[0].hours, e[0].layout, e[0].cylinders, e[1] && e[1].number],
      b: [b.customer, b.vessel, b.engines[0].number, b.engines[0].hours], c: c.vessel };
  });
  check(r4.a.join('|') === 'Reederei Nord|MS Möwe|2|MTU|16V 4000 M63|5362001234|15200|V|16|5362009999', 'Befunde-Auftrag bekommt Kunde, Schiff, beide Motoren inkl. BH: ' + r4.a);
  check(r4.b.join('|') === '|MS Hai|BF-777|8000', 'Befunde: vorhandene Motordaten bleiben, Schiff ergänzt: ' + r4.b);
  check(r4.c === '', 'Befunde: andere Auftragsnummer bleibt unberührt');
  await page.evaluate(() => saveData(true));
  await page.waitForTimeout(300);

  // ---------- Stundennachweis ← Befunde ----------
  await page.goto(base + '/zettel/index.html');
  await page.waitForFunction(() => typeof appData !== 'undefined' && appData && appData.jobs.length);
  await page.waitForFunction(() => { const j = jobForOrder('SR26/000301'); return j && j.engines[0].number; }, null, { timeout: 5000 }).catch(() => {});
  const r5 = await page.evaluate(() => { const e = jobForOrder('SR26/000301').engines[0]; return [e.make, e.model, e.number, e.hours]; });
  check(r5.join('|') === 'MAN|12V 175D|BF-777|8000', 'Stundennachweis-Auftrag bekommt Motordaten aus Befunde: ' + r5);

  // Gleiche Motornummer in anderer Schreibweise / Zettel nur mit einem Motor → keine doppelten Motoren
  const r7 = await page.evaluate(() => {
    appData.role = 'tech';
    const eng = (x) => Object.assign({ name: '', make: '', model: '', number: '', hours: '' }, x);
    appData.jobs.push({ id: uid(), orderNo: 'SR26/000302', customer: 'Reederei Süd', vessel: '', engines: [eng({ make: 'MTU', model: '12V 2000' }), eng({ make: 'MTU', model: '12V 2000' })], files: [], status: 'offen', kind: 'montage', assigned: ['Max'], slots: [] });
    const sh = (date, engines) => normalizeSheet({ id: uid(), type: 'montage', orderNo: 'SR26/000302', worker: 'Max', days: [{ date, entries: [] }], engines });
    appData.sheets.push(sh('2026-12-05', [eng({ number: '5362 001-234' }), eng({ number: '5362-009999' })]));
    appData.sheets.push(sh('2026-12-06', [eng({ number: '5362009999', hours: '9100' })])); // nur StB-Motor eingetragen
    befundeCache = { orders: [{ orderNo: 'SR26/000302', customer: '', vessel: 'MS Hecht', engines: [
      { name: 'BB-Motor', make: 'MTU', model: '12V 2000', number: '5362001234', hours: '9000' },
      { name: 'StB-Motor', make: 'MTU', model: '12V 2000', number: '5362009999', hours: '9050' }] }] };
    syncOrderData('SR26/000302');
    syncOrderData('SR26/000302');
    const j = jobForOrder('SR26/000302');
    // Altbestand: Auftrag mit doppelt angehängten Motoren wird aufgeräumt
    appData.jobs.push({ id: uid(), orderNo: 'SR26/000303', customer: '', vessel: '', engines: [eng({ number: '111 222' }), eng({ number: '333' }), eng({ number: '111222', hours: '500' }), eng({ number: '333', model: 'X' })], files: [], status: 'offen', kind: 'montage', assigned: [], slots: [] });
    syncOrderData('SR26/000303');
    const k = jobForOrder('SR26/000303');
    return { n: j.engines.length, e: j.engines.map(e => [e.name, e.number, e.hours].join('/')), v: j.vessel, k: k.engines.map(e => [e.number, e.model, e.hours].join('/')) };
  });
  check(r7.n === 2 && r7.v === 'MS Hecht', 'abweichende Schreibweise der Motornummer → weiter 2 Motoren: ' + r7.e);
  check(r7.e[0] === 'BB-Motor/5362 001-234/9000' && r7.e[1] === 'StB-Motor/5362-009999/9100', 'Bezeichnung und höchster BH-Stand je Motor übernommen: ' + r7.e);
  check(r7.k.join('|') === '111 222//500|333/X/', 'doppelte Motoren im Auftrag zusammengelegt: ' + r7.k);
  await page.evaluate(() => { befundeCache = null; });

  // Büro verändert keine Zettel
  const r6 = await page.evaluate(() => {
    appData.role = 'office';
    const s = normalizeSheet({ id: uid(), type: 'montage', orderNo: 'SR26/000301', worker: 'Max', days: [{ date: '2026-12-04', entries: [] }], engines: [{}] });
    appData.sheets.push(s);
    syncAllOrderData();
    return [s.vessel, s.engines[0].number || ''].join('|');
  });
  check(r6 === '|', 'Büro-Gerät verändert keine Zettel: ' + r6);

  // ---------- Bedienung wie echt: eintippen und sofort zur Startseite (Speichern darf nicht verloren gehen) ----------
  await page.evaluate(async () => {
    appData.role = 'tech';
    appData.jobs.push({ id: uid(), orderNo: 'SR26/000400', customer: '', vessel: '', engines: [{}], files: [], status: 'offen', kind: 'montage', assigned: ['Max'], slots: [] });
    await saveData(true);
  });
  await page.goto(base + '/befunde/index.html');
  await page.waitForFunction(() => typeof appData !== 'undefined' && appData && typeof openNewOrderModal === 'function');
  await page.evaluate(() => { closeModal && closeModal(); openNewOrderModal(); });
  await page.waitForSelector('#no-orderno');
  await page.fill('#no-orderno', '400');
  await page.fill('#no-customer', 'Reederei West');
  await page.click('.modal-actions .btn-primary');
  await page.waitForSelector('[data-bind="engines.0.model"]');
  await page.fill('[data-bind="vessel"]', 'MS Wal');
  await page.fill('[data-bind="engines.0.model"]', '16V 4000 M63');
  await page.fill('[data-bind="engines.0.number"]', '5362001111'); // Feld bleibt aktiv, direkt weg
  await page.click('#btn-home');
  await page.waitForURL(u => !/befunde/.test(String(u)));
  await page.goto(base + '/zettel/index.html');
  await page.waitForFunction(() => typeof appData !== 'undefined' && appData && appData.jobs.length);
  await page.waitForFunction(() => { const j = jobForOrder('SR26/000400'); return j && j.engines[0] && j.engines[0].number; }, null, { timeout: 5000 }).catch(() => {});
  const r8 = await page.evaluate(() => { const j = jobForOrder('SR26/000400'); return [j.customer, j.vessel, j.engines[0].model, j.engines[0].number]; });
  check(r8.join('|') === 'Reederei West|MS Wal|16V 4000 M63|5362001111', 'Befunde eintippen + sofort Startseite → Stundennachweis-Auftrag komplett: ' + r8);

  // Gegenrichtung: im Auftrag (Stundennachweis) eintippen, sofort weg → Befunde hat es
  await page.evaluate(() => { closeModal && closeModal(); openJob(jobForOrder('SR26/000400').id, true); });
  await page.waitForSelector('#job-body [data-bind="engines.0.hours"]');
  await page.fill('#job-body [data-bind="engines.0.hours"]', '12345');
  await page.click('#btn-home');
  await page.waitForURL(u => !/zettel/.test(String(u)));
  await page.goto(base + '/befunde/index.html');
  await page.waitForFunction(() => typeof appData !== 'undefined' && appData && appData.orders.length);
  await page.waitForFunction(() => { const o = appData.orders.find(x => x.orderNo === 'SR26/000400'); return o && o.engines[0].hours; }, null, { timeout: 5000 }).catch(() => {});
  const r9 = await page.evaluate(() => appData.orders.find(x => x.orderNo === 'SR26/000400').engines[0].hours);
  check(r9 === '12345', 'Stundennachweis eintippen + sofort Startseite → Befunde hat Betriebsstunden: ' + r9);

  await browser.close();
  server.close();
  if (errors.length) { console.error('\nFEHLER:\n' + errors.join('\n')); process.exit(1); }
  console.log('\nOK – Auftragsdaten werden überall übernommen.');
})();
