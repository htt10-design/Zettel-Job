// =====================================================================
// 02-helpers: Escaping, IDs, Zeit- und Datumsfunktionen, Stundenrechnung
// =====================================================================

const WEEKDAYS_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WEEKDAYS_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

const AWAY_OPTIONS = [
  { value: '', label: 'Keine Abwesenheit' },
  { value: '8h', label: '≥ 8,25 h weg von SDT' },
  { value: '24h', label: '24 h weg' }
];

const VEHICLE_OPTIONS = ['Firmenwagen', 'Privat-PKW', 'Mitfahrer', 'Bahn', 'Flugzeug', 'Fähre', 'Sonstiges'];

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// ---------- Uhrzeiten ----------
// Akzeptiert "0630", "630", "6:30", "06.30", "6", "18" → Minuten seit 0 Uhr
function parseTime(text) {
  if (text == null) return null;
  let t = String(text).trim().replace(/[.,h]/g, ':');
  if (!t) return null;
  let h, m;
  if (t.includes(':')) {
    const [a, b] = t.split(':');
    h = parseInt(a, 10); m = parseInt(b || '0', 10);
  } else if (/^\d{1,2}$/.test(t)) {
    h = parseInt(t, 10); m = 0;
  } else if (/^\d{3,4}$/.test(t)) {
    h = parseInt(t.slice(0, -2), 10); m = parseInt(t.slice(-2), 10);
  } else return null;
  if (isNaN(h) || isNaN(m) || m > 59 || h > 24 || (h === 24 && m > 0)) return null;
  return h * 60 + m;
}

function formatClock(min) {
  if (min == null) return '';
  const h = Math.floor(min / 60), m = min % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

// Dauer eines Eintrags in Minuten (über Mitternacht wird korrekt gerechnet)
function entryMinutes(entry) {
  const a = parseTime(entry.from), b = parseTime(entry.to);
  if (a == null || b == null) return 0;
  return b >= a ? b - a : b + 1440 - a;
}

// Minuten → "8,25 h" (Dezimalstunden, wie auf Montagezetteln üblich)
function formatHours(min, withSign) {
  const h = (min || 0) / 60;
  const txt = h.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (withSign && h > 0 ? '+' : '') + txt + ' h';
}

// Dauer-Eingabe für Fahrzeit "2:30" oder "2,5" → Minuten
function parseDuration(text) {
  if (text == null || String(text).trim() === '') return null;
  const t = String(text).trim();
  if (t.includes(':')) {
    const [a, b] = t.split(':');
    const h = parseInt(a || '0', 10), m = parseInt(b || '0', 10);
    return isNaN(h) || isNaN(m) ? null : h * 60 + m;
  }
  const n = parseFloat(t.replace(',', '.'));
  return isNaN(n) ? null : Math.round(n * 60);
}

// ---------- Datum ----------
function toISODate(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function todayISO() { return toISODate(new Date()); }

function parseISODate(iso) {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

function addDaysISO(iso, n) {
  const d = parseISODate(iso) || new Date();
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

function formatDate(iso, withWeekday = true) {
  const d = parseISODate(iso);
  if (!d) return '–';
  const txt = String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear();
  return withWeekday ? WEEKDAYS_SHORT[d.getDay()] + ', ' + txt : txt;
}

function formatDateShort(iso) {
  const d = parseISODate(iso);
  if (!d) return '–';
  return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.';
}

// Montag der Woche eines Datums (ISO-Woche beginnt Montag)
function weekStartISO(iso) {
  const d = parseISODate(iso) || new Date();
  const wd = (d.getDay() + 6) % 7; // Mo=0 … So=6
  d.setDate(d.getDate() - wd);
  return toISODate(d);
}

// ISO-Kalenderwoche
function isoWeek(iso) {
  const d = parseISODate(iso);
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
}

// ---------- Auftragsnummern (Format SR26/000249) ----------
// "249" → "SR26/000249" (Jahr aus dem Datum), "26/249" / "sr26/249" / "SR26000249" → "SR26/000249".
// allowDigitsOnly=false: reine Zahlen bleiben stehen (z.B. dreistellige Kostenstellen).
function formatOrderNo(input, dateIso, allowDigitsOnly = true) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  let m = raw.match(/^(?:sr)?\s*(\d{2})\s*\/\s*(\d{1,6})$/i);
  if (m) return 'SR' + m[1] + '/' + m[2].padStart(6, '0');
  m = raw.match(/^sr\s*(\d{2})(\d{6})$/i);
  if (m) return 'SR' + m[1] + '/' + m[2];
  if (allowDigitsOnly && /^\d{1,6}$/.test(raw)) {
    const yy = (dateIso || todayISO()).slice(2, 4);
    return 'SR' + yy + '/' + raw.padStart(6, '0');
  }
  return raw;
}

// Kostenstelle „P“ / „Pause“ zählt nicht als Arbeitszeit
function isPauseCost(cost) {
  return /^(p|pause)$/i.test(String(cost || '').trim());
}

function getCostCenter(no) {
  const n = String(no || '').trim().toLowerCase();
  return (appData.settings.costCenters || []).find(c => String(c.no).trim().toLowerCase() === n) || null;
}

// ---------- Motoren ----------
// Ein Zettel hat 1–4 Motoren (sheet.engines). Jeder Motor kann optional eine
// eigene Bezeichnung haben (engine.name, z.B. „BB“, „Steuerbord“, „Hauptmotor“).
// Ohne Bezeichnung heißen sie „Motor 1“, „Motor 2“ …
// Ältere Zettel mit Benennungs-Umschalter (sheet.engineNaming) werden weiter so angezeigt.
const MAX_ENGINES = 4;
const LEGACY_ENGINE_NAMES = { bbsb: ['BB', 'SB'], ab: ['A', 'B', 'C', 'D'], num: ['1', '2', '3', '4'] };

// Anzeigename eines Motors; bei nur einem Motor ohne eigene Bezeichnung leer
function engineLabel(sheet, i) {
  const engines = sheet.engines || [];
  const e = engines[i] || {};
  const name = String(e.name || '').trim();
  if (name) return name;
  if (engines.length < 2) return '';
  const legacy = LEGACY_ENGINE_NAMES[sheet.engineNaming];
  if (legacy && legacy[i]) return 'Motor ' + legacy[i];
  return 'Motor ' + (i + 1);
}

// Titel für Überschriften/Rückfragen (nie leer)
function engineTitle(sheet, i) {
  return engineLabel(sheet, i) || 'Motor';
}

function engineHasData(e) {
  return !!(e && (e.name || e.make || e.model || e.number || e.hours));
}

// ---------- Zeitarten ----------
function getCode(code) {
  return appData.settings.codes.find(c => c.code === code) || null;
}

function codeCounts(code) {
  const c = getCode(code);
  return c ? c.counts !== false : true; // unbekannte Codes zählen sicherheitshalber mit
}

// ---------- Stundenrechnung ----------
// Zentrale Rechnung je Tag eines Zettels (daySplit):
//  - Anfahrt-Zeit zählt als Fahrzeit (FZ) am Anfang ihres Tages,
//    Rückfahrt-Zeit am Ende ihres Tages
//  - Zeilen werden nach Startzeit durchgezählt; bis zum Soll = Normalstunden,
//    ab der ersten Minute darüber = Überstunden
//  - Zeitarten mit counts:false (Pause) zählen nicht

const TRAVEL_KEYS = [
  { key: 'travelOut', label: 'Anfahrt' },
  { key: 'travelBack', label: 'Rückfahrt' }
];

// Ist An-/Rückfahrt auf diesem Zettel eingeschaltet?
// Ältere Daten ohne "on"-Feld: aktiv, sobald eine Fahrzeit eingetragen ist
function travelActive(t) {
  if (!t) return false;
  if (t.on === true) return true;
  if (t.on === false) return false;
  return !!parseDuration(t.duration);
}

function travelMinutes(t) {
  if (!t) return 0;
  const m = parseDuration(t.duration);
  return m && m > 0 ? m : 0;
}

// Index des Tages, dem An-/Rückfahrt zugeordnet wird:
// Datum der Fahrt, sonst erster bzw. letzter Tag des Zettels
function travelDayIndex(sheet, key) {
  if (!sheet.days.length) return -1;
  const t = sheet[key] || {};
  if (t.date) {
    const i = sheet.days.findIndex(d => d.date === t.date);
    if (i >= 0) return i;
  }
  let best = 0;
  sheet.days.forEach((d, i) => {
    const a = d.date || '', b = sheet.days[best].date || '';
    if (key === 'travelOut' ? a < b : a > b) best = i;
  });
  return best;
}

function daySplit(sheet, di) {
  const day = sheet.days[di];
  const target = sheetHoliday(sheet, di) ? 0 : dayTargetMinutes(day.date); // Feiertag am Einsatzort → Soll 0
  const lines = [];
  const travel = {};
  TRAVEL_KEYS.forEach(({ key, label }) => {
    if (sheet.type !== 'montage') return;
    const m = travelActive(sheet[key]) ? travelMinutes(sheet[key]) : 0;
    if (m && travelDayIndex(sheet, key) === di) {
      travel[key] = { kind: 'travel', key, label, minutes: m, counts: true, code: 'FZ' };
    }
  });
  if (travel.travelOut) lines.push(travel.travelOut);
  const order = day.entries.map((e, i) => i).sort((a, b) => {
    const ta = parseTime(day.entries[a].from), tb = parseTime(day.entries[b].from);
    if (ta == null && tb == null) return a - b;
    if (ta == null) return 1;
    if (tb == null) return -1;
    return ta - tb || a - b;
  });
  const byEntry = day.entries.map(() => null);
  order.forEach(i => {
    const e = day.entries[i];
    const isCost = sheet.type === 'werkstatt' && e.cost !== undefined;
    const line = {
      kind: 'entry', index: i, entry: e, minutes: entryMinutes(e),
      counts: isCost ? !isPauseCost(e.cost) : codeCounts(e.code),
      code: isCost ? (String(e.cost || '').trim() || '–') : e.code
    };
    byEntry[i] = line;
    lines.push(line);
  });
  if (travel.travelBack) lines.push(travel.travelBack);

  let used = 0;
  lines.forEach(l => {
    if (!l.counts) { l.normal = 0; l.ot = 0; return; }
    l.normal = Math.max(0, Math.min(l.minutes, target - used));
    l.ot = l.minutes - l.normal;
    used += l.minutes;
  });
  const normal = lines.reduce((a, l) => a + l.normal, 0);
  const ot = lines.reduce((a, l) => a + l.ot, 0);
  return { lines, byEntry, travel, target, worked: normal + ot, normal, ot };
}

// Gearbeitete Minuten eines Tages eines Zettels (inkl. Fahrzeit)
function dayWorkedMinutes(sheet, di) {
  return daySplit(sheet, di).worked;
}

// Summen eines Zettels: { worked, normal, ot }
function sheetTotals(sheet) {
  return sheet.days.reduce((acc, d, di) => {
    const s = daySplit(sheet, di);
    acc.worked += s.worked; acc.normal += s.normal; acc.ot += s.ot;
    return acc;
  }, { worked: 0, normal: 0, ot: 0 });
}

function sheetWorkedMinutes(sheet) {
  return sheetTotals(sheet).worked;
}

// Minuten je Zeitart eines Zettels, z.B. { AZ: 900, FZ: 120 } (Fahrten als FZ)
function sheetMinutesByCode(sheet) {
  const res = {};
  sheet.days.forEach((d, di) => daySplit(sheet, di).lines.forEach(l => {
    if (!l.minutes) return;
    const k = l.code || '?';
    res[k] = (res[k] || 0) + l.minutes;
  }));
  return res;
}

function sheetDateRange(sheet) {
  const dates = sheet.days.map(d => d.date).filter(Boolean).sort();
  if (!dates.length) return '';
  if (dates[0] === dates[dates.length - 1]) return formatDate(dates[0]);
  return formatDateShort(dates[0]) + ' – ' + formatDate(dates[dates.length - 1], false);
}

function sheetFirstDate(sheet) {
  const dates = sheet.days.map(d => d.date).filter(Boolean).sort();
  return dates[0] || '';
}

// Sollminuten für ein Datum laut Einstellungen (ohne Abwesenheiten)
function baseTargetMinutes(iso) {
  const d = parseISODate(iso);
  if (!d) return 0;
  return Math.round((Number(appData.settings.targets[d.getDay()]) || 0) * 60);
}

// Abwesenheiten des angemeldeten Monteurs (Einträge ohne Namen gehören ihm)
function daysOffFor(iso) {
  const me = String(appData.settings.name || '').trim().toLowerCase();
  return appData.daysOff.filter(o => o.date === iso && (!o.worker || !me || String(o.worker).trim().toLowerCase() === me));
}

// Übersicht eines Datums: gearbeitet, Soll, Differenz, Quellen
// Regeln:
//  - Tage ohne Einträge und ohne Abwesenheit zählen nicht (kein Minus)
//  - Freier Tag (Überstundenabbau): Soll bleibt → Minus in Höhe der Sollzeit
//  - Urlaub / Krank / Feiertag: Soll = 0 → gearbeitete Zeit wären komplett Überstunden
//  - Korrektur: fester Plus/Minus-Wert (z.B. ausgezahlte Überstunden)
function dayInfo(iso) {
  const sources = [];
  let worked = 0;
  let holiday = false; // Feiertag am Einsatzort (Ausland) laut Zettel
  appData.sheets.forEach(sh => sh.days.forEach((d, di) => {
    if (d.date !== iso || !isOwnSheet(sh)) return;
    if (sheetHoliday(sh, di)) holiday = true;
    const m = dayWorkedMinutes(sh, di);
    if (m || d.entries.length) sources.push({ sheet: sh, minutes: m });
    worked += m;
  }));
  const offs = daysOffFor(iso);
  let target = baseTargetMinutes(iso);
  let correction = 0;
  let counted = worked > 0;
  offs.forEach(o => {
    if (o.type === 'abbau') counted = true;
    else if (o.type === 'korrektur') correction += Math.round((Number(o.hours) || 0) * 60);
    else target = 0; // Urlaub, Krank, Feiertag
  });
  if (holiday) target = 0;
  const delta = (counted ? worked - target : 0) + correction;
  return { date: iso, worked, target: counted ? target : 0, delta, sources, offs, counted };
}

// Gehört der Zettel dem angemeldeten Techniker? (Zettel ohne Namen zählen immer)
function isOwnSheet(sh) {
  const me = String(appData.settings.name || '').trim().toLowerCase();
  return !sh.worker || !me || String(sh.worker).trim().toLowerCase() === me;
}

// Alle Daten, an denen irgendetwas erfasst ist
function allRelevantDates() {
  const set = new Set();
  appData.sheets.forEach(sh => sh.days.forEach(d => { if (d.date) set.add(d.date); }));
  appData.daysOff.forEach(o => { if (o.date) set.add(o.date); });
  return Array.from(set).sort();
}

// Gesamtes Überstundenkonto in Minuten
function overtimeBalance(untilIso) {
  let total = Math.round((Number(appData.settings.startBalance) || 0) * 60);
  const rec = typeof currentStaffRecord === 'function' ? currentStaffRecord() : null;
  const start = rec && rec.startDate ? rec.startDate : '';
  allRelevantDates().forEach(iso => {
    if (untilIso && iso > untilIso) return;
    if (start && iso < start) return; // vor dem Eintritt zählt nichts
    total += dayInfo(iso).delta;
  });
  return total;
}

// Datei herunterladen (Backup)
function downloadFile(name, content, type) {
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// ---------- Einsatzland & Feiertage im Ausland ----------
// Montagezettel/Auftrag haben `country` (Ländercode, leer = Deutschland). Gesetzliche Feiertage dieser
// Länder werden ohne Internet berechnet. Ist auf dem Zettel an einem Tag Feiertag am Einsatzort,
// ist das Soll 0 → alle Stunden des Tages sind Überstunden (wie ein deutscher Feiertag).
// Je Tag änderbar: day.holiday = 'Name' (eigener/regionaler Feiertag), false = gilt nicht für mich.
const COUNTRIES = [
  { code: 'ES', name: 'Spanien' }, { code: 'PT', name: 'Portugal' }, { code: 'FR', name: 'Frankreich' },
  { code: 'IT', name: 'Italien' }, { code: 'NL', name: 'Niederlande' }, { code: 'BE', name: 'Belgien' },
  { code: 'DK', name: 'Dänemark' }, { code: 'NO', name: 'Norwegen' }, { code: 'SE', name: 'Schweden' },
  { code: 'FI', name: 'Finnland' }, { code: 'PL', name: 'Polen' }, { code: 'GB', name: 'Großbritannien (England/Wales)' },
  { code: 'XX', name: 'anderes Land (Feiertage selbst eintragen)' }
];
// Feste Feiertage 'MM-DD' und bewegliche (Tage ab Ostersonntag); from/to = gültig ab/bis Jahr
const HOLIDAY_RULES = {
  ES: [['01-01', 'Año Nuevo'], ['01-06', 'Epifanía del Señor'], [-2, 'Viernes Santo'], ['05-01', 'Fiesta del Trabajo'], ['08-15', 'Asunción de la Virgen'],
    ['10-12', 'Fiesta Nacional de España'], ['11-01', 'Todos los Santos'], ['12-06', 'Día de la Constitución'], ['12-08', 'Inmaculada Concepción'], ['12-25', 'Natividad del Señor']],
  PT: [['01-01', 'Ano Novo'], [-2, 'Sexta-feira Santa'], [0, 'Páscoa'], ['04-25', 'Dia da Liberdade'], ['05-01', 'Dia do Trabalhador'], [60, 'Corpo de Deus'],
    ['06-10', 'Dia de Portugal'], ['08-15', 'Assunção de Nossa Senhora'], ['10-05', 'Implantação da República'], ['11-01', 'Todos os Santos'],
    ['12-01', 'Restauração da Independência'], ['12-08', 'Imaculada Conceição'], ['12-25', 'Natal']],
  FR: [['01-01', 'Jour de l’An'], [1, 'Lundi de Pâques'], ['05-01', 'Fête du Travail'], ['05-08', 'Victoire 1945'], [39, 'Ascension'], [50, 'Lundi de Pentecôte'],
    ['07-14', 'Fête nationale'], ['08-15', 'Assomption'], ['11-01', 'Toussaint'], ['11-11', 'Armistice 1918'], ['12-25', 'Noël']],
  IT: [['01-01', 'Capodanno'], ['01-06', 'Epifania'], [0, 'Pasqua'], [1, 'Lunedì dell’Angelo'], ['04-25', 'Festa della Liberazione'], ['05-01', 'Festa del Lavoro'],
    ['06-02', 'Festa della Repubblica'], ['08-15', 'Ferragosto'], ['10-04', 'San Francesco d’Assisi', 2026], ['11-01', 'Ognissanti'], ['12-08', 'Immacolata Concezione'],
    ['12-25', 'Natale'], ['12-26', 'Santo Stefano']],
  NL: [['01-01', 'Nieuwjaarsdag'], [0, 'Eerste Paasdag'], [1, 'Tweede Paasdag'], ['kingsday', 'Koningsdag'], [39, 'Hemelvaartsdag'], [49, 'Eerste Pinksterdag'],
    [50, 'Tweede Pinksterdag'], ['12-25', 'Eerste Kerstdag'], ['12-26', 'Tweede Kerstdag']],
  BE: [['01-01', 'Nieuwjaar / Nouvel An'], [1, 'Paasmaandag / Lundi de Pâques'], ['05-01', 'Dag van de Arbeid / Fête du Travail'], [39, 'O.L.H. Hemelvaart / Ascension'],
    [50, 'Pinkstermaandag / Lundi de Pentecôte'], ['07-21', 'Nationale feestdag / Fête nationale'], ['08-15', 'O.L.V. Hemelvaart / Assomption'],
    ['11-01', 'Allerheiligen / Toussaint'], ['11-11', 'Wapenstilstand / Armistice'], ['12-25', 'Kerstmis / Noël']],
  DK: [['01-01', 'Nytårsdag'], [-3, 'Skærtorsdag'], [-2, 'Langfredag'], [0, 'Påskedag'], [1, '2. påskedag'], [26, 'Store bededag', 0, 2023], [39, 'Kristi himmelfartsdag'],
    [49, 'Pinsedag'], [50, '2. pinsedag'], ['12-25', 'Juledag'], ['12-26', '2. juledag']],
  NO: [['01-01', 'Første nyttårsdag'], [-3, 'Skjærtorsdag'], [-2, 'Langfredag'], [0, 'Første påskedag'], [1, 'Andre påskedag'], ['05-01', 'Arbeidernes dag'],
    ['05-17', 'Grunnlovsdag'], [39, 'Kristi himmelfartsdag'], [49, 'Første pinsedag'], [50, 'Andre pinsedag'], ['12-25', 'Første juledag'], ['12-26', 'Andre juledag']],
  SE: [['01-01', 'Nyårsdagen'], ['01-06', 'Trettondedag jul'], [-2, 'Långfredagen'], [0, 'Påskdagen'], [1, 'Annandag påsk'], ['05-01', 'Första maj'],
    [39, 'Kristi himmelsfärdsdag'], [49, 'Pingstdagen'], ['06-06', 'Sveriges nationaldag'], ['sat:06-20', 'Midsommardagen'], ['sat:10-31', 'Alla helgons dag'],
    ['12-25', 'Juldagen'], ['12-26', 'Annandag jul']],
  FI: [['01-01', 'Uudenvuodenpäivä'], ['01-06', 'Loppiainen'], [-2, 'Pitkäperjantai'], [0, 'Pääsiäispäivä'], [1, '2. pääsiäispäivä'], ['05-01', 'Vappu'],
    [39, 'Helatorstai'], [49, 'Helluntaipäivä'], ['sat:06-20', 'Juhannuspäivä'], ['sat:10-31', 'Pyhäinpäivä'], ['12-06', 'Itsenäisyyspäivä'],
    ['12-25', 'Joulupäivä'], ['12-26', 'Tapaninpäivä']],
  PL: [['01-01', 'Nowy Rok'], ['01-06', 'Trzech Króli'], [0, 'Wielkanoc'], [1, 'Poniedziałek Wielkanocny'], ['05-01', 'Święto Pracy'], ['05-03', 'Święto Konstytucji 3 Maja'],
    [49, 'Zielone Świątki'], [60, 'Boże Ciało'], ['08-15', 'Wniebowzięcie NMP'], ['11-01', 'Wszystkich Świętych'], ['11-11', 'Święto Niepodległości'],
    ['12-24', 'Wigilia', 2025], ['12-25', 'Boże Narodzenie'], ['12-26', 'Drugi dzień Bożego Narodzenia']],
  GB: [['sub:01-01', 'New Year’s Day'], [-2, 'Good Friday'], [1, 'Easter Monday'], ['mon1:05', 'Early May bank holiday'], ['monL:05', 'Spring bank holiday'],
    ['monL:08', 'Summer bank holiday'], ['xmas', 'Christmas Day'], ['boxing', 'Boxing Day']]
};

function countryName(code) {
  const c = COUNTRIES.find(x => x.code === code);
  return c ? c.name : (code ? code : 'Deutschland');
}

// Ostersonntag (gregorianisch, Gauß/Anonymous)
function easterSunday(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
    g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
    month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}

const holidayCache = {};
// Map 'YYYY-MM-DD' → Name der Feiertage eines Landes in einem Jahr
function countryHolidays(code, year) {
  const key = code + year;
  if (holidayCache[key]) return holidayCache[key];
  const map = {};
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const at = (m, d) => new Date(year, m - 1, d);
  const add = (d, name) => { const k = iso(d); map[k] = map[k] ? map[k] + ' / ' + name : name; };
  const easter = easterSunday(year);
  (HOLIDAY_RULES[code] || []).forEach(([rule, name, from, to]) => {
    if ((from && year < from) || (to && year > to)) return;
    if (typeof rule === 'number') { const d = new Date(easter); d.setDate(d.getDate() + rule); add(d, name); return; }
    let m;
    if ((m = /^(\d\d)-(\d\d)$/.exec(rule))) add(at(+m[1], +m[2]), name);
    else if ((m = /^sat:(\d\d)-(\d\d)$/.exec(rule))) { const d = at(+m[1], +m[2]); while (d.getDay() !== 6) d.setDate(d.getDate() + 1); add(d, name); }
    else if ((m = /^mon1:(\d\d)$/.exec(rule))) { const d = at(+m[1], 1); while (d.getDay() !== 1) d.setDate(d.getDate() + 1); add(d, name); }
    else if ((m = /^monL:(\d\d)$/.exec(rule))) { const d = new Date(year, +m[1], 0); while (d.getDay() !== 1) d.setDate(d.getDate() - 1); add(d, name); }
    else if ((m = /^sub:(\d\d)-(\d\d)$/.exec(rule))) { const d = at(+m[1], +m[2]); while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1); add(d, name); }
    else if (rule === 'kingsday') { const d = at(4, 27); if (d.getDay() === 0) d.setDate(26); add(d, name); }
    else if (rule === 'xmas' || rule === 'boxing') {
      // GB: fällt Weihnachten/Boxing Day aufs Wochenende, gilt der nächste freie Werktag
      const xd = at(12, 25).getDay();
      if (rule === 'xmas') add(xd === 6 ? at(12, 27) : xd === 0 ? at(12, 27) : at(12, 25), name);
      else add(xd === 5 ? at(12, 28) : xd === 6 ? at(12, 28) : xd === 0 ? at(12, 26) : at(12, 26), name);
    }
  });
  holidayCache[key] = map;
  return map;
}

// Gesetzlicher Feiertag eines Landes an einem Datum (Name oder '')
function countryHolidayName(code, iso) {
  if (!code || !iso || !HOLIDAY_RULES[code]) return '';
  return countryHolidays(code, Number(iso.slice(0, 4)))[iso] || '';
}

// Feiertag am Einsatzort für einen Tag des Zettels: { name, auto } oder null
function sheetHoliday(sheet, di) {
  const day = sheet && sheet.days && sheet.days[di];
  if (!day || sheet.type !== 'montage') return null;
  if (day.holiday === false) return null;
  if (typeof day.holiday === 'string' && day.holiday.trim()) return { name: day.holiday.trim(), auto: false };
  if (day.holiday === true) return { name: 'Feiertag am Einsatzort', auto: false };
  const name = countryHolidayName(sheet.country, day.date);
  return name ? { name, auto: true } : null;
}

// Soll eines Tages für die Überstunden auf dem Zettel:
// Urlaub/Krank/Feiertag → 0, sonst Soll laut Wochentag
function dayTargetMinutes(iso) {
  if (daysOffFor(iso).some(o => o.type === 'urlaub' || o.type === 'krank' || o.type === 'feiertag')) return 0;
  return baseTargetMinutes(iso);
}

// ---------- Urlaub (Rechnung; auch von der Service-App-Startseite genutzt) ----------
// Anspruch je Monteur: appData.technicians[].vacationDays (Standard 30) + vacationCarry[Jahr] (Übertrag ±).
// Genommen = Abwesenheiten „urlaub“ im Jahr; beantragt = offene appData.leaveRequests.
const VACATION_DEFAULT_DAYS = 30;

function nameEq(a, b) {
  return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
}

// Eintrag ohne Namen gehört dem Monteur dieses Geräts
function workerMatches(field, name) {
  return field ? nameEq(field, name) : nameEq(appData.settings.name, name);
}

function techRecord(name) {
  return (appData.technicians || []).find(t => nameEq(t.name, name)) || null;
}

function leaveTargets(name) {
  const t = techRecord(name);
  if (t && Array.isArray(t.targets) && t.targets.length === 7) return t.targets;
  return appData.settings.targets;
}

// Heiligabend und Silvester zählen als halber Urlaubstag
function leaveDayWeight(iso) {
  const md = String(iso || '').slice(5);
  return md === '12-24' || md === '12-31' ? 0.5 : 1;
}

function leaveDaysSum(list) {
  return list.reduce((n, iso) => n + leaveDayWeight(iso), 0);
}

// Tage mit Komma, auf halbe Tage gerundet: 4,5
function formatDays(n) {
  return String(Math.round((Number(n) || 0) * 2) / 2).replace('.', ',');
}

// Urlaubstage eines Zeitraums: Tage mit Soll, ohne Feiertage des Monteurs
function leaveDayList(name, from, to) {
  const out = [];
  if (!from) return out;
  const end = to && to >= from ? to : from;
  const targets = leaveTargets(name);
  let iso = from;
  for (let i = 0; i < 400 && iso <= end; i++, iso = addDaysISO(iso, 1)) {
    const d = parseISODate(iso);
    if (!(Number(targets[d.getDay()]) > 0)) continue;
    if ((appData.daysOff || []).some(o => o.date === iso && o.type === 'feiertag' && workerMatches(o.worker, name))) continue;
    out.push(iso);
  }
  return out;
}

// Volle Beschäftigungsmonate im Eintrittsjahr (Eintritt 01.03. → 10, 15.03. → 9); null = ganzes Jahr
function vacationMonths(startDate, year) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(startDate || ''));
  if (!m) return null;
  const sy = Number(m[1]), sm = Number(m[2]), sd = Number(m[3]);
  if (sy < Number(year)) return null;
  if (sy > Number(year)) return 0;
  return sd === 1 ? 13 - sm : 12 - sm;
}

function vacationSummary(name, year) {
  const y = String(year);
  const t = techRecord(name);
  const hasBase = t && t.vacationDays !== undefined && t.vacationDays !== null && t.vacationDays !== '';
  const fullBase = hasBase ? Number(t.vacationDays) || 0 : VACATION_DEFAULT_DAYS;
  // Eintrittsjahr: 1/12 je vollem Monat, ab einem halben Tag aufrunden
  const months = t ? vacationMonths(t.startDate, year) : null;
  let base = fullBase;
  if (months !== null) {
    const exact = fullBase * months / 12;
    base = exact - Math.floor(exact) >= 0.5 - 1e-9 ? Math.ceil(exact) : Math.floor(exact);
  }
  const carry = t && t.vacationCarry ? Number(t.vacationCarry[y]) || 0 : 0;
  const used = (appData.daysOff || []).filter(o => o.type === 'urlaub' && String(o.date || '').startsWith(y) && workerMatches(o.worker, name))
    .reduce((n, o) => n + leaveDayWeight(o.date), 0);
  const pending = (appData.leaveRequests || []).filter(r => r.status === 'pending' && nameEq(r.worker, name))
    .reduce((n, r) => n + leaveDaysSum(leaveDayList(name, r.from, r.to).filter(iso => iso.startsWith(y))), 0);
  const total = base + carry;
  return { base, fullBase, months, carry, total, used, pending, rest: total - used, free: total - used - pending };
}
