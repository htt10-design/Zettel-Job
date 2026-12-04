// Test: Feiertage im Einsatzland → Soll 0, Stunden zählen als Überstunden.
// Aufruf: node tools/holiday-test.js  → Screenshot .smoke/holiday.png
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
  await page.goto(base + '/zettel/index.html');
  await page.waitForFunction(() => typeof appData !== 'undefined' && appData);

  // Rechnung
  const r1 = await page.evaluate(() => {
    closeModal();
    appData.role = 'tech';
    appData.settings.name = 'Max';
    const mk = (date, country, extra) => normalizeSheet(Object.assign({ id: uid(), type: 'montage', orderNo: 'SR26/000400', worker: 'Max', country,
      days: [{ date, entries: [{ from: '07:00', to: '15:00', code: 'AZ', desc: 'Arbeit' }] }], engines: [{}] }, extra));
    const es = mk('2026-10-12', 'ES');          // Fiesta Nacional (Montag)
    const de = mk('2026-10-05', '');            // normaler Montag in Deutschland
    const esNormal = mk('2026-10-13', 'ES');    // normaler Dienstag in Spanien
    appData.sheets.push(es, de, esNormal);
    const sp = s => { const x = daySplit(s, 0); return x.normal / 60 + '/' + x.ot / 60; };
    const out = { es: sp(es), de: sp(de), esNormal: sp(esNormal), info: dayInfo('2026-10-12').delta / 60, hol: (sheetHoliday(es, 0) || {}).name };
    es.days[0].holiday = false; out.off = sp(es);           // „gilt nicht für mich“
    delete es.days[0].holiday;
    esNormal.days[0].holiday = 'Fiesta local'; out.manual = sp(esNormal); // eigener Feiertag
    out.goodFriday = countryHolidayName('ES', '2027-03-26');
    out.id = es.id;
    return out;
  });
  check(r1.hol === 'Fiesta Nacional de España', 'Spanien 12.10.2026 = Feiertag: ' + r1.hol);
  check(r1.es === '0/8', 'Feiertag in Spanien: 8 h alles Überstunden: ' + r1.es);
  check(r1.info === 8, 'Überstundenkonto +8 h: ' + r1.info);
  check(r1.de === '8/0', 'Deutschland: normale Stunden: ' + r1.de);
  check(r1.off === '8/0', '„Gilt nicht für mich“ → normale Stunden: ' + r1.off);
  check(r1.manual === '0/8', 'eigener (regionaler) Feiertag → Überstunden: ' + r1.manual);
  check(r1.goodFriday === 'Viernes Santo', 'Karfreitag 2027 (beweglich) erkannt: ' + r1.goodFriday);

  // Oberfläche: Hinweis im Zettel, abschalten, Druck
  await page.evaluate(id => openEditor(id), r1.id);
  await page.waitForSelector('.holiday-bar');
  const bar = await page.textContent('.holiday-bar');
  check(/Feiertag in Spanien/.test(bar) && /Überstunden/.test(bar), 'Zettel zeigt Hinweis: ' + bar.replace(/\s+/g, ' ').trim());
  await page.$eval('.holiday-bar', el => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(600);
  fs.mkdirSync(path.join(ROOT, '.smoke'), { recursive: true });
  await page.screenshot({ path: path.join(ROOT, '.smoke', 'holiday.png') });
  const html = await page.evaluate(id => buildPrintHtml(appData.sheets.find(s => s.id === id)), r1.id).catch(e => 'ERR ' + e.message);
  check(/Feiertag: Fiesta Nacional/.test(html), 'Druck nennt den Feiertag');
  await page.click('.holiday-bar button');
  const after = await page.evaluate(id => [document.querySelector('.holiday-bar') ? 'bar' : '', appData.sheets.find(s => s.id === id).days[0].holiday].join('|'), r1.id);
  check(after === '|false', 'Knopf „Gilt nicht für mich“ schaltet ab: ' + after);

  // Auftrag mit Einsatzland → neuer Zettel übernimmt es
  const r2 = await page.evaluate(() => {
    const job = { id: uid(), orderNo: 'SR26/000401', customer: 'Naviera', vessel: 'MV Sol', country: 'ES', engines: [{}], files: [], status: 'offen', kind: 'montage', assigned: ['Max'], slots: [] };
    appData.jobs.push(job);
    createSheetFromJob(job.id, 'montage', null);
    return getActiveSheet().country;
  });
  check(r2 === 'ES', 'Zettel aus Auftrag übernimmt Einsatzland: ' + r2);

  await browser.close();
  server.close();
  if (errors.length) { console.error('\nFEHLER:\n' + errors.join('\n')); process.exit(1); }
  console.log('\nOK – Feiertage im Einsatzland werden als Überstunden gerechnet.');
})();
