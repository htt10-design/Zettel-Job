// Smoke-Test für Zettel-Job: startet einen lokalen Server, öffnet die App in
// Chromium (Handy + Desktop), legt Zettel an, prüft die Stundenrechnung,
// klickt alle Ansichten durch und meldet JS-Fehler. Screenshots → .smoke/
//
// Aufruf:  node tools/smoke-test.js [screenshot-ordner]
const http = require('http');
const fs = require('fs');
const path = require('path');

let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = require(path.join(require('child_process').execSync('npm root -g').toString().trim(), 'playwright'))); }

const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, '.smoke'));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

function assert(cond, msg, errors) { if (!cond) errors.push('ASSERT: ' + msg); }

(async () => {
  await new Promise(r => server.listen(0, r));
  const url = `http://localhost:${server.address().port}/zettel/index.html`;
  fs.mkdirSync(OUT, { recursive: true });
  const launchOpts = fs.existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {};
  const browser = await chromium.launch(launchOpts);
  const errors = [];

  for (const [label, viewport] of [['mobile', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 900 }]]) {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`[${label}] ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`[${label}] console: ${m.text()}`); });
    page.on('requestfailed', r => errors.push(`[${label}] request failed: ${r.url()}`));
    page.on('dialog', d => d.accept());

    await page.goto(url);
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT, `${label}-00-anmeldung.png`) });
    // Anmeldung als Servicetechniker
    await page.click('.type-btn >> nth=0');
    await page.fill('#login-name', 'Max Monteur');
    await page.click('#modal .btn-primary');
    await page.waitForTimeout(300);
    // Testdaten liegen in KW 45/2026 → Liste unabhängig vom heutigen Datum komplett zeigen
    await page.evaluate(() => { sheetRange = 'all'; homeShowList = true; renderSheetList(); });
    await page.screenshot({ path: path.join(OUT, `${label}-01-leer.png`) });

    // Neuer Montagezettel über die Oberfläche
    await page.click('.fab');
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `${label}-02-typwahl.png`) });
    await page.click('.type-btn:first-child');
    await page.waitForTimeout(300);
    await page.fill('[data-bind="orderNo"]', '24-1187');
    await page.fill('[data-bind="customer"]', 'Reederei Nord GmbH');
    await page.fill('[data-bind="vessel"]', 'MS Hanna');

    // Zeiten eintippen: Montag 2026-11-02
    await page.evaluate(() => { getActiveSheet().days[0].date = '2026-11-02'; renderEditor(); });
    const rows = [['630', '700', 'RZ', 'Werkzeug vorbereitet'], ['700', '1200', 'AZ', 'Pumpe demontiert'], ['1200', '1230', 'P', ''], ['1230', '1645', 'AZ', 'Dichtungen getauscht']];
    for (const [i, [f, t, c, d]] of rows.entries()) {
      await page.click('.day-card[data-day="0"] .entry-add .btn');
      const row = page.locator('.day-card[data-day="0"] .entry').nth(i);
      await row.locator('.t-in').nth(0).fill(f);
      await row.locator('.t-in').nth(0).dispatchEvent('change');
      await row.locator('.t-in').nth(1).fill(t);
      await row.locator('.t-in').nth(1).dispatchEvent('change');
      await row.locator('.code-sel').selectOption(c);
      if (d) await page.locator('.day-card[data-day="0"] .entry').nth(i).locator('.entry-desc').fill(d);
    }
    await page.selectOption('[data-bind="days.0.away"]', '24h');
    await page.check('[data-bind="days.0.hotel"]');
    await page.waitForTimeout(200);

    // Rechnung: 0,5 + 5 + 4,25 = 9,75 h (Pause zählt nicht), Montag Soll 8 → +1,75
    const info = await page.evaluate(() => dayInfo('2026-11-02'));
    assert(info.worked === 585, `Montag gearbeitet erwartet 585 min, ist ${info.worked}`, errors);
    assert(info.delta === 105, `Montag Überstunden erwartet 105 min, ist ${info.delta}`, errors);

    // Anfahrt über die Oberfläche einschalten: 1:00 h am Montag
    await page.click('button.travel-add >> nth=0');
    await page.fill('[data-bind="travelOut.duration"]', '1:00');
    await page.locator('[data-bind="travelOut.duration"]').dispatchEvent('change');
    const mondayId = await page.evaluate(() => activeSheetId);
    // Montag: 1h Anfahrt + 9,75h = 10,75h → 8 normal, 2,75 Überstunden (alle in der letzten AZ-Zeile)
    const mon = await page.evaluate(() => { const r = daySplit(getActiveSheet(), 0); return { n: r.normal, o: r.ot, by: r.byEntry.map(l => l.ot) }; });
    assert(mon.n === 480 && mon.o === 165 && JSON.stringify(mon.by) === '[0,0,0,165]', `Montag-Split ${JSON.stringify(mon)}`, errors);
    await page.click('[data-set="material"][data-val="true"]');
    await page.screenshot({ path: path.join(OUT, `${label}-03-editor.png`), fullPage: true });

    // „Nächster Tag“ → eigener Zettel, Kopf übernommen; Datum auf Freitag setzen
    await page.click('.editor-footer .btn-soft');
    await page.waitForTimeout(200);
    const head = await page.evaluate(() => { const s = getActiveSheet(); return [s.orderNo, s.vessel, s.days.length, s.days[0].date, s.days[0].hotel].join('|'); });
    assert(head === '24-1187|MS Hanna|1|2026-11-03|true', `Nächster Tag übernimmt Kopf: ${head}`, errors);
    await page.evaluate(() => {
      const s = getActiveSheet();
      s.days[0].date = '2026-11-06';
      s.days[0].away = '8h'; s.days[0].hotel = false;
      s.days[0].entries.push({ id: uid(), from: '07:00', to: '14:00', code: 'AZ', desc: 'Probelauf' });
      renderEditor();
    });
    // Rückfahrt einschalten → wird aus der Anfahrt (umgekehrt) vorbelegt, dann 2:00 h
    await page.click('button.travel-add >> nth=1');
    const prefill = await page.evaluate(() => getActiveSheet().travelBack.duration);
    assert(prefill === '1:00', `Rückfahrt vorbelegt mit Anfahrt-Zeit, ist ${prefill}`, errors);
    await page.fill('[data-bind="travelBack.duration"]', '2:00');
    await page.locator('[data-bind="travelBack.duration"]').dispatchEvent('change');
    await page.click('[data-set="finished"][data-val="false"]');
    // Freitag: 5h Soll, 7h + 2h Rückfahrt → 5 normal, 4 Überstunden
    const fri = await page.evaluate(() => sheetTotals(getActiveSheet()));
    assert(fri.worked === 540 && fri.normal === 300 && fri.ot === 240, `Freitag-Summen ${JSON.stringify(fri)}`, errors);
    const nSheets = await page.evaluate(() => appData.sheets.length);
    assert(nSheets === 2, `zwei einzelne Zettel erwartet, sind ${nSheets}`, errors);

    // Freier Tag Dienstag → −8h; Saldo = +2,75 − 8 + 4 = −1,25 h
    await page.evaluate(() => { appData.daysOff.push({ id: uid(), date: '2026-11-03', type: 'abbau', note: '' }); });
    const bal = await page.evaluate(() => overtimeBalance());
    assert(bal === -75, `Saldo erwartet -75 min, ist ${bal}`, errors);

    // Auftrag zusammenstellen (nur auf Befehl)
    await page.evaluate(() => { closeEditor(); });
    await page.click('.chip-action');
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT, `${label}-14-zusammenstellen-auswahl.png`) });
    await page.click('#modal .menu-row >> nth=0');
    await page.waitForTimeout(300);
    const ord = await page.evaluate(() => { const o = orderData(activeOrderNo); return { n: o.items.length, t: o.totals, a: o.allowance }; });
    assert(ord.n === 2 && ord.t.worked === 1185 && ord.t.normal === 780 && ord.t.ot === 405, `Auftragssummen ${JSON.stringify(ord)}`, errors);
    assert(ord.a.away24 === 1 && ord.a.away8 === 1 && ord.a.hotel === 1, `Auslöse ${JSON.stringify(ord.a)}`, errors);
    await page.screenshot({ path: path.join(OUT, `${label}-15-auftrag.png`), fullPage: true });
    await page.evaluate(() => { document.getElementById('print-area').innerHTML = buildOrderPrintHtml(activeOrderNo); });
    await page.emulateMedia({ media: 'print' });
    await page.screenshot({ path: path.join(OUT, `${label}-16-auftrag-druck.png`), fullPage: true });
    await page.emulateMedia({ media: 'screen' });
    // In Ordner ablegen → Zettel verschwinden aus der Liste, Ordner erscheint
    await page.click('.folder-actions .btn-primary');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, `${label}-17-ordner.png`), fullPage: true });
    await page.evaluate(() => showView('sheets'));
    await page.waitForTimeout(200);
    const listInfo = await page.evaluate(() => ({ folders: document.querySelectorAll('.folder-card').length, cards: document.querySelectorAll('.sheet-card:not(.folder-card)').length }));
    assert(listInfo.folders === 1 && listInfo.cards === 0, `Liste mit Ordner ${JSON.stringify(listInfo)}`, errors);
    await page.screenshot({ path: path.join(OUT, `${label}-18-liste-ordner.png`), fullPage: true });
    // Neuer Zettel im Ordner → landet automatisch darin, zurück in den Ordner
    await page.click('.folder-card');
    await page.waitForTimeout(200);
    await page.click('.folder-actions .btn-soft');
    await page.waitForTimeout(200);
    const inFolder = await page.evaluate(() => { const s = getActiveSheet(); const r = [s.orderNo, s.days[0].date, editorReturn].join('|'); return r; });
    assert(inFolder === '24-1187|2026-11-07|order', `Neuer Zettel im Ordner ${inFolder}`, errors);
    const back2 = await page.evaluate(() => { const id = activeSheetId; closeEditor(); appData.sheets = appData.sheets.filter(x => x.id !== id); renderOrder(); return currentView; });
    assert(back2 === 'order', `Nach neuem Ordner-Zettel zurück im Ordner, ist ${back2}`, errors);

    // Aus der Zusammenstellung einen Tag öffnen und zurück
    await page.click('.o-day >> nth=0');
    await page.waitForTimeout(200);
    const backTo = await page.evaluate(() => { closeEditor(); return currentView; });
    assert(backTo === 'order', `Zurück aus Editor in Zusammenstellung, ist ${backTo}`, errors);
    await page.evaluate((id) => openEditor(id), mondayId);
    await page.waitForTimeout(200);
    const t = await page.evaluate(() => parseTime('0630') === 390 && parseTime('6:30') === 390 && parseTime('2500') === null && entryMinutes({ from: '22:00', to: '02:00' }) === 240);
    assert(t, 'parseTime/entryMinutes', errors);

    // Unterschrift Kunde
    await page.click('.sign-box.empty >> nth=1');
    await page.waitForTimeout(300);
    await page.fill('#sign-name', 'K. Kunde');
    const box = await page.locator('#sign-canvas').boundingBox();
    await page.mouse.move(box.x + 40, box.y + box.height * 0.6);
    await page.mouse.down();
    for (let i = 1; i <= 20; i++) await page.mouse.move(box.x + 40 + i * 12, box.y + box.height * 0.6 + Math.sin(i) * 20);
    await page.mouse.up();
    await page.screenshot({ path: path.join(OUT, `${label}-04-unterschrift.png`) });
    await page.click('.sign-actions .btn-primary');
    await page.waitForTimeout(300);
    const locked = await page.evaluate(() => !!document.querySelector('fieldset.editor-form[disabled]'));
    assert(locked, 'Zettel nach Kundenunterschrift gesperrt', errors);
    await page.screenshot({ path: path.join(OUT, `${label}-05-unterschrieben.png`), fullPage: true });

    // Druckansicht
    await page.evaluate(() => { document.getElementById('print-area').innerHTML = buildPrintHtml(getActiveSheet()); });
    await page.emulateMedia({ media: 'print' });
    await page.screenshot({ path: path.join(OUT, `${label}-06-druck.png`), fullPage: true });
    await page.emulateMedia({ media: 'screen' });

    // Werkstattzettel
    await page.evaluate(() => { closeEditor(); appData.settings.workshopPause.on = false; createSheet('werkstatt'); appData.settings.workshopPause.on = true; });
    await page.waitForTimeout(200);
    // Werkstatt: Kostenstellen statt Zeitarten, P = Pause zählt nicht
    await page.evaluate(() => { getActiveSheet().days[0].date = '2026-11-04'; renderEditor(); });
    for (const [i, [f, t, c]] of [['700', '1000', 'sr26/244'], ['1000', '1015', 'p'], ['1015', '1600', '120']].entries()) {
      await page.click('.day-card[data-day="0"] .entry-add .btn');
      const row = page.locator('.day-card[data-day="0"] .entry').nth(i);
      await row.locator('.t-in').nth(0).fill(f); await row.locator('.t-in').nth(0).dispatchEvent('change');
      await row.locator('.t-in').nth(1).fill(t); await row.locator('.t-in').nth(1).dispatchEvent('change');
      await row.locator('.cost-in').fill(c); await row.locator('.cost-in').dispatchEvent('change');
    }
    const ws = await page.evaluate(() => { const s = getActiveSheet(); return { costs: s.days[0].entries.map(e => e.cost), t: sheetTotals(s), by: sheetMinutesByCode(s) }; });
    assert(JSON.stringify(ws.costs) === '["SR26/000244","P","120"]', `Kostenstellen ${JSON.stringify(ws.costs)}`, errors);
    assert(ws.t.worked === 525 && ws.t.normal === 480 && ws.t.ot === 45, `Werkstatt-Summen ${JSON.stringify(ws.t)}`, errors);
    assert(ws.by['SR26/000244'] === 180 && ws.by['120'] === 345, `Summen je Kostenstelle ${JSON.stringify(ws.by)}`, errors);
    const cc = await page.evaluate(() => [appData.settings.costCenters.length, (getCostCenter('17b') || {}).no, (getCostCenter('120') || {}).label].join('|'));
    assert(cc === '31|17B|Verwaltung', `Standard-Kostenstellen ${cc}`, errors);
    // Daten der Vorversion (leere Liste, fehlerhafte Markierung) → Standardliste wird nachgetragen
    const seeded = await page.evaluate(() => [
      normalizeData({ settings: { costCenters: [] }, sheets: [] }).settings.costCenters.length,
      normalizeData({ settings: { costCenters: [], costCentersSeeded: true }, sheets: [] }).settings.costCenters.length,
      normalizeData({ settings: { costCenters: [{ no: '1', label: 'x' }] }, sheets: [] }).settings.costCenters.length,
      normalizeData({ settings: { costCenters: [], costCentersVersion: 1 }, sheets: [] }).settings.costCenters.length
    ].join(','));
    assert(seeded === '31,31,1,0', `Kostenstellen nachtragen ${seeded}`, errors);
    const fmt = await page.evaluate(() => [formatOrderNo('249', '2026-11-04'), formatOrderNo('26/249'), formatOrderNo('SR26000249'), formatOrderNo('120', null, false), formatOrderNo('24-1187')].join(' '));
    assert(fmt === 'SR26/000249 SR26/000249 SR26/000249 120 24-1187', `Auftragsnummer-Format ${fmt}`, errors);
    await page.screenshot({ path: path.join(OUT, `${label}-07-werkstatt.png`), fullPage: true });
    await page.evaluate(() => { document.getElementById('print-area').innerHTML = buildPrintHtml(getActiveSheet()); });
    await page.emulateMedia({ media: 'print' });
    await page.screenshot({ path: path.join(OUT, `${label}-07b-werkstatt-druck.png`), fullPage: true });
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => closeEditor());
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `${label}-08-liste.png`), fullPage: true });

    await page.evaluate(() => { showView('hours'); hoursMonth = '2026-11'; renderHours(); });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `${label}-09-stunden.png`), fullPage: true });
    await page.evaluate(() => openDayOffModal());
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT, `${label}-10-freier-tag.png`) });
    await page.evaluate(() => closeModal());

    await page.evaluate(() => showView('settings'));
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT, `${label}-11-einstellungen.png`), fullPage: true });

    // Dunkelmodus
    await page.evaluate(() => toggleTheme());
    await page.evaluate(() => showView('hours'));
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT, `${label}-12-dunkel-stunden.png`), fullPage: true });
    await page.evaluate(() => openEditor(appData.sheets[0].id));
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT, `${label}-13-dunkel-editor.png`), fullPage: true });

    // Zeile dazwischen einfügen: 0630-0730 RZ, 0730-1200 AZ → FZ 0730-0830 einfügen, AZ rutscht auf 0830-1300
    await page.evaluate(() => {
      createSheet('montage');
      const s = getActiveSheet();
      s.days[0].date = '2026-11-09';
      s.days[0].entries = [{ id: uid(), from: '06:30', to: '07:30', code: 'RZ', desc: '' }, { id: uid(), from: '07:30', to: '12:00', code: 'AZ', desc: 'Montage' }];
      s.engines = [{ make: 'MTU', model: '12V 4000 M73', number: '5370012345', hours: '12450' }];
      renderEditor();
    });
    await page.click('.insert-btn');
    await page.waitForTimeout(200);
    await page.fill('#ins-to', '0830');
    await page.selectOption('#ins-code', 'FZ');
    await page.fill('#ins-desc', 'Fahrt zum Schiff');
    await page.screenshot({ path: path.join(OUT, `${label}-19-einfuegen.png`) });
    await page.click('#modal .btn-primary');
    await page.waitForTimeout(200);
    const ins = await page.evaluate(() => getActiveSheet().days[0].entries.map(e => `${e.from}-${e.to} ${e.code}`).join(', '));
    assert(ins === '06:30-07:30 RZ, 07:30-08:30 FZ, 08:30-13:00 AZ', `Einfügen & Verschieben: ${ins}`, errors);
    await page.screenshot({ path: path.join(OUT, `${label}-20-motor-editor.png`), fullPage: true });
    const prEng = await page.evaluate(() => { const h = buildPrintHtml(getActiveSheet()); return ['Motornummer', '5370012345', 'Betriebsstunden', '12V 4000 M73'].every(t => h.includes(t)); });
    assert(prEng, 'Motordaten im Ausdruck', errors);
    // Zweiter Motor: übernimmt Fabrikat/Bezeichnung, Benennung BB/SB
    await page.click('.engine-title-row ~ .link-btn, button.link-btn:has-text("2. Motor")');
    await page.fill('[data-bind="engines.1.number"]', '5370012346');
    await page.fill('[data-bind="engines.1.hours"]', '12398');
    await page.locator('[data-bind="engines.1.hours"]').dispatchEvent('change');
    const two = await page.evaluate(() => { const s = getActiveSheet(); return [s.engines.length, s.engines[1].make, engineLabel(s, 0), engineLabel(s, 1)].join('|'); });
    assert(two === '2|MTU|Motor 1|Motor 2', `Zweiter Motor ohne Bezeichnung ${two}`, errors);
    // Bezeichnung optional selbst eintragen
    await page.fill('[data-bind="engines.0.name"]', 'Motor BB');
    await page.fill('[data-bind="engines.1.name"]', 'Motor SB');
    await page.locator('[data-bind="engines.1.name"]').dispatchEvent('change');
    await page.screenshot({ path: path.join(OUT, `${label}-21-zwei-motoren.png`), fullPage: true });
    const pr2 = await page.evaluate(() => { const h = buildPrintHtml(getActiveSheet()); return h.includes('Motor BB') && h.includes('Motor SB') && h.includes('5370012346') && h.includes('12398'); });
    assert(pr2, 'Zwei Motoren im Ausdruck', errors);
    const nextEng = await page.evaluate(() => { const first = activeSheetId; nextDaySheet(first); const s = getActiveSheet(); s.engines[0].hours = '12460'; s.engines[1].hours = '12408'; return s.engines.map(e => [e.make, e.number, e.hours].join('|')).join(' / ') + ' ' + s.engines.map(e => e.name).join(','); });
    assert(nextEng === 'MTU|5370012345|12460 / MTU|5370012346|12408 Motor BB,Motor SB', `Nächster Tag übernimmt Motoren: ${nextEng}`, errors);
    const oe = await page.evaluate(() => { const sh = appData.sheets.filter(x => x.days.some(d => d.date === '2026-11-09' || d.date === '2026-11-10')); sh.forEach(x => x.orderNo = 'SR26/000999'); return orderEngines(orderSheets('SR26/000999')).map(e => e.label + ':' + e.hours).join(' '); });
    assert(oe === 'Motor BB:12450 → 12460 Motor SB:12398 → 12408', `Zusammenstellung Motoren ${oe}`, errors);
    // Betriebsstunden werden bei „Nächster Tag“ als Vorschlag mit übernommen
    const hoursCopied = await page.evaluate(() => { nextDaySheet(activeSheetId); const s = getActiveSheet(); const r = s.engines.map(e => e.hours).join(','); appData.sheets = appData.sheets.filter(x => x !== s); return r; });
    assert(hoursCopied === '12460,12408', `Betriebsstunden übernommen ${hoursCopied}`, errors);
    // Neuer Zettel mit bekannter Auftragsnummer → Kunde/Schiff/Motoren übernehmen
    await page.evaluate(() => { createSheet('montage'); getActiveSheet().days[0].date = '2026-11-10'; appData.sheets.filter(x => x.orderNo === 'SR26/000999').forEach(x => { x.customer = 'Reederei Süd'; x.vessel = 'MS Lotte'; }); renderEditor(); });
    await page.fill('[data-bind="orderNo"]', '999');
    await page.locator('[data-bind="orderNo"]').dispatchEvent('change');
    const filled = await page.evaluate(() => { const s = getActiveSheet(); return [s.orderNo, s.customer, s.vessel, s.engines.length, s.engines[1].number].join('|'); });
    assert(filled === 'SR26/000999|Reederei Süd|MS Lotte|2|5370012346', `Daten vom Auftrag übernommen ${filled}`, errors);
    const legacy = await page.evaluate(() => { const s = normalizeSheet({ days: [], engine: { make: 'MAN', hours: '100' } }); return s.engines.length + '|' + s.engines[0].make + '|' + ('engine' in s); });
    assert(legacy === '1|MAN|false', `Alte Motordaten übernommen ${legacy}`, errors);
    await page.evaluate(() => { appData.sheets = appData.sheets.filter(x => !x.days.some(d => d.date === '2026-11-09' || d.date === '2026-11-10')); closeEditor(); });

    // ---------- Sachbearbeiter ----------
    await page.evaluate(() => { closeModal(); openRoleChooser(); });
    await page.click('.type-btn >> nth=1');
    await page.fill('#login-name', 'Petra Büro');
    await page.click('#modal .btn-primary');
    await page.waitForTimeout(300);
    const officeView = await page.evaluate(() => [appData.role, currentView, document.body.classList.contains('role-office')].join('|'));
    assert(officeView === 'office|jobs|true', `Anmeldung Büro ${officeView}`, errors);
    await page.click('#jobs-body .btn-primary');
    await page.waitForTimeout(200);
    await page.fill('#job-body [data-bind="orderNo"]', '777');
    await page.locator('#job-body [data-bind="orderNo"]').dispatchEvent('change');
    await page.fill('#job-body [data-bind="customer"]', 'Reederei West');
    await page.fill('#job-body [data-bind="vessel"]', 'MS Greta');
    await page.fill('#job-body [data-bind="engines.0.make"]', 'MAN');
    await page.fill('#job-body [data-bind="engines.0.number"]', 'MAN-4711');
    await page.fill('#job-body [data-bind="description"]', 'Generalüberholung Zylinderköpfe.\nLiegeplatz Kai 3.');
    await page.setInputFiles('#job-file', { name: 'Auftrag.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%Test\n') });
    await page.waitForTimeout(400);
    // Monteur zuteilen + Einsatzzeitraum
    await page.fill('#assign-name', 'Max Monteur');
    await page.click('.assign-add .btn');
    await page.waitForTimeout(150);
    const assigned = await page.evaluate(() => getActiveJob().assigned.join(','));
    assert(assigned === 'Max Monteur', `Zuteilung ${assigned}`, errors);
    const job = await page.evaluate(async () => { const j = getActiveJob(); const b = await getFile(j.files[0].id); return [j.orderNo, j.customer, j.engines[0].number, j.files.length, j.files[0].name, b && b.size].join('|'); });
    assert(job.startsWith('SR26/000777|Reederei West|MAN-4711|1|Auftrag.pdf|'), `Auftrag angelegt ${job}`, errors);
    await page.screenshot({ path: path.join(OUT, `${label}-22-buero-auftrag.png`), fullPage: true });
    // ---------- Einsatzplan (Büro) ----------
    await page.evaluate(() => {
      appData.jobs.push({ id: 'jp2', kind: 'werkstatt', orderNo: 'SR26/000901', customer: 'Werft Süd', vessel: '', engines: [{}], description: '', files: [], status: 'offen', assigned: ['Erik Elektro'], slots: [] });
      appData.jobs.push({ id: 'jp3', kind: 'mix', orderNo: 'SR26/000902', customer: 'Reederei Ost', vessel: 'MS Ostwind', engines: [{}], description: '', files: [], status: 'offen', assigned: [], slots: [] });
      showView('plan'); planWeekStart = '2026-11-16'; renderPlan();
    });
    // Zelle Max Monteur / Mo 16.11. antippen → SR26/000777 Mo–Mi einplanen
    await page.evaluate(() => openPlanCell('Max Monteur', '2026-11-16'));
    await page.waitForTimeout(150);
    await page.selectOption('#plan-job', { label: await page.evaluate(() => Array.from(document.querySelectorAll('#plan-job option')).find(o => o.textContent.includes('000777')).textContent) });
    await page.fill('#plan-to', '2026-11-18');
    await page.click('#modal .btn-primary.block');
    await page.waitForTimeout(150);
    const plan = await page.evaluate(() => {
      const j = appData.jobs.find(x => x.orderNo === 'SR26/000777');
      // zusätzlich: Erik Di in der Werkstatt, Max Mi doppelt (Konflikt)
      addPlanSlot(getJob('jp2'), 'Erik Elektro', '2026-11-17', '2026-11-17');
      addPlanSlot(getJob('jp3'), 'Max Monteur', '2026-11-18', '2026-11-18');
      renderPlan();
      const r = [j.slots.length, j.slots[0].from + '>' + j.slots[0].to, jobPlannedOn(j, 'Max Monteur', '2026-11-17'), jobPlannedOn(j, 'Max Monteur', '2026-11-19'),
        document.querySelectorAll('.plan-cell.conflict').length, unplannedJobs().length];
      // Tag entfernen teilt den Einsatz
      unplanDay(j.id, 'Max Monteur', '2026-11-17');
      r.push(j.slots.map(x => x.from.slice(8) + '-' + x.to.slice(8)).join(','));
      return r.join('|');
    });
    assert(plan === '1|2026-11-16>2026-11-18|true|false|1|0|16-16,18-18', `Einsatzplan ${plan}`, errors);
    await page.evaluate(() => { const j = appData.jobs.find(x => x.orderNo === 'SR26/000777'); j.slots = []; addPlanSlot(j, 'Max Monteur', '2026-11-16', '2026-11-18'); renderPlan(); });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `${label}-29-einsatzplan-buero.png`), fullPage: true });
    await page.evaluate(() => { document.getElementById('print-area').innerHTML = buildPlanPrintHtml(); });
    await page.emulateMedia({ media: 'print' });
    await page.screenshot({ path: path.join(OUT, `${label}-30-einsatzplan-druck.png`), fullPage: true });
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => showView('jobs'));
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, `${label}-23-buero-auftraege.png`), fullPage: true });
    // Büro sieht alle Zettel, nur ansehen
    await page.evaluate(() => showView('sheets'));
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, `${label}-24-buero-zettel.png`), fullPage: true });
    const ro = await page.evaluate(() => { openEditor(appData.sheets.find(s => s.type === 'werkstatt').id); return !!document.querySelector('fieldset.editor-form[disabled]') && !!document.querySelector('.lock-banner.office'); });
    assert(ro, 'Büro sieht Zettel nur an', errors);
    await page.evaluate(() => closeEditor());
    // Monteure verwalten: anlegen über die Einstellungen
    await page.evaluate(() => showView('settings'));
    await page.fill('#new-tech-name', 'Erik Elektro');
    await page.click('.assign-add .btn-primary');
    await page.waitForTimeout(150);
    const techs = await page.evaluate(() => [appData.technicians.map(t => t.name).join(','), knownTechnicians().includes('Erik Elektro')].join('|'));
    assert(techs === 'Erik Elektro|true', `Monteur angelegt ${techs}`, errors);
    await page.screenshot({ path: path.join(OUT, `${label}-32-monteure-verwalten.png`), fullPage: true });
    // Wechsel Max → Erik → Max: Profile und Zettel bleiben getrennt
    const sw = await page.evaluate(() => {
      appData.settings.startBalance = 12; saveProfile('Max Monteur');
      openRoleChooser(); chooseRole('tech');
      const listed = document.querySelectorAll('.tech-pick-btn').length;
      loginAs('tech', 'Erik Elektro');
      const erik = [appData.settings.name, appData.settings.startBalance, appData.sheets.filter(isOwnSheet).length];
      loginAs('tech', 'Max Monteur');
      const max = [appData.settings.name, appData.settings.startBalance, appData.sheets.filter(isOwnSheet).length > 0];
      loginAs('office', 'Petra Büro');
      appData.settings.startBalance = 0;
      return [listed >= 2, erik.join(','), max.join(',')].join('|');
    });
    assert(sw === 'true|Erik Elektro,0,0|Max Monteur,12,true', `Monteur-Wechsel ${sw}`, errors);
    // ---------- Monteur-Akte (Büro): Eintritt, Stunden ändern, Buchung ----------
    const staff = await page.evaluate(async () => {
      const erik = appData.technicians.find(t => t.name === 'Erik Elektro');
      erik.startDate = '2026-11-01'; erik.startBalance = 0; erik.targets = [0, 8, 8, 8, 8, 5, 0];
      appData.sheets.push({ id: 'erik1', type: 'montage', worker: 'Erik Elektro', orderNo: '', customer: 'Test', vessel: 'MS Test', engines: [{}],
        days: [{ id: 'ed1', date: '2026-11-09', entries: [{ id: 'ee1', from: '07:00', to: '17:00', code: 'AZ', desc: '' }], away: '', hotel: false }],
        travelOut: { on: false }, travelBack: { on: false } });
      appData.sheets.push({ id: 'erik0', type: 'montage', worker: 'Erik Elektro', orderNo: '', customer: 'Alt', vessel: 'vor Eintritt', engines: [{}],
        days: [{ id: 'ed0', date: '2026-10-20', entries: [{ id: 'ee0', from: '07:00', to: '19:00', code: 'AZ', desc: '' }], away: '', hotel: false }],
        travelOut: { on: false }, travelBack: { on: false } });
      openStaff(erik.id); staffMonth = '2026-11'; renderStaff();
      const b1 = staffBalance(erik);                       // 10 h − 8 h = +2 h (Oktober vor Eintritt zählt nicht)
      openStaffDay('2026-11-09');
      document.querySelector('.staff-quick .chip').click(); // Überstunden streichen → 8 h
      document.getElementById('staff-note').value = 'Pause fehlte';
      saveStaffDay('2026-11-09');
      const b2 = staffBalance(erik);                       // 0
      openBooking();
      document.getElementById('bk-hours').value = '1,5'; // Auszahlung
      document.getElementById('bk-date').value = '2026-11-20'; // fest im geprüften Monat (Test unabhängig vom heutigen Datum)
      saveBooking();
      const b3 = staffBalance(erik);                       // −1,5 h
      const rows = document.querySelectorAll('#staff-body .h-day').length;
      // Monteur sieht dasselbe Konto
      loginAs('tech', 'Erik Elektro');
      const techBal = overtimeBalance();
      const locked = (showView('settings'), !!document.querySelector('.managed-note'));
      loginAs('tech', 'Max Monteur');
      loginAs('office', 'Petra Büro');
      return [b1, b2, b3, rows, techBal, locked].join('|');
    });
    assert(staff === '120|0|-90|2|-90|true', `Monteur-Akte ${staff}`, errors);
    await page.evaluate(() => { const erik = appData.technicians.find(t => t.name === 'Erik Elektro'); openStaff(erik.id); staffMonth = '2026-11'; renderStaff(); });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `${label}-34-monteur-akte.png`), fullPage: true });
    await page.evaluate(() => {
      appData.sheets = appData.sheets.filter(x => x.id !== 'erik1' && x.id !== 'erik0');
      appData.daysOff = appData.daysOff.filter(o => o.worker !== 'Erik Elektro');
      showView('settings');
    });

    // ---------- App-Wechsel und Befunde-Verknüpfung ----------
    const apps = await page.evaluate(async () => {
      const tiles = document.getElementById('btn-home').getAttribute('href');
      const url = befundeUrl('auftrag=SR26%2F000777');
      // Befunde-Datenbank simulieren (wie sie die Befunde-App anlegt)
      await new Promise((res, rej) => { const r = indexedDB.open('befunde', 1); r.onupgradeneeded = () => r.result.createObjectStore('store'); r.onsuccess = () => { const db = r.result; const tx = db.transaction('store', 'readwrite'); tx.objectStore('store').put({ orders: [{ orderNo: 'SR26/000777', status: 'offen', sheets: [{}, {}] }] }, 'appData'); tx.oncomplete = () => { db.close(); res(); }; }; r.onerror = rej; });
      await loadBefundeData(true);
      showView('jobs'); openJob(appData.jobs.find(j => j.orderNo === 'SR26/000777').id);
      await new Promise(r => setTimeout(r, 200));
      const box = (document.querySelector('#bf-job .befunde-box') || {}).textContent || '';
      return [tiles, /\/befunde\/#auftrag=SR26%2F000777$/.test(url), box.includes('2 Mess-/Befundblätter'), box.includes('Bericht')].join('|');
    });
    assert(apps === '../|true|true|true', `App-Wechsel/Befunde ${apps}`, errors);
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, `${label}-35-befunde-box.png`), fullPage: true });
    await page.evaluate(async () => {
      await new Promise(r => { const d = indexedDB.deleteDatabase('befunde'); d.onsuccess = d.onerror = d.onblocked = r; });
      befundeCacheAt = 0;
    });

    await page.evaluate(() => { openRoleChooser(); chooseRole('tech'); });
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, `${label}-33-monteur-auswahl.png`) });
    await page.evaluate(() => { closeModal(); showView('jobs'); });

    // ---------- Techniker: Zettel aus Auftrag ----------
    await page.evaluate(() => { openRoleChooser(); });
    await page.click('.type-btn >> nth=0');
    const current = await page.evaluate(() => (document.querySelector('.tech-pick-btn.current') || {}).textContent || '');
    assert(current.includes('Max Monteur'), `Aktueller Monteur markiert: ${current}`, errors);
    await page.click('.tech-pick-btn.current');
    await page.waitForTimeout(200);
    // Startseite Monteur: „Dir zugeteilt“
    await page.evaluate(() => showView('sheets'));
    await page.waitForTimeout(150);
    const myJobs = await page.evaluate(() => Array.from(document.querySelectorAll('.todo-card .chip')).filter(c => c.textContent.includes('SR26/000777')).length);
    assert(myJobs === 1, `Dir zugeteilt: ${myJobs}`, errors);
    await page.screenshot({ path: path.join(OUT, `${label}-27-dir-zugeteilt.png`), fullPage: true });
    // Wochenansicht: nur Zettel dieser Woche, ältere optional
    const wk = await page.evaluate(() => {
      const old = appData.sheets.length;
      createSheet('werkstatt'); const id = activeSheetId; closeEditor();
      createSheet('werkstatt'); const oldId = activeSheetId; getActiveSheet().days[0].date = '2020-01-06'; getActiveSheet().days[0].entries.push({ id: uid(), from: '07:00', to: '08:00', cost: '120', code: 'AZ', desc: 'ALT-2020' }); closeEditor();
      sheetRange = 'week'; renderSheetList();
      const listHtml = document.getElementById('sheet-list').innerHTML;
      const weekCards = document.querySelectorAll('#sheet-list .sheet-card').length >= 1 && !listHtml.includes('ALT-2020');
      const hasMore = !!document.querySelector('.range-head .link-btn');
      appData.sheets = appData.sheets.filter(x => x.id !== id && x.id !== oldId);
      sheetRange = 'all'; renderSheetList();
      return [weekCards, hasMore, appData.sheets.length === old].join('|');
    });
    assert(wk === 'true|true|true', `Wochenansicht ${wk}`, errors);
    await page.evaluate(() => showView('jobs'));
    await page.click('.job-card');
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, `${label}-25-techniker-auftrag.png`), fullPage: true });
    // Plan aus Sicht des Monteurs
    await page.evaluate(() => { closeModal(); showView('plan'); planWeekStart = '2026-11-16'; renderPlan(); showView('job'); });
    const techPlan = await page.evaluate(() => { showView('plan'); planWeekStart = '2026-11-16'; renderPlan(); const r = [document.querySelector('.plan-name.me') ? 'me' : '-', document.querySelectorAll('.plan-name').length]; return r.join('|'); });
    assert(techPlan === 'me|2', `Plan Monteur ${techPlan}`, errors);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, `${label}-31-einsatzplan-monteur.png`), fullPage: true });
    await page.evaluate(() => { appData.jobs = appData.jobs.filter(j => j.id !== 'jp2' && j.id !== 'jp3'); showView('jobs'); openJob(appData.jobs.find(x => x.orderNo === 'SR26/000777').id); });
    await page.click('#job-body .btn-primary.block');
    await page.waitForTimeout(200);
    const fromJob = await page.evaluate(() => { const s = getActiveSheet(); return [s.orderNo, s.customer, s.vessel, s.engines[0].make, s.engines[0].number, s.worker, editorReturn, !!document.querySelector('.job-info')].join('|'); });
    assert(fromJob === 'SR26/000777|Reederei West|MS Greta|MAN|MAN-4711|Max Monteur|job|true', `Zettel aus Auftrag ${fromJob}`, errors);
    await page.screenshot({ path: path.join(OUT, `${label}-26-zettel-aus-auftrag.png`), fullPage: true });
    const back3 = await page.evaluate(() => { const id = activeSheetId; closeEditor(); appData.sheets = appData.sheets.filter(x => x.id !== id); return currentView; });
    assert(back3 === 'job', `Zurück zum Auftrag ${back3}`, errors);
    // Werkstatt- und gemischte Aufträge
    const ws2 = await page.evaluate(() => {
      const before = appData.sheets.length;
      appData.jobs.push({ id: 'jw', kind: 'werkstatt', orderNo: 'SR26/000888', customer: 'Werft Nord', vessel: '', engines: [{}], description: 'Zylinderkopf überholen', files: [], status: 'offen', assigned: ['Max Monteur'] });
      appData.jobs.push({ id: 'jm', kind: 'mix', orderNo: 'SR26/000889', customer: 'Reederei Mix', vessel: 'MS Mix', engines: [{}], description: '', files: [], status: 'offen', assigned: [] });
      showView('jobs'); openJob('jw');
      createSheetFromJob('jw');
      const sh = getActiveSheet();
      const jobLine = sh.days[0].entries.find(e => e.cost === 'SR26/000888');
      jobLine.from = '07:00';
      jobLine.to = '09:30';
      const ret1 = editorReturn;
      closeEditor();
      createSheetFromJob('jw'); // zweites Mal → gleicher Werkstattzettel von heute
      const sh2 = getActiveSheet();
      const lines = sh2.days[0].entries.filter(e => e.cost === 'SR26/000888').length;
      const same = sh2.id === sh.id;
      closeEditor();
      const h = jobHours(getJob('jw')).worked;
      openJob('jm'); createSheetFromJob('jm');
      const askMix = document.querySelectorAll('#modal .type-btn').length;
      closeModal();
      // Gemischter Auftrag: „Nächster Tag“ fragt Montage/Werkstatt
      createSheetFromJob('jm', 'montage', '2026-11-16');
      const m1 = getActiveSheet();
      nextDayFor(m1.id);
      const askNext = document.querySelectorAll('#modal .type-btn').length;
      closeModal();
      nextDayFor(m1.id, 'werkstatt');
      const w1 = getActiveSheet();
      const wOk = w1.type === 'werkstatt' && w1.days[0].date === '2026-11-17' && w1.days[0].entries.some(e => e.cost === 'SR26/000889');
      closeEditor();
      nextDayFor(w1.id, 'montage');
      const m2 = getActiveSheet();
      const mOk = m2.type === 'montage' && m2.days[0].date === '2026-11-18' && m2.orderNo === 'SR26/000889' && m2.vessel === 'MS Mix';
      closeEditor();
      appData.sheets = appData.sheets.filter(x => ![m1.id, w1.id, m2.id].includes(x.id));
      const nextMix = [askNext, wOk, mOk].join(',');
      const r = [sh.type, ret1, same, lines, h, askMix, appData.sheets.length - before, nextMix].join('|');
      appData.sheets = appData.sheets.filter(x => x.id !== sh.id);
      appData.jobs = appData.jobs.filter(j => j.id !== 'jw' && j.id !== 'jm');
      return r;
    });
    assert(ws2 === 'werkstatt|job|true|2|150|2|1|2,true,true', `Werkstatt-/Mix-Auftrag ${ws2}`, errors);
    await page.evaluate(() => showView('sheets'));

    // ---------- Startseite Techniker ----------
    const home = await page.evaluate(() => {
      showView('sheets');
      homeShowList = false; homeWeekStart = '2026-11-02'; homeSelected = '2026-11-02'; renderSheetList();
      const days = document.querySelectorAll('.wk-day').length;
      const mondayOk = document.querySelector('.wk-day.sel .wk-st').textContent.trim();
      const listHidden = document.getElementById('sheet-browser').hidden;
      const mini = document.querySelectorAll('.day-panel .mini-sheet').length;
      const missing = dayStatus('2020-01-08');
      // Zettel für einen gewählten Tag
      homeSelectDay('2026-11-05');
      newSheetForDay('2026-11-05');
      createSheet('werkstatt');
      const s = getActiveSheet();
      const d = s.days[0].date;
      closeEditor();
      appData.sheets = appData.sheets.filter(x => x.id !== s.id);
      homeSelectDay(todayISO());
      return [days, mondayOk, listHidden, mini, missing, d].join('|');
    });
    assert(home === '7|✓|true|1|missing|2026-11-05', `Startseite ${home}`, errors);
    await page.evaluate(() => { const t = document.getElementById('toast'); t.classList.remove('show'); appData.settings.theme = 'light'; applyTheme(); homeWeekStart = '2026-11-02'; homeSelected = '2026-11-02'; renderSheetList(); });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, `${label}-28-startseite.png`), fullPage: true });
    await page.evaluate(() => { appData.settings.theme = 'dark'; applyTheme(); });
    await page.evaluate(() => { homeWeekStart = null; homeSelected = null; homeShowList = true; renderSheetList(); });

    // ---------- Löschen mit „Rückgängig“ ----------
    const undo = await page.evaluate(async () => {
      const before = appData.sheets.length;
      const id = appData.sheets.find(x => x.type === 'werkstatt').id;
      openEditor(id);
      deleteSheet(id);
      await new Promise(r => setTimeout(r, 50));
      document.querySelector('#modal .btn-danger').click();
      await new Promise(r => setTimeout(r, 50));
      const afterDelete = appData.sheets.length;
      document.querySelector('.toast-action').click();
      return [before - afterDelete, appData.sheets.length === before, appData.sheets.some(x => x.id === id)].join('|');
    });
    assert(undo === '1|true|true', `Rückgängig ${undo}`, errors);

    // ---------- Demo-Modus: starten und beenden, echte Daten bleiben ----------
    const demo = await page.evaluate(async () => {
      const real = JSON.stringify({ s: appData.sheets.length, j: appData.jobs.length, n: appData.settings.name });
      startDemo();
      await new Promise(r => setTimeout(r, 50));
      document.querySelector('#modal .btn-primary').click();
      await new Promise(r => setTimeout(r, 400));
      const inDemo = [isDemo(), appData.technicians.length, appData.jobs.length, appData.settings.name, !document.getElementById('demo-banner').hidden].join(',');
      endDemo();
      await new Promise(r => setTimeout(r, 50));
      document.querySelector('#modal .btn-primary').click();
      await new Promise(r => setTimeout(r, 400));
      const back = JSON.stringify({ s: appData.sheets.length, j: appData.jobs.length, n: appData.settings.name });
      return [inDemo, back === real, isDemo(), document.getElementById('demo-banner').hidden].join('|');
    });
    assert(demo === 'true,4,5,Jan Becker,true|true|false|true', `Demo-Modus ${demo}`, errors);
    await page.evaluate(() => { showView('sheets'); homeShowList = true; sheetRange = 'all'; renderSheetList(); });

    // ---------- Monatskalender (Monteur) und Tagesfilter (Büro) ----------
    const cal = await page.evaluate(() => {
      showView('sheets');
      homeSelected = '2026-11-02'; homeWeekStart = weekStartISO(homeSelected);
      setHomeCalMode('month');
      const days = document.querySelectorAll('.wk-grid.month .mo-day').length;
      const okDay = document.querySelector('.wk-grid.month .mo-day.sel').classList.contains('st-ok');
      homeShiftMonth(-1);
      const oct = document.querySelector('.wk-title').textContent.includes('Oktober');
      homeSelectDay('2026-11-04');
      const panel = document.querySelector('.day-panel').textContent.includes('04.11.2026');
      setHomeCalMode('week');
      loginAs('office', 'Petra Büro');
      showView('sheets'); officeMonth = '2026-11'; officeDay = null; renderSheetList();
      const ocDays = document.querySelectorAll('.office-cal .mo-day').length;
      officeSelectDay('2026-11-04');
      const filtered = document.querySelectorAll('#sheet-list .sheet-card').length;
      const head = document.querySelector('#sheet-list .range-head').textContent.includes('04.11.2026');
      officeSelectDay('2026-11-04');
      loginAs('tech', 'Max Monteur');
      return [days, okDay, oct, panel, ocDays, filtered, head].join('|');
    });
    assert(cal === '30|true|true|true|30|1|true', `Kalender ${cal}`, errors);

    // ---------- Werkstatt: Pause 11:30–12:00 vorbelegt ----------
    const pause = await page.evaluate(() => {
      createSheet('werkstatt');
      const s = getActiveSheet();
      const start = s.days[0].entries.map(e => `${e.from}-${e.to} ${e.cost}`).join(',');
      addEntry(0, null, '120');                 // erste echte Zeile → vor die Pause, endet um 11:30
      s.days[0].entries[0].from = '07:00';
      addEntry(0);                              // nächste Zeile → nach der Pause, beginnt 12:00, Kostenstelle 120
      const lines = s.days[0].entries.map(e => `${e.from}-${e.to} ${e.cost}`).join(',');
      const t = sheetTotals(s).worked;          // 07:00–11:30 = 4,5 h (Pause zählt nicht)
      closeEditor();
      appData.sheets = appData.sheets.filter(x => x.id !== s.id);
      return [start, lines, t].join('|');
    });
    assert(pause === '11:30-12:00 P|07:00-11:30 120,11:30-12:00 P,12:00- 120|270', `Werkstatt-Pause ${pause}`, errors);

    // ---------- Ordner mit Werkstattzetteln (gemischter Auftrag) ----------
    const wsFolder = await page.evaluate(() => {
      const no = 'SR26/000950';
      const base = { worker: appData.settings.name, engines: [{}], travelOut: { on: false }, travelBack: { on: false }, customer: '', vessel: '' };
      const e = (from, to, cost, code) => ({ id: uid(), from, to, code: code || 'AZ', cost, desc: '' });
      appData.sheets.push(Object.assign({ id: 'wm1', type: 'montage', orderNo: no, customer: 'Reederei Mix', vessel: 'MS Mix', days: [{ id: uid(), date: '2026-11-23', entries: [{ id: uid(), from: '07:00', to: '15:00', code: 'AZ', desc: '' }], away: '', hotel: false }] }, base, { customer: 'Reederei Mix', vessel: 'MS Mix' }));
      appData.sheets.push(Object.assign({ id: 'ws1', type: 'werkstatt', orderNo: '', days: [{ id: uid(), date: '2026-11-24', entries: [e('07:00', '11:30', no), e('11:30', '12:00', 'P'), e('12:00', '15:00', '14')] }] }, base));
      appData.sheets.push(Object.assign({ id: 'ws2', type: 'werkstatt', orderNo: '', days: [{ id: uid(), date: '2026-11-25', entries: [e('07:00', '10:00', no), e('10:00', '10:15', 'P')] }] }, base));
      const listed = allOrders().some(o => o.no === no);
      openOrder(no);
      const o = orderData(no);
      createFolder(no);
      homeShowList = true; sheetRange = 'all'; showView('sheets');
      const html = document.getElementById('sheet-list').innerHTML;
      const hidden = { wm1: !html.includes("openEditor('wm1')"), ws1: !html.includes("openEditor('ws1')"), ws2: !html.includes("openEditor('ws2')") };
      const card = (folderList().find(f => f.no === no) || {}).sheets.length;
      const pr = buildOrderPrintHtml(no);
      const r = [listed, o.items.length, o.totals.worked, hidden.wm1, hidden.ws1, hidden.ws2, card, pr.includes('WS = Werkstatt'), !pr.includes('>14<')].join('|');
      appData.orders[no.toLowerCase()].folder = null;
      appData.sheets = appData.sheets.filter(x => !['wm1', 'ws1', 'ws2'].includes(x.id));
      return r;
    });
    // 8 h Montage + 4,5 h + 3 h Werkstatt; ws1 bleibt sichtbar (enthält auch KST 14)
    assert(wsFolder === 'true|3|930|true|false|true|3|true|true', `Ordner mit Werkstatt ${wsFolder}`, errors);

    // ---------- Zettel nachträglich einem Auftrag zuordnen ----------
    const assign = await page.evaluate(() => {
      const me = appData.settings.name;
      const base = { worker: me, engines: [{}], travelOut: { on: false }, travelBack: { on: false }, orderNo: '', customer: '', vessel: '' };
      appData.jobs.push({ id: 'ja', kind: 'mix', orderNo: 'SR26/000960', customer: 'Reederei Nach', vessel: 'MS Nachtrag', engines: [{ make: 'MTU', number: 'N-1' }], description: '', files: [], status: 'offen', assigned: [me], slots: [] });
      appData.sheets.push(Object.assign({ id: 'na1', type: 'montage', days: [{ id: 'x1', date: '2026-11-10', entries: [{ id: 'y1', from: '07:00', to: '15:00', code: 'AZ', desc: '' }], away: '', hotel: false }] }, base));
      appData.sheets.push(Object.assign({ id: 'na2', type: 'montage', signCustomer: { img: 'data:,', name: 'K', at: '2026-11-11T10:00:00Z' }, days: [{ id: 'x2', date: '2026-11-11', entries: [], away: '', hotel: false }] }, base));
      appData.sheets.push(Object.assign({ id: 'nw1', type: 'werkstatt', days: [{ id: 'x3', date: '2026-11-12', entries: [
        { id: 'z1', from: '07:00', to: '09:00', code: 'AZ', cost: '', desc: 'Kopf' }, { id: 'z2', from: '09:00', to: '11:30', code: 'AZ', cost: '14', desc: 'Halle' }, { id: 'z3', from: '11:30', to: '12:00', code: 'AZ', cost: 'P', desc: '' }] }] }, base));
      showView('jobs'); openJob('ja');
      openAssignSheets('ja');
      const signedDisabled = document.querySelector('.assign-list input[value="na2"]').disabled;
      document.querySelector('.assign-list input[value="na1"]').checked = true;
      confirmAssignSheets('ja');
      const na1 = appData.sheets.find(x => x.id === 'na1');
      // Werkstatt über das Zettel-Menü: nur die Zeile ohne Kostenstelle ist vorausgewählt
      openEditor('nw1');
      openAssignToJob('nw1');
      assignSheetToJob('nw1', 'ja');
      const pre = Array.from(document.querySelectorAll('.assign-list input')).map(i => i.checked).join(',');
      confirmAssignWorkshopLines('nw1', 'ja');
      const costs = appData.sheets.find(x => x.id === 'nw1').days[0].entries.map(e => e.cost).join(',');
      const hours = jobHours(getJob('ja')).worked; // 8 h Montage + 2 h Werkstatt
      closeEditor();
      appData.sheets = appData.sheets.filter(x => !['na1', 'na2', 'nw1'].includes(x.id));
      appData.jobs = appData.jobs.filter(j => j.id !== 'ja');
      return [signedDisabled, na1.orderNo, na1.vessel, na1.engines[0].number, pre, costs, hours].join('|');
    });
    assert(assign === 'true|SR26/000960|MS Nachtrag|N-1|true,false|SR26/000960,14,P|600', `Nachträglich zuordnen ${assign}`, errors);

    // Übergabe: Stand aus Zetteln + Befunden (nur lesend) zusammenfassen
    await page.evaluate(() => new Promise((res, rej) => {
      const r = indexedDB.open('befunde', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('store');
      r.onsuccess = () => {
        const tx = r.result.transaction('store', 'readwrite');
        tx.objectStore('store').put({ orders: [{ id: 'bo1', orderNo: 'SR26/000970', status: 'offen', engines: [{}], sheets: [
          { id: 'b1', type: 'liner', rating: 'bad', summary: 'Zyl. 3 außer Toleranz', advice: 'Buchse tauschen', data: {} },
          { id: 'b2', type: 'parts', rating: '', data: { items: [{ part: 'Laufbuchse', reason: 'Zyl. 3', status: 'order' }, { part: 'Dichtsatz', status: 'none' }] } }] }] }, 'appData');
        tx.oncomplete = () => { r.result.close(); res(); };
        tx.onerror = () => rej(tx.error);
      };
      r.onerror = () => rej(r.error);
    }));
    const handover = await page.evaluate(async () => {
      appData.jobs.push(normalizeData({ jobs: [{ id: 'jh', orderNo: 'SR26/000970', customer: 'Reederei Nord', vessel: 'MS Übergabe', assigned: ['Max Monteur', 'Erik Elektro'] }] }).jobs[0]);
      appData.sheets.push(normalizeSheet({ id: 'nh1', type: 'montage', orderNo: 'SR26/000970', customer: 'Reederei Nord', vessel: 'MS Übergabe', worker: 'Max Monteur',
        engines: [{ make: 'MAN', number: 'H-1', hours: '5000' }], days: [{ id: 'dh1', date: '2026-11-17', entries: [
          { id: 'h1', from: '07:00', to: '12:00', code: 'AZ', desc: 'Zylinderkopf 3 demontiert' }, { id: 'h2', from: '12:30', to: '16:00', code: 'AZ', desc: 'Laufbuchse vermessen' }] }] }));
      showView('jobs'); openJob('jh');
      const card = !!document.querySelector('#job-body [onclick^="createHandover"]');
      await createHandover('SR26/000970', 'job');
      const ho = getActiveHandover();
      const view = currentView;
      const before = [ho.befunde === null, ho.open.length, document.querySelectorAll('#handover-body .ho-bf').length, !!document.querySelector('#handover-body [data-hb="to"]')].join(',');
      // Befunde nur auf Wunsch
      await toggleHandoverBefunde();
      const ui = document.querySelectorAll('#handover-body .ho-task').length + '/' + document.querySelectorAll('#handover-body .ho-bf').length;
      // Eingaben über die Ansicht
      const notes = document.querySelector('#handover-body [data-hb="notes"]');
      notes.value = 'Kopf liegt auf der Werkbank'; notes.dispatchEvent(new Event('input', { bubbles: true }));
      addHandoverTask();
      const inp = document.querySelector('#handover-body [data-hb-task="2"]');
      inp.value = 'Zylinderkopf 3 montieren'; inp.dispatchEvent(new Event('input', { bubbles: true }));
      toggleHandoverTask(0);
      // Befunde wieder aus → nicht abgehakter Vorschlag fällt weg, eigene Arbeit und abgehakter bleiben
      await toggleHandoverBefunde();
      const offState = [ho.befunde === null, ho.open.length, buildHandoverPrintHtml(ho).includes('n.i.O.')].join(',');
      await toggleHandoverBefunde();
      ho.signFrom = { img: 'data:image/png;base64,iVBORw0KGgo=', name: 'Max Monteur', at: new Date().toISOString() };
      afterSignChange('hoFrom');
      const locked = document.querySelector('#handover-body [data-hb="notes"]').readOnly;
      toggleHandoverTask(1); // abhaken geht auch nach Unterschrift
      const pr = buildHandoverPrintHtml(ho);
      const prOk = pr.includes('☑') && pr.includes('Laufbuchse') && pr.includes('n.i.O.') && pr.includes('Kopf liegt auf der Werkbank') && !pr.includes('Monteure bisher');
      // Stunden nur auf Wunsch, Unterschriften nur wenn genutzt, kein „Erstellt mit“
      const hoursOff = !pr.includes('8,50 h') && !document.querySelector('#handover-body .oh-range');
      const signs = (pr.match(/class="pr-sign"/g) || []).length + ',' + pr.includes('Übernommen') + ',' + pr.includes('Erstellt mit');
      ho.signFrom = null; afterSignChange('hoFrom');
      toggleHandoverHours();
      const hoursOn = buildHandoverPrintHtml(ho).includes('8,50 h · 1 Tag') && !!document.querySelector('#handover-body .oh-range');
      const noSigns = !buildHandoverPrintHtml(ho).includes('pr-signs');
      const hoursCheck = [hoursOff, signs, hoursOn, noSigns].join(',');
      const syncKey = localSyncItems().has('handover:' + ho.id);
      closeHandover();
      const back = currentView + '|' + document.querySelectorAll('#job-body [onclick^="openHandover"]').length;
      return [hoursCheck, card, view, before, ho.done, ho.stats.worked, ho.befunde.sheets.length, ho.open.map(t => (t.done ? 'x' : '-') + t.text).join(' ; '), ui, offState, locked, prOk, syncKey, back].join('|');
    });
    await page.screenshot({ path: path.join(OUT, `${label}-30-auftrag-mit-uebergabe.png`), fullPage: true });
    await page.evaluate(() => { openHandover(appData.handovers[0].id, 'job'); });
    await page.screenshot({ path: path.join(OUT, `${label}-31-uebergabe.png`), fullPage: true });
    await page.evaluate(() => {
      appData.handovers = []; appData.jobs = appData.jobs.filter(j => j.id !== 'jh'); appData.sheets = appData.sheets.filter(x => x.id !== 'nh1');
      showView('sheets');
      return new Promise(res => { const r = indexedDB.deleteDatabase('befunde'); r.onsuccess = r.onerror = r.onblocked = () => res(); });
    });
    assert(handover === 'true,1,false,false,true,true|true|handover|true,0,0,false|Zylinderkopf 3 demontiert\nLaufbuchse vermessen|510|2|'
      + 'xErsatzteil bestellen: Laufbuchse – Zyl. 3 ; xZylinderkopf 3 montieren ; -n.i.O. Laufbuchse: Buchse tauschen|2/2|true,2,false|true|true|true|job|1', `Übergabe ${handover}`, errors);

    // Urlaub: Monteur beantragt, Büro genehmigt / lehnt ab / storniert, Anspruch anpassen
    const leave = await page.evaluate(async () => {
      const prevRole = appData.role, prevName = appData.settings.name;
      appData.role = 'tech'; appData.settings.name = 'Uwe Urlaub'; applyRole();
      appData.technicians.push({ id: 'tu', name: 'Uwe Urlaub', phone: '', startDate: '' });
      // Feiertag zählt nicht als Urlaubstag
      appData.daysOff.push({ id: 'fu', date: '2027-03-03', type: 'feiertag', worker: 'Uwe Urlaub' });
      showView('hours'); hoursMonth = '2027-03'; renderHours();
      const card0 = document.querySelector('#hours-body .vac-card .vac-rest b').textContent;
      openLeaveRequest();
      document.getElementById('leave-from').value = '2027-03-01'; document.getElementById('leave-to').value = '2027-03-07';
      updateLeaveCalc();
      const calc = document.querySelector('#leave-calc .leave-sum b').textContent;
      document.getElementById('leave-note').value = 'Skiurlaub';
      submitLeaveRequest();
      const s1 = vacationSummary('Uwe Urlaub', 2027);
      const optUrlaub = (() => { openDayOffModal(); const has = !!document.querySelector('#off-type option[value="urlaub"]'); closeModal(); return has; })();
      // zweiter Antrag, der abgelehnt wird
      openLeaveRequest();
      document.getElementById('leave-from').value = '2027-06-07'; document.getElementById('leave-to').value = '2027-06-08';
      submitLeaveRequest();
      // Büro
      appData.role = 'office'; applyRole(); showView('plan');
      planWeekStart = '2027-03-01'; renderPlan();
      const badge = document.getElementById('plan-badge').textContent;
      const inbox = document.querySelectorAll('.leave-inbox .leave-req').length;
      const planAntrag = document.querySelectorAll('.plan-abs.off-antrag').length;
      const [r1, r2] = appData.leaveRequests.filter(r => r.worker === 'Uwe Urlaub').sort((a, b) => a.from.localeCompare(b.from));
      approveLeave(r1.id);
      rejectLeave(r2.id); document.getElementById('leave-answer').value = 'Einsatz MS Hanna'; confirmRejectLeave(r2.id);
      const s2 = vacationSummary('Uwe Urlaub', 2027);
      const offs = appData.daysOff.filter(o => o.requestId === r1.id).map(o => o.date.slice(8)).join(',');
      const badge2 = document.getElementById('plan-badge').hidden;
      // Akte: Anspruch 28 + 2 Übertrag, Büro trägt 1 Tag direkt ein
      openStaff('tu'); staffMonth = '2027-03'; renderStaff();
      setStaffVacation('vacationDays', '28'); setStaffVacation('carry', '2', 2027);
      openLeaveRequest('Uwe Urlaub');
      document.getElementById('leave-from').value = '2027-03-10'; document.getElementById('leave-to').value = '2027-03-10';
      submitLeaveRequest();
      const s3 = vacationSummary('Uwe Urlaub', 2027);
      const staffRows = document.querySelectorAll('#staff-body .leave-row').length;
      // Stornieren gibt die Tage zurück
      cancelLeave(r1.id); await new Promise(r => setTimeout(r, 50)); document.querySelector('#modal .btn-danger').click(); await new Promise(r => setTimeout(r, 50));
      const s4 = vacationSummary('Uwe Urlaub', 2027);
      // Monteur sieht Antwort
      appData.role = 'tech'; applyRole(); showView('hours');
      const rejectedShown = document.querySelector('#hours-body .leave-row.st-rejected small').textContent.includes('Einsatz MS Hanna');
      // aufräumen
      appData.leaveRequests = appData.leaveRequests.filter(r => r.worker !== 'Uwe Urlaub');
      appData.daysOff = appData.daysOff.filter(o => o.worker !== 'Uwe Urlaub');
      appData.technicians = appData.technicians.filter(t => t.id !== 'tu');
      appData.role = prevRole; appData.settings.name = prevName; applyRole(); hoursMonth = null; planWeekStart = null; showView('sheets');
      return [card0, calc, `${s1.used}/${s1.pending}/${s1.free}`, optUrlaub, badge, inbox, planAntrag > 0, `${s2.used}/${s2.pending}/${s2.rest}`, offs, badge2,
        `${s3.total}/${s3.used}/${s3.rest}`, staffRows, `${s4.used}/${s4.rest}`, rejectedShown].join('|');
    });
    assert(leave === '30|4 Tage|0/4/26|false|2|2|true|4/0/26|01,02,04,05|true|30/5/25|3|1/29|true', `Urlaub ${leave}`, errors);
    await page.screenshot({ path: path.join(OUT, `${label}-40-urlaub.png`), fullPage: true });

    // Urlaub anteilig im Eintrittsjahr
    const prorata = await page.evaluate(() => {
      appData.technicians.push({ id: 'tp', name: 'Paul Neu', startDate: '2027-03-15' });
      const t = appData.technicians.find(x => x.id === 'tp');
      const r = [];
      r.push(vacationSummary('Paul Neu', 2026).base, vacationSummary('Paul Neu', 2027).base, vacationSummary('Paul Neu', 2028).base);
      t.startDate = '2027-03-01'; r.push(vacationSummary('Paul Neu', 2027).base);
      t.startDate = '2027-01-01'; r.push(vacationSummary('Paul Neu', 2027).base);
      t.startDate = '2027-08-10'; t.vacationDays = 28; r.push(vacationSummary('Paul Neu', 2027).base);
      openStaff('tp'); staffMonth = '2027-08'; renderStaff();
      const txt = document.querySelector('#staff-body .vac-head').textContent.replace(/\s+/g, ' ');
      appData.technicians = appData.technicians.filter(x => x.id !== 'tp'); showView('sheets');
      return r.join(',') + '|' + txt.includes('anteilig 4/12 von 28 = 9');
    });
    assert(prorata === '0,23,30,25,30,9|true', `Urlaub anteilig ${prorata}`, errors);

    // Heiligabend und Silvester zählen halb
    const xmas = await page.evaluate(() => {
      const prevRole = appData.role, prevName = appData.settings.name;
      appData.role = 'tech'; appData.settings.name = 'Xaver Weihnacht'; applyRole();
      openLeaveRequest();
      document.getElementById('leave-from').value = '2027-12-20'; document.getElementById('leave-to').value = '2027-12-31';
      updateLeaveCalc();
      const calc = document.querySelector('#leave-calc .leave-sum').textContent.replace(/\s+/g, ' ').trim();
      submitLeaveRequest();
      const pend = vacationSummary('Xaver Weihnacht', 2027).pending;
      appData.role = 'office'; applyRole();
      approveLeave(appData.leaveRequests.find(r => r.worker === 'Xaver Weihnacht').id);
      const s = vacationSummary('Xaver Weihnacht', 2027);
      appData.leaveRequests = appData.leaveRequests.filter(r => r.worker !== 'Xaver Weihnacht');
      appData.daysOff = appData.daysOff.filter(o => o.worker !== 'Xaver Weihnacht');
      appData.role = prevRole; appData.settings.name = prevName; applyRole(); showView('sheets');
      return [calc, pend, s.used, formatDays(s.rest)].join('|');
    });
    assert(xmas === '9 TageUrlaub (Wochenenden und Feiertage zählen nicht; Heiligabend und Silvester halb)|9|9|21', `Heiligabend/Silvester halb ${xmas}`, errors);

    // Ausdruck auf Englisch (Montagezettel, Auftrag → neue Zettel, Zusammenstellung)
    const english = await page.evaluate(() => {
      const sh = normalizeSheet({ id: 'en1', type: 'montage', orderNo: 'SR26/000888', customer: 'Nordic Shipping', vessel: 'MV Aurora', worker: appData.settings.name,
        material: true, materialNote: 'Gaskets', finished: false, engines: [{ name: 'Motor BB', make: 'MTU', number: 'E-1', hours: '1200' }, { name: 'Motor SB', make: 'MTU' }],
        travelOut: { on: true, duration: '1:30', from: 'Hamburg', to: 'Kiel', vehicle: 'Firmenwagen' },
        days: [{ id: 'den', date: '2026-12-02', away: '24h', hotel: true, breakfast: true, entries: [{ id: 'x1', from: '07:00', to: '15:30', code: 'AZ', desc: 'Overhaul cylinder heads' }] }] });
      appData.sheets.push(sh);
      openEditor('en1');
      const de = buildPrintHtml(sh);
      setSheetLang('en');
      const en = buildPrintHtml(sh);
      const segOn = document.querySelector('#editor-body .lang-row .on, .lang-row .on').textContent;
      // Nächster Tag übernimmt Englisch
      const next = nextDaySheet('en1');
      const nextLang = getActiveSheet().lang;
      const ord = buildOrderPrintHtml('SR26/000888');
      const checks = [
        de.includes('Montagezettel') && de.includes('Ausgeführte Arbeiten'),
        en.includes('Service Report') && en.includes('Work performed') && en.includes('Wednesday, 02 Dec 2026'),
        en.includes('Signature customer') && en.includes('Job completed') && en.includes('Engine PS') && en.includes('Company car'),
        en.includes('AZ = Working time') && en.includes('Outward journey') && !en.includes('Ausgeführte'),
        /8\.50 h/.test(en),
        segOn, nextLang,
        ord.includes('Service Report – Order SR26/000888') && ord.includes('Allowance') && ord.includes('24 h away')
      ].join('|');
      closeEditor();
      appData.sheets = appData.sheets.filter(x => x.orderNo !== 'SR26/000888');
      showView('sheets');
      return checks;
    });
    assert(english === 'true|true|true|true|true|English|en|true', `Ausdruck Englisch ${english}`, errors);

    // Lange Titel dürfen die Seite nicht verbreitern (Handy zoomt sonst heraus)
    const overflow = await page.evaluate(() => {
      const long = 'Zwischenrad Räderkasten Abdeckung abgezogen befundet und Laufring von Mitnehmerflansch abgezogen';
      appData.sheets.push(normalizeSheet({ id: 'ov1', type: 'werkstatt', days: [{ id: 'dov', date: todayISO(), entries: [{ id: 'eov', from: '07:00', to: '15:00', cost: '120', desc: long + ' ' + long }] }] }));
      homeShowList = true; showView('sheets');
      const maxRight = Math.max(...Array.from(document.querySelectorAll('#sheet-browser *')).map(e => e.offsetParent ? e.getBoundingClientRect().right : 0), 0);
      const res = Math.round(maxRight) <= window.innerWidth;
      appData.sheets = appData.sheets.filter(x => x.id !== 'ov1'); homeShowList = false; showView('sheets');
      return res;
    });
    assert(overflow, 'Langer Zettel-Titel verbreitert die Seite', errors);

    // Backup laden: Zusammenführen behält Vorhandenes, ergänzt Neues, neuerer Stand gewinnt
    const merge = await page.evaluate(async () => {
      const before = appData.sheets.length;
      const backup = JSON.parse(JSON.stringify(appData));
      const keep = appData.sheets[0];
      keep.updatedAt = '2026-06-01T00:00:00Z'; keep.note = 'AKTUELL';
      backup.sheets[0].updatedAt = '2026-01-01T00:00:00Z'; backup.sheets[0].note = 'ALT';
      backup.sheets.push(normalizeSheet({ id: 'bk1', type: 'werkstatt', worker: 'Max Monteur', days: [{ id: 'dbk', date: '2026-01-05', entries: [] }], updatedAt: '2026-01-05T00:00:00Z' }));
      backup.jobs.push({ id: 'bkjob', orderNo: 'SR26/000555', updatedAt: '2026-02-01T00:00:00Z' });
      const p = chooseImportMode('Test');
      const btns = document.querySelectorAll('#modal .type-btn').length;
      __importResolve('merge');
      const mode = await p;
      const st = mergeBackupData(appData, normalizeData(backup));
      const res = [btns, mode, appData.sheets.length - before, keep.note, st.added, appData.jobs.some(j => j.id === 'bkjob')].join('|');
      appData.sheets = appData.sheets.filter(x => x.id !== 'bk1');
      appData.jobs = appData.jobs.filter(j => j.id !== 'bkjob');
      keep.note = '';
      return res;
    });
    assert(merge === '2|merge|1|AKTUELL|2|true', `Backup zusammenführen ${merge}`, errors);

    // Persistenz: neu laden, Daten müssen noch da sein
    await page.evaluate(() => saveData(true));
    await page.reload();
    await page.waitForTimeout(800);
    const n = await page.evaluate(() => appData.sheets.length);
    assert(n === 3, `nach Reload 3 Zettel erwartet, sind ${n}`, errors);
    const after = await page.evaluate(() => [appData.role, appData.jobs.length, document.getElementById('modal').classList.contains('open')].join('|'));
    assert(after === 'tech|1|false', `Rolle/Aufträge nach Reload ${after}`, errors);

    await ctx.close();
  }

  await browser.close();
  server.close();
  console.log(`Screenshots: ${OUT}`);
  if (errors.length) { console.log('FEHLER:\n' + errors.join('\n')); process.exit(1); }
  console.log('OK - keine JS-Fehler, Rechnungen stimmen.');
})().catch(e => { console.error(e); server.close(); process.exit(1); });
