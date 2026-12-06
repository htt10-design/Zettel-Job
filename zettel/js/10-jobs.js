// =====================================================================
// 10-jobs: Rollen (Servicetechniker / Sachbearbeiter) und Aufträge
//
// - Beim Start wählt man, als was man sich anmeldet (appData.role).
//   Alles läuft lokal auf diesem Gerät – für mehrere Geräte/Techniker
//   braucht es später einen Server; sheet.worker / job.assigned sind
//   dafür schon vorbereitet.
// - Sachbearbeiter: legt Aufträge an (Auftragsnummer, Kunde, Schiff,
//   Motoren, Beschreibung, PDF/Fotos), sieht alle Zettel aller Techniker.
// - Techniker: sieht offene Aufträge, legt daraus mit einem Tipp einen
//   vorausgefüllten Montagezettel an, kann Beschreibung/PDF ansehen.
// Dateien liegen im IndexedDB-Store "files" (saveFile/getFile in 01-core),
// job.files enthält nur { id, name, type, size }.
// =====================================================================

let activeJobId = null;
let jobEditing = false; // Monteur bearbeitet gerade einen Auftrag (Büro bearbeitet immer)
let jobFilter = 'offen';
let workerFilter = '';

const MAX_FILE_MB = 25;

function isOffice() { return appData.role === 'office'; }

// Aufträge anlegen/bearbeiten: Büro und Monteur (Monteur über „Bearbeiten“)
function canEditJobs() { return !!appData.role; }

// Angemeldeter Name je Rolle
function currentUserName() {
  return isOffice() ? (appData.settings.officeName || '') : (appData.settings.name || '');
}

// ---------- Gemeinsame Anmeldung der Service-App ----------
// Die Startseite (../start.js) legt fest, wer arbeitet: localStorage „serviceApp.identity“ = { role, name, at }.
// Ist sie neuer als das, was der Stundennachweis zuletzt übernommen hat, wird sie beim Start angewendet
// (wie loginAs, inkl. Profilwechsel). Umgekehrt meldet loginAs eine Änderung an die Startseite.
const IDENTITY_KEY = 'serviceApp.identity';
const IDENTITY_STAMP = 'serviceApp.applied.zettel';

function readSharedIdentity() {
  try { return JSON.parse(localStorage.getItem(IDENTITY_KEY) || 'null'); } catch { return null; }
}

function publishIdentity(role, name) {
  if (isDemo()) return;
  const at = Date.now();
  try {
    localStorage.setItem(IDENTITY_KEY, JSON.stringify({ role, name: name || '', at }));
    localStorage.setItem(IDENTITY_STAMP, String(at));
  } catch { /* ohne Speicher: nur lokal */ }
}

// Beim Start: Auswahl der Startseite übernehmen → true, wenn sich etwas geändert hat
function applySharedIdentity() {
  const id = readSharedIdentity();
  if (!id || (id.role !== 'tech' && id.role !== 'office') || isDemo()) return false;
  let stamp = 0;
  try { stamp = Number(localStorage.getItem(IDENTITY_STAMP)) || 0; } catch { return false; }
  if (!(Number(id.at) > stamp)) return false;
  try { localStorage.setItem(IDENTITY_STAMP, String(id.at)); } catch { /* egal */ }
  const name = String(id.name || '').trim();
  const before = appData.role + '|' + currentUserName();
  appData.role = id.role;
  if (name) {
    if (id.role === 'office') appData.settings.officeName = name;
    else switchTechnician(name);
  }
  if (before === appData.role + '|' + currentUserName()) return false;
  saveData(true);
  return true;
}

// ---------- Rolle / Anmeldung ----------
function applyRole() {
  const role = appData.role || 'tech';
  document.body.classList.toggle('role-office', role === 'office');
  document.body.classList.toggle('role-tech', role !== 'office');
  const badge = document.getElementById('role-badge');
  if (badge) {
    badge.textContent = appData.role ? (role === 'office' ? 'Büro' : 'Technik') : '';
    badge.hidden = !appData.role;
  }
}

// Schritt 1: Rolle wählen
function openRoleChooser() {
  const first = !appData.role;
  openModal(`
    <h2 class="modal-title">${first ? 'Willkommen im Stundennachweis' : 'Rolle wechseln'}</h2>
    <p class="modal-text muted">Als was möchtest du dich anmelden?</p>
    <div class="type-choice">
      <button class="type-btn ${appData.role === 'tech' ? 'current' : ''}" onclick="chooseRole('tech')">
        <svg viewBox="0 0 24 24"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/></svg>
        <strong>Servicetechniker</strong>
        <span>Eigene Zeiten und Arbeiten erfassen, Zettel, Stunden, Aufträge ansehen</span>
      </button>
      <button class="type-btn ${appData.role === 'office' ? 'current' : ''}" onclick="chooseRole('office')">
        <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>
        <strong>Sachbearbeiter</strong>
        <span>Aufträge anlegen (Motordaten, Beschreibung, PDF), alle Zettel aller Techniker einsehen</span>
      </button>
    </div>
    <p class="muted small-text">Hinweis: Die Daten liegen auf diesem Gerät. Der Austausch zwischen mehreren Geräten folgt später.</p>
    ${isDemo() ? '' : '<button class="link-btn" onclick="startDemo()">Erst einmal mit Beispieldaten ausprobieren</button>'}
    ${first ? '' : '<div class="modal-actions"><button class="btn btn-ghost" onclick="closeModal()">Abbrechen</button></div>'}`, { locked: first });
}

// Schritt 2: Büro → Name eingeben; Monteur → aus der Liste wählen (oder anderer Name)
function chooseRole(role) {
  const s = appData.settings;
  if (role === 'office') {
    openModal(`
      <h2 class="modal-title">Sachbearbeiter</h2>
      <label class="field"><span>Dein Name</span>
        <input type="text" id="login-name" value="${escapeHtml(s.officeName || '')}" placeholder="Vor- und Nachname" autocomplete="name" autofocus
          onkeydown="if(event.key==='Enter'){event.preventDefault();loginAs('office');}">
      </label>
      <p class="muted small-text">Erscheint z.B. als Ersteller der Aufträge.</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" onclick="openRoleChooser()">Zurück</button>
        <button class="btn btn-primary" onclick="loginAs('office')">Anmelden</button>
      </div>`, { locked: !appData.role });
    return;
  }
  const people = knownTechnicians();
  const current = s.name || ''; // zuletzt angemeldeter Monteur
  openModal(`
    <h2 class="modal-title">Welcher Monteur bist du?</h2>
    ${people.length ? `<div class="tech-pick">${people.map(n => {
      const t = appData.technicians.find(x => sameName(x.name, n));
      return `<button class="tech-pick-btn ${sameName(n, current) ? 'current' : ''}" onclick="loginAs('tech', ${escapeHtml(JSON.stringify(n))})">
        <span class="avatar">${escapeHtml(initials(n))}</span>
        <span><b>${escapeHtml(n)}</b>${t && t.phone ? `<small>${escapeHtml(t.phone)}</small>` : ''}</span>
      </button>`;
    }).join('')}</div>` : '<p class="muted small-text">Noch keine Monteure angelegt – das Büro kann sie unter Einstellungen anlegen.</p>'}
    <label class="field"><span>${people.length ? 'Oder anderer Name' : 'Dein Name'}</span>
      <input type="text" id="login-name" placeholder="Vor- und Nachname" autocomplete="name"
        onkeydown="if(event.key==='Enter'){event.preventDefault();loginAs('tech');}">
    </label>
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="openRoleChooser()">Zurück</button>
      <button class="btn btn-primary" onclick="loginAs('tech')">Anmelden</button>
    </div>`, { locked: !appData.role });
}

function initials(name) {
  return String(name || '').trim().split(/\s+/).map(w => w[0] || '').slice(0, 2).join('').toUpperCase() || '?';
}

// Persönliche Einstellungen je Monteur (für mehrere Monteure auf einem Gerät)
const PROFILE_KEYS = ['plate', 'home', 'startBalance', 'ownSignature', 'targets'];

function saveProfile(name) {
  if (!String(name || '').trim()) return;
  const p = {};
  PROFILE_KEYS.forEach(k => { p[k] = JSON.parse(JSON.stringify(appData.settings[k] ?? null)); });
  appData.profiles[name.trim().toLowerCase()] = p;
}

function loadProfile(name) {
  const p = appData.profiles[String(name || '').trim().toLowerCase()];
  const s = appData.settings;
  if (p) {
    PROFILE_KEYS.forEach(k => { if (p[k] !== undefined && p[k] !== null) s[k] = JSON.parse(JSON.stringify(p[k])); else if (k !== 'targets') s[k] = k === 'startBalance' ? 0 : (k === 'ownSignature' ? null : ''); });
  } else {
    // neuer Monteur auf diesem Gerät: persönliche Werte leeren, Sollzeiten behalten
    s.plate = ''; s.home = ''; s.startBalance = 0; s.ownSignature = null;
  }
}

// Monteur wechseln: bisherige Daten ohne Namen dem bisherigen Monteur zuordnen,
// Profil sichern und das des neuen Monteurs laden
function switchTechnician(newName) {
  const s = appData.settings;
  const old = String(s.name || '').trim();
  if (old && !sameName(old, newName)) {
    appData.sheets.forEach(sh => { if (!sh.worker) sh.worker = old; });
    appData.daysOff.forEach(o => { if (!o.worker) o.worker = old; });
    saveProfile(old);
    loadProfile(newName);
  }
  s.name = newName;
  applyStaffToSettings(appData.technicians.find(t => sameName(t.name, newName)));
}

function loginAs(role, pickedName) {
  const input = document.getElementById('login-name');
  const name = (pickedName || (input ? input.value : '')).trim();
  if (role === 'tech' && !name && !appData.settings.name) { showToast('Bitte Monteur wählen oder Namen eingeben'); return; }
  appData.role = role;
  if (name) {
    if (role === 'office') appData.settings.officeName = name;
    else switchTechnician(name);
  }
  saveData(true);
  publishIdentity(role, currentUserName());
  applyRole();
  closeModal();
  if (typeof homeSelected !== 'undefined') { homeSelected = null; homeWeekStart = null; }
  showView(role === 'office' ? 'jobs' : 'sheets');
  showToast(`Angemeldet als ${role === 'office' ? 'Sachbearbeiter' : 'Servicetechniker'}${name ? ' – ' + name : ''}`);
}

// ---------- Monteure verwalten (Büro) ----------
function techniciansHtml() {
  const list = appData.technicians.slice().sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const others = knownTechnicians().filter(n => !appData.technicians.some(t => sameName(t.name, n)));
  return `
    <div class="card">
      <h3 class="card-title">Monteure verwalten</h3>
      <p class="muted small-text">Monteur antippen: Eintritt, Sollstunden, Überstundenkonto, Stunden ändern und Buchungen.</p>
      ${list.length ? `<div class="menu-rows">${list.map(t => {
        const n = appData.sheets.filter(s => sameName(s.worker, t.name)).length;
        const bal = staffBalance(t);
        return `
        <div class="staff-row">
          <button class="staff-open" onclick="openStaff('${t.id}')">
            <span class="avatar small">${escapeHtml(initials(t.name))}</span>
            <span class="staff-info"><b>${escapeHtml(t.name)}</b><small>${n} Zettel${t.startDate ? ' · seit ' + formatDateShort(t.startDate) : ''}${t.phone ? ' · ' + escapeHtml(t.phone) : ''}</small></span>
            <span class="staff-bal ${bal < 0 ? 'neg' : 'pos'}">${formatHours(bal, true)}</span>
            <svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>
          </button>
          <button class="icon-btn small danger-hover" onclick="removeTechnician('${t.id}')" aria-label="Entfernen"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
        </div>`;
      }).join('')}</div>` : '<p class="muted small-text">Noch keine Monteure angelegt.</p>'}
      <div class="assign-add">
        <input type="text" id="new-tech-name" placeholder="Name des neuen Monteurs" autocomplete="off"
          onkeydown="if(event.key==='Enter'){event.preventDefault();addTechnician();}">
        <button class="btn btn-primary" onclick="addTechnician()">Anlegen</button>
      </div>
      ${others.length ? `<p class="muted small-text">Bereits bekannt aus Zetteln/Aufträgen: ${others.map(n => `<button class="chip mini" onclick="addTechnician(${escapeHtml(JSON.stringify(n))})">+ ${escapeHtml(n)}</button>`).join(' ')}</p>` : ''}
    </div>`;
}

function addTechnician(presetName) {
  const input = document.getElementById('new-tech-name');
  const name = String(presetName || (input ? input.value : '')).trim();
  if (!name) { if (input) input.focus(); return; }
  if (appData.technicians.some(t => sameName(t.name, name))) { showToast(`„${name}“ gibt es schon`); return; }
  const t = { id: uid(), name, phone: '', startDate: presetName ? '' : todayISO() };
  appData.technicians.push(t);
  saveData(true);
  if (presetName) { renderSettings(); showToast(`Monteur „${name}“ übernommen`); return; }
  openStaff(t.id);
  showToast(`Monteur „${name}“ angelegt – Eintritt und Sollstunden prüfen`);
}

// Umbenennen ändert den Namen überall (Zettel, Zuteilungen, Einsätze, Abwesenheiten, Profil)
function updateTechnician(id, key, value) {
  const t = appData.technicians.find(x => x.id === id);
  if (!t) return;
  const v = String(value).trim();
  if (key === 'name') {
    if (!v) { renderSettings(); return; }
    if (appData.technicians.some(x => x !== t && sameName(x.name, v))) { showToast(`„${v}“ gibt es schon`); renderSettings(); return; }
    const old = t.name;
    const ren = n => sameName(n, old) ? v : n;
    appData.sheets.forEach(s => { if (s.worker) s.worker = ren(s.worker); });
    appData.daysOff.forEach(o => { if (o.worker) o.worker = ren(o.worker); });
    appData.jobs.forEach(j => {
      j.assigned = (j.assigned || []).map(ren);
      (j.slots || []).forEach(sl => { sl.name = ren(sl.name); });
    });
    const p = appData.profiles[old.toLowerCase()];
    if (p) { delete appData.profiles[old.toLowerCase()]; appData.profiles[v.toLowerCase()] = p; }
    if (sameName(appData.settings.name, old)) appData.settings.name = v;
    t.name = v;
  } else t[key] = v;
  saveData(true);
  renderSettings();
}

async function removeTechnician(id) {
  const t = appData.technicians.find(x => x.id === id);
  if (!t) return;
  if (!(await confirmDialog(`Monteur „${t.name}“ aus der Liste entfernen? Seine Zettel und Einsätze bleiben erhalten.`, 'Entfernen', true))) return;
  appData.technicians = appData.technicians.filter(x => x.id !== id);
  saveData(true);
  renderSettings();
}

// ---------- Zuteilung ----------
function sameName(a, b) {
  return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
}

function isAssignedToMe(job) {
  const me = currentUserName();
  return !!me && (job.assigned || []).some(n => sameName(n, me));
}

// Alle bekannten Monteure (aus Zetteln, Zuteilungen, eigenem Namen)
function knownTechnicians() {
  const names = [];
  const add = n => { n = String(n || '').trim(); if (n && !names.some(x => sameName(x, n))) names.push(n); };
  (appData.technicians || []).forEach(t => add(t.name));
  appData.sheets.forEach(s => add(s.worker));
  appData.jobs.forEach(j => (j.assigned || []).forEach(add));
  add(appData.settings.name);
  return names.sort((a, b) => a.localeCompare(b, 'de'));
}

function planText(job) {
  // Gesamtzeitraum aus der Einsatzplanung, sonst alter Zeitraum des Auftrags
  const slots = job.slots || [];
  const from = slots.length ? slots.map(x => x.from).sort()[0] : job.planFrom;
  const to = slots.length ? slots.map(x => x.to || x.from).sort().pop() : job.planTo;
  if (!from && !to) return '';
  if (from && to && from !== to) return formatDateShort(from) + '–' + formatDate(to, false);
  return formatDate(from || to);
}

function addAssignee() {
  const job = getActiveJob();
  const input = document.getElementById('assign-name');
  const name = input.value.trim();
  if (!name) { input.focus(); return; }
  if (!job.assigned.some(n => sameName(n, name))) job.assigned.push(name);
  saveData(true);
  renderJob();
  const n = document.getElementById('assign-name');
  if (n) n.focus();
}

function removeAssignee(i) {
  const job = getActiveJob();
  job.assigned.splice(i, 1);
  saveData(true);
  renderJob();
}

// Startseite Monteur: offene Aufträge, die mir zugeteilt sind
function renderMyJobs() {
  const el = document.getElementById('my-jobs');
  if (!el) return;
  if (isOffice()) { el.innerHTML = ''; return; }
  const jobs = appData.jobs.filter(j => j.status !== 'erledigt' && isAssignedToMe(j))
    .sort((a, b) => (a.planFrom || '9999').localeCompare(b.planFrom || '9999'));
  if (!jobs.length) { el.innerHTML = ''; return; }
  el.innerHTML = `
    <div class="my-jobs">
      <div class="range-head"><span><b>Dir zugeteilt</b> · ${jobs.length} Auftrag${jobs.length > 1 ? 'e' : ''}</span>
        <button class="link-btn" onclick="showView('jobs')">Alle Aufträge</button></div>
      ${jobs.map(j => {
        const n = jobAllSheets(j).filter(isOwnSheet).length;
        return `
        <div class="my-job" onclick="openJob('${j.id}')">
          <div class="mj-main">
            <b>${escapeHtml(j.orderNo || 'ohne Auftragsnummer')}${j.kind !== 'montage' ? ` <em class="kind-tag">${JOB_KINDS[j.kind]}</em>` : ''}</b>
            <span>${escapeHtml([j.vessel, j.customer].filter(Boolean).join(' · ') || 'ohne Kunde')}</span>
            <small>${escapeHtml([planText(j), n ? n + ' Zettel geschrieben' : '', j.files.length ? '📎 ' + j.files.length : ''].filter(Boolean).join(' · '))}</small>
          </div>
          <button class="btn btn-primary" onclick="event.stopPropagation();createSheetFromJob('${j.id}', null, homeSelectedISO())">
            <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg> Zettel schreiben</button>
        </div>`;
      }).join('')}
    </div>`;
}

// ---------- Hilfsfunktionen Aufträge ----------
function getJob(id) {
  return appData.jobs.find(j => j.id === id) || null;
}

function getActiveJob() {
  return getJob(activeJobId);
}

// Auftrag zu einer Auftragsnummer (für Zettel)
function jobForOrder(no) {
  if (!normOrderNo(no)) return null;
  return appData.jobs.find(j => sameOrder(j.orderNo, no)) || null;
}

// Alle Montagezettel zu einem Auftrag
function jobSheets(job) {
  return normOrderNo(job.orderNo) ? orderSheets(job.orderNo) : [];
}

const JOB_KINDS = { montage: 'Montage', werkstatt: 'Werkstatt', mix: 'Gemischt' };

// Werkstattzettel mit mindestens einer Zeile, deren Kostenstelle die Auftragsnummer ist
function jobWorkshopSheets(job) {
  if (!normOrderNo(job.orderNo)) return [];
  return appData.sheets.filter(s => s.type === 'werkstatt' && s.days.some(d => d.entries.some(e => sameOrder(e.cost, job.orderNo))))
    .sort((a, b) => (sheetFirstDate(a) || '').localeCompare(sheetFirstDate(b) || ''));
}

// Alle Zettel zum Auftrag (Montage + Werkstatt), chronologisch
function jobAllSheets(job) {
  return jobSheets(job).concat(jobWorkshopSheets(job))
    .sort((a, b) => (sheetFirstDate(a) || '').localeCompare(sheetFirstDate(b) || ''));
}

// Stunden eines Zettels für diesen Auftrag: Montage = ganzer Zettel,
// Werkstatt = nur Zeilen mit der Auftragsnummer als Kostenstelle
function jobSheetHours(job, sheet) {
  if (sheet.type !== 'werkstatt') return sheetTotals(sheet);
  const t = { worked: 0, normal: 0, ot: 0 };
  sheet.days.forEach((d, di) => daySplit(sheet, di).lines.forEach(l => {
    if (l.kind === 'entry' && l.counts && sameOrder(l.code, job.orderNo)) { t.worked += l.minutes; t.normal += l.normal; t.ot += l.ot; }
  }));
  return t;
}

function jobHours(job, sheets) {
  return (sheets || jobAllSheets(job)).reduce((t, s) => { const x = jobSheetHours(job, s); t.worked += x.worked; t.normal += x.normal; t.ot += x.ot; return t; }, { worked: 0, normal: 0, ot: 0 });
}

function formatFileSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  return (bytes / 1024 / 1024).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' MB';
}

function fileIcon(type) {
  return /pdf/i.test(type || '')
    ? '<svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5"/><path d="M9 14h1.5a1.5 1.5 0 0 0 0-3H9v6"/></svg>'
    : '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-8 8"/></svg>';
}

// Liste der Anhänge (Öffnen für alle, Löschen nur im Büro)
function fileListHtml(job, canDelete) {
  if (!job.files.length) return '<p class="muted small-text">Keine Dateien angehängt.</p>';
  return `<div class="file-list">${job.files.map(f => `
    <div class="file-row">
      <button type="button" class="file-open" onclick="openJobFile('${f.id}')">
        ${fileIcon(f.type)}<span><b>${escapeHtml(f.name)}</b><small>${escapeHtml(formatFileSize(f.size))}</small></span>
      </button>
      ${canDelete ? `<button type="button" class="icon-btn small danger-hover" onclick="removeJobFile('${job.id}','${f.id}')" aria-label="Datei entfernen"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ''}
    </div>`).join('')}</div>`;
}

async function openJobFile(fileId) {
  try {
    const blob = await getFile(fileId);
    if (!blob) { showToast('Datei nicht gefunden'); return; }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 60000);
  } catch (e) {
    console.error(e);
    showToast('Datei konnte nicht geöffnet werden');
  }
}

// ---------- Liste ----------
function setJobFilter(f) {
  jobFilter = f;
  renderJobs();
}

function renderJobs() {
  const office = isOffice();
  const q = (document.getElementById('job-search') || {}).value || '';
  const ql = q.trim().toLowerCase();
  let jobs = appData.jobs.slice();
  if (jobFilter !== 'alle') jobs = jobs.filter(j => (j.status || 'offen') === jobFilter);
  if (ql) jobs = jobs.filter(j => [j.orderNo, j.customer, j.vessel, j.description, (j.assigned || []).join(' ')].some(v => String(v || '').toLowerCase().includes(ql)));
  // Sortierung: nächster Einsatz zuerst, ohne Termin danach (neueste zuerst), Erledigte zuletzt
  const nextDate = j => {
    const ds = (j.slots || []).map(s => s.to || s.from).concat(j.planTo || j.planFrom || []).filter(Boolean);
    const upcoming = ds.filter(d => d >= todayISO()).sort()[0];
    return upcoming || (ds.length ? '9' + ds.sort().pop() : '');
  };
  jobs.sort((a, b) => {
    if ((a.status === 'erledigt') !== (b.status === 'erledigt')) return a.status === 'erledigt' ? 1 : -1;
    const na = nextDate(a), nb = nextDate(b);
    if (na && nb) return na.localeCompare(nb);
    if (na || nb) return na ? -1 : 1;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });
  if (!office) jobs.sort((a, b) => (isAssignedToMe(b) ? 1 : 0) - (isAssignedToMe(a) ? 1 : 0));
  const counts = { offen: 0, erledigt: 0 };
  appData.jobs.forEach(j => { counts[j.status || 'offen'] = (counts[j.status || 'offen'] || 0) + 1; });

  const cards = jobs.map(j => {
    const sheets = jobAllSheets(j);
    const hours = jobHours(j, sheets).worked;
    const workers = distinctJoin(sheets.map(s => s.worker));
    const mine = !office && isAssignedToMe(j);
    return `
      <button class="sheet-card job-card ${j.status === 'erledigt' ? 'done' : ''}" onclick="openJob('${j.id}')">
        <div class="sc-top">
          <span class="type-pill">${JOB_KINDS[j.kind] || 'Auftrag'}${mine ? ' · für dich' : ''}</span>
          <span class="badge ${j.status === 'erledigt' ? 'badge-ok' : 'badge-open'}">${j.status === 'erledigt' ? 'Erledigt' : 'Offen'}</span>
        </div>
        <div class="sc-title">${escapeHtml(j.orderNo || 'ohne Auftragsnummer')}</div>
        <div class="sc-sub">${escapeHtml([j.vessel, j.customer].filter(Boolean).join(' · ') || 'ohne Kunde')}${planText(j) ? ' · ' + escapeHtml(planText(j)) : ''}</div>
        ${j.description ? `<div class="job-desc-snip">${escapeHtml(j.description)}</div>` : ''}
        <div class="sc-bottom">
          <span class="sc-hours">${sheets.length ? formatHours(hours) + ` <small>· ${sheets.length} Zettel</small>` : '<small>noch keine Zettel</small>'}</span>
          <span class="sc-badges">${j.files.length ? `<span class="badge">📎 ${j.files.length}</span>` : ''}
            <span class="avatar-stack">${(j.assigned || []).map(n => `<span class="avatar mini" title="${escapeHtml(n)}">${escapeHtml(initials(n))}</span>`).join('')}</span></span>
        </div>
      </button>`;
  }).join('');

  document.getElementById('jobs-body').innerHTML = `
    ${office ? officeKpis() : ''}
    ${canEditJobs() ? `<button class="btn btn-primary block" onclick="createJob()">
      <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg> Neuen Auftrag anlegen</button>` : ''}
    <div class="toolbar">
      <div class="search">
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
        <input type="search" id="job-search" placeholder="Suchen: Auftrag, Kunde, Schiff …" value="${escapeHtml(q)}" oninput="renderJobsKeepFocus()">
      </div>
      <div class="chips">
        <button class="chip ${jobFilter === 'offen' ? 'active' : ''}" onclick="setJobFilter('offen')">Offen (${counts.offen || 0})</button>
        <button class="chip ${jobFilter === 'erledigt' ? 'active' : ''}" onclick="setJobFilter('erledigt')">Erledigt (${counts.erledigt || 0})</button>
        <button class="chip ${jobFilter === 'alle' ? 'active' : ''}" onclick="setJobFilter('alle')">Alle</button>
      </div>
    </div>
    <div class="sheet-list">${cards || `<div class="empty small"><p>${appData.jobs.length ? 'Keine Aufträge in dieser Ansicht.' : office ? 'Noch keine Aufträge angelegt.' : 'Noch keine Aufträge vom Büro vorhanden.'}</p></div>`}</div>`;
}

// Kennzahlen für das Büro (oben in der Auftragsliste)
function officeKpis() {
  const today = todayISO();
  const wStart = weekStartISO(today), wEnd = addDaysISO(wStart, 6);
  const open = appData.jobs.filter(j => j.status !== 'erledigt').length;
  const unplanned = unplannedJobs().length;
  const people = knownTechnicians();
  const busyToday = people.filter(n => plannedJobsFor(n, today).some(j => j.status !== 'erledigt')).length;
  let weekMin = 0;
  appData.sheets.forEach(s => s.days.forEach((d, di) => { if (d.date >= wStart && d.date <= wEnd) weekMin += daySplit(s, di).worked; }));
  return `
    <div class="kpi-grid">
      <button class="kpi" onclick="setJobFilter('offen')"><b>${open}</b><span>offene Aufträge</span></button>
      <button class="kpi ${unplanned ? 'warn' : ''}" onclick="showView('plan')"><b>${unplanned}</b><span>nicht eingeplant</span></button>
      <button class="kpi" onclick="showView('plan')"><b>${busyToday}<small>/${people.length}</small></b><span>heute im Einsatz</span></button>
      <button class="kpi" onclick="showView('sheets')"><b>${(weekMin / 60).toLocaleString('de-DE', { maximumFractionDigits: 1 })}</b><span>Std. diese Woche</span></button>
    </div>`;
}

// Kurzes Datum für Listen: „Mo 02.11.“
function shortDayLabel(sheet) {
  const iso = sheetFirstDate(sheet);
  const d = parseISODate(iso);
  return d ? WEEKDAYS_SHORT[d.getDay()] + ' ' + formatDateShort(iso) : '–';
}

// Suche ohne Fokusverlust
function renderJobsKeepFocus() {
  const el = document.getElementById('job-search');
  const pos = el ? el.selectionStart : 0;
  renderJobs();
  const n = document.getElementById('job-search');
  if (n) { n.focus(); n.setSelectionRange(pos, pos); }
}

// ---------- Anlegen / Öffnen ----------
function createJob() {
  const job = {
    id: uid(),
    createdAt: new Date().toISOString(),
    createdBy: (isOffice() ? appData.settings.officeName : appData.settings.name) || '',
    orderNo: '', customer: '', vessel: '',
    engines: [{}],
    description: '',
    files: [],
    status: 'offen',
    kind: 'montage',
    assigned: !isOffice() && appData.settings.name ? [appData.settings.name] : [], // Monteur: sich selbst zuteilen
    planFrom: '', planTo: ''
  };
  appData.jobs.push(job);
  saveData(true);
  openJob(job.id, true);
}

function openJob(id, edit) {
  activeJobId = id;
  jobEditing = !!edit && !isOffice();
  showView('job');
}

// Monteur: Auftrag bearbeiten / fertig
function setJobEditing(on) {
  jobEditing = !!on && canEditJobs();
  flushSave();
  renderJob();
  window.scrollTo(0, 0);
}

// ---------- Detail ----------
function renderJob() {
  const job = getActiveJob();
  if (!job) { showView('jobs'); return; }
  const office = isOffice() || jobEditing; // Bearbeiten-Ansicht
  setTopbarTitle(job.orderNo ? 'Auftrag ' + job.orderNo : 'Neuer Auftrag');
  const sheets = jobAllSheets(job);
  const montageSheets = sheets.filter(s => s.type === 'montage');
  const workers = knownTechnicians().filter(n => !(job.assigned || []).some(a => sameName(a, n)));

  // Zettel zum Auftrag, nach Techniker gruppiert
  const byWorker = {};
  sheets.forEach(s => { const w = s.worker || 'ohne Namen'; (byWorker[w] = byWorker[w] || []).push(s); });
  const sheetsHtml = sheets.length ? Object.keys(byWorker).map(w => {
    const list = byWorker[w];
    const t = jobHours(job, list);
    return `
      <div class="job-worker">
        <div class="h-week-head"><span>${escapeHtml(w)}</span><span>${formatHours(t.worked)}${t.ot ? ' · ' + formatHours(t.ot) + ' Überstd.' : ''}</span></div>
        ${list.map(s => `
          <button class="o-day" onclick="openEditor('${s.id}','job')">
            <span class="h-date">${escapeHtml(shortDayLabel(s))}</span>
            <span class="h-src"><span class="src ${s.type === 'werkstatt' ? 'off' : ''}">${s.type === 'werkstatt' ? 'Werkstatt' : 'Montage'}</span>${s.signCustomer ? '<span class="src ok">unterschr.</span>' : ''}${s.finished === true ? '<span class="src">beendet</span>' : ''}</span>
            <span class="o-num">${formatHours(jobSheetHours(job, s).normal)}</span>
            <span class="o-num ot">${jobSheetHours(job, s).ot ? formatHours(jobSheetHours(job, s).ot) : '–'}</span>
          </button>`).join('')}
      </div>`;
  }).join('') + (sheets.some(s => s.type === 'werkstatt') ? '<p class="muted small-text">Werkstatt: gezählt werden nur Zeilen mit dieser Auftragsnummer als Kostenstelle.</p>' : '')
    : '<p class="muted small-text">Zu dieser Auftragsnummer gibt es noch keine Zettel.</p>';

  let html;
  if (office) {
    html = `
      <div class="card">
        <label class="field"><span>Auftragsart</span>
          <div class="seg">
            ${Object.keys(JOB_KINDS).map(k => `<button type="button" class="${job.kind === k ? 'on' : ''}" onclick="setJobKind('${k}')">${JOB_KINDS[k]}</button>`).join('')}
          </div>
        </label>
        <div class="job-status-row">
          <h3 class="card-title">Auftrag</h3>
          <div class="seg mini-seg">
            <button type="button" class="${job.status !== 'erledigt' ? 'on' : ''}" onclick="setJobStatus('offen')">Offen</button>
            <button type="button" class="${job.status === 'erledigt' ? 'on' : ''}" onclick="setJobStatus('erledigt')">Erledigt</button>
          </div>
        </div>
        <div class="grid-2">
          ${field('Auftragsnummer', 'orderNo', job.orderNo, { placeholder: 'SR26/000249 oder nur 249', orderno: 'order', rerender: true })}
          ${field('Auftraggeber / Kunde', 'customer', job.customer, { placeholder: 'Firma', list: 'dl-job-customers' })}
          ${job.kind !== 'werkstatt' ? field('Schiffsname / Anlage', 'vessel', job.vessel, { placeholder: 'z.B. MS Hanna', list: 'dl-job-vessels' }) : ''}
          ${job.kind !== 'werkstatt' ? countrySelect(job.country) : ''}
        </div>
        <h4 class="sub-title">Monteure zuteilen</h4>
        <div class="assign-chips">
          ${job.assigned.length ? job.assigned.map((n, i) => `<span class="assign-chip">${escapeHtml(n)}<button type="button" onclick="removeAssignee(${i})" aria-label="${escapeHtml(n)} entfernen">×</button></span>`).join('') : '<span class="muted small-text">Noch niemand zugeteilt.</span>'}
        </div>
        <div class="assign-add">
          <input type="text" id="assign-name" list="dl-job-workers" placeholder="Name des Monteurs" autocomplete="off"
            onkeydown="if(event.key==='Enter'){event.preventDefault();addAssignee();}">
          <button type="button" class="btn btn-soft" onclick="addAssignee()">Zuteilen</button>
        </div>
        ${(job.planFrom || job.planTo) && !(job.slots || []).length ? `<div class="grid-2 plan-dates">
          ${field('Einsatz von (alt)', 'planFrom', job.planFrom, { type: 'date', rerender: true })}
          ${field('bis', 'planTo', job.planTo, { type: 'date', rerender: true })}
        </div>` : ''}
        ${jobSlotsHtml(job)}
        ${printLangSeg(job.lang, 'setJobLang')}
        <p class="muted small-text">Englisch z.B. für ausländische Kunden – neue Zettel zu diesem Auftrag werden dann englisch gedruckt.</p>
        ${engineSection(job, 'jobAddEngine', 'jobRemoveEngine')}
      </div>

      ${befundeBox(job.orderNo, 'bf-job')}
      <div class="card">
        <h3 class="card-title">Beschreibung</h3>
        <label class="field"><textarea data-bind="description" rows="6" placeholder="Was ist zu tun? Ansprechpartner, Liegeplatz, Besonderheiten …">${escapeHtml(job.description || '')}</textarea></label>
        <h4 class="sub-title">Dateien (PDF, Fotos)</h4>
        ${fileListHtml(job, true)}
        <button type="button" class="btn btn-soft" onclick="document.getElementById('job-file').click()">
          <svg viewBox="0 0 24 24"><path d="M21 12.5l-8.5 8.5a5 5 0 0 1-7-7L14 5.5a3.5 3.5 0 0 1 5 5L10.5 19a2 2 0 0 1-3-3L15 8.5"/></svg> Datei anhängen</button>
        <input type="file" id="job-file" accept="application/pdf,image/*" multiple hidden onchange="addJobFiles(this)">
      </div>

      <div class="card">
        <h3 class="card-title">Zettel der Techniker</h3>
        ${sheetsHtml}
        <div class="btn-row">
          ${montageSheets.length ? `<button type="button" class="btn btn-soft" onclick="openOrder(${escapeHtml(JSON.stringify(normOrderNo(job.orderNo)))})">Zusammenstellung &amp; Druck</button>` : ''}
          ${normOrderNo(job.orderNo) ? `<button type="button" class="btn btn-ghost" onclick="openAssignSheets('${job.id}')">Vorhandene Zettel zuordnen</button>` : ''}
        </div>
      </div>
      ${handoverCardHtml(job.orderNo, 'job')}

      <div class="editor-footer">
        <button type="button" class="btn btn-danger-ghost" onclick="deleteJob('${job.id}')">Auftrag löschen</button>
        <button type="button" class="btn btn-primary" onclick="${isOffice() ? "showView('jobs')" : 'setJobEditing(false)'}">Fertig</button>
      </div>
      <datalist id="dl-job-customers">${Array.from(new Set(appData.sheets.concat(appData.jobs).map(x => x.customer).filter(Boolean))).map(v => `<option value="${escapeHtml(v)}">`).join('')}</datalist>
      <datalist id="dl-job-vessels">${Array.from(new Set(appData.sheets.concat(appData.jobs).map(x => x.vessel).filter(Boolean))).map(v => `<option value="${escapeHtml(v)}">`).join('')}</datalist>
      <datalist id="dl-job-workers">${workers.map(v => `<option value="${escapeHtml(v)}">`).join('')}</datalist>
      ${engineDatalists()}`;
  } else {
    // Techniker: nur ansehen + Zettel anlegen
    const engines = (job.engines || []).filter(engineHasData);
    const mySheets = sheets.filter(isOwnSheet);
    html = `
      <div class="card">
        <div class="job-status-row">
          <h3 class="card-title">${escapeHtml(JOB_KINDS[job.kind] || 'Auftrag')} ${escapeHtml(job.orderNo || '')}</h3>
          <span class="badge ${job.status === 'erledigt' ? 'badge-ok' : 'badge-open'}">${job.status === 'erledigt' ? 'Erledigt' : 'Offen'}</span>
        </div>
        <dl class="job-facts">
          <dt>Kunde</dt><dd>${escapeHtml(job.customer || '–')}</dd>
          <dt>Schiff / Anlage</dt><dd>${escapeHtml(job.vessel || '–')}</dd>
          ${job.country ? `<dt>Einsatzland</dt><dd>${escapeHtml(countryName(job.country))}</dd>` : ''}
          ${job.assigned.length ? `<dt>Monteure</dt><dd>${escapeHtml(job.assigned.join(', '))}</dd>` : ''}
          ${planText(job) ? `<dt>Einsatz</dt><dd>${escapeHtml(planText(job))}</dd>` : ''}
        </dl>
        ${engines.length ? `<h4 class="sub-title">${engines.length > 1 ? engines.length + ' Motoren' : 'Motor'}</h4>
          <div class="engine-facts">${engines.map((e, i) => `
            <div class="engine-fact"><b>${escapeHtml(e.name || (engines.length > 1 ? 'Motor ' + (i + 1) : 'Motor'))}</b>
              <span>${escapeHtml([e.make, e.model].filter(Boolean).join(' ') || '–')}</span>
              <span>Nr. ${escapeHtml(e.number || '–')} · Betriebsstd. ${escapeHtml(e.hours || '–')}</span></div>`).join('')}</div>` : ''}
      </div>
      ${befundeBox(job.orderNo, 'bf-job')}
      <div class="card">
        <h3 class="card-title">Beschreibung</h3>
        <p class="job-desc">${job.description ? escapeHtml(job.description) : '<span class="muted">Keine Beschreibung.</span>'}</p>
        ${job.files.length ? `<h4 class="sub-title">Dateien</h4>${fileListHtml(job, false)}` : ''}
      </div>
      <button type="button" class="btn btn-primary block" onclick="createSheetFromJob('${job.id}')">
        <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg> ${job.kind === 'werkstatt' ? 'Werkstattzeit für diesen Auftrag eintragen' : 'Zettel für diesen Auftrag anlegen'}</button>
      ${normOrderNo(job.orderNo) ? `<button type="button" class="link-btn assign-link" onclick="openAssignSheets('${job.id}')">Schon geschriebene Zettel diesem Auftrag zuordnen</button>` : ''}
      <button type="button" class="btn btn-soft block job-edit-btn" onclick="setJobEditing(true)">
        <svg viewBox="0 0 24 24"><path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3z"/></svg> Auftrag bearbeiten</button>
      ${mySheets.length ? `<div class="card"><h3 class="card-title">Meine Zettel zu diesem Auftrag</h3>${mySheets.map(s => `
        <button class="o-day" onclick="openEditor('${s.id}','job')">
          <span class="h-date">${escapeHtml(shortDayLabel(s))}</span><span class="h-src"></span>
          <span class="o-num">${formatHours(jobSheetHours(job, s).normal)}</span>
          <span class="o-num ot">${jobSheetHours(job, s).ot ? formatHours(jobSheetHours(job, s).ot) : '–'}</span>
        </button>`).join('')}</div>` : ''}
      ${handoverCardHtml(job.orderNo, 'job')}`;
  }
  document.getElementById('job-body').innerHTML = html;
}

// Vorschlagslisten für Motordaten (wie im Zettel-Editor)
function engineDatalists() {
  const sets = { name: new Set(['BB', 'SB', 'Backbord', 'Steuerbord']), make: new Set(), model: new Set(), number: new Set() };
  appData.sheets.concat(appData.jobs).forEach(x => (x.engines || []).forEach(e => Object.keys(sets).forEach(k => { if (e[k]) sets[k].add(e[k]); })));
  const ids = { name: 'dl-eng-name', make: 'dl-eng-make', model: 'dl-eng-model', number: 'dl-eng-number' };
  return Object.keys(sets).map(k => `<datalist id="${ids[k]}">${Array.from(sets[k]).map(v => `<option value="${escapeHtml(v)}">`).join('')}</datalist>`).join('');
}

// ---------- Eingaben im Auftrag (Büro) ----------
function handleJobInput(ev) {
  const el = ev.target;
  const bind = el.dataset && el.dataset.bind;
  if (!bind) return;
  const job = getActiveJob();
  if (!job || !(isOffice() || jobEditing)) return;
  setPath(job, bind, el.value);
  odStamp(job, bind); // Eingabe von Hand → gilt als neuester Stand (Auftragsdaten-Abgleich)
  if (ev.type === 'change' && el.dataset.orderno) {
    const v = formatOrderNo(el.value, todayISO(), true);
    if (v !== el.value) { el.value = v; setPath(job, bind, v); }
  }
  job.updatedAt = new Date().toISOString();
  saveData();
  // Kunde/Schiff/Motoren → Zettel desselben Auftrags (nur leere Felder)
  if (ev.type === 'change' && /^(customer|vessel|country|orderNo|engines\.)/.test(bind)) {
    const before = JSON.stringify([job.customer, job.vessel, job.engines]);
    orderDataChanged(job.orderNo);
    if (JSON.stringify([job.customer, job.vessel, job.engines]) !== before) { rerenderKeepFocus(renderJob, '#job-body'); return; }
  }
  if (ev.type === 'change' && el.dataset.rerender) rerenderKeepFocus(renderJob, '#job-body');
}

document.addEventListener('DOMContentLoaded', () => {
  const body = document.getElementById('job-body');
  body.addEventListener('input', handleJobInput);
  body.addEventListener('change', handleJobInput);
});

function setJobStatus(status) {
  const job = getActiveJob();
  job.status = status;
  saveData(true);
  renderJob();
}

function jobAddEngine() {
  const job = getActiveJob();
  const first = job.engines[0] || {};
  job.engines.push({ name: '', make: first.make || '', model: first.model || '', number: '', hours: '' });
  saveData();
  renderJob();
}

async function jobRemoveEngine(i) {
  const job = getActiveJob();
  if (engineHasData(job.engines[i]) && !(await confirmDialog('Motor mit den eingetragenen Daten entfernen?', 'Entfernen', true))) return;
  job.engines.splice(i, 1);
  if (!job.engines.length) job.engines = [{}];
  saveData();
  renderJob();
}

async function addJobFiles(input) {
  const job = getActiveJob();
  const files = Array.from(input.files || []);
  input.value = '';
  let added = 0;
  for (const f of files) {
    if (f.size > MAX_FILE_MB * 1024 * 1024) { showToast(`„${f.name}“ ist größer als ${MAX_FILE_MB} MB`); continue; }
    const id = uid();
    try {
      await saveFile(id, f);
      job.files.push({ id, name: f.name, type: f.type || '', size: f.size });
      added++;
    } catch (e) {
      console.error(e);
      showToast(`„${f.name}“ konnte nicht gespeichert werden`);
    }
  }
  saveData(true);
  renderJob();
  if (added) showToast(added === 1 ? 'Datei angehängt' : `${added} Dateien angehängt`);
}

async function removeJobFile(jobId, fileId) {
  const job = getJob(jobId);
  const f = job && job.files.find(x => x.id === fileId);
  if (!f || !(await confirmDialog(`Datei „${f.name}“ entfernen?`, 'Entfernen', true))) return;
  job.files = job.files.filter(x => x.id !== fileId);
  deleteFile(fileId).catch(() => {});
  saveData(true);
  renderJob();
}

async function deleteJob(id) {
  const job = getJob(id);
  if (!job) return;
  if (!(await confirmDialog(`Auftrag ${job.orderNo || ''} löschen? Die Zettel der Techniker bleiben erhalten.`, 'Löschen', true))) return;
  job.files.forEach(f => deleteFile(f.id).catch(() => {}));
  odForgetJob(job); // nicht wieder aus Befunde anlegen
  appData.jobs = appData.jobs.filter(j => j.id !== id);
  saveData(true);
  showView('jobs');
  showToast('Auftrag gelöscht');
}

// ---------- Techniker: Zettel aus Auftrag ----------
// kind: bei gemischten Aufträgen 'montage' | 'werkstatt' (sonst wird gefragt)
// date: Datum des Zettels (Wochenleiste), sonst heute bzw. Folgetag
function createSheetFromJob(id, kind, date) {
  const job = getJob(id);
  if (!job) return;
  newSheetDate = date || null;
  const dateArg = date ? `'${date}'` : 'null';
  const from = currentView === 'job' ? 'job' : null;
  const k = job.kind === 'mix' ? kind : (job.kind || 'montage');
  if (!k) {
    openModal(`
      <h2 class="modal-title">Auftrag ${escapeHtml(job.orderNo || '')}</h2>
      <p class="modal-text muted">Gemischter Auftrag – was machst du heute?</p>
      <div class="type-choice">
        <button class="type-btn" onclick="closeModal();createSheetFromJob('${job.id}','montage',${dateArg})">
          <svg viewBox="0 0 24 24"><path d="M3 17h18l-2 4H5z"/><path d="M5 17V9h8l3 4v4"/><path d="M8 9V5h3v4"/></svg>
          <strong>Montage</strong><span>Montagezettel mit Anfahrt, Hotel, Auslöse, Unterschrift</span>
        </button>
        <button class="type-btn" onclick="closeModal();createSheetFromJob('${job.id}','werkstatt',${dateArg})">
          <svg viewBox="0 0 24 24"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/></svg>
          <strong>Werkstatt</strong><span>Zeile im heutigen Werkstattzettel mit der Auftragsnummer als Kostenstelle</span>
        </button>
      </div>
      <div class="modal-actions"><button class="btn btn-ghost" onclick="closeModal()">Abbrechen</button></div>`);
    return;
  }
  if (k === 'werkstatt') { addWorkshopEntryForJob(job, from); return; }
  // Montage: Gibt es schon eigene Montagezettel zum Auftrag? → Folgetag des letzten
  const own = jobSheets(job).filter(isOwnSheet);
  if (own.length) { nextDaySheet(own[own.length - 1].id, from); return; }
  createSheet('montage');
  const sheet = getActiveSheet();
  sheet.orderNo = normOrderNo(job.orderNo);
  sheet.customer = job.customer || '';
  sheet.vessel = job.vessel || '';
  sheet.engines = copyEngines(job.engines);
  if (job.lang) sheet.lang = job.lang;
  if (job.country) sheet.country = job.country;
  editorReturn = from;
  saveData(true);
  renderEditor();
  showToast('Zettel mit den Auftragsdaten angelegt');
}

// Werkstatt: neue Zeile mit der Auftragsnummer als Kostenstelle im eigenen
// Werkstattzettel von heute (wird bei Bedarf angelegt)
function addWorkshopEntryForJob(job, from) {
  const today = takeNewSheetDate(); // gewählter Tag oder heute
  const existing = appData.sheets.find(s => s.type === 'werkstatt' && isOwnSheet(s) && s.days.some(d => d.date === today));
  if (existing) openEditor(existing.id, from);
  else { newSheetDate = today; createSheet('werkstatt'); editorReturn = from; }
  const sheet = getActiveSheet();
  const di = Math.max(0, sheet.days.findIndex(d => d.date === today));
  addEntry(di, null, normOrderNo(job.orderNo));
  showToast(`Werkstatt-Zeile für ${normOrderNo(job.orderNo) || 'den Auftrag'} angelegt`);
}

// Sprache der Zettel zu diesem Auftrag; vorhandene Montagezettel des Auftrags werden mit umgestellt
function setJobLang(lang) {
  const job = getActiveJob();
  if (!job) return;
  job.lang = lang === 'en' ? 'en' : '';
  job.updatedAt = new Date().toISOString();
  let n = 0;
  if (normOrderNo(job.orderNo)) orderSheets(job.orderNo).forEach(s => {
    if ((s.lang || '') !== job.lang) { s.lang = job.lang; s.updatedAt = job.updatedAt; n++; }
  });
  saveData(true);
  renderJob();
  showToast((lang === 'en' ? 'Ausdruck auf Englisch' : 'Ausdruck auf Deutsch') + (n ? ` – ${n} Zettel umgestellt` : ''));
}
window.setJobLang = setJobLang;

function setJobKind(k) {
  const job = getActiveJob();
  if (!JOB_KINDS[k]) return;
  job.kind = k;
  saveData(true);
  renderJob();
}

// ---------- „Nächster Tag“ mit Rückfrage bei gemischten Aufträgen ----------
// Gemischter Auftrag, zu dem dieser Zettel gehört (Montage: Auftragsnummer,
// Werkstatt: eine Zeile mit der Auftragsnummer als Kostenstelle)
function sheetMixJob(sheet) {
  if (sheet.type === 'montage') {
    const j = jobForOrder(sheet.orderNo);
    return j && j.kind === 'mix' ? j : null;
  }
  for (const d of sheet.days) for (const e of d.entries) {
    const j = jobForOrder(e.cost);
    if (j && j.kind === 'mix') return j;
  }
  return null;
}

// „Nächster Tag“: bei gemischtem Auftrag fragen, wo man am Folgetag war
function nextDayFor(sheetId, choice) {
  const sheet = appData.sheets.find(s => s.id === sheetId);
  if (!sheet) return;
  const job = sheetMixJob(sheet);
  if (!job) { nextDaySheet(sheetId); return; }
  const dates = sheet.days.map(d => d.date).filter(Boolean).sort();
  const next = dates.length ? addDaysISO(dates[dates.length - 1], 1) : todayISO();
  const from = editorReturn;
  if (!choice) {
    openModal(`
      <h2 class="modal-title">Nächster Tag · ${escapeHtml(formatDate(next))}</h2>
      <p class="modal-text muted">Gemischter Auftrag ${escapeHtml(job.orderNo || '')} – wo warst du an dem Tag?</p>
      <div class="type-choice">
        <button class="type-btn" onclick="closeModal();nextDayFor('${sheet.id}','montage')">
          <svg viewBox="0 0 24 24"><path d="M3 17h18l-2 4H5z"/><path d="M5 17V9h8l3 4v4"/><path d="M8 9V5h3v4"/></svg>
          <strong>Montage</strong><span>Montagezettel mit allen Auftrags- und Motordaten</span>
        </button>
        <button class="type-btn" onclick="closeModal();nextDayFor('${sheet.id}','werkstatt')">
          <svg viewBox="0 0 24 24"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/></svg>
          <strong>Werkstatt</strong><span>Zeile im Werkstattzettel mit der Auftragsnummer als Kostenstelle</span>
        </button>
      </div>
      <div class="modal-actions"><button class="btn btn-ghost" onclick="closeModal()">Abbrechen</button></div>`);
    return;
  }
  newSheetDate = next;
  if (choice === 'werkstatt') { addWorkshopEntryForJob(job, from); return; }
  // Montage: vom letzten eigenen Montagezettel des Auftrags (Motordaten usw.), sonst aus dem Auftrag
  const lastMontage = jobSheets(job).filter(isOwnSheet).pop();
  if (lastMontage) { nextDaySheet(lastMontage.id, from); return; }
  createSheetFromJob(job.id, 'montage', next);
}

// ---------- Zettel nachträglich einem Auftrag zuordnen ----------
const isSigned = s => !!(s.signCustomer && s.signCustomer.img);

// Daten aus dem Auftrag in leere Felder des Zettels übernehmen
function fillSheetFromJob(sheet, job) {
  if (!sheet.customer && job.customer) sheet.customer = job.customer;
  if (!sheet.vessel && job.vessel) sheet.vessel = job.vessel;
  if (!sheet.lang && job.lang) sheet.lang = job.lang;
  if (!sheet.country && job.country) sheet.country = job.country;
  if (!(sheet.engines || []).some(engineHasData) && (job.engines || []).some(engineHasData)) sheet.engines = copyEngines(job.engines);
  else odFillEngines(sheet, job.engines); // einzelne leere Motorfelder (ohne Betriebsstunden)
}

// Aus dem Auftrag: Liste der Montagezettel, die (noch) nicht zu diesem Auftrag gehören
function openAssignSheets(jobId) {
  const job = getJob(jobId);
  if (!job || !normOrderNo(job.orderNo)) { showToast('Der Auftrag braucht zuerst eine Auftragsnummer'); return; }
  const list = appData.sheets
    .filter(s => s.type === 'montage' && !sameOrder(s.orderNo, job.orderNo) && (isOffice() ? true : isOwnSheet(s)))
    .sort((a, b) => (sheetFirstDate(b) || '').localeCompare(sheetFirstDate(a) || ''))
    .slice(0, 60);
  openModal(`
    <h2 class="modal-title">Zettel zuordnen · ${escapeHtml(job.orderNo)}</h2>
    <p class="modal-text muted">Montagezettel auswählen, die zu diesem Auftrag gehören. Sie bekommen die Auftragsnummer.</p>
    ${list.length ? `<div class="assign-list">${list.map(s => {
      const signed = isSigned(s);
      return `
      <label class="assign-row ${signed ? 'disabled' : ''}">
        <input type="checkbox" value="${s.id}" ${signed ? 'disabled' : ''}>
        <span class="ar-main"><b>${escapeHtml(shortDayLabel(s))} · ${escapeHtml(s.vessel || s.customer || 'ohne Kunde')}</b>
          <small>${escapeHtml(s.orderNo ? 'bisher ' + s.orderNo : 'ohne Auftrag')}${isOffice() && s.worker ? ' · ' + escapeHtml(s.worker) : ''}${signed ? ' · unterschrieben – erst Unterschrift entfernen' : ''}</small></span>
        <span class="ar-h">${formatHours(sheetTotals(s).worked)}</span>
      </label>`;
    }).join('')}</div>
    <label class="check small assign-fill"><input type="checkbox" id="assign-fill" checked><span>Kunde, Schiff und Motordaten aus dem Auftrag in leere Felder übernehmen</span></label>
    <p class="muted small-text">Werkstattzettel ordnest du im Zettel über das Menü ⋮ zu.</p>`
    : '<p class="muted">Keine passenden Montagezettel gefunden.</p>'}
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="closeModal()">Abbrechen</button>
      ${list.length ? `<button class="btn btn-primary" onclick="confirmAssignSheets('${job.id}')">Zuordnen</button>` : ''}
    </div>`);
}

function confirmAssignSheets(jobId) {
  const job = getJob(jobId);
  const ids = Array.from(document.querySelectorAll('.assign-list input:checked')).map(i => i.value);
  if (!ids.length) { showToast('Bitte mindestens einen Zettel auswählen'); return; }
  const fill = document.getElementById('assign-fill').checked;
  ids.forEach(id => {
    const s = appData.sheets.find(x => x.id === id);
    if (!s || isSigned(s)) return;
    s.orderNo = normOrderNo(job.orderNo);
    if (fill) fillSheetFromJob(s, job);
    s.updatedAt = new Date().toISOString();
  });
  saveData(true);
  closeModal();
  if (currentView === 'job') renderJob();
  showToast(`${ids.length} Zettel dem Auftrag ${job.orderNo} zugeordnet`);
}

// Aus dem Zettel (Menü ⋮): Auftrag wählen
function openAssignToJob(sheetId) {
  const sheet = appData.sheets.find(s => s.id === sheetId);
  if (!sheet) return;
  if (isSigned(sheet)) { showToast('Zettel ist unterschrieben – erst die Unterschrift entfernen'); return; }
  const jobs = appData.jobs.filter(j => normOrderNo(j.orderNo))
    .sort((a, b) => (a.status === 'erledigt') - (b.status === 'erledigt') || (b.createdAt || '').localeCompare(a.createdAt || ''));
  openModal(`
    <h2 class="modal-title">Einem Auftrag zuordnen</h2>
    <p class="modal-text muted">${sheet.type === 'werkstatt' ? 'Werkstattzettel: Im nächsten Schritt wählst du die Zeilen, die zum Auftrag gehören.' : 'Der Zettel bekommt die Auftragsnummer; leere Felder werden aus dem Auftrag ergänzt.'}</p>
    ${jobs.length ? `<div class="menu-rows">${jobs.map(j => `
      <button class="menu-row" onclick="assignSheetToJob('${sheet.id}','${j.id}')">
        <span><b>${escapeHtml(j.orderNo)} · ${escapeHtml(JOB_KINDS[j.kind] || 'Montage')}</b><small>${escapeHtml([j.vessel, j.customer].filter(Boolean).join(' · ') || 'ohne Kunde')}${j.status === 'erledigt' ? ' · erledigt' : ''}</small></span>
        ${sameOrder(sheet.orderNo, j.orderNo) ? '<span class="badge badge-ok">aktuell</span>' : ''}
      </button>`).join('')}</div>`
      : '<p class="muted">Noch keine Aufträge mit Auftragsnummer vorhanden.</p>'}
    <div class="modal-actions"><button class="btn btn-ghost" onclick="closeModal()">Abbrechen</button></div>`);
}

function assignSheetToJob(sheetId, jobId) {
  const sheet = appData.sheets.find(s => s.id === sheetId);
  const job = getJob(jobId);
  if (!sheet || !job) return;
  if (sheet.type === 'werkstatt') { openAssignWorkshopLines(sheetId, jobId); return; }
  sheet.orderNo = normOrderNo(job.orderNo);
  fillSheetFromJob(sheet, job);
  sheet.updatedAt = new Date().toISOString();
  saveData(true);
  closeModal();
  if (currentView === 'editor') renderEditor(true);
  showToast(`Zettel dem Auftrag ${job.orderNo} zugeordnet`);
}

// Werkstatt: Zeilen auswählen, die die Auftragsnummer als Kostenstelle bekommen
function openAssignWorkshopLines(sheetId, jobId) {
  const sheet = appData.sheets.find(s => s.id === sheetId);
  const job = getJob(jobId);
  const rows = [];
  sheet.days.forEach((d, di) => d.entries.forEach((e, ei) => { if (!isPauseCost(e.cost)) rows.push({ di, ei, e }); }));
  openModal(`
    <h2 class="modal-title">Zeilen für ${escapeHtml(job.orderNo)}</h2>
    <p class="modal-text muted">Die markierten Zeilen bekommen die Auftragsnummer als Kostenstelle.</p>
    ${rows.length ? `<div class="assign-list">${rows.map(r => `
      <label class="assign-row">
        <input type="checkbox" value="${r.di}.${r.ei}" ${!r.e.cost || sameOrder(r.e.cost, job.orderNo) ? 'checked' : ''}>
        <span class="ar-main"><b>${escapeHtml(r.e.from || '?')}–${escapeHtml(r.e.to || '?')}</b><small>${escapeHtml(r.e.cost ? 'bisher ' + r.e.cost : 'ohne Kostenstelle')}${r.e.desc ? ' · ' + escapeHtml(r.e.desc) : ''}</small></span>
        <span class="ar-h">${entryMinutes(r.e) ? formatHours(entryMinutes(r.e)) : ''}</span>
      </label>`).join('')}</div>` : '<p class="muted">Der Zettel hat noch keine Zeilen.</p>'}
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="closeModal()">Abbrechen</button>
      ${rows.length ? `<button class="btn btn-primary" onclick="confirmAssignWorkshopLines('${sheet.id}','${job.id}')">Zuordnen</button>` : ''}
    </div>`);
}

function confirmAssignWorkshopLines(sheetId, jobId) {
  const sheet = appData.sheets.find(s => s.id === sheetId);
  const job = getJob(jobId);
  const picked = Array.from(document.querySelectorAll('.assign-list input:checked')).map(i => i.value.split('.').map(Number));
  if (!picked.length) { showToast('Bitte mindestens eine Zeile auswählen'); return; }
  picked.forEach(([di, ei]) => { const e = sheet.days[di] && sheet.days[di].entries[ei]; if (e) e.cost = normOrderNo(job.orderNo); });
  sheet.updatedAt = new Date().toISOString();
  saveData(true);
  closeModal();
  if (currentView === 'editor') renderEditor(true);
  showToast(`${picked.length} Zeile${picked.length > 1 ? 'n' : ''} dem Auftrag ${job.orderNo} zugeordnet`);
}

// ---------- Büro: Kopf der Zettel-Liste mit Techniker-Filter ----------
function renderOfficeHead() {
  const el = document.getElementById('office-head');
  if (!el) return;
  if (!isOffice()) { el.innerHTML = ''; return; }
  const workers = Array.from(new Set(appData.sheets.map(s => s.worker || '').filter(Boolean))).sort();
  const total = appData.sheets.filter(s => !workerFilter || (s.worker || '') === workerFilter);
  el.innerHTML = `
    <div class="card office-card">
      <div><b>Alle Zettel aller Techniker</b><span class="muted small-text"> · ${total.length} Zettel · nur ansehen</span></div>
      <label class="field"><span>Techniker</span>
        <select onchange="workerFilter = this.value; officeDay = null; renderSheetList()">
          <option value="">Alle Techniker</option>
          ${workers.map(w => `<option ${w === workerFilter ? 'selected' : ''}>${escapeHtml(w)}</option>`).join('')}
          ${appData.sheets.some(s => !s.worker) ? `<option value="__none" ${workerFilter === '__none' ? 'selected' : ''}>ohne Namen</option>` : ''}
        </select>
      </label>
    </div>
    ${officeCalendarHtml()}`;
}

// ---------- Büro: Monatskalender über der Zettel-Liste ----------
let officeMonth = null; // "YYYY-MM"
let officeDay = null;   // gewählter Tag → Liste nur für diesen Tag

function officeShiftMonth(n) {
  const [y, m] = (officeMonth || todayISO().slice(0, 7)).split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  officeMonth = toISODate(d).slice(0, 7);
  officeDay = null;
  renderSheetList();
}

function officeSelectDay(iso) {
  officeDay = officeDay === iso ? null : iso;
  renderSheetList();
}

function officeCalendarHtml() {
  if (!officeMonth) officeMonth = todayISO().slice(0, 7);
  const [y, m] = officeMonth.split('-').map(Number);
  const today = todayISO();
  const daysInMonth = new Date(y, m, 0).getDate();
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const visible = appData.sheets.filter(sheetVisibleForRole);
  let monthMin = 0;
  const cells = Array.from({ length: daysInMonth }, (_, i) => {
    const iso = toISODate(new Date(y, m - 1, i + 1));
    let min = 0, n = 0;
    visible.forEach(s => s.days.forEach((d, di) => { if (d.date === iso) { min += daySplit(s, di).worked; n++; } }));
    monthMin += min;
    const wd = new Date(y, m - 1, i + 1).getDay();
    return `
      <button class="wk-day mo-day ${iso === officeDay ? 'sel' : ''} ${iso === today ? 'today' : ''} ${n ? 'st-ok' : 'st-none'} ${wd === 0 || wd === 6 ? 'we' : ''}" onclick="officeSelectDay('${iso}')">
        <span class="wk-date">${i + 1}</span>
        <span class="wk-h">${min ? (min / 60).toLocaleString('de-DE', { maximumFractionDigits: 1 }) : '&nbsp;'}</span>
        <span class="wk-st oc-count">${n ? n + ' Z.' : '&nbsp;'}</span>
      </button>`;
  }).join('');
  return `
    <div class="card week-card office-cal">
      <div class="wk-nav">
        <button class="icon-btn small" onclick="officeShiftMonth(-1)" aria-label="Vorheriger Monat"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
        <div class="wk-title"><b>${MONTHS[m - 1]} ${y}</b> <span class="muted">${formatHours(monthMin)}</span></div>
        <button class="icon-btn small" onclick="officeShiftMonth(1)" aria-label="Nächster Monat"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
      </div>
      <div class="wk-grid month">
        ${[1, 2, 3, 4, 5, 6, 0].map(i => `<span class="mo-head">${WEEKDAYS_SHORT[i]}</span>`).join('')}
        ${Array.from({ length: lead }, () => '<span class="mo-blank"></span>').join('')}
        ${cells}
      </div>
      <p class="muted small-text oc-hint">Tag antippen → darunter nur die Zettel dieses Tages.</p>
    </div>`;
}

// Filter der Zettel-Liste je Rolle:
// Büro → Techniker-Auswahl; Techniker → nur eigene Zettel (bzw. ohne Namen)
function sheetVisibleForRole(s) {
  if (isOffice()) {
    if (!workerFilter) return true;
    if (workerFilter === '__none') return !s.worker;
    return (s.worker || '') === workerFilter;
  }
  const me = currentUserName().toLowerCase();
  return !s.worker || !me || s.worker.toLowerCase() === me;
}

window.openRoleChooser = openRoleChooser;
window.loginAs = loginAs;
window.chooseRole = chooseRole;
window.addTechnician = addTechnician;
window.updateTechnician = updateTechnician;
window.removeTechnician = removeTechnician;
window.renderJobs = renderJobs;
window.renderJobsKeepFocus = renderJobsKeepFocus;
window.setJobFilter = setJobFilter;
window.createJob = createJob;
window.openJob = openJob;
window.setJobEditing = setJobEditing;
window.setJobStatus = setJobStatus;
window.jobAddEngine = jobAddEngine;
window.jobRemoveEngine = jobRemoveEngine;
window.addJobFiles = addJobFiles;
window.removeJobFile = removeJobFile;
window.openJobFile = openJobFile;
window.deleteJob = deleteJob;
window.createSheetFromJob = createSheetFromJob;
window.openAssignSheets = openAssignSheets;
window.confirmAssignSheets = confirmAssignSheets;
window.openAssignToJob = openAssignToJob;
window.assignSheetToJob = assignSheetToJob;
window.confirmAssignWorkshopLines = confirmAssignWorkshopLines;
window.officeShiftMonth = officeShiftMonth;
window.officeSelectDay = officeSelectDay;
window.setJobKind = setJobKind;
window.nextDayFor = nextDayFor;
window.addAssignee = addAssignee;
window.removeAssignee = removeAssignee;
