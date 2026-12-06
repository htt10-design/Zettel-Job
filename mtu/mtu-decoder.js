/**
 * MTU-Motorbezeichnungs-Decoder
 * ------------------------------------------------------------
 * Benötigt die Datei mtu-motoren.json (gleicher Ordner).
 *
 * Browser:
 *   <script src="mtu-decoder.js"></script>
 *   const daten = await fetch('mtu-motoren.json').then(r => r.json());
 *   const dec = MTUDecoder.create(daten);
 *   const r = dec.decode('12V4000M70');
 *   console.log(dec.format(r));          // lesbarer Text
 *
 * Node:
 *   const MTUDecoder = require('./mtu-decoder.js');
 *   const dec = MTUDecoder.create(require('./mtu-motoren.json'));
 *
 * Ergebnis von decode():
 *   {
 *     ok, eingabe, normalisiert, typ ('modern' | 'alt' | 'militaer'),
 *     zylinder, bauform, baureihe {...}, anwendung {...}, segment, designIndex,
 *     zusatz [{buchstabe, bedeutung}], generation {...},
 *     technik { bohrung_mm, hub_mm, hubraum_zyl_l, hubraum_gesamt_l, quelle },
 *     modell { ...exakter Tabelleneintrag oder null },
 *     aehnlich [ ...verwandte Tabelleneinträge ],
 *     bauzeitraum, status, hinweise [], fehler
 *   }
 *   Felder mit quelle: 'berechnet' sind aus der Bezeichnung abgeleitet (Richtwert),
 *   'tabelle' stammt aus einem Datenblatt-Eintrag.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MTUDecoder = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const RE_MODERN = /^(\d{1,2})(V|R)(\d{3,4})([A-Z])(\d)(\d)([A-Z]*)$/;
  const RE_ALT = /^(\d{1,2})(V|R)(\d{3,4})(T[A-Z])(\d)(\d)([A-Z]*)$/;
  const RE_MIL = /^(MB|MT)(\d{3})(.*)$/;

  function normalize(s) {
    return String(s || '')
      .toUpperCase()
      .replace(/MTU/g, '')
      .replace(/[\s\-_./]/g, '')
      .trim();
  }

  function round(n, d = 1) {
    const f = Math.pow(10, d);
    return Math.round(n * f) / f;
  }

  function create(data) {
    if (!data || !data.baureihen) throw new Error('mtu-motoren.json fehlt oder ist ungültig');
    const modelle = new Map(data.modelle.map(m => [m.schluessel, m]));

    function findSeries(nr) {
      if (data.baureihen[nr]) return { key: nr, ...data.baureihen[nr] };
      const n = parseInt(nr, 10);
      if (n >= 1000 && n <= 1500 && n % 100 === 0 && n !== 1200 && n !== 1400) {
        return { key: '1000-1500', ...data.baureihen['1000-1500'] };
      }
      return null;
    }

    function pickGeneration(series, designIndex, modell, zylinder, typ) {
      let gens = series.generationen || [];
      const bySchema = gens.filter(g => g.schema === typ);
      if (bySchema.length) gens = bySchema;
      if (modell && modell.generation) {
        const g = gens.find(x => x.id === modell.generation);
        if (g) return { ...g, sicherheit: 'niedrig' };
      }
      if (series.key === '183' && zylinder === 6) return gens.find(g => g.id.startsWith('6R')) || gens[0];
      if (designIndex != null) {
        const g = gens.find(x => Array.isArray(x.designIndex) && x.designIndex.includes(designIndex));
        if (g) return { ...g, sicherheit: 'mittel' };
      }
      // Fallback: wenn nur eine Generation mit Maßen existiert, diese nehmen
      const withDims = gens.filter(g => g.bohrung_mm);
      if (withDims.length === 1) return { ...withDims[0], sicherheit: 'hoch' };
      if (gens.length && gens.every(g => g.bohrung_mm === gens[0].bohrung_mm && gens[0].bohrung_mm)) return { ...gens[0], sicherheit: 'hoch' };
      return null;
    }

    function similar(series, zylinder, anwendung) {
      return data.modelle.filter(m => {
        const p = m.schluessel.match(RE_MODERN) || m.schluessel.match(RE_ALT);
        if (!p) return false;
        return p[3] === series && (anwendung ? p[4] === anwendung : true) && parseInt(p[1], 10) === zylinder;
      }).slice(0, 12);
    }

    function decode(input) {
      const norm = normalize(input);
      const r = { ok: false, eingabe: input, normalisiert: norm, hinweise: [] };
      if (!norm) { r.fehler = 'Keine Eingabe'; return r; }

      // Militär
      const mil = norm.match(RE_MIL);
      if (mil) {
        const key = `${mil[1]} ${mil[2]}`;
        const e = data.militaer && data.militaer[key];
        r.typ = 'militaer';
        if (e) { Object.assign(r, { ok: true, militaer: e, status: e.status }); r.hinweise.push('Militärmotor – Daten mit niedriger Sicherheit.'); }
        else r.fehler = `Militärmotor ${key} nicht in der Datenbank`;
        return r;
      }

      let p = norm.match(RE_MODERN), typ = 'modern';
      if (!p) { p = norm.match(RE_ALT); typ = 'alt'; }
      if (!p) {
        r.fehler = 'Bezeichnung nicht erkannt. Erwartet z. B. 12V4000M70, 16V 2000 M96L oder 12V 183 TE94.';
        return r;
      }

      const zylinder = parseInt(p[1], 10);
      const bauform = p[2] === 'V' ? 'V-Motor' : 'Reihenmotor';
      const seriesNr = p[3];
      const series = findSeries(seriesNr);
      r.typ = typ;
      r.zylinder = zylinder;
      r.bauform = bauform;
      r.segment = parseInt(p[5], 10);
      r.designIndex = parseInt(p[6], 10);

      if (!series) {
        r.fehler = `Baureihe ${seriesNr} ist nicht in der Datenbank.`;
        return r;
      }
      r.baureihe = {
        key: series.key, name: series.name, hersteller: series.hersteller, basis: series.basis,
        einsatz: series.einsatz, besonderheiten: series.besonderheiten, leistungsbereich_kw: series.leistungsbereich_kw,
        ausfuehrungen: series.ausfuehrungen, zylinderVarianten: series.zylinder, vWinkel: series.bauform
      };
      r.bauzeitraum = series.bauzeitraum ? series.bauzeitraum.text : null;
      r.status = series.status_detail || series.status;

      if (series.zylinder && !series.zylinder.includes(zylinder)) {
        r.hinweise.push(`Achtung: ${zylinder} Zylinder sind für die ${series.name} nicht bekannt (bekannt: ${series.zylinder.join(', ')}).`);
      }

      // Anwendung + Zusatz
      if (typ === 'modern') {
        const a = p[4];
        r.anwendung = { buchstabe: a, ...(data.anwendungen[a] || { name: 'unbekannt', beschreibung: 'Anwendungsbuchstabe nicht in der Datenbank' }) };
        if (series.ausfuehrungen && !series.ausfuehrungen.includes(a)) {
          r.hinweise.push(`Ausführung „${a}“ ist für die ${series.name} nicht als üblich hinterlegt.`);
        }
      } else {
        r.anwendung = { buchstabe: p[4], name: `${p[4]} (alte Bezeichnung)`, beschreibung: data.bezeichnungsschema.alt.teile['TB/TC/TE'] };
        r.hinweise.push(`Alte Bezeichnungsweise: ${p[5]} = Anwendung/Leistungsklasse, ${p[6]} = Entwicklungsstand.`);
      }
      r.zusatz = (p[7] || '').split('').filter(Boolean).map(b => ({ buchstabe: b, bedeutung: data.zusatzbuchstaben[b] || 'unbekannt' }));

      // Tabellen-Eintrag
      const modell = modelle.get(norm) || null;
      r.modell = modell;

      // Generation + Technik
      const gen = pickGeneration(series, typ === 'modern' ? r.designIndex : null, modell, zylinder, typ);
      r.generation = gen ? { id: gen.id, bauzeitraum: gen.bauzeitraum, merkmale: gen.merkmale, sicherheit: gen.sicherheit } : null;
      if (gen && gen.bauzeitraum) r.bauzeitraum = `${gen.bauzeitraum} (Generation), Baureihe: ${r.bauzeitraum}`;

      const t = { quelle: 'berechnet' };
      if (gen && gen.bohrung_mm) {
        t.bohrung_mm = gen.bohrung_mm;
        t.hub_mm = gen.hub_mm;
        t.hubraum_zyl_l = gen.hubraum_zyl_l || round(Math.PI / 4 * Math.pow(gen.bohrung_mm / 100, 2) * (gen.hub_mm / 100), 2);
        if (gen.verdichtung) t.verdichtung = gen.verdichtung;
      } else if (gen && gen.hubraum_zyl_l) {
        t.hubraum_zyl_l = gen.hubraum_zyl_l;
      } else if (/^\d{3,4}$/.test(seriesNr) && ['183', '396', '538', '595', '956', '1163'].includes(seriesNr)) {
        t.hubraum_zyl_l = parseInt(seriesNr, 10) / 100;
      }
      if (t.hubraum_zyl_l) t.hubraum_gesamt_l = round(t.hubraum_zyl_l * zylinder, 1);
      if (modell && modell.hubraum_gesamt_l) { t.hubraum_gesamt_l = modell.hubraum_gesamt_l; t.quelle = 'tabelle'; }
      if (t.bohrung_mm && t.hub_mm && modell && modell.drehzahl_rpm) {
        t.kolbengeschwindigkeit_ms = round(2 * (t.hub_mm / 1000) * modell.drehzahl_rpm / 60, 1);
      }
      r.technik = t;

      // Leistung
      if (modell && modell.leistung_kw) {
        r.leistung = {
          kw: modell.leistung_kw, bhp: modell.leistung_bhp, ps: Math.round(modell.leistung_kw / 0.7355),
          drehzahl_rpm: modell.drehzahl_rpm || null,
          kw_pro_zylinder: round(modell.leistung_kw / zylinder, 1),
          kw_pro_liter: t.hubraum_gesamt_l ? round(modell.leistung_kw / t.hubraum_gesamt_l, 1) : null,
          drehmoment_nm: modell.drehzahl_rpm ? Math.round(modell.leistung_kw * 9550 / modell.drehzahl_rpm) : null,
          quelle: 'tabelle', sicherheit: modell.sicherheit, datenquelle: modell.quelle
        };
        if (r.leistung.drehmoment_nm) r.hinweise.push('Drehmoment = Drehmoment bei Nenndrehzahl (berechnet), nicht das Maximaldrehmoment.');
      } else {
        r.leistung = null;
        const [lo, hi] = series.leistungsbereich_kw || [];
        if (lo) r.hinweise.push(`Exakte Leistung nicht in der Tabelle. Baureihe gesamt: ca. ${lo}–${hi} kW.`);
      }

      if (!modell) {
        r.aehnlich = similar(seriesNr, zylinder, typ === 'modern' ? p[4] : null);
        if (r.aehnlich.length) r.hinweise.push('Exakte Variante nicht gefunden – siehe ähnliche Modelle.');
      } else {
        r.aehnlich = [];
        if (modell.notiz) r.hinweise.push(modell.notiz);
        if (modell.anwendungsgruppe && data.anwendungsgruppen[modell.anwendungsgruppe]) {
          r.anwendungsgruppe = { code: modell.anwendungsgruppe, bedeutung: data.anwendungsgruppen[modell.anwendungsgruppe] };
        }
      }

      r.ok = true;
      return r;
    }

    function format(r) {
      if (!r.ok) return `❌ ${r.fehler || 'Unbekannter Fehler'}`;
      if (r.typ === 'militaer') {
        const e = r.militaer;
        return [`${e.name}`, `${e.zylinder} Zylinder ${e.bauform}`, e.leistung_kw ? `ca. ${e.leistung_kw} kW` : '', `Einsatz: ${e.einsatz}`, `Status: ${e.status}`].filter(Boolean).join('\n');
      }
      const L = [];
      L.push(`${r.normalisiert} – ${r.baureihe.name}`);
      L.push(`${r.zylinder} Zylinder, ${r.bauform}${r.bauform === 'V-Motor' && r.baureihe.vWinkel ? ' (' + r.baureihe.vWinkel + ')' : ''}`);
      L.push(`Anwendung: ${r.anwendung.name}`);
      if (r.typ === 'modern') L.push(`Segment ${r.segment}, Entwicklungsstand ${r.designIndex}`);
      r.zusatz.forEach(z => L.push(`Zusatz ${z.buchstabe}: ${z.bedeutung}`));
      if (r.leistung) L.push(`Leistung: ${r.leistung.kw} kW (${r.leistung.ps} PS / ${r.leistung.bhp} bhp)${r.leistung.drehzahl_rpm ? ' bei ' + r.leistung.drehzahl_rpm + ' 1/min' : ''}`);
      const t = r.technik;
      if (t.bohrung_mm) L.push(`Bohrung/Hub: ${t.bohrung_mm}/${t.hub_mm} mm`);
      if (t.hubraum_gesamt_l) L.push(`Hubraum: ${t.hubraum_gesamt_l} l (${t.hubraum_zyl_l} l/Zyl.)${t.quelle === 'berechnet' ? ' – berechnet' : ''}`);
      if (r.modell && r.modell.gewicht_trocken_kg) L.push(`Gewicht trocken: ${r.modell.gewicht_trocken_kg} kg`);
      if (r.generation) L.push(`Generation: ${r.generation.id}`);
      if (r.bauzeitraum) L.push(`Bauzeitraum: ${r.bauzeitraum}`);
      if (r.status) L.push(`Status: ${r.status}`);
      r.hinweise.forEach(h => L.push(`ℹ ${h}`));
      if (r.aehnlich && r.aehnlich.length) L.push('Ähnlich: ' + r.aehnlich.map(m => `${m.bezeichnung}${m.leistung_kw ? ' (' + m.leistung_kw + ' kW)' : ''}`).join(', '));
      return L.join('\n');
    }

    function search(text) {
      const q = normalize(text);
      return data.modelle.filter(m => m.schluessel.includes(q)).slice(0, 30);
    }

    return { decode, format, search, normalize, data };
  }

  return { create, normalize };
});
