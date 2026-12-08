// =====================================================================
// 15-assembly: Blatt „Demontage / Zusammenbau“ – NUR INTERN (für den Mechaniker,
// nie im Befundbericht, Deckblatt oder in der Druckauswahl für den Kunden).
// Beim Ausbau Schritt für Schritt Fotos + Notizen + Bausteine (Einbaulage, Schrauben,
// Anzugsmoment, Beilagen, Dichtung neu, Markierung, Ablageort); auf den Fotos markieren
// (Pfeil, Nummer, Text, Stift – als Vektoren in step.marks, das Foto bleibt unverändert).
// Beim Einbau: Schritte in umgekehrter Reihenfolge als Checkliste (step.done = { at, by }).
// Datenmodell: sheet.data.steps = [{ id, title, pos, note, tags[], dir, bolts, torque, shim, shimNew,
//   mark, box, photos[], marks: { [photoId]: { ar, items[] } }, done }]
// =====================================================================

const ASM_TAGS = [
  { k: 'dir', label: 'Einbaulage', ph: 'z.B. Nase nach oben, Markierung zur KS' },
  { k: 'bolts', label: 'Schrauben', ph: 'z.B. 6× M10×40, 2 lange hinten' },
  { k: 'torque', label: 'Anzugsmoment', ph: 'z.B. 60 Nm + 90°' },
  { k: 'shim', label: 'Beilagen / Shims', ph: 'Dicke beim Ausbau, z.B. 0,30 mm' },
  { k: 'seal', label: 'Dichtung / O-Ring neu', flag: true },
  { k: 'mark', label: 'Markiert', ph: 'z.B. Körnerpunkt, Farbe gelb' },
  { k: 'box', label: 'Abgelegt in', ph: 'z.B. Kiste 3 / Beutel B' }
];
const ASM_COLORS = ['#e53935', '#fdd835', '#1e88e5', '#ffffff'];
const asmViewSel = {}; // Ansicht je Blatt: 'out' = Ausbau, 'in' = Einbau (nur Gerät, keine Blattdaten)

function asmSteps(sheet) { return Array.isArray(sheet.data.steps) ? sheet.data.steps : []; }
function asmTagOn(st, k) { return Array.isArray(st.tags) && st.tags.includes(k); }

function asmView(sheet) {
  if (asmViewSel[sheet.id]) return asmViewSel[sheet.id];
  let v = null;
  try { v = localStorage.getItem('befunde.asmView.' + sheet.id); } catch (e) { /* egal */ }
  return v || (asmSteps(sheet).some(s => s.done) ? 'in' : 'out');
}
function setAsmView(v) {
  const sheet = getActiveSheet();
  if (!sheet) return;
  asmViewSel[sheet.id] = v;
  try { localStorage.setItem('befunde.asmView.' + sheet.id, v); } catch (e) { /* egal */ }
  renderSheet();
  window.scrollTo(0, 0);
}

function asmProgressText(sheet) {
  const steps = asmSteps(sheet);
  if (!steps.length) return '';
  const done = steps.filter(s => s.done).length;
  return done ? `${done}/${steps.length} eingebaut` : `${steps.length} ${steps.length === 1 ? 'Schritt' : 'Schritte'}`;
}

// ---------- Markierungen (SVG über dem Foto) ----------
// Koordinaten in einer Fläche 1000 × (1000 / Seitenverhältnis)
function asmMarkItems(items) {
  return (items || []).map(it => {
    const c = escapeHtml(it.c || ASM_COLORS[0]);
    if (it.t === 'arrow') {
      const dx = it.x2 - it.x1, dy = it.y2 - it.y1, len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len, hl = 34, hw = 20;
      const bx = it.x2 - ux * hl, by = it.y2 - uy * hl;
      const head = `${it.x2},${it.y2} ${bx - uy * hw},${by + ux * hw} ${bx + uy * hw},${by - ux * hw}`;
      return `<g><line x1="${it.x1}" y1="${it.y1}" x2="${bx}" y2="${by}" stroke="#000" stroke-opacity=".45" stroke-width="13" stroke-linecap="round"/>
        <line x1="${it.x1}" y1="${it.y1}" x2="${bx}" y2="${by}" stroke="${c}" stroke-width="8" stroke-linecap="round"/>
        <polygon points="${head}" fill="${c}" stroke="#000" stroke-opacity=".45" stroke-width="3"/></g>`;
    }
    if (it.t === 'num') return `<g><circle cx="${it.x}" cy="${it.y}" r="30" fill="${c}" stroke="#000" stroke-opacity=".5" stroke-width="3"/>
      <text x="${it.x}" y="${it.y + 12}" text-anchor="middle" font-size="34" font-weight="800" font-family="Arial, sans-serif" fill="${c === '#ffffff' || c === '#fdd835' ? '#000' : '#fff'}">${escapeHtml(String(it.n))}</text></g>`;
    if (it.t === 'text') return `<text x="${it.x}" y="${it.y}" font-size="42" font-weight="800" font-family="Arial, sans-serif" fill="${c}" stroke="#000" stroke-width="7" paint-order="stroke" stroke-linejoin="round">${escapeHtml(it.s || '')}</text>`;
    if (it.t === 'free' && Array.isArray(it.p) && it.p.length > 1) {
      const pts = it.p.map(q => q.join(',')).join(' ');
      return `<g><polyline points="${pts}" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>
        <polyline points="${pts}" fill="none" stroke="${c}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></g>`;
    }
    return '';
  }).join('');
}

function asmMarkSvg(mark) {
  if (!mark || !(mark.items || []).length) return '';
  const h = Math.round(1000 / (mark.ar || 1.333));
  return `<svg class="mk-svg" viewBox="0 0 1000 ${h}" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">${asmMarkItems(mark.items)}</svg>`;
}

// Foto mit Markierungen; src = URL (Druck) oder leer → wird über data-photo nachgeladen (Editor)
function asmPhotoHtml(st, id, src) {
  const mark = (st.marks || {})[id];
  const marked = mark && (mark.items || []).length;
  const img = src ? `<img src="${src}" alt="">` : `<img data-photo="${escapeHtml(id)}" alt="">`;
  return `<span class="mk-wrap${marked ? ' marked' : ''}"${marked ? ` style="aspect-ratio:${mark.ar || 1.333};--ar:${mark.ar || 1.333}"` : ''}>${img}${marked ? asmMarkSvg(mark) : ''}</span>`;
}

// ---------- Editor ----------
function asmEditorHtml(order, sheet) {
  if (!Array.isArray(sheet.data.steps)) sheet.data.steps = [];
  const steps = sheet.data.steps;
  const view = asmView(sheet);
  const done = steps.filter(s => s.done).length;
  let html = `
    <div class="card special asm-card">
      <div class="asm-intern">🔒 Nur intern – erscheint nicht im Befundbericht für den Kunden</div>
      <div class="seg wide asm-seg">
        <button type="button" class="${view === 'out' ? 'on' : ''}" onclick="setAsmView('out')">Ausbau erfassen</button>
        <button type="button" class="${view === 'in' ? 'on' : ''}" onclick="setAsmView('in')">Einbau (Checkliste)</button>
      </div>
      ${view === 'in' && steps.length ? `<div class="asm-progress"><div class="asm-bar"><i style="width:${Math.round(done / steps.length * 100)}%"></i></div><b>${done} von ${steps.length} eingebaut</b></div>` : ''}
      ${!steps.length ? `<p class="muted small-text">${view === 'out'
        ? 'Beim Zerlegen Schritt für Schritt Fotos machen und kurz festhalten, was wie verbaut war – Einbaulage, Schrauben, Beilagen, wo die Teile liegen. Auf den Fotos kannst du Pfeile, Nummern und Text einzeichnen.'
        : 'Noch keine Schritte – erst beim Ausbau erfassen.'}</p>` : ''}
    </div>`;
  if (view === 'out') {
    html += steps.map((st, i) => asmStepOutHtml(st, i, steps.length)).join('');
    html += `
      <div class="asm-add">
        <button type="button" class="btn btn-primary block asm-next" onclick="asmNextStep(true)">📷 ${steps.length ? 'Nächster Schritt' : 'Erster Schritt'} mit Foto</button>
        <button type="button" class="btn btn-soft block" onclick="asmNextStep(false)">＋ Schritt ohne Foto</button>
      </div>`;
  } else {
    html += steps.map((st, i) => [st, i]).reverse().map(([st, i], k) => asmStepInHtml(st, i, k)).join('');
  }
  return html;
}

function asmStepOutHtml(st, i, n) {
  const p = 'data.steps.' + i;
  return `
    <div class="card special asm-step" id="asm-step-${i}">
      <div class="f-head">
        <span class="f-no">${i + 1}</span>
        <input class="f-part asm-title" data-bind="${p}.title" value="${escapeHtml(st.title || '')}" placeholder="Was wurde gelöst? (z.B. Ladeluftleitung B)" autocomplete="off">
        <button type="button" class="icon-btn small" onclick="asmMoveStep(${i},-1)" ${i === 0 ? 'disabled' : ''} aria-label="nach oben"><svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg></button>
        <button type="button" class="icon-btn small" onclick="asmMoveStep(${i},1)" ${i === n - 1 ? 'disabled' : ''} aria-label="nach unten"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>
        <button type="button" class="icon-btn small danger-hover" onclick="asmRemoveStep(${i})" aria-label="Schritt löschen"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>
      </div>
      ${asmStripHtml(st, i)}
      <div class="tag-chips asm-tags">${ASM_TAGS.map(tg => `<button type="button" class="tag ${asmTagOn(st, tg.k) ? 'on' : ''}" data-tag="${p}.tags" data-val="${tg.k}">${escapeHtml(tg.label)}</button>`).join('')}</div>
      ${ASM_TAGS.filter(tg => !tg.flag && asmTagOn(st, tg.k)).map(tg => `
        <label class="field asm-tagfield"><span>${escapeHtml(tg.label)}</span><input data-bind="${p}.${tg.k}" value="${escapeHtml(st[tg.k] || '')}" placeholder="${escapeHtml(tg.ph)}" autocomplete="off"></label>`).join('')}
      <div class="grid-2 asm-meta">
        <input data-bind="${p}.pos" value="${escapeHtml(st.pos || '')}" placeholder="Position (z.B. A3, B-Seite)" autocomplete="off" aria-label="Position">
      </div>
      <textarea data-bind="${p}.note" rows="2" placeholder="Notiz (z.B. Leitung hinter dem Halter verlegt, Kabelbinder neu)">${escapeHtml(st.note || '')}</textarea>
    </div>`;
}

function asmStripHtml(st, i) {
  const ids = st.photos || [];
  return `
    <div class="photo-strip asm-strip">
      ${ids.map((id, k) => `<button type="button" class="ph asm-ph" onclick="asmOpenPhoto(${i},${k})" aria-label="Foto ${k + 1}">${asmPhotoHtml(st, id)}</button>`).join('')}
      <button type="button" class="ph-add" onclick="addPhotos('data.steps.${i}.photos')" aria-label="Foto hinzufügen">
        <svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg><span>Foto</span>
      </button>
    </div>
    ${ids.length ? '<div class="muted small-text asm-hint">Foto antippen → ✏️ Pfeile, Nummern, Text einzeichnen</div>' : ''}`;
}

// Zusammenfassung der Bausteine (Einbau-Ansicht und Druck)
function asmTagLines(st, withNew) {
  return ASM_TAGS.filter(tg => asmTagOn(st, tg.k)).map(tg => {
    if (tg.flag) return { label: tg.label, val: '' };
    let val = st[tg.k] || '';
    if (tg.k === 'shim' && withNew && st.shimNew) val += (val ? ' → neu ' : 'neu ') + st.shimNew;
    return { label: tg.label, val };
  });
}

function asmStepInHtml(st, i, k) {
  const p = 'data.steps.' + i;
  const lines = asmTagLines(st, false);
  return `
    <div class="card special asm-step asm-in ${st.done ? 'is-done' : ''}">
      <div class="f-head">
        <span class="f-no">${k + 1}</span>
        <div class="asm-in-title"><b>${escapeHtml(st.title || 'Schritt ' + (i + 1))}</b>${st.pos ? `<small>${escapeHtml(st.pos)}</small>` : ''}<small class="muted">Ausbau-Schritt ${i + 1}</small></div>
      </div>
      ${(st.photos || []).length ? `<div class="asm-in-photos">${st.photos.map((id, j) => `<button type="button" class="asm-big" onclick="asmOpenPhoto(${i},${j})">${asmPhotoHtml(st, id)}</button>`).join('')}</div>` : ''}
      ${lines.length ? `<ul class="asm-lines">${lines.map(l => `<li><b>${escapeHtml(l.label)}</b>${l.val ? ': ' + escapeHtml(l.val) : ''}</li>`).join('')}</ul>` : ''}
      ${st.note ? `<div class="asm-note">${escapeHtml(st.note)}</div>` : ''}
      ${asmTagOn(st, 'shim') ? `<label class="field asm-tagfield"><span>Beilage beim Einbau (neu)</span><input data-bind="${p}.shimNew" value="${escapeHtml(st.shimNew || '')}" placeholder="z.B. 0,35 mm" autocomplete="off"></label>` : ''}
      <button type="button" class="btn ${st.done ? 'btn-soft' : 'btn-primary'} block asm-done" onclick="asmToggleDone(${i})">${st.done
        ? `✓ Eingebaut${st.done.by ? ' – ' + escapeHtml(st.done.by) : ''} · ${escapeHtml(new Date(st.done.at).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }))}`
        : 'Als eingebaut abhaken'}</button>
    </div>`;
}

// ---------- Aktionen ----------
function asmNextStep(withPhoto) {
  const sheet = getActiveSheet();
  if (!sheet) return;
  if (!Array.isArray(sheet.data.steps)) sheet.data.steps = [];
  const steps = sheet.data.steps;
  // Bausteine „Abgelegt in“ vom letzten Schritt übernehmen (meist gleiche Kiste)
  const last = steps[steps.length - 1];
  const st = { id: uid(), title: '', pos: '', note: '', tags: [], photos: [], marks: {} };
  if (last && asmTagOn(last, 'box') && last.box) { st.tags.push('box'); st.box = last.box; }
  steps.push(st);
  touchSheet(sheet);
  renderSheet();
  const i = steps.length - 1;
  if (withPhoto) addPhotos('data.steps.' + i + '.photos'); // öffnet direkt die Kamera / Fotoauswahl
  const el = document.getElementById('asm-step-' + i);
  if (el) el.scrollIntoView({ block: 'center' });
}

function asmMoveStep(i, d) {
  const sheet = getActiveSheet();
  const steps = asmSteps(sheet);
  const j = i + d;
  if (j < 0 || j >= steps.length) return;
  [steps[i], steps[j]] = [steps[j], steps[i]];
  touchSheet(sheet);
  renderSheet();
}

async function asmRemoveStep(i) {
  const sheet = getActiveSheet();
  const st = asmSteps(sheet)[i];
  if (!st) return;
  if ((st.title || st.note || (st.photos || []).length) && !await confirmDialog('Schritt ' + (i + 1) + (st.title ? ' „' + st.title + '“' : '') + ' löschen?', 'Löschen', true)) return;
  (st.photos || []).forEach(id => deleteFile(id).catch(() => {}));
  sheet.data.steps.splice(i, 1);
  touchSheet(sheet);
  renderSheet();
}

function asmToggleDone(i) {
  const sheet = getActiveSheet();
  const st = asmSteps(sheet)[i];
  if (!st) return;
  st.done = st.done ? null : { at: new Date().toISOString(), by: (appData.settings && appData.settings.name) || '' };
  touchSheet(sheet);
  renderSheet();
}

async function asmOpenPhoto(i, k) {
  const sheet = getActiveSheet();
  const st = asmSteps(sheet)[i];
  const id = st && (st.photos || [])[k];
  if (!id) return;
  const url = await photoUrl(id);
  openModal(`
    <div class="photo-view asm-view">${asmPhotoHtml(st, id, url)}</div>
    <div class="modal-actions">
      <button class="btn btn-danger-ghost" onclick="deletePhoto('data.steps.${i}.photos',${k})">Foto löschen</button>
      <button class="btn btn-soft" onclick="asmMarkPhoto(${i},${k})">✏️ Markieren</button>
      <button class="btn btn-primary" onclick="closeModal()">Schließen</button>
    </div>`, { wide: true });
}

// ---------- Markieren ----------
let asmMk = null; // { i, id, ar, items, tool, color, cur }

async function asmMarkPhoto(i, k) {
  const sheet = getActiveSheet();
  const st = asmSteps(sheet)[i];
  const id = st && (st.photos || [])[k];
  if (!id) return;
  const url = await photoUrl(id);
  const prev = (st.marks || {})[id];
  asmMk = { i, id, ar: prev ? prev.ar : 0, items: prev ? JSON.parse(JSON.stringify(prev.items || [])) : [], tool: 'arrow', color: ASM_COLORS[0], cur: null };
  openModal(`
    <div class="mk-editor">
      <div class="mk-tools">
        <div class="seg mk-toolseg">
          <button type="button" data-mk-tool="arrow" class="on">↗ Pfeil</button>
          <button type="button" data-mk-tool="num">① Nummer</button>
          <button type="button" data-mk-tool="text">T Text</button>
          <button type="button" data-mk-tool="free">✎ Stift</button>
        </div>
        <div class="mk-colors">${ASM_COLORS.map((c, j) => `<button type="button" class="mk-color ${j === 0 ? 'on' : ''}" data-mk-color="${c}" style="background:${c}" aria-label="Farbe"></button>`).join('')}</div>
        <input id="mk-text" class="mk-text" placeholder="Text eingeben, dann aufs Foto tippen" autocomplete="off" hidden>
      </div>
      <div class="mk-stage"><img id="mk-img" src="${url}" alt=""><svg id="mk-svg" class="mk-svg mk-live" xmlns="http://www.w3.org/2000/svg"></svg></div>
      <div class="mk-actions">
        <button type="button" class="btn btn-ghost" onclick="asmMkUndo()">↶ Rückgängig</button>
        <button type="button" class="btn btn-ghost" onclick="asmMkClear()">Alles löschen</button>
      </div>
    </div>
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="asmMk=null;closeModal()">Abbrechen</button>
      <button class="btn btn-primary" onclick="asmMkSave()">Speichern</button>
    </div>`, { wide: true });
  const img = document.getElementById('mk-img');
  const ready = () => {
    if (!asmMk) return;
    if (!asmMk.ar) asmMk.ar = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1.333;
    const stage = document.querySelector('.mk-stage');
    if (stage) { stage.style.aspectRatio = asmMk.ar; stage.style.setProperty('--ar', asmMk.ar); }
    asmMkDraw();
  };
  if (img.complete && img.naturalWidth) ready(); else img.onload = ready;
  asmMkBind();
}

function asmMkH() { return Math.round(1000 / (asmMk.ar || 1.333)); }

function asmMkDraw() {
  const svg = document.getElementById('mk-svg');
  if (!svg || !asmMk) return;
  svg.setAttribute('viewBox', `0 0 1000 ${asmMkH()}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.innerHTML = asmMarkItems(asmMk.items.concat(asmMk.cur ? [asmMk.cur] : []));
}

function asmMkPoint(ev) {
  const svg = document.getElementById('mk-svg');
  const r = svg.getBoundingClientRect();
  return [Math.round((ev.clientX - r.left) / r.width * 1000), Math.round((ev.clientY - r.top) / r.height * asmMkH())];
}

function asmMkBind() {
  const root = document.querySelector('.mk-editor');
  const svg = document.getElementById('mk-svg');
  if (!root || !svg) return;
  root.addEventListener('click', ev => {
    const t = ev.target.closest('[data-mk-tool]');
    if (t) {
      asmMk.tool = t.dataset.mkTool;
      root.querySelectorAll('[data-mk-tool]').forEach(b => b.classList.toggle('on', b === t));
      const txt = document.getElementById('mk-text');
      txt.hidden = asmMk.tool !== 'text';
      if (!txt.hidden) txt.focus();
      return;
    }
    const c = ev.target.closest('[data-mk-color]');
    if (c) {
      asmMk.color = c.dataset.mkColor;
      root.querySelectorAll('[data-mk-color]').forEach(b => b.classList.toggle('on', b === c));
    }
  });
  svg.addEventListener('pointerdown', ev => {
    if (!asmMk) return;
    ev.preventDefault();
    const [x, y] = asmMkPoint(ev);
    const c = asmMk.color;
    if (asmMk.tool === 'num') {
      const n = asmMk.items.filter(it => it.t === 'num').reduce((m, it) => Math.max(m, +it.n || 0), 0) + 1;
      asmMk.items.push({ t: 'num', x, y, n, c });
      asmMkDraw();
      return;
    }
    if (asmMk.tool === 'text') {
      const s = document.getElementById('mk-text').value.trim();
      if (!s) { showToast('Erst oben Text eingeben, dann aufs Foto tippen'); document.getElementById('mk-text').focus(); return; }
      asmMk.items.push({ t: 'text', x, y, s, c });
      document.getElementById('mk-text').value = '';
      asmMkDraw();
      return;
    }
    asmMk.cur = asmMk.tool === 'free' ? { t: 'free', p: [[x, y]], c } : { t: 'arrow', x1: x, y1: y, x2: x, y2: y, c };
    try { svg.setPointerCapture(ev.pointerId); } catch (e) { /* egal */ }
    asmMkDraw();
  });
  svg.addEventListener('pointermove', ev => {
    if (!asmMk || !asmMk.cur) return;
    const [x, y] = asmMkPoint(ev);
    if (asmMk.cur.t === 'free') asmMk.cur.p.push([x, y]); else { asmMk.cur.x2 = x; asmMk.cur.y2 = y; }
    asmMkDraw();
  });
  const end = () => {
    if (!asmMk || !asmMk.cur) return;
    const c = asmMk.cur;
    const ok = c.t === 'free' ? c.p.length > 2 : Math.hypot(c.x2 - c.x1, c.y2 - c.y1) > 25;
    if (ok) asmMk.items.push(c);
    asmMk.cur = null;
    asmMkDraw();
  };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
}

function asmMkUndo() { if (asmMk) { asmMk.items.pop(); asmMkDraw(); } }
function asmMkClear() { if (asmMk) { asmMk.items = []; asmMkDraw(); } }

function asmMkSave() {
  const sheet = getActiveSheet();
  const st = sheet && asmSteps(sheet)[asmMk ? asmMk.i : -1];
  if (!st) { closeModal(); return; }
  st.marks = st.marks || {};
  if (asmMk.items.length) st.marks[asmMk.id] = { ar: Math.round(asmMk.ar * 1000) / 1000, items: asmMk.items };
  else delete st.marks[asmMk.id];
  asmMk = null;
  touchSheet(sheet);
  saveData(true);
  closeModal();
  renderSheet();
}

// ---------- Druck (intern, immer deutsch) ----------
function asmPrintPageHtml(order, sheet, idx, total) {
  const steps = asmSteps(sheet);
  const view = asmView(sheet);
  const list = steps.map((st, i) => [st, i]);
  if (view === 'in') list.reverse();
  const title = view === 'in' ? 'Zusammenbau-Anleitung' : 'Ausbau-Protokoll';
  const body = list.map(([st, i], k) => {
    const lines = asmTagLines(st, true);
    const photos = (st.photos || []).filter(id => photoUrls.get(id));
    return `
      <div class="asm-pr-step">
        <div class="asm-pr-head">
          <span class="asm-pr-no">${k + 1}</span>
          <b>${escapeHtml(st.title || 'Schritt ' + (i + 1))}</b>${st.pos ? ` <span>· ${escapeHtml(st.pos)}</span>` : ''}
          ${view === 'in' ? `<small>(Ausbau-Schritt ${i + 1})</small>` : ''}
          <span class="asm-pr-check">${st.done ? `☑ eingebaut${st.done.by ? ' ' + escapeHtml(st.done.by) : ''} ${escapeHtml(formatDate(st.done.at.slice(0, 10)))}` : '☐ eingebaut'}</span>
        </div>
        ${lines.length || st.note ? `<div class="asm-pr-text">${lines.map(l => `<b>${escapeHtml(l.label)}</b>${l.val ? ': ' + escapeHtml(l.val) : ''}`).join(' · ')}${st.note ? `<div class="pre">${escapeHtml(st.note)}</div>` : ''}</div>` : ''}
        ${photos.length ? `<div class="asm-pr-photos">${photos.map(id => asmPhotoHtml(st, id, photoUrls.get(id))).join('')}</div>` : ''}
      </div>`;
  }).join('');
  return `
    <div class="pr-page asm-pr">
      ${printHeadHtml(order, sheet, title + (sheet.subtitle ? ' – ' + sheet.subtitle : ''))}
      <div class="asm-pr-intern">NUR INTERN – Arbeitsunterlage für die Werkstatt, nicht für den Kunden</div>
      ${body || '<p class="pr-text">Noch keine Schritte erfasst.</p>'}
      <div class="pr-pageno">${escapeHtml(title)} ${escapeHtml(order.orderNo || '')} · ${steps.length} Schritte${idx ? ` · Blatt ${idx} von ${total}` : ''}</div>
    </div>`;
}

Object.assign(window, { setAsmView, asmNextStep, asmMoveStep, asmRemoveStep, asmToggleDone, asmOpenPhoto, asmMarkPhoto, asmMkUndo, asmMkClear, asmMkSave });
