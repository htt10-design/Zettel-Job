// =====================================================================
// 11-report: Zusammengefasster Befundbericht für den ganzen Auftrag.
// Ein Button am Auftrag → Dialog (Stand der Blätter, Fazit, Empfehlung,
// Gesamtbewertung, Optionen) → Druck: Kopf, Anlass, Ergebnis, Ergebnisse
// je Prüfung (automatisch zusammengefasst), Handlungsbedarf, Empfehlung,
// Fotodokumentation, Unterschrift, optional alle Blätter als Anlage.
// =====================================================================

// Kurzfassung eines Blatts in wenigen Zeilen
function sheetDigest(order, sheet) {
  const t = getType(sheet.type);
  const e = order.engines[sheet.engine || 0] || newEngine();
  const lines = [];
  const list = arr => arr.join(', ');
  const posWord = cfg => cfg.posKind === 'cyl' ? 'Zyl.' : 'Lager';

  if (showMeasure(sheet)) t.measure.forEach(cfg0 => {
    const d = sheet.data[cfg0.key] || {};
    const cfg = effCfg(cfg0, d);
    const pos = tablePositions(order, sheet, cfg);
    const res = computeTable(cfg, d, pos);
    const dec = cfg.dec || 3;
    if (!res.measured) { lines.push(`${cfg.title}: nicht gemessen`); return; }
    const parts = [`${res.measured}/${pos.length} gemessen`];
    if (cfg.kind === 'grid') {
      const all = res.rows.filter(r => r.min != null);
      parts.push(`Bereich ${formatNum(Math.min(...all.map(r => r.min)), dec)} – ${formatNum(Math.max(...all.map(r => r.max)), dec)} mm`);
      const ov = res.rows.filter(r => r.oval.n != null).sort((a, b) => b.oval.n - a.oval.n)[0];
      if (ov) parts.push(`Ovalität max. ${formatNum(ov.oval.n, dec)} (${ov.pos})`);
      const co = res.rows.filter(r => r.conic.n != null).sort((a, b) => b.conic.n - a.conic.n)[0];
      if (co) parts.push(`Konizität max. ${formatNum(co.conic.n, dec)} (${co.pos})`);
    } else if (cfg.kind === 'points') {
      const ms = res.rows.filter(r => r.mean.n != null);
      if (ms.length) parts.push(`${cfg.points.length > 1 ? 'Mittelwerte' : 'Werte'} ${formatNum(Math.min(...ms.map(r => r.mean.n)), dec)} – ${formatNum(Math.max(...ms.map(r => r.mean.n)), dec)} mm`);
    } else {
      cfg.pairs.forEach(pr => {
        const vals = res.rows.map(r => r.pairs.find(p => p.k === pr.k));
        if (cfg.boreOnly) {
          const ns = vals.flatMap(p => p.bore.map(x => x.n)).filter(n => n != null);
          if (ns.length) parts.push(`${pr.label}: ${pr.bore} ${formatNum(Math.min(...ns), dec)} – ${formatNum(Math.max(...ns), dec)} mm`);
        } else {
          const ns = vals.map(p => p.clr.n).filter(n => n != null);
          if (ns.length) parts.push(`${cfg.pairs.length > 1 ? pr.label + ': ' : ''}Spiel ${formatNum(Math.min(...ns), dec)} – ${formatNum(Math.max(...ns), dec)} mm`);
        }
      });
    }
    const bad = res.rows.filter(r => r.st === 'bad').map(r => r.pos);
    const obs = res.rows.filter(r => r.st === 'obs').map(r => r.pos);
    if (bad.length) parts.push(`außer Toleranz: ${posWord(cfg)} ${list(bad)}`);
    if (obs.length) parts.push(`an Verschleißgrenze: ${posWord(cfg)} ${list(obs)}`);
    if (!bad.length && !obs.length && specFilled(d.spec)) parts.push('alle Werte in Toleranz');
    lines.push(`${cfg.title}: ${parts.join(' · ')}`);
  });

  // Sichtbefund / Endoskopie / Checkliste: Zählung mit Positionen
  const countLine = (label, entries) => {
    const rated = entries.filter(x => x.r);
    if (!rated.length) return;
    const by = v => rated.filter(x => x.r === v).map(x => x.p);
    const parts = [];
    if (by('ok').length) parts.push(`${by('ok').length}× i.O.`);
    if (by('obs').length) parts.push(`${by('obs').length}× beobachten (${list(by('obs'))})`);
    if (by('bad').length) parts.push(`${by('bad').length}× n.i.O. (${list(by('bad'))})`);
    lines.push(`${label}: ${parts.join(' · ')}${rated.length < entries.length ? ` · ${entries.length - rated.length} ohne Bewertung` : ''}`);
  };
  if (showInspect(sheet)) t.inspect.forEach(cfg => {
    const rows = (sheet.data[cfg.key] || {}).rows || {};
    countLine(cfg.title, tablePositions(order, sheet, cfg).map(p => ({ p, r: (rows[p] || {}).rating })));
  });
  if (t.special === 'endoscopy') {
    const cyl = sheet.data.cyl || {};
    countLine('Zylinder', positions(e, 'cyl').map(p => ({ p, r: (cyl[p] || {}).rating })));
  }
  if (t.special === 'head') {
    const rows = headRows(order, sheet);
    const tol = rows.filter(r => r.st === 'bad').map(r => r.pos);
    const dmg = rows.filter(r => r.dmg === 'ja').map(r => r.pos);
    const parts = [`${nozzleStageLabel(sheet)}: ${rows.filter(r => r.tested).length}/${rows.length} Köpfe geprüft`];
    if (tol.length) parts.push(`außer Toleranz: ${list(tol)}`);
    if (dmg.length) parts.push(`äußere Beschädigung: ${list(dmg)}`);
    lines.push(parts.join(' · '));
  }
  if (t.special === 'nozzles') {
    const rows = nozzleRows(order, sheet);
    const bad = rows.filter(r => r.st === 'bad').map(r => r.pos);
    const ren = rows.filter(r => /erneuert/.test(r.note)).map(r => r.pos);
    const adj = rows.filter(r => /eingestellt|instandgesetzt/.test(r.note)).map(r => r.pos);
    const parts = [`${nozzleStageLabel(sheet)}: ${rows.filter(r => r.tested).length}/${rows.length} Düsen geprüft`];
    if (bad.length) parts.push(`n.i.O.: ${list(bad)}`);
    if (adj.length) parts.push(`eingestellt/instandgesetzt: ${list(adj)}`);
    if (ren.length) parts.push(`erneuert: ${list(ren)}`);
    lines.push(parts.join(' · '));
  }
  if (t.special === 'serials') {
    const groups = sheet.data.groups || [];
    const n = groups.reduce((s, g) => s + g.rows.filter(r => r.sn || r.snNew).length, 0);
    const swapped = groups.flatMap(g => g.rows.filter(r => r.snNew).map(r => `${g.label}${r.pos ? ' ' + r.pos : ''}`));
    if (n || swapped.length) lines.push(`${n} Seriennummern erfasst${swapped.length ? ` · getauscht: ${list(swapped)}` : ''}`);
  }
  if (t.special === 'parts') {
    const items = partItems(sheet).filter(it => it.part || it.reason);
    const by = v => items.filter(it => it.status === v).map(it => [it.qty && it.qty !== '1' ? it.qty + '×' : '', it.part, it.pos ? '(' + it.pos + ')' : ''].filter(Boolean).join(' '));
    if (by('order').length) lines.push('Zu bestellen: ' + list(by('order')));
    if (by('open').length) lines.push('Noch zu klären: ' + list(by('open')));
    if (by('ordered').length) lines.push('Bereits bestellt: ' + list(by('ordered')));
    if (!items.length) lines.push('keine Bauteile erfasst');
  }
  if (t.special === 'general') {
    const check = sheet.data.check || {};
    countLine('Checkliste', GENERAL_CHECK.map((c, i) => ({ p: c, r: (check[i] || {}).rating })).filter(x => x.r));
  }
  const fl = sheet.findings.filter(f => f.part || f.text);
  if (fl.length) lines.push(`${fl.length} ${fl.length === 1 ? 'Feststellung' : 'Feststellungen'}: ${fl.map(f => [f.part, f.text].filter(Boolean).join(' – ')).join('; ')}`);
  if (sheet.summary) lines.push(sheet.summary);
  return lines;
}

// Stand eines Blatts für den Dialog: fertig / ohne Bewertung / leer
function sheetState(order, sheet) {
  const prog = sheetProgress(order, sheet);
  if (prog === 'noch leer') return { cls: 'empty', text: 'noch leer' };
  if (sheetHasRating(sheet) && !sheetRating(order, sheet)) return { cls: 'open', text: 'ohne Bewertung' };
  return { cls: 'done', text: prog };
}

// ---------- Dialog ----------
// Gesamtbewertung im Bericht nur auf Wunsch (z.B. bei Grundüberholung uninteressant);
// ältere Aufträge mit gewählter Bewertung zeigen sie weiter
function reportShowsRating(order) {
  return order.reportShowRating != null ? !!order.reportShowRating : !!order.reportRating;
}

function openReportDialog() {
  const order = customerOrder(getActiveOrder()); // ohne interne Blätter
  if (!order.sheets.length) { showToast('Noch keine Blätter im Auftrag'); return; }
  const withRating = reportShowsRating(order);
  const auto = worstRating(order.sheets.map(s => sheetHasRating(s) ? sheetRating(order, s) : null).filter(Boolean));
  const states = order.sheets.map(s => sheetState(order, s));
  const openCount = states.filter(s => s.cls === 'empty' || (withRating && s.cls !== 'done')).length;
  const r = order.reportRating;
  openModal(`
    <h2 class="modal-title">Befundbericht</h2>
    <p class="muted small-text">Fasst alle Blätter dieses Auftrags übersichtlich zusammen: was geprüft und festgestellt wurde, was noch gemacht werden muss und was offen ist.</p>
    <div class="modal-sub">Stand der Blätter</div>
    <div class="rep-list">${order.sheets.map((s, i) => `
      <button class="rep-item st-${states[i].cls}" onclick="closeModal();openSheet('${s.id}')">
        <span class="rep-dot"></span>
        <span class="rep-name"><b>${escapeHtml(getType(s.type).label)}</b><small>${escapeHtml(states[i].text)}${order.engines.length > 1 ? ' · ' + escapeHtml(engineLabel(order, s.engine || 0)) : ''}</small></span>
        ${sheetHasRating(s) ? ratingBadge(sheetRating(order, s), sheetRating(order, s) ? null : '–') : ''}
      </button>`).join('')}</div>
    ${openCount ? `<p class="warn-text">⚠️ ${openCount} ${openCount === 1 ? 'Blatt ist' : 'Blätter sind'} noch leer${withRating ? ' oder ohne Bewertung' : ''} – antippen zum Ergänzen, oder trotzdem drucken.</p>` : ''}
    <label class="field"><span>Zusammenfassung</span><textarea rows="3" oninput="setReportText('reportSummary', this.value)" placeholder="z.B. Grundüberholung beider Motoren: Zylinderköpfe, Laufbuchsen und Lager geprüft und erneuert.">${escapeHtml(order.reportSummary || '')}</textarea></label>
    <label class="field"><span>Offene Punkte / fürs nächste Mal</span><textarea rows="3" oninput="setReportText('reportOpen', this.value)" placeholder="z.B. Ladeluftkühler beim nächsten Besuch reinigen, Abgasbalg B-Seite beobachten">${escapeHtml(order.reportOpen || '')}</textarea></label>
    <label class="field"><span>Empfehlung / weiteres Vorgehen</span><textarea rows="2" oninput="setReportText('reportAdvice', this.value)" placeholder="z.B. nächste Kontrolle in 2.000 Bh">${escapeHtml(order.reportAdvice || '')}</textarea></label>
    <p class="muted small-text">Handlungsbedarf aus den Blättern (n.i.O., beobachten, Bestellliste) kommt automatisch in den Bericht.</p>
    <label class="check"><input type="checkbox" id="rep-rating" ${withRating ? 'checked' : ''} onchange="toggleReportRating(this.checked)"> Gesamtbewertung (i.O. / beobachten / n.i.O.) im Bericht zeigen</label>
    ${withRating ? `
    <div class="rate-seg">${RATINGS.map(x => `<button type="button" class="r-${x.v} ${r === x.v ? 'on' : ''}" onclick="setReportRating('${x.v}')">${escapeHtml(x.label)}</button>`).join('')}</div>
    <p class="muted small-text">${r ? '' : auto ? 'Automatisch aus den Blättern: ' + escapeHtml(ratingLabel(auto)) : 'Noch keine Bewertung in den Blättern.'}</p>` : ''}
    <label class="check"><input type="checkbox" id="rep-photos" ${order.reportPhotos === false ? '' : 'checked'}> Fotodokumentation einfügen</label>
    <label class="check"><input type="checkbox" id="rep-attach" ${order.reportAttach ? 'checked' : ''}> Alle Mess- und Befundblätter als Anlage anhängen</label>
    <label class="check"><input type="checkbox" id="rep-sign" ${order.reportSign ? 'checked' : ''} ${appData.settings.ownSignature ? '' : 'disabled'}> Bericht mit meiner Unterschrift unterschreiben</label>
    ${appData.settings.ownSignature ? '' : '<p class="muted small-text">Keine Unterschrift hinterlegt – in den Einstellungen unter „Prüfer“ möglich.</p>'}
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="viewReportFromDialog()">👁 Ansehen</button>
      <button class="btn btn-primary" onclick="printReportFromDialog()">🖨️ Bericht drucken</button>
    </div>`, { wide: true });
}

function setReportText(key, v) {
  const order = getActiveOrder();
  order[key] = v;
  touchOrder(order);
}

// Häkchen Fotos/Anlage vor dem Neuzeichnen des Dialogs übernehmen
function keepReportChecks(order) {
  const ph = document.getElementById('rep-photos');
  const at = document.getElementById('rep-attach');
  if (ph) order.reportPhotos = ph.checked;
  if (at) order.reportAttach = at.checked;
  const sg = document.getElementById('rep-sign');
  if (sg && !sg.disabled) order.reportSign = sg.checked;
}

function toggleReportRating(on) {
  const order = getActiveOrder();
  keepReportChecks(order);
  order.reportShowRating = !!on;
  touchOrder(order);
  openReportDialog();
}

function setReportRating(v) {
  const order = getActiveOrder();
  keepReportChecks(order);
  order.reportRating = order.reportRating === v ? null : v;
  touchOrder(order);
  // Dialog neu zeichnen, eingegebene Texte stehen schon im Auftrag
  openReportDialog();
}

function viewReportFromDialog() {
  const order = getActiveOrder();
  keepReportChecks(order);
  touchOrder(order);
  openReportView(order.id, order.reportAttach ? 'all' : 'report');
}

function printReportFromDialog() {
  const order = getActiveOrder();
  keepReportChecks(order);
  touchOrder(order);
  closeModal();
  printReport(order, { photos: order.reportPhotos, attach: order.reportAttach });
}

// ---------- Druck ----------
// Feste Reihenfolge der Blätter im Bericht – bei jedem Motor gleich: Seriennummern, Allgemeines Befundblatt,
// dann die Prüfungen in der Reihenfolge des Katalogs (SHEET_TYPES), Bestellliste zum Schluss;
// Paare Eingang vor Ausgang, sonst Reihenfolge im Auftrag
const REPORT_FIRST = ['serials', 'general'];
const REPORT_LAST = ['parts'];
function reportSheets(order) {
  const rank = sh => {
    const id = sh.type;
    if (REPORT_FIRST.includes(id)) return REPORT_FIRST.indexOf(id);
    if (REPORT_LAST.includes(id)) return 1000 + REPORT_LAST.indexOf(id);
    const i = SHEET_TYPES.findIndex(t => t.id === id);
    return 10 + (i < 0 ? 900 : i);
  };
  const stage = sh => (sh.data && sh.data.stage === 'out' ? 1 : 0);
  return order.sheets.map((sh, i) => [sh, i])
    .sort((a, b) => ((a[0].engine || 0) - (b[0].engine || 0)) || (rank(a[0]) - rank(b[0])) || (stage(a[0]) - stage(b[0])) || a[1] - b[1])
    .map(x => x[0]);
}

// Offene Punkte aller Blätter, gruppiert: need = erforderlich, open = offen / zu klären (Bestellliste),
// watch = beobachten / beim nächsten Mal
function reportPoints(order, sheets) {
  const pts = { need: [], open: [], watch: [] };
  sheets.forEach(sh => {
    const base = { sheet: getType(sh.type).label, eng: sh.engine || 0 };
    if (getType(sh.type).special === 'parts') {
      partItems(sh).filter(it => it.part || it.reason).forEach(it => {
        const text = [it.qty && it.qty !== '1' ? it.qty + '×' : '', it.part, it.pos ? '(' + it.pos + ')' : ''].filter(Boolean).join(' ') + (it.reason ? ' – ' + it.reason : '');
        if (it.status === 'order') pts.need.push({ ...base, text, tag: 'zu bestellen' });
        else if (it.status === 'open') pts.open.push({ ...base, text: text + (it.note ? ' – ' + it.note : ''), tag: 'zu klären' });
        else if (it.status === 'ordered') pts.open.push({ ...base, text, tag: 'bestellt, Lieferung offen' });
      });
      // Befunde auf der Bestellliste selbst
      sh.findings.forEach(f => { if (f.rating === 'bad' || f.rating === 'obs') (f.rating === 'bad' ? pts.need : pts.watch).push({ ...base, text: [f.part, f.text].filter(Boolean).join(': ') + (f.action ? ' → ' + f.action : '') }); });
      return;
    }
    sheetIssues(order, sh).forEach(x => (x.st === 'bad' ? pts.need : pts.watch).push({ ...base, text: x.text }));
  });
  return pts;
}

function reportHtml(order, opts) {
  order = customerOrder(order);
  const s = appData.settings;
  const multi = order.engines.length > 1;
  // Blätter nach Motor und fester Reihenfolge (bei jedem Motor gleich)
  const sheets = reportSheets(order);
  const withRating = reportShowsRating(order);
  const ratings = sheets.map(sh => sheetHasRating(sh) ? sheetRating(order, sh) : null);
  const overall = order.reportRating || worstRating(ratings.filter(Boolean));
  const box = v => `<span class="pr-box">${overall === v ? '☒' : '☐'} ${escapeHtml(ratingInfo(v).label)}</span>`;
  const pts = reportPoints(order, sheets);
  const advices = sheets.filter(sh => sh.advice).map(sh => ({ sheet: getType(sh.type).label, eng: sh.engine || 0, text: sh.advice }));
  const engTag = i => multi ? `<small class="pr-eng">${escapeHtml(engineLabel(order, i))}</small> ` : '';

  // Fotos aller Blätter mit Bildunterschrift
  const photos = [];
  if (opts.photos) sheets.forEach(sh => {
    const name = (multi ? engineLabel(order, sh.engine || 0) + ' · ' : '') + getType(sh.type).label;
    sh.findings.forEach(f => (f.photos || []).forEach(id => photos.push({ id, caption: `${name}: ${f.part || 'Befund'}${f.text ? ' – ' + f.text : ''}` })));
    partItems(sh).forEach(it => (it.photos || []).forEach(id => photos.push({ id, caption: `${name}: ${it.part || 'Bauteil'}${it.pos ? ' (' + it.pos + ')' : ''} – ${partStatus(it.status).label}` })));
    if (sh.data.cyl) Object.keys(sh.data.cyl).forEach(p => (sh.data.cyl[p].photos || []).forEach(id => photos.push({ id, caption: `${name} Zyl. ${p}${(sh.data.cyl[p].tags || []).length ? ' – ' + sh.data.cyl[p].tags.slice(0, 2).join(', ') : ''}` })));
  });

  const engRows = order.engines.map((e, i) => `<tr><th>${escapeHtml(engineLabel(order, i))}</th><td>${escapeHtml(engineTypeText(e))}</td><th>Motornr. / Betriebsstd.</th><td>${escapeHtml([e.number, e.hours ? e.hours + ' Bh' : ''].filter(Boolean).join(' · '))}</td></tr>`).join('');
  // Unterschrift nur, wenn im Dialog „Bericht unterschreiben“ gewählt (order.reportSign) und eine hinterlegt ist
  const sig = order.reportSign ? s.ownSignature : null;
  const dates = sheets.map(sh => sh.date).filter(Boolean).sort();
  const period = dates.length ? (dates[0] === dates[dates.length - 1] ? formatDate(dates[0]) : formatDate(dates[0]) + ' – ' + formatDate(dates[dates.length - 1])) : formatDate(order.date);

  // Überblick in Zahlen
  const fact = (n, label, cls) => `<span class="pr-fact ${n && cls ? cls : ''}"><b>${n}</b> <span>${label}</span></span>`;
  const facts = `<div class="pr-facts">${fact(sheets.length, sheets.length === 1 ? 'Prüfung' : 'Prüfungen')}${fact(pts.need.length, 'erforderlich', 'st-bad')}${fact(pts.open.length, 'offen / zu klären', 'st-obs')}${fact(pts.watch.length, 'beobachten', 'st-obs')}</div>`;

  // Durchgeführte Prüfungen, bei mehreren Motoren je Motor mit Zwischenzeile
  const cols = withRating ? 3 : 2;
  let lastEng = -1;
  const checkRows = sheets.map((sh, i) => {
    const eng = sh.engine || 0;
    let head = '';
    if (multi && eng !== lastEng) {
      const e = order.engines[eng] || {};
      head = `<tr class="pr-group"><th colspan="${cols}">${escapeHtml(engineLabel(order, eng))}<small>${escapeHtml([engineTypeText(e), e.number].filter(Boolean).join(' · '))}</small></th></tr>`;
      lastEng = eng;
    }
    const lines = sheetDigest(order, sh);
    return head + `<tr><td><b>${escapeHtml(getType(sh.type).label)}</b>${sh.subtitle ? '<br>' + escapeHtml(sh.subtitle) : ''}<br><small>${escapeHtml(formatDate(sh.date))}</small></td>
      <td>${lines.length ? `<ul class="pr-ul">${lines.map(l => `<li>${escapeHtml(l)}</li>`).join('')}</ul>` : '<i>keine Eintragungen</i>'}</td>
      ${withRating ? `<td class="${stCls(ratings[i])}">${ratings[i] ? SYM[ratings[i]] + ' ' + escapeHtml(ratingLabel(ratings[i])) : '–'}</td>` : ''}</tr>`;
  }).join('');

  // Offene Punkte je Gruppe
  const group = (title, cls, list) => list.length ? `<tr class="pr-group ${cls}"><th colspan="2">${title}</th></tr>` + list.map(x =>
    `<tr><td>${engTag(x.eng)}${escapeHtml(x.sheet)}</td><td>${escapeHtml(x.text)}${x.tag ? ` <small class="pr-tag">${escapeHtml(x.tag)}</small>` : ''}</td></tr>`).join('') : '';
  const pointRows = group('Erforderlich', 'g-bad', pts.need) + group('Offen / zu klären', 'g-obs', pts.open) + group('Beobachten / beim nächsten Mal prüfen', 'g-obs', pts.watch);
  const hasAdvice = order.reportAdvice || advices.length;

  return `
    <div class="pr-page pr-report">
      ${printHeadHtml(order, null, 'Befundbericht')}
      <table class="pr-list pr-engines">
        ${engRows}
        <tr><th>Zeitraum</th><td>${escapeHtml(period)}</td><th>Ort / Werft</th><td>${escapeHtml(order.location || '')}</td></tr>
        ${order.reason ? `<tr><th>Anlass / Auftrag</th><td colspan="3" class="pre">${escapeHtml(order.reason)}</td></tr>` : ''}
      </table>

      <div class="pr-block">
        <div class="pr-block-head"><span>Zusammenfassung</span>${withRating ? `<span class="pr-rating">${box('ok')} ${box('obs')} ${box('bad')}</span>` : ''}</div>
        <div class="pr-text">${order.reportSummary ? `<div class="pre">${escapeHtml(order.reportSummary)}</div>` : ''}${facts}</div>
      </div>

      <div class="pr-block">
        <div class="pr-block-head"><span>Durchgeführte Prüfungen und Feststellungen</span></div>
        <table class="pr-list pr-checks"><colgroup><col style="width:24%"><col>${withRating ? '<col style="width:14%">' : ''}</colgroup>
          <thead><tr><th>Prüfung</th><th>Feststellungen</th>${withRating ? '<th>Bewertung</th>' : ''}</tr></thead>
          <tbody>${checkRows}</tbody>
        </table>
      </div>

      <div class="pr-block">
        <div class="pr-block-head"><span>Offene Punkte und Handlungsbedarf</span></div>
        ${pointRows ? `<table class="pr-list pr-points"><colgroup><col style="width:26%"><col></colgroup><tbody>${pointRows}</tbody></table>` : ''}
        ${order.reportOpen ? `<div class="pr-text"><b>Fürs nächste Mal:</b><div class="pre">${escapeHtml(order.reportOpen)}</div></div>` : ''}
        ${!pointRows && !order.reportOpen ? '<div class="pr-text"><span class="pr-none">Keine offenen Punkte.</span></div>' : ''}
      </div>

      ${hasAdvice ? `
      <div class="pr-block">
        <div class="pr-block-head"><span>Empfehlung / weiteres Vorgehen</span></div>
        <div class="pr-text">
          ${order.reportAdvice ? `<div class="pre">${escapeHtml(order.reportAdvice)}</div>` : ''}
          ${advices.length ? `<ul class="pr-ul">${advices.map(a => `<li>${engTag(a.eng)}<b>${escapeHtml(a.sheet)}:</b> ${escapeHtml(a.text)}</li>`).join('')}</ul>` : ''}
        </div>
      </div>` : ''}

      ${photos.length ? `
      <div class="pr-block pr-photo-block">
        ${printPhotosHtml(photos.map((p, i) => ({ id: p.id, caption: `Bild ${i + 1}: ${p.caption}` })),
          `<div class="pr-block-head"><span>Fotodokumentation</span><span class="pr-block-sum">${photos.length} ${photos.length === 1 ? 'Foto' : 'Fotos'}</span></div>`)}
      </div>` : ''}

      ${opts.attach ? `<p class="pr-text"><b>Anlagen:</b> ${reportSheets(order).map((sh, i) => `Blatt ${i + 2} ${escapeHtml(printDocTitle(sh))}`).join(' · ')}</p>` : ''}

      <table class="pr-footbox">
        <colgroup><col style="width:30%"><col style="width:40%"><col></colgroup>
        <tr class="pr-sigrow">
          <td><b>Ort, Datum:</b><div class="pr-hand">${escapeHtml([order.location, formatDate(todayISO())].filter(Boolean).join(', '))}</div></td>
          <td><b>Unterschrift Prüfer:</b><div class="pr-sig">${sig ? `<img src="${sig}" alt="">` : ''}</div><small>${escapeHtml(nameOnlyWithSign() && !sig ? '' : s.name || '')}</small></td>
          <td><b>Kenntnisnahme Kunde:</b></td>
        </tr>
      </table>
      <div class="pr-pageno">Befundbericht ${escapeHtml(order.orderNo || '')}${opts.attach ? ` · Blatt 1 von ${order.sheets.length + 1}` : ''}</div>
    </div>`;
}

async function printReport(order, opts = {}) {
  flushSave();
  order = customerOrder(order);
  await Promise.all(collectPhotoIds(order).map(id => photoUrl(id)));
  const total = order.sheets.length + 1;
  let html;
  if (opts.html) html = opts.html(); // Auswahl aus der Berichtsansicht
  else {
    html = reportHtml(order, opts);
    if (opts.attach) html += reportSheets(order).map((sh, i) => printSheetHtml(order, sh, i + 2, total)).join(''); // Anlagen in Berichtsreihenfolge
  }
  const area = document.getElementById('print-area');
  area.innerHTML = printFrame(bfLocalize(html, orderPrintLang(order)));
  await Promise.all([...area.querySelectorAll('img')].map(img => img.complete ? null : new Promise(r => { img.onload = img.onerror = r; })));
  const title = document.title;
  document.title = [opts.title ? 'Befund ' + opts.title : 'Befundbericht', order.orderNo, order.vessel].filter(Boolean).join(' ').replace(/[\\/:]/g, '-');
  setTimeout(() => { window.print(); document.title = title; }, 60);
}

// =====================================================================
// Berichtsansicht in der App (digital lesen, z.B. im Büro)
// Gleiche Darstellung wie der Druck – als Papierseiten auf dem Bildschirm.
// =====================================================================
let reportViewMode = 'report'; // 'report' = nur Bericht · 'all' = Bericht + alle Blätter · 'pick' = Auswahl

// Auswahl je Auftrag (nur Gerät): { ids: [Blatt-IDs], withReport: Befundbericht vorne? }
const reportPickSel = {};
function reportPick(order) {
  if (!reportPickSel[order.id]) {
    let v = null;
    try { v = JSON.parse(localStorage.getItem('befunde.reportPick.' + order.id) || 'null'); } catch (e) { /* egal */ }
    reportPickSel[order.id] = v && Array.isArray(v.ids) ? v : { ids: [], withReport: false };
  }
  const p = reportPickSel[order.id];
  p.ids = p.ids.filter(id => order.sheets.some(s => s.id === id)); // gelöschte Blätter vergessen
  return p;
}
function saveReportPick(order) {
  try { localStorage.setItem('befunde.reportPick.' + order.id, JSON.stringify(reportPickSel[order.id])); } catch (e) { /* egal */ }
}
// Ausgewählte Blätter in Berichtsreihenfolge
function reportPickSheets(order) {
  const p = reportPick(order);
  return reportSheets(order).filter(sh => p.ids.includes(sh.id));
}

function reportPickHtml(order) {
  const p = reportPick(order);
  const multi = order.engines.length > 1;
  return `
    <details class="card collapse rv-pick" ${p.ids.length || p.withReport ? '' : 'open'}>
      <summary class="card-title">Auswahl: ${p.withReport ? 'Bericht + ' : ''}${p.ids.length} von ${order.sheets.length} Blättern</summary>
      <label class="check"><input type="checkbox" ${p.withReport ? 'checked' : ''} onchange="setReportPickReport(this.checked)"> <b>Befundbericht</b> (Zusammenfassung) vorne</label>
      <div class="rv-pick-list">${reportSheets(order).map(sh => `
        <label class="check"><input type="checkbox" ${p.ids.includes(sh.id) ? 'checked' : ''} onchange="toggleReportPick('${sh.id}', this.checked)">
          ${multi ? engineChip(order, sh.engine || 0) + ' ' : ''}${escapeHtml(getType(sh.type).label)}${sh.subtitle ? ' – ' + escapeHtml(sh.subtitle) : ''} <small class="muted">${escapeHtml(sheetKindText(sh))}</small></label>`).join('')}</div>
      <div class="rv-pick-btns">
        <button type="button" class="chip mini" onclick="setReportPickAll(true)">Alle</button>
        <button type="button" class="chip mini" onclick="setReportPickAll(false)">Keine</button>
      </div>
    </details>`;
}

function toggleReportPick(id, on) {
  const order = customerOrder(getActiveOrder());
  const p = reportPick(order);
  p.ids = p.ids.filter(x => x !== id);
  if (on) p.ids.push(id);
  saveReportPick(order);
  renderReportPaper(order);
}
function setReportPickReport(on) {
  const order = customerOrder(getActiveOrder());
  reportPick(order).withReport = !!on;
  saveReportPick(order);
  renderReportPaper(order);
}
function setReportPickAll(on) {
  const order = customerOrder(getActiveOrder());
  reportPick(order).ids = on ? order.sheets.map(s => s.id) : [];
  saveReportPick(order);
  renderReportView();
}

// HTML der Berichtsansicht / des Drucks je Modus
function reportViewHtml(order) {
  const opts = reportViewOpts(order);
  if (reportViewMode === 'pick') {
    const p = reportPick(order);
    const sheets = reportPickSheets(order);
    const off = p.withReport ? 1 : 0;
    const total = sheets.length + off;
    // Bericht nur über die gewählten Blätter (Prüfungen, offene Punkte, Zahlen, Fotos)
    const part = Object.assign({}, order, { sheets });
    return (p.withReport ? reportHtml(part, { photos: opts.photos, attach: false }) : '')
      + sheets.map((sh, i) => printSheetHtml(order, sh, i + 1 + off, total)).join('');
  }
  let html = reportHtml(order, opts);
  if (opts.attach) html += reportSheets(order).map((sh, i) => printSheetHtml(order, sh, i + 2, order.sheets.length + 1)).join('');
  return html;
}
let paperObserver = null;

function openReportView(id, mode) {
  commitFocus();
  if (id) activeOrderId = id;
  if (mode) reportViewMode = mode;
  closeModal();
  showView('report');
}

function reportViewOpts(order) {
  return { photos: order.reportPhotos !== false, attach: reportViewMode === 'all' };
}

async function renderReportView() {
  const order = customerOrder(getActiveOrder());
  const body = document.getElementById('report-body');
  if (!order) { showView('orders'); return; }
  setTopbarTitle('Bericht ' + (order.orderNo || ''));
  if (!order.sheets.length) {
    body.innerHTML = `<div class="empty"><div class="empty-icon">${icon('doc')}</div><h3>Noch keine Blätter</h3><p>Für diesen Auftrag wurde noch nichts erfasst.</p></div>`;
    return;
  }
  const states = order.sheets.map(sh => sheetState(order, sh));
  const open = states.filter(x => x.cls !== 'done').length;
  const last = [order.updated, ...order.sheets.map(sh => sh.updated)].filter(Boolean).sort().pop();
  body.innerHTML = `
    <div class="rv-bar">
      <div class="chips">
        <button class="chip ${reportViewMode === 'report' ? 'active' : ''}" onclick="setReportViewMode('report')">Bericht</button>
        <button class="chip ${reportViewMode === 'all' ? 'active' : ''}" onclick="setReportViewMode('all')">Alle Blätter</button>
        <button class="chip ${reportViewMode === 'pick' ? 'active' : ''}" onclick="setReportViewMode('pick')">Auswahl</button>
      </div>
      <button class="btn btn-soft" onclick="shareOrder()">📤 Senden</button>
      <button class="btn btn-primary" onclick="printReportView()">🖨️ PDF</button>
    </div>
    <div class="rv-meta">${escapeHtml([order.customer, order.vessel].filter(Boolean).join(' · '))}${last ? ' · Stand ' + escapeHtml(new Date(last).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })) : ''} · ${order.sheets.length} Blätter${open ? ` · <b class="txt-obs">${open} noch offen</b>` : ''}</div>
    ${reportViewMode === 'pick' ? reportPickHtml(order) : ''}
    <div class="paper-wrap"><div class="paper-doc paper-screen" id="paper"></div></div>`;
  await Promise.all(collectPhotoIds(order).map(id => photoUrl(id)));
  if (currentView !== 'report') return;
  renderReportPaper(order);
}

function renderReportPaper(order) {
  const paper = document.getElementById('paper');
  if (!paper) return;
  const sum = document.querySelector('.rv-pick > summary');
  if (sum) { const p = reportPick(order); sum.textContent = `Auswahl: ${p.withReport ? 'Bericht + ' : ''}${p.ids.length} von ${order.sheets.length} Blättern`; }
  const html = reportViewHtml(order);
  paper.innerHTML = html ? bfLocalize(html, orderPrintLang(order))
    : '<div class="rv-empty">Oben auswählen, welche Blätter in den Ausdruck sollen.</div>';
  // Seiten auf Bildschirmbreite verkleinern (A4 = 794 px)
  if (paperObserver) paperObserver.disconnect();
  if (window.ResizeObserver) { paperObserver = new ResizeObserver(fitPaper); paperObserver.observe(paper); }
  paper.querySelectorAll('img').forEach(img => img.addEventListener('load', fitPaper));
  fitPaper();
}

function fitPaper() {
  const wrap = document.querySelector('#view-report .paper-wrap');
  const paper = document.getElementById('paper');
  if (!wrap || !paper) return;
  const k = Math.min(1, wrap.clientWidth / 794);
  paper.style.transform = `scale(${k})`;
  wrap.style.height = Math.ceil(paper.offsetHeight * k) + 'px';
}
window.addEventListener('resize', () => { if (currentView === 'report') fitPaper(); });

function setReportViewMode(m) {
  reportViewMode = m;
  renderReportView();
}

function printReportView() {
  const order = getActiveOrder();
  if (!order) return;
  if (reportViewMode !== 'pick') { printReport(order, reportViewOpts(order)); return; }
  const co = customerOrder(order);
  const p = reportPick(co);
  if (!p.ids.length && !p.withReport) { showToast('Erst Blätter auswählen'); return; }
  printReport(order, { html: () => reportViewHtml(co), title: p.withReport ? null : (reportPickSheets(co).length === 1 ? getType(reportPickSheets(co)[0].type).label : 'Blätter') });
}

function reportLink(order) {
  return location.origin + location.pathname + '#bericht=' + encodeURIComponent(order.orderNo || order.id);
}

function openReportViewMenu() {
  const order = getActiveOrder();
  openModal(`
    <h2 class="modal-title">Bericht ${escapeHtml(order.orderNo || '')}</h2>
    <div class="menu-list">
      <button onclick="closeModal();printReportView()">🖨️ Drucken / als PDF speichern</button>
      <button onclick="closeModal();shareOrder()">📤 Auftrag ans Büro senden (Datei mit Fotos)</button>
      <button onclick="copyReportLink()">🔗 Link zu diesem Bericht kopieren</button>
      <button onclick="openReportDialog()">✏️ Fazit / Empfehlung bearbeiten</button>
    </div>
    <p class="muted small-text">Der Link öffnet den Bericht direkt – auf jedem Gerät, auf dem dieser Auftrag gespeichert ist (z.B. aus dem Stundennachweis heraus).</p>
    <div class="modal-actions"><button class="btn btn-ghost" onclick="closeModal()">Schließen</button></div>`);
}

async function copyReportLink() {
  const order = getActiveOrder();
  const link = reportLink(order);
  try { await navigator.clipboard.writeText(link); showToast('Link kopiert'); }
  catch (e) { prompt('Link zum Bericht:', link); }
  closeModal();
}

// Auftrag als Datei (inkl. Fotos) teilen – Büro öffnet sie in Befunde mit „Auftrag laden“
async function shareOrder() {
  const order = getActiveOrder();
  if (!order) return;
  flushSave();
  showToast('Datei wird vorbereitet …');
  const files = await filesFor(collectPhotoIds(order));
  const data = { type: 'befunde-order', version: 1, at: new Date().toISOString(), order, files };
  const name = 'Befund-' + (order.orderNo || 'Auftrag').replace(/[\\/:]/g, '-') + '.json';
  try {
    const file = new File([JSON.stringify(data)], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Befund ' + (order.orderNo || ''), text: 'Befund ' + (order.orderNo || '') + ' – in der Befunde-App mit „Auftrag laden“ öffnen.' });
      return;
    }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  downloadJson(data, name);
  showToast('Datei gespeichert – per Mail / Teams ans Büro schicken');
}

// Direktlink: …/index.html#bericht=SR26/000249 (Bericht) oder #auftrag=… (Auftrag öffnen)
function openFromLink() {
  const src = (location.hash || '').replace(/^#/, '') || (location.search || '').replace(/^\?/, '');
  const params = new URLSearchParams(src);
  const key = params.has('bericht') ? 'bericht' : params.has('auftrag') ? 'auftrag' : null;
  if (!key) return;
  const raw = params.get(key) || '';
  const no = formatOrderNo(raw).toLowerCase();
  const order = appData.orders.filter(o => o.id === raw || (o.orderNo || '').toLowerCase() === no)
    .sort((a, b) => (b.updated || '').localeCompare(a.updated || ''))[0];
  if (!order) {
    showToast('Auftrag ' + raw + ' ist auf diesem Gerät nicht gespeichert');
    return;
  }
  if (key === 'bericht') openReportView(order.id, 'report'); else openOrder(order.id);
}

Object.assign(window, {
  openReportDialog, setReportText, setReportRating, toggleReportRating, printReportFromDialog,
  viewReportFromDialog, openReportView, setReportViewMode, printReportView, toggleReportPick, setReportPickReport, setReportPickAll, openReportViewMenu, copyReportLink, shareOrder
});
