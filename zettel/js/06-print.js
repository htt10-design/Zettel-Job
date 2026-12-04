// =====================================================================
// 06-print: Druckansicht (A4) – einzelner Zettel oder zusammengestellter
// Auftrag. Über den Druckdialog auch als PDF speicherbar.
// =====================================================================

// Einheitliche Spaltenbreiten für alle Tagesblöcke und die Summen
const PRINT_COLS = '<colgroup><col style="width:9%"><col style="width:9%"><col style="width:7%"><col style="width:10%"><col style="width:10%"><col></colgroup>';
// Werkstatt: breitere Spalte für die Kostenstelle (z.B. SR26/000244)
const PRINT_COLS_COST = '<colgroup><col style="width:8%"><col style="width:8%"><col style="width:15%"><col style="width:9%"><col style="width:9%"><col></colgroup>';

// ---------- Drucksprache (Deutsch / English) ----------
// Montagezettel und Zusammenstellung lassen sich für ausländische Kunden auf Englisch drucken
// (sheet.lang / Auftrag job.lang / Zusammenstellung orders[nr].lang). buildPrintDoc setzt printLang.
let printLang = 'de';
const PRINT_EN = {
  'Montagezettel': 'Service Report', 'Werkstattzettel': 'Workshop Report', 'Monteur': 'Technician', 'Auftrag': 'Order',
  'Auftragsnummer': 'Order no.', 'Auftraggeber / Kunde': 'Client / Customer', 'Schiff / Anlage': 'Vessel / Plant',
  'Fabrikat': 'Make', 'Motorbezeichnung': 'Engine type', 'Motornummer': 'Engine no.', 'Betriebsstunden': 'Operating hours',
  'Nr.': 'No.', 'Betriebsstd.': 'Op. hours', 'Motor': 'Engine',
  'Von': 'From', 'Bis': 'To', 'Art': 'Type', 'Kostenst.': 'Cost ctr.', 'Normal': 'Normal', 'Überst.': 'Overtime',
  'Ausgeführte Arbeiten': 'Work performed', 'Summe Tag': 'Day total', 'Gesamt': 'Total', 'keine Einträge': 'no entries',
  'Werkstatt': 'Workshop', 'Feiertag': 'Public holiday', 'Hotel': 'Hotel', 'Frühstück': 'Breakfast', 'Ja': 'Yes', 'Nein': 'No',
  'Summe aller Tage': 'Total of all days', 'Normal- / Überstunden': 'Normal / overtime hours', 'Gesamtstunden': 'Total hours',
  'Datum': 'Date', 'Strecke': 'Route', 'Km': 'km', 'Zeit': 'Time', 'Verkehrsmittel': 'Transport',
  'Material verwendet': 'Material used', 'Montage beendet': 'Job completed', 'Material': 'Material', 'Bemerkung': 'Remarks',
  'Unterschrift Monteur': 'Signature technician', 'Unterschrift Kunde': 'Signature customer',
  'Erstellt mit der Service-App': 'Created with Service-App', 'Anfahrt': 'Outward journey', 'Rückfahrt': 'Return journey',
  'Auslöse': 'Allowance', 'Tag': 'day', 'Tage': 'days',
  // Zeitarten (Standard)
  'Arbeitszeit': 'Working time', 'Rüstzeit': 'Preparation time', 'Fahrzeit': 'Travel time', 'Lenkzeit': 'Driving time',
  'Wartezeit': 'Waiting time', 'Pause': 'Break',
  // Verkehrsmittel
  'Firmenwagen': 'Company car', 'Privat-PKW': 'Private car', 'Mitfahrer': 'Passenger', 'Bahn': 'Train',
  'Flugzeug': 'Plane', 'Fähre': 'Ferry', 'Sonstiges': 'Other',
  // Abwesenheit
  'Keine Abwesenheit': 'No absence', '≥ 8,25 h weg von SDT': '≥ 8.25 h away from base', '24 h weg': '24 h away'
};
const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pt(text) { return printLang === 'en' && PRINT_EN[text] !== undefined ? PRINT_EN[text] : text; }
// Stunden im Druck: Englisch mit Punkt
function ph(min, withSign) { const t = formatHours(min, withSign); return printLang === 'en' ? t.replace(',', '.') : t; }
// Datum im Druck: Englisch „03 Dec 2026“ / mit Wochentag „Wednesday, 03 Dec 2026“
function pDate(iso, withWeekday) {
  if (printLang !== 'en') return formatDate(iso, withWeekday);
  const d = parseISODate(iso);
  if (!d) return '–';
  const txt = String(d.getDate()).padStart(2, '0') + ' ' + MONTHS_EN[d.getMonth()] + ' ' + d.getFullYear();
  return withWeekday ? WEEKDAYS_EN[d.getDay()] + ', ' + txt : txt;
}
function pDateRange(dates) {
  dates = dates.filter(Boolean).sort();
  if (!dates.length) return '';
  if (printLang !== 'en') return dates[0] === dates[dates.length - 1] ? formatDate(dates[0]) : formatDateShort(dates[0]) + ' – ' + formatDate(dates[dates.length - 1], false);
  return dates[0] === dates[dates.length - 1] ? pDate(dates[0], true) : pDate(dates[0], false) + ' – ' + pDate(dates[dates.length - 1], false);
}
// Motorbezeichnungen: Motor → Engine, BB/SB → PS/SB
function pEngine(label) {
  if (printLang !== 'en') return label;
  return String(label || '').replace(/\bMotor\b/g, 'Engine').replace(/\bBackbord\b/g, 'Port side').replace(/\bSteuerbord\b/g, 'Starboard').replace(/\bBB\b/g, 'PS');
}

// Umschalter „Ausdruck: Deutsch | English“ (onclickFn bekommt 'de' bzw. 'en')
function printLangSeg(cur, onclickFn, disabled) {
  return `<div class="lang-row"><span>Sprache Ausdruck</span><div class="seg mini-seg">${[['de', 'Deutsch'], ['en', 'English']].map(([v, l]) =>
    `<button type="button" class="${(cur === 'en' ? 'en' : 'de') === v ? 'on' : ''}" ${disabled ? 'disabled' : `onclick="${onclickFn}('${v}')"`}>${l}</button>`).join('')}</div></div>`;
}

// Motordaten (nur wenn etwas eingetragen ist)
// engines: [{ label, make, model, number, hours }] – label leer bei nur einem Motor
function engineRows(engines) {
  engines = (engines || []).filter(engineHasData);
  if (!engines.length) return '';
  if (engines.length === 1 && !engines[0].label) {
    const e = engines[0];
    return `
        <tr><th>${pt('Fabrikat')}</th><td>${escapeHtml(e.make || '–')}</td>
            <th>${pt('Motorbezeichnung')}</th><td>${escapeHtml(e.model || '–')}</td></tr>
        <tr><th>${pt('Motornummer')}</th><td>${escapeHtml(e.number || '–')}</td>
            <th>${pt('Betriebsstunden')}</th><td>${escapeHtml(e.hours || '–')}</td></tr>`;
  }
  // Mehrere Motoren: je Motor eine Zeile
  return engines.map(e => `
        <tr><th>${escapeHtml(pEngine(e.label || 'Motor'))}</th>
            <td colspan="3">${escapeHtml([e.make, e.model].filter(Boolean).join(' ') || '–')}
              · ${pt('Nr.')} ${escapeHtml(e.number || '–')} · ${pt('Betriebsstd.')} ${escapeHtml(e.hours || '–')}</td></tr>`).join('');
}

// Motoren eines Zettels mit Kurznamen für den Druck
function sheetEngineList(sheet) {
  return (sheet.engines || []).map((e, i) => ({ ...e, label: engineLabel(sheet, i) }));
}

function yesNoText(v) { return v === true ? pt('Ja') : v === false ? pt('Nein') : '–'; }

function awayText(v) {
  const o = AWAY_OPTIONS.find(x => x.value === (v || ''));
  return v && o ? pt(o.label) : '–';
}

function travelRow(label, t, date) {
  t = t || {};
  const vehicle = t.vehicle === 'Firmenwagen' && t.plate ? `${pt('Firmenwagen')} (${t.plate})` : (t.vehicle ? pt(t.vehicle) : '–');
  const m = parseDuration(t.duration);
  return `<tr>
    <th>${escapeHtml(pt(label))}</th>
    <td>${escapeHtml(date ? pDate(date, false) : '')}</td>
    <td>${escapeHtml(t.from || '–')} → ${escapeHtml(t.to || '–')}</td>
    <td class="num">${escapeHtml(t.km ? t.km + ' km' : '–')}</td>
    <td class="num">${m != null ? ph(m) : '–'}</td>
    <td>${escapeHtml(vehicle)}</td>
  </tr>`;
}

// Fahrten eines Zettels mit dem Datum des zugeordneten Tages
function sheetTravels(sheet) {
  if (sheet.type !== 'montage') return [];
  return TRAVEL_KEYS.filter(({ key }) => travelActive(sheet[key])).map(({ key, label }) => {
    const i = travelDayIndex(sheet, key);
    return { label, t: sheet[key], date: sheet[key].date || (sheet.days[i] ? sheet.days[i].date : '') };
  });
}

// Druckdokument aus beliebig vielen Tagen (auch aus mehreren Zetteln)
// doc: { title, subtitle, isMontage, orderNo, customer, vessel, items: [{sheet, di}],
//        travels, material, materialNotes, finished, notes, signWorker, signCustomer, summary }
function buildPrintDoc(doc) {
  printLang = doc.lang === 'en' ? 'en' : 'de';
  const s = appData.settings;
  const num = m => m ? ph(m).replace(' h', '') : '';
  const cols = doc.isMontage ? PRINT_COLS : PRINT_COLS_COST;
  const totals = { worked: 0, normal: 0, ot: 0 };
  const byCode = {};

  const items = doc.items.slice().sort((a, b) => (a.sheet.days[a.di].date || '').localeCompare(b.sheet.days[b.di].date || ''));
  const dayRows = items.map(({ sheet, di, onlyCost }) => {
    const d = sheet.days[di];
    const split = onlyCost ? orderDaySplit(sheet, di, onlyCost) : daySplit(sheet, di);
    if (onlyCost) split.lines.forEach(l => { l.code = 'WS'; }); // Werkstatt-Zeilen dieses Auftrags
    totals.worked += split.worked; totals.normal += split.normal; totals.ot += split.ot;
    const lines = split.lines;
    lines.forEach(l => { if (l.minutes) byCode[l.code || '?'] = (byCode[l.code || '?'] || 0) + l.minutes; });
    const rows = lines.length ? lines.map(l => {
      let from = '', to = '', desc = '';
      if (l.kind === 'entry') {
        from = l.entry.from || ''; to = l.entry.to || ''; desc = l.entry.desc || '';
      } else {
        const t = sheet[l.key] || {};
        const route = [t.from, t.to].filter(Boolean).join(' → ');
        desc = pt(l.label) + (route ? ': ' + route : '') + (t.km ? ` (${t.km} km)` : '');
      }
      const normalCell = l.counts ? num(l.normal) : `<s>${num(l.minutes)}</s>`;
      return `
        <tr class="${l.kind === 'travel' ? 'travel' : ''}">
          <td class="num">${escapeHtml(from)}</td>
          <td class="num">${escapeHtml(to)}</td>
          <td class="code">${escapeHtml(l.code || '')}</td>
          <td class="num">${normalCell}</td>
          <td class="num">${num(l.ot)}</td>
          <td>${escapeHtml(desc)}</td>
        </tr>`;
    }).join('') : `<tr><td colspan="6" class="muted">${pt('keine Einträge')}</td></tr>`;

    // Kopfzeile des Tages: Datum links, Auslöse/Hotel rechts
    const info = [];
    if (onlyCost) info.push(pt('Werkstatt'));
    const hol = !onlyCost && sheetHoliday(sheet, di);
    if (hol) info.push(pt('Feiertag') + ': ' + hol.name);
    if (doc.isMontage && d.away) info.push(awayText(d.away));
    if (doc.isMontage && d.hotel) info.push(pt('Hotel') + (d.hotelName ? ': ' + d.hotelName : '') + ' · ' + pt('Frühstück') + ' ' + yesNoText(d.breakfast));
    const wd = parseISODate(d.date);
    return `
      <div class="pr-day">
        <div class="pr-day-head">
          <span class="pr-day-date">${printLang === 'en' ? escapeHtml(pDate(d.date, true)) : `${wd ? WEEKDAYS_LONG[wd.getDay()] : ''}, ${escapeHtml(formatDate(d.date, false))}`}</span>
          <span class="pr-day-info">${escapeHtml(info.join('   |   '))}</span>
        </div>
        <table class="pr-times">
          ${cols}
          <thead><tr><th>${pt('Von')}</th><th>${pt('Bis')}</th><th>${pt(doc.isMontage ? 'Art' : 'Kostenst.')}</th><th class="num">${pt('Normal')}</th><th class="num">${pt('Überst.')}</th><th>${pt('Ausgeführte Arbeiten')}</th></tr></thead>
          <tbody>${rows}</tbody>
          <tfoot><tr>
            <td colspan="3">${pt('Summe Tag')}</td>
            <td class="num">${num(split.normal) || '0,00'}</td>
            <td class="num">${num(split.ot) || '0,00'}</td>
            <td class="day-all">${pt('Gesamt')} ${ph(split.worked)}</td>
          </tr></tfoot>
        </table>
      </div>`;
  }).join('');

  // Legende: Zeitarten (Montage) bzw. verwendete Kostenstellen mit Bezeichnung (Werkstatt)
  const legend = doc.isMontage
    ? s.codes.map(c => `${escapeHtml(c.code)} = ${escapeHtml(pt(c.label))}`).join(' · ') + (byCode.WS ? ' · WS = ' + pt('Werkstatt') : '')
    : Object.keys(byCode).map(k => getCostCenter(k)).filter(c => c && c.label).map(c => `${escapeHtml(c.no)} = ${escapeHtml(c.label)}`).join(' · ');
  const codeTotals = Object.keys(byCode).map(k => `<span><b>${escapeHtml(k)}</b> ${ph(byCode[k])}</span>`).join('');
  const sigImg = sig => sig && sig.img ? `<img src="${sig.img}" alt="">` : '';
  const sigMeta = sig => sig ? escapeHtml([sig.name, sig.at ? (printLang === 'en' ? pDate(sig.at.slice(0, 10), false) : new Date(sig.at).toLocaleDateString('de-DE')) : ''].filter(Boolean).join(', ')) : '';
  const notes = (doc.notes || []).filter(Boolean);
  const matNotes = (doc.materialNotes || []).filter(Boolean);

  return `
    <div class="pr-page">
      <div class="pr-head">
        <div>
          <div class="pr-title">${escapeHtml(doc.title)}</div>
          <div class="pr-sub">${escapeHtml(doc.subtitle || '')}</div>
        </div>
        <div class="pr-worker">
          <span>${pt('Monteur')}</span>
          <strong>${escapeHtml(s.name || '______________________')}</strong>
        </div>
      </div>

      ${doc.isMontage ? `
      <table class="pr-info">
        <tr><th>${pt('Auftragsnummer')}</th><td>${escapeHtml(doc.orderNo || '–')}</td>
            <th>${pt('Auftraggeber / Kunde')}</th><td>${escapeHtml(doc.customer || '–')}</td></tr>
        <tr><th>${pt('Schiff / Anlage')}</th><td colspan="3">${escapeHtml(doc.vessel || '–')}</td></tr>
        ${engineRows(doc.engines)}
      </table>` : ''}

      ${dayRows}

      <table class="pr-totals">
        ${cols}
        <tr><td colspan="3">${pt('Summe aller Tage')}</td><td class="num">${ph(totals.normal).replace(' h', '')}</td><td class="num">${ph(totals.ot).replace(' h', '')}</td><td>${pt('Normal- / Überstunden')}</td></tr>
        <tr class="grand"><td colspan="3">${pt('Gesamtstunden')}</td><td colspan="2" class="num">${ph(totals.worked)}</td><td class="pr-codes">${codeTotals}</td></tr>
      </table>
      <div class="pr-legend">${legend}</div>

      ${doc.summary || ''}

      ${doc.isMontage ? `
      ${doc.travels.length ? `
      <table class="pr-travel">
        <thead><tr><th></th><th>${pt('Datum')}</th><th>${pt('Strecke')}</th><th>${pt('Km')}</th><th>${pt('Zeit')}</th><th>${pt('Verkehrsmittel')}</th></tr></thead>
        <tbody>${doc.travels.map(x => travelRow(x.label, x.t, x.date)).join('')}</tbody>
      </table>` : ''}

      <table class="pr-info">
        <tr><th>${pt('Material verwendet')}</th><td>${yesNoText(doc.material)}</td>
            <th>${pt('Montage beendet')}</th><td>${yesNoText(doc.finished)}</td></tr>
        ${doc.material === true && matNotes.length ? `<tr><th>${pt('Material')}</th><td colspan="3" class="pre">${escapeHtml(matNotes.join('\n'))}</td></tr>` : ''}
        ${notes.length ? `<tr><th>${pt('Bemerkung')}</th><td colspan="3" class="pre">${escapeHtml(notes.join('\n'))}</td></tr>` : ''}
      </table>

      <div class="pr-signs">
        <div class="pr-sign"><div class="pr-sign-img">${sigImg(doc.signWorker)}</div><div class="pr-sign-line">${pt('Unterschrift Monteur')} ${sigMeta(doc.signWorker) ? '· ' + sigMeta(doc.signWorker) : ''}</div></div>
        <div class="pr-sign"><div class="pr-sign-img">${sigImg(doc.signCustomer)}</div><div class="pr-sign-line">${pt('Unterschrift Kunde')} ${sigMeta(doc.signCustomer) ? '· ' + sigMeta(doc.signCustomer) : ''}</div></div>
      </div>` : (notes.length ? `<table class="pr-info"><tr><th>${pt('Bemerkung')}</th><td class="pre">${escapeHtml(notes.join('\n'))}</td></tr></table>` : '')}

      <div class="pr-foot">${pt('Erstellt mit der Service-App')} · ${escapeHtml(new Date().toLocaleString(printLang === 'en' ? 'en-GB' : 'de-DE', { dateStyle: 'short', timeStyle: 'short' }))}</div>
    </div>`;
}

function buildPrintHtml(sheet) {
  const isMontage = sheet.type === 'montage';
  const lang = isMontage && sheet.lang === 'en' ? 'en' : 'de';
  printLang = lang;
  return buildPrintDoc({
    lang,
    title: pt(isMontage ? 'Montagezettel' : 'Werkstattzettel'),
    subtitle: pDateRange(sheet.days.map(d => d.date)),
    isMontage,
    orderNo: sheet.orderNo, customer: sheet.customer, vessel: sheet.vessel,
    engines: sheetEngineList(sheet),
    items: sheet.days.map((d, di) => ({ sheet, di })),
    travels: sheetTravels(sheet),
    material: sheet.material,
    materialNotes: [sheet.materialNote],
    finished: sheet.finished,
    notes: [sheet.note],
    signWorker: sheet.signWorker,
    signCustomer: sheet.signCustomer
  });
}

// Druckrahmen: @page hat Rand 0 (dann druckt Chrome keine Kopf-/Fußzeilen mit Adresse/Datum).
// Den oberen/unteren Rand auf JEDER Seite liefern thead/tfoot, die der Browser je Seite wiederholt.
function printFrame(html) {
  return `<table class="pr-frame"><thead><tr><td><div class="pr-frame-gap"></div></td></tr></thead>`
    + `<tfoot><tr><td><div class="pr-frame-gap"></div></td></tr></tfoot><tbody><tr><td>${html}</td></tr></tbody></table>`;
}

// HTML in den Druckbereich setzen und Druckdialog öffnen
function printHtml(html, fileTitle) {
  flushSave();
  document.getElementById('print-area').innerHTML = printFrame(html);
  const oldTitle = document.title;
  // Dateiname-Vorschlag für "Als PDF speichern"
  document.title = fileTitle.replace(/[\\/:*?"<>|]+/g, '-');
  setTimeout(() => {
    window.print();
    document.title = oldTitle;
  }, 50);
}

function printActiveSheet() {
  const sheet = getActiveSheet();
  if (!sheet) return;
  printHtml(buildPrintHtml(sheet),
    [sheet.type === 'montage' ? (sheet.lang === 'en' ? 'Service-Report' : 'Montagezettel') : 'Werkstattzettel', sheet.orderNo, sheet.vessel || sheet.customer, sheetFirstDate(sheet)].filter(Boolean).join('_'));
}

window.printActiveSheet = printActiveSheet;
