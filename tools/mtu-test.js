// Test des MTU-Decoders (mtu/): Karte, Richtwerte, Fehler, Militär, ähnliche Modelle, keine Datenbank anlegen,
// Motortypen aus den eigenen Aufträgen. Aufruf: node tools/mtu-test.js  → Screenshots in .smoke/mtu/
const http = require('http');
const fs = require('fs');
const path = require('path');
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = require(path.join(require('child_process').execSync('npm root -g').toString().trim(), 'playwright'))); }

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, '.smoke', 'mtu');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});
const assert = (c, msg, errors) => { if (!c) errors.push('ASSERT: ' + msg); };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  await new Promise(r => server.listen(0, r));
  const base = `http://localhost:${server.address().port}`;
  const errors = [];
  const browser = await chromium.launch();
  for (const [label, opts] of [['mobile', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }], ['desktop', { viewport: { width: 1100, height: 900 } }]]) {
    const ctx = await browser.newContext(opts);
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`${label}: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`${label} console: ${m.text()}`); });

    // 1) Direktlink, Datenblatt-Eintrag → Karte; Rechenwerte als Richtwert; keine Datenbank angelegt
    await page.goto(base + '/mtu/#12V4000M70');
    await page.waitForSelector('.mtu-card', { timeout: 5000 }).catch(() => errors.push(label + ': keine Karte'));
    const a = await page.evaluate(async () => ({
      title: document.querySelector('.mtu-head h2')?.textContent,
      text: document.querySelector('.mtu-card')?.textContent || '',
      rw: document.querySelectorAll('.mtu-card .rw-pill').length,
      dbs: indexedDB.databases ? (await indexedDB.databases()).map(d => d.name) : []
    }));
    assert(/12V 4000 M70/.test(a.title || ''), `${label}: Titel ${a.title}`, errors);
    assert(/Series 4000/.test(a.text) && /kW/.test(a.text) && /Bohrung/.test(a.text), `${label}: Karte mit Baureihe, Leistung, Bohrung`, errors);
    assert(a.rw > 0 && /Hubraum/.test(a.text), `${label}: Richtwerte gekennzeichnet (${a.rw})`, errors);
    assert(!a.dbs.length, `${label}: keine Datenbank angelegt (${a.dbs})`, errors);
    await page.screenshot({ path: path.join(OUT, `${label}-12v4000m70.png`), fullPage: true });

    // 2) Kleinschreibung/Leerzeichen; Modell mit Sicherheit „mittel“ → Leistung als Richtwert
    const mid = await page.evaluate(() => fetch('mtu-motoren.json').then(r => r.json()).then(d => d.modelle.find(m => m.sicherheit === 'mittel').bezeichnung));
    await page.fill('#mtu-input', mid.toLowerCase());
    await page.click('#mtu-form .btn');
    const b = await page.evaluate(() => [document.querySelector('.mtu-head h2')?.textContent, document.querySelector('.mtu-val')?.className, location.hash]);
    assert(b[0] === mid && /\brw\b/.test(b[1] || '') && b[2].length > 1, `${label}: „mittel“ → Leistung als Richtwert (${b})`, errors);

    // 3) Unbekannte Variante → ähnliche Modelle, Klick öffnet eines
    await page.fill('#mtu-input', '12V 4000 M99');
    await page.click('#mtu-form .btn');
    const sim = await page.$$('.mtu-card .pick');
    assert(sim.length > 0, `${label}: ähnliche Modelle`, errors);
    if (sim.length) await sim[0].click();
    const c = await page.evaluate(() => document.querySelector('.mtu-head h2')?.textContent);
    assert(c && c !== '12V 4000 M99', `${label}: ähnliches Modell geöffnet (${c})`, errors);

    // 4) Unsinn → Fehlermeldung; Militärmotor
    await page.fill('#mtu-input', 'Hallo');
    await page.click('#mtu-form .btn');
    assert(await page.$('.mtu-error'), `${label}: Fehlermeldung`, errors);
    await page.fill('#mtu-input', 'MT 883');
    await page.click('#mtu-form .btn');
    const mil = await page.evaluate(() => document.querySelector('.mtu-card')?.textContent || '');
    assert(/EuroPowerPack/.test(mil) && /Richtwert/.test(mil), `${label}: Militärmotor`, errors);

    // 5) Zuletzt-Liste
    const recent = await page.$$eval('#mtu-picks .pick', x => x.length);
    assert(recent >= 2, `${label}: Zuletzt-Liste (${recent})`, errors);

    // 6) Motortypen aus eigenen Aufträgen (Stundennachweis-Daten anlegen) + Dunkelmodus
    await page.evaluate(() => new Promise(res => {
      const r = indexedDB.open('zettel-job', 2);
      r.onupgradeneeded = () => { r.result.createObjectStore('store'); r.result.createObjectStore('files'); };
      r.onsuccess = () => {
        const tx = r.result.transaction('store', 'readwrite');
        tx.objectStore('store').put({ settings: { theme: 'dark' }, jobs: [{ orderNo: 'SR26/1', engines: [{ model: 'MTU 16V 2000 M96L' }, { model: 'Volvo D13' }] }], sheets: [] }, 'appData');
        tx.oncomplete = () => { r.result.close(); res(); };
      };
    }));
    await page.goto(base + '/');
    await page.goto(base + '/mtu/#16V2000M96L');
    await page.waitForSelector('.mtu-card');
    await page.waitForTimeout(300);
    const d = await page.evaluate(() => [document.documentElement.dataset.theme, document.getElementById('mtu-picks').textContent]);
    assert(d[0] === 'dark' && /16V 2000 M96L/.test(d[1]) && !/Volvo/.test(d[1]), `${label}: eigene Motortypen + Dunkelmodus (${d})`, errors);
    await page.screenshot({ path: path.join(OUT, `${label}-dunkel.png`), fullPage: true });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert(!overflow, `${label}: kein waagrechtes Scrollen`, errors);

    // 7) Vergleich: zwei Motoren vormerken, Tabelle, Entfernen, Direktlink
    await page.click('[data-cmp-toggle]');
    await page.fill('#mtu-input', '12V 4000 M70');
    await page.click('#mtu-form .btn');
    await page.click('.mtu-head [data-cmp-toggle]');
    const bar = await page.$eval('#mtu-cmpbar', el => [el.querySelectorAll('.cmp-chip').length, el.querySelector('[data-cmp-show]')?.disabled]);
    assert(bar[0] === 2 && bar[1] === false, `${label}: Vergleichsleiste (${bar})`, errors);
    await page.click('[data-cmp-show]');
    const cmp = await page.evaluate(() => [document.querySelectorAll('table.cmp thead th').length, document.querySelector('table.cmp')?.textContent || '', location.hash,
      document.querySelectorAll('table.cmp td.top').length, document.documentElement.scrollWidth > window.innerWidth + 1]);
    assert(cmp[0] === 3 && /Leistung/.test(cmp[1]) && /%/.test(cmp[1]) && /^#vergleich=/.test(cmp[2]) && cmp[3] > 0 && !cmp[4], `${label}: Vergleichstabelle (${cmp.slice(0, 1)}, ${cmp[2]}, top ${cmp[3]}, overflow ${cmp[4]})`, errors);
    await page.screenshot({ path: path.join(OUT, `${label}-vergleich.png`), fullPage: true });
    await page.click('table.cmp .cmp-x');
    const after = await page.evaluate(() => [document.querySelectorAll('#mtu-cmpbar .cmp-chip').length, !!document.querySelector('table.cmp')]);
    assert(after[0] === 1 && !after[1], `${label}: Entfernen (${after})`, errors);
    await page.goto(base + '/');
    await page.goto(base + '/mtu/#vergleich=12V4000M70,16V2000M96L,8V2000M72');
    await page.waitForSelector('table.cmp');
    const link = await page.$$eval('table.cmp thead th', x => x.length);
    assert(link === 4, `${label}: Direktlink Vergleich (${link})`, errors);

    // 8) Kachel auf der Startseite
    await page.goto(base + '/');
    assert(await page.$('a.tile[href="mtu/"]'), `${label}: Kachel auf der Startseite`, errors);
    await ctx.close();
  }
  await browser.close();
  server.close();
  if (errors.length) { console.log('FEHLER:\n' + errors.join('\n')); process.exit(1); }
  console.log('OK – MTU-Decoder: Karte, Richtwerte, Fehler, Militär, eigene Motortypen. Screenshots: ' + OUT);
})();
