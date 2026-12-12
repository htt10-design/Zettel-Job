// =====================================================================
// 13-lang: Befunde-Ausdrucke auf Englisch (Blätter, Deckblatt, Befundbericht)
// Sprache je Auftrag: order.lang 'en' | '' (leer → vom Stundennachweis-Auftrag mit gleicher Nummer, sonst Deutsch).
// Übersetzt wird der fertige Druck-HTML: jeder Textknoten, der einem festen Text entspricht (Wörterbuch)
// oder einem Muster (z.B. „4/16 gemessen“). Freie Texte (Bemerkungen, Befunde) bleiben, wie eingegeben.
// Zahlen mit Dezimalkomma → Punkt, Datum 04.12.2026 → 04 Dec 2026.
// =====================================================================

const BF_EN = {
  // Kopf / Fuß
  'Auftraggeber': 'Client', 'Auftrags-Nr.': 'Order no.', 'Neubau-Nr.': 'Newbuilding no.', 'Klassifikation': 'Classification',
  'Motorfabrikat': 'Engine maker', 'Motortyp': 'Engine type', 'Motornr.': 'Engine no.', 'Leistung': 'Power',
  'client': '', 'order-no': '', 'shipbuilt-no': '', 'classification': '', 'manufacturer of engine': '', 'engine-type': '', 'engine-no': '', 'engine continous power': '',
  'Betriebsstunden:': 'Operating hours:', 'Motor': 'Engine', 'Motor:': 'Engine:', 'Endoskop:': 'Endoscope:', 'Zugang:': 'Access:', 'Anlass:': 'Reason:',
  'Zylinderkopfnummer': 'Cylinder head no.', 'Zylinderkopfnummer:': 'Cylinder head no.:', 'Ansprechpartner': 'Contact person', 'Ansprechpartner:': 'Contact person:',
  'Düsentyp:': 'Nozzle type:', 'Auftragsnummer': 'Order no.',
  'Bemerkung / Empfehlung:': 'Remarks / recommendation:', 'Messwerkzeug:': 'Measuring tool:', 'Seitenzahl': 'Page',
  'Datum': 'Date', 'Datum:': 'Date:', 'Unterschrift:': 'Signature:', 'Sonstiges:': 'Other:', 'Unterschrift Mitarbeiter': 'Signature employee',
  'Unterschrift Prüfer:': 'Signature inspector:', 'Kenntnisnahme Kunde:': 'Acknowledged by customer:', 'Ort, Datum:': 'Place, date:', 'Abnahme Kunde': 'Customer acceptance',
  'Bemerkung': 'Remarks', 'Bemerkungen': 'Remarks', 'Verwendete Messmittel :': 'Measuring equipment used:',
  // Bewertungen
  'i.O.': 'OK', 'n.i.O.': 'not OK', 'beobachten': 'monitor', 'in Ordnung': 'OK', 'nicht in Ordnung': 'not OK', 'beobachten / Grenzwertig': 'monitor / borderline',
  'offen': 'open', 'fertig': 'done', 'ja': 'yes', 'Ja': 'Yes', 'Nein': 'No', 'nein': 'no',
  // Titel / Blattarten
  'Messblatt': 'Measurement sheet', 'Befundblatt': 'Inspection sheet', 'Mess + Befund': 'Measurement + inspection', 'Bauteilliste': 'Component list', 'Bestellliste': 'Order list',
  'Prüfprotokoll': 'Test report', 'Eingang': 'Incoming', 'Ausgang': 'Outgoing', 'Eingangsprotokoll': 'Incoming inspection', 'Ausgangsprotokoll': 'Outgoing inspection',
  'Befundbericht': 'Inspection report', 'Befundblatt Durchsicht': 'Inspection sheet – general survey', 'Befundblatt Endoskopie': 'Inspection sheet – endoscopy',
  'Seriennummern Bauteile': 'Component serial numbers', 'Ersatzteilliste / Bestellung': 'Spare parts list / order', 'alle Motoren': 'all engines', 'Motoren:': 'Engines:', 'Motoren': 'Engines',
  'Allgemeines Befundblatt': 'General inspection sheet', 'Ersatzteile / Bestellliste': 'Spare parts / order list', 'Endoskopie': 'Endoscopy',
  'Kolbenüberstand': 'Piston protrusion', 'Überstand Kolben': 'piston protrusion', 'Laufbuchse': 'Cylinder liner', 'Laufbuchse einpassen': 'Cylinder liner fitting',
  'Laufbuchse Überstand': 'Cylinder liner protrusion', 'Überstand Laufbuchse': 'cylinder liner protrusion', 'Kurbelwelle Lagergasse': 'Crankshaft main bearing bore',
  'Kurbelwelle Zapfen': 'Crankshaft journals', 'Nockenwellenlager': 'Camshaft bearings', 'Kipphebelböcke': 'Rocker arm brackets', 'Zylinderköpfe': 'Cylinder heads',
  'Druckprobe Einspritzdüsen': 'Pressure test injection nozzles', 'Düsen abdrücken': 'Nozzle pressure test', 'Durchsicht': 'General survey',
  'Messblatt Druckprobe': 'Measurement sheet pressure test', 'Messblatt Zylinderkopf': 'Measurement sheet cylinder head',
  // Gruppen
  'Allgemein': 'General', 'Zylinder & Brennraum': 'Cylinder & combustion chamber', 'Kurbelwelle': 'Crankshaft', 'Nockenwelle': 'Camshaft',
  'Zylinderkopf': 'Cylinder head', 'Ventiltrieb': 'Valve train', 'Einspritzung': 'Injection',
  // Messtabellen
  '(Maße in mm)': '(dimensions in mm)', 'Zyl.': 'Cyl.', 'Zylindernr.': 'Cyl. no.', 'Lager': 'Bearing', 'Pos.': 'Pos.', 'Position': 'Position',
  'Oval.': 'Oval.', 'Koniz.': 'Taper', 'Befund': 'Finding', 'Mittel': 'Mean', 'Streuung': 'Spread', 'Δ Nachbar': 'Δ neighbour', 'Spiel': 'Clearance',
  'Sollwerte:': 'Nominal values:', 'Sollmaß / Grenzwerte:': 'Nominal size / limits:', 'Sollmaß': 'Nominal size', 'Grenzwerte': 'Limits', 'Bewertung': 'Rating', 'Nr.': 'No.', 'Bauteil / Pos.': 'Component / pos.', 'Maßnahme / Empfehlung': 'Action / recommendation',
  'Feststellungen': 'Findings', 'Befunde': 'Findings', 'Prüfpunkt': 'Check point', 'Durchsicht-Checkliste': 'Survey checklist',
  'Innendurchmesser Laufbuchse': 'Cylinder liner bore', 'Einpassmaße Laufbuchse': 'Cylinder liner fitting dimensions', 'Buchsenüberstand': 'Liner protrusion',
  'Grundlagerbohrung (Lagergasse)': 'Main bearing bore (bearing line)', 'Grundlagerzapfen': 'Main bearing journals', 'Hublagerzapfen': 'Crankpin journals',
  'Nockenwellenlager': 'Camshaft bearings', 'Kipphebelbuchse / Kipphebelachse': 'Rocker arm bush / rocker shaft', 'Istmaß OT (mm)': 'Actual value TDC (mm)', 'Istmaß OT': 'Actual value TDC',
  'Ebene I (oben)': 'Level I (top)', 'Ebene II (Mitte)': 'Level II (middle)', 'Ebene II (unten)': 'Level II (bottom)', 'Ebene II': 'Level II', 'Ebene III': 'Level III',
  'Ebene III (unten)': 'Level III (bottom)', 'Ebene IV (unten)': 'Level IV (bottom)',
  'A quer': 'A transverse', 'B längs': 'B longitudinal', 'A längs': 'A longitudinal', 'B quer': 'B transverse', 'senkrecht': 'vertical', 'waagerecht': 'horizontal', 'senkr.': 'vert.', 'waager.': 'horiz.',
  'vorne': 'front', 'hinten': 'rear', 'vorne (KS)': 'front (FS)', 'hinten (KGS)': 'rear (CS)', 'oben': 'top', 'unten': 'bottom', 'oben (OT)': 'top (TDC)',
  'Fluchtung': 'Alignment', 'Bohrung': 'Bore', 'Zapfen': 'Journal', 'Buchse': 'Bush', 'Achse': 'Shaft', 'Gehäuse': 'Housing',
  'Sitz oben (Bund)': 'Upper seat (collar)', 'Sitz unten (Führung)': 'Lower seat (guide)', '(Bund)': '(collar)', '(Führung)': '(guide)',
  'Einlass': 'Inlet', 'Auslass': 'Exhaust', 'Einlass-Kipphebel': 'Inlet rocker arm', 'Auslass-Kipphebel': 'Exhaust rocker arm',
  'Messung im OT': 'Measured at TDC', 'Draufsicht Kolben': 'Piston top view', 'Schnitt Kurbelgehäuse': 'Crankcase section', 'Kühlraum': 'Cooling space',
  'A = quer · B = längs (KS–KGS)': 'A = transverse · B = longitudinal (FS–CS)', 'A = längs (KS–KGS) · B = quer': 'A = longitudinal (FS–CS) · B = transverse', 'nicht gemessen': 'not measured', 'nur Gehäusebohrung gemessen': 'housing bore only',
  'Nennmaß': 'Nominal', 'Toleranz': 'Tolerance', 'Verschleißgrenze': 'Wear limit', 'Ovalität': 'Ovality', 'Konizität': 'Taper', 'Soll': 'Nominal',
  'Bereich': 'Range', 'Ovalität max.': 'Ovality max.', 'Konizität max.': 'Taper max.', 'außer Toleranz': 'out of tolerance', 'an Verschleißgrenze': 'at wear limit',
  'Gemessen': 'Measured', 'mit Lagerschalen': 'with bearing shells', 'ohne Lagerschalen': 'without bearing shells', 'Lagerdeckel Anzugsmoment': 'Bearing cap torque',
  'Schleifstufe Grundlager': 'Grinding stage main bearings', 'Schleifstufe Hublager': 'Grinding stage crankpins', 'Standard': 'Standard',
  'Axialspiel (mm)': 'Axial clearance (mm)', 'Rundlauf / Schlag (mm)': 'Runout (mm)', 'Rissprüfung': 'Crack test', 'nicht durchgeführt': 'not performed',
  'Magnetpulver – rissfrei': 'Magnetic particle – no cracks', 'Farbeindring – rissfrei': 'Dye penetrant – no cracks', 'Risse festgestellt': 'Cracks found',
  'Anzugsmoment / Spannvorrichtung': 'Torque / clamping device', 'Anzugsmoment Kipphebelbock': 'Rocker bracket torque',
  'Ventilspiel Einlass (mm)': 'Valve clearance inlet (mm)', 'Ventilspiel Auslass (mm)': 'Valve clearance exhaust (mm)',
  'Nockenwelle:': 'Camshaft:', 'A-Seite': 'A-side', 'B-Seite': 'B-side',
  // Sichtbefund
  'Sichtbefund Laufbuchse': 'Visual inspection cylinder liner', 'Sichtbefund Grundlager': 'Visual inspection main bearings', 'Sichtbefund Hublager': 'Visual inspection crankpins',
  'Sichtbefund Nockenwelle': 'Visual inspection camshaft', 'Sichtbefund Sitzflächen': 'Visual inspection seating surfaces', 'Sichtbefund Kipphebel / Böcke': 'Visual inspection rocker arms / brackets',
  'Honbild i.O.': 'Honing pattern OK', 'Honbild teilw. abgetragen': 'Honing pattern partly worn', 'Polierstellen (Bore Polishing)': 'Bore polishing', 'Polierstellen': 'Bore polishing',
  'Längsriefen': 'Longitudinal scoring', 'Riefen': 'Scoring', 'Fresser': 'Seizure marks', 'Ölkohle / Verkokung': 'Carbon deposits / coking', 'Ölkohle': 'Carbon deposits',
  'Korrosion': 'Corrosion', 'Kavitation (außen)': 'Cavitation (outside)', 'Risse': 'Cracks', 'Stufe im OT-Bereich': 'Step at TDC area',
  'Laufbild i.O.': 'Contact pattern OK', 'Leichte Riefen': 'Light scoring', 'Tiefe Riefen': 'Deep scoring', 'Anschmelzungen / Fresser': 'Melting / seizure marks',
  'Verfärbung (Überhitzung)': 'Discoloration (overheating)', 'Verfärbung': 'Discoloration', 'Lagerschalen verschlissen': 'Bearing shells worn', 'Lagerschale Materialabtrag': 'Bearing shell material loss',
  'Lagerschale verdreht': 'Bearing shell turned', 'Lagerbuchse verschlissen': 'Bearing bush worn', 'Lagerbuchse verdreht': 'Bearing bush turned', 'Pittings Nocken': 'Pitting on cams',
  'Verschleiß Nockenspitze': 'Wear on cam tip', 'Buchse verschlissen': 'Bush worn', 'Buchse verdreht / gewandert': 'Bush turned / migrated', 'Riefen Kipphebelachse': 'Scoring on rocker shaft',
  'Druckstück / Kugelpfanne verschlissen': 'Thrust piece / ball socket worn', 'Einstellschraube beschädigt': 'Adjusting screw damaged', 'Gleitfläche / Rolle verschlissen': 'Sliding face / roller worn',
  'Ölbohrung zugesetzt': 'Oil bore clogged', 'Bock-Auflage beschädigt': 'Bracket seat damaged', 'Sitzfläche i.O.': 'Seating surface OK', 'Passungsrost': 'Fretting corrosion',
  'Korrosion Bundauflage': 'Corrosion on collar seat', 'Kavitation Gehäuse': 'Cavitation housing', 'Dichtring-Nut beschädigt': 'Seal ring groove damaged', 'Ablagerungen Kühlraum': 'Deposits in cooling space',
  // Endoskopie
  'Übersicht Zylinder': 'Cylinder overview', 'Kolben': 'Piston', 'Ventile': 'Valves', 'Brennraum': 'Combustion chamber',
  'Kolbenboden i.O.': 'Piston crown OK', 'Ablagerungen Kolben': 'Deposits on piston', 'Anschmelzungen': 'Melting marks', 'Erosion': 'Erosion', 'Risse Kolben': 'Cracks in piston',
  'Ventiltaschen-Kontakt': 'Valve pocket contact', 'Ventile i.O.': 'Valves OK', 'Ablagerungen Ventile': 'Deposits on valves', 'Ventil verbrannt': 'Valve burnt',
  'Ventilsitz beschädigt': 'Valve seat damaged', 'Flammdeck i.O.': 'Flame deck OK', 'Risse Flammdeck': 'Cracks in flame deck', 'Ablagerungen Flammdeck': 'Deposits on flame deck',
  'Düsenspitze auffällig': 'Nozzle tip abnormal', 'trocken / sauber': 'dry / clean', 'Öl im Brennraum': 'Oil in combustion chamber', 'Wasser im Brennraum': 'Water in combustion chamber',
  'Kraftstoff im Brennraum': 'Fuel in combustion chamber', 'Fremdkörper': 'Foreign matter', 'Einspritzdüsenbohrung': 'Injector bore', 'Videoendoskop': 'Video endoscope',
  'Blick von KS: links = A-Seite, rechts = B-Seite · Zyl. 1 an KS': 'View from FS: left = A-side, right = B-side · Cyl. 1 at FS',
  // Seriennummern / Ersatzteile
  'Typ / Typenschild': 'Type / type plate', 'SN ausgebaut / vorhanden': 'SN removed / existing', 'SN eingebaut (neu)': 'SN installed (new)',
  'Kraftstoff-Hochdruckpumpe': 'Fuel high-pressure pump', 'Kraftstoff-Förderpumpe': 'Fuel feed pump', 'Turbolader': 'Turbocharger', 'Ladeluftkühler': 'Charge air cooler',
  'Pleuel': 'Connecting rods', 'Kühlwasserpumpe (KW-Pumpe)': 'Cooling water pump', 'Seewasserpumpe': 'Sea water pump', 'Schmierölpumpe (SÖ-Pumpe)': 'Lube oil pump',
  'Bauteile': 'Components', 'Bauteil': 'Component', 'Menge': 'Qty', 'Teile-Nr. / Typ': 'Part no. / type', 'Schaden / Grund': 'Damage / reason', 'Status': 'Status',
  'Bestellen': 'To order', 'Klären': 'To clarify', 'Bestellt': 'Ordered', 'Nicht nötig': 'Not required', 'Muss bestellt werden': 'Must be ordered',
  'Noch offen / zu klären': 'Open / to be clarified', 'Bereits bestellt': 'Already ordered', 'Nicht nötig / vorhanden': 'Not required / available', 'ohne Status': 'no status', 'Ohne Status': 'No status',
  'keine Bauteile erfasst': 'no components recorded', 'Zu klären': 'To clarify', 'äußere Beschädigung': 'external damage',
  'eingestellt/instandgesetzt': 'adjusted/repaired', 'nur Gehäusebohrung': 'housing bore only', 'nur Gehäusebohrung gemessen': 'housing bore only measured',
  'Prüföl': 'Test oil', 'Messebenen: Sitz oben (Bund) und Sitz unten (Führung)': 'Measuring levels: upper seat (collar) and lower seat (guide)', 'Messung im OT': 'Measurement at TDC', 'keine Eintragungen': 'no entries', 'Neues Bauteil': 'New component',
  // Allgemeines Befundblatt
  'Allgemeinzustand / Sauberkeit': 'General condition / cleanliness', 'Leckagen Schmieröl': 'Lube oil leaks', 'Leckagen Kühlwasser': 'Cooling water leaks',
  'Leckagen Kraftstoff': 'Fuel leaks', 'Abgasanlage / Isolierung': 'Exhaust system / insulation', 'Turbolader (Spiel, Geräusch)': 'Turbocharger (clearance, noise)',
  'Ladeluftsystem': 'Charge air system', 'Riementriebe / Antriebe': 'Belt drives / drives', 'Schläuche / Leitungen': 'Hoses / pipes', 'Motorlagerung / Befestigungen': 'Engine mounts / fixings',
  'Schwingungsdämpfer': 'Vibration damper', 'Kurbelgehäuseentlüftung': 'Crankcase ventilation', 'Elektrik / Sensoren / Kabel': 'Electrics / sensors / cables', 'Öl- / Kühlmittelstand': 'Oil / coolant level',
  'Inspektion': 'Inspection', 'Schadensaufnahme': 'Damage survey', 'Probelauf': 'Test run', 'Abnahme': 'Acceptance', 'Gutachten': 'Expert report',
  'Anlass / Auftrag': 'Reason / order', 'Ort / Werft': 'Place / shipyard', 'Prüfzeitraum': 'Inspection period', 'Motornr. / Betriebsstd.': 'Engine no. / op. hours', 'Motornr. / Bh': 'Engine no. / op. h',
  // Druckprobe
  'Abzudrückendes Bauteil': 'Component tested', 'Prüfdruck (bar)': 'Test pressure (bar)', 'Prüfmedium': 'Test medium', 'Düsen Nr.': 'Nozzle no.', 'geprüft / Befund': 'Checked / finding',
  'geprüft': 'checked', 'Förderbeginn Einspritzpumpe': 'Start of delivery injection pump', '(° vor OT)': '(° before TDC)', 'Ist': 'Actual', 'Neu': 'New', 'Einspritzdüse': 'Injection nozzle',
  'Strahlbild i.O.': 'Spray pattern OK', 'Strahlbild schlecht': 'Spray pattern poor', 'tropft nach': 'dripping', 'undicht': 'leaking', 'schnarrt nicht': 'no chatter',
  'Nadel klemmt': 'Needle sticking', 'eingestellt': 'adjusted', 'instandgesetzt': 'repaired', 'erneuert': 'renewed', 'Prüfdruck Soll:': 'Test pressure nominal:',
  // Zylinderköpfe
  'Zylinderkopfhöhe': 'Cylinder head height', 'Ventilrückstand': 'Valve recess', 'Soll Einlass': 'Nominal inlet', 'Soll Auslass': 'Nominal exhaust',
  'Äußere Beschädigung': 'External damage', 'Beschädigung in Bemerkung mit Zyl. Nr. eintragen': 'Enter damage in remarks with cyl. no.', 'Nr.:': 'No.:',
  // Bericht / Deckblatt
  'Inhalt': 'Contents', 'Ergebnis': 'Result', 'Handlungsbedarf': 'Action required', 'Blatt': 'Sheet', 'Prüfung': 'Inspection', 'Priorität': 'Priority', 'Art': 'Type',
  '1. Ergebnis': '1. Result', '2. Durchgeführte Prüfungen und Ergebnisse': '2. Inspections performed and results', '3. Handlungsbedarf': '3. Action required',
  '4. Empfehlung / weiteres Vorgehen': '4. Recommendation / further action', '5. Fotodokumentation': '5. Photo documentation', 'Fotodokumentation': 'Photo documentation',
  'Gesamt:': 'Overall:', 'Checkliste:': 'Checklist:', 'Zylinder:': 'Cylinders:', 'sofort': 'immediately', 'zeitnah': 'soon', 'nächste Wartung': 'next maintenance',
  'Kein Handlungsbedarf festgestellt.': 'No action required.', 'Einzelheiten siehe unten.': 'see details below.', 'Anlage': 'Annex', 'Anlagen': 'Annexes',
  'Zusammenfassung': 'Summary', 'Durchgeführte Prüfungen und Feststellungen': 'Inspections performed and findings', 'Zeitraum': 'Period',
  'Offene Punkte und Handlungsbedarf': 'Open items and action required', 'Empfehlung / weiteres Vorgehen': 'Recommendation / further action',
  'Erforderlich': 'Required', 'Offen / zu klären': 'Open / to be clarified', 'Beobachten / beim nächsten Mal prüfen': 'Monitor / check next time',
  'Fürs nächste Mal:': 'For next time:', 'Keine offenen Punkte.': 'No open items.', 'Prüfungen': 'inspections',
  'erforderlich': 'required', 'offen / zu klären': 'open / to be clarified', 'zu bestellen': 'to be ordered', 'zu klären': 'to be clarified',
  'bestellt, Lieferung offen': 'ordered, delivery pending',
  'bestellen': 'to order', 'klären': 'to clarify', 'Zu bestellen': 'To order', 'Noch zu klären': 'To be clarified', 'Bereits bestellt': 'Already ordered',
  'keine Bauteile erfasst': 'no components recorded', 'getauscht': 'replaced', 'Anlagen:': 'Annexes:',
  'Messebenen': 'measuring levels', 'Messpunkte': 'measuring points', 'Messebenen:': 'Measuring levels:',
  // Messmittel
  'Innenmessschraube': 'Inside micrometer', 'Innenmessgerät (Messuhr)': 'Bore gauge (dial indicator)', 'Bügelmessschraube': 'Outside micrometer',
  'Messuhr mit Halter': 'Dial indicator with holder', 'Tiefenmaß': 'Depth gauge', 'Fühlerlehre': 'Feeler gauge', 'Messschieber': 'Caliper',
  'Düsenprüfgerät': 'Nozzle tester', 'Endoskop': 'Endoscope', 'Höhenmessgerät': 'Height gauge'
};
const BF_MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Ein Textstück übersetzen; null = unbekannt (bleibt deutsch)
function bfTrPart(t) {
  if (t === '') return '';
  if (Object.prototype.hasOwnProperty.call(BF_EN, t)) return BF_EN[t];
  if (/^[A-Z]{0,2}\d{1,3}(, ?[A-Z]{0,2}\d{1,3})*$/.test(t)) return t; // Positionen wie A3, B12
  if (Object.prototype.hasOwnProperty.call(BF_EN, t + ':')) return BF_EN[t + ':'].replace(/:$/, ''); // Bezeichnung ohne Doppelpunkt
  let m;
  if ((m = t.match(/^([✓!✗☐☒]\s?)(.+)$/))) { const r = bfTrPart(m[2]); return r == null ? null : m[1] + r; }
  if ((m = t.match(/^Seite (\d+) von (\d+)$/))) return `Page ${m[1]} of ${m[2]}`;
  if ((m = t.match(/^Blatt (\d+) von (\d+)$/))) return `Sheet ${m[1]} of ${m[2]}`;
  if ((m = t.match(/^Blatt (\d+) (.+)$/))) return `Sheet ${m[1]} ${bfTr(m[2])}`; // Anlagen: „Blatt 3 Messblatt …“
  if ((m = t.match(/^Bild (\d+)$/))) return `Picture ${m[1]}`;
  if ((m = t.match(/^Motor (\d+)$/))) return `Engine ${m[1]}`;
  if ((m = t.match(/^Prüföl (.+)$/))) return `Test oil ${m[1]}`;
  // Handlungsbedarf Düsen/Zylinderköpfe: „Einspritzdüsen n.i.O. (Eingang)“, „Zylinderköpfe äußere Beschädigung (Ausgang)“
  if ((m = t.match(/^(Einspritzdüsen n\.i\.O\.|Zylinderköpfe außer Toleranz|Zylinderköpfe äußere Beschädigung) \((Eingang|Ausgang)\)$/)))
    return ({ 'Einspritzdüsen n.i.O.': 'Injection nozzles not OK', 'Zylinderköpfe außer Toleranz': 'Cylinder heads out of tolerance', 'Zylinderköpfe äußere Beschädigung': 'Cylinder heads external damage' })[m[1]] + ' (' + BF_EN[m[2]] + ')';
  if ((m = t.match(/^(\d+) Fotos?$/))) return `${m[1]} photo${m[1] === '1' ? '' : 's'}`;
  // vorgegebene Positionen im Seriennummern-Blatt: „HD-Pumpe 1“, „ATL 2“, „LLK 1“
  if ((m = t.match(/^(HD-Pumpe|ATL|LLK) ?(\d+)$/))) return ({ 'HD-Pumpe': 'HP pump', 'ATL': 'TC', 'LLK': 'CAC' })[m[1]] + ' ' + m[2];
  if ((m = t.match(/^(\d+) Seriennummern? erfasst$/))) return `${m[1]} serial number${m[1] === '1' ? '' : 's'} recorded`;
  if ((m = t.match(/^(\d+) von (\d+)$/))) return `${m[1]} of ${m[2]}`;
  if ((m = t.match(/^(\d+\/\d+) gemessen$/))) return `${m[1]} measured`;
  if ((m = t.match(/^(\d+\/\d+) (Düsen |Köpfe )?geprüft$/))) return `${m[1]} ${m[2] ? (m[2].trim() === 'Düsen' ? 'nozzles ' : 'heads ') : ''}checked`;
  if ((m = t.match(/^(\d+)× (.+)$/))) { const r = bfTrPart(m[2]); return r == null ? null : `${m[1]}× ${r}`; }
  if ((m = t.match(/^(\d+) ohne Bewertung$/))) return `${m[1]} not rated`;
  if ((m = t.match(/^(\d+) Messebenen$/))) return `${m[1]} measuring levels`;
  if ((m = t.match(/^(\d+) Messpunkte, Pkt\. 1 an KS, im Uhrzeigersinn$/))) return `${m[1]} measuring points, pt. 1 at FS, clockwise`;
  if ((m = t.match(/^Richtung A = quer, B = längs \(parallel KW\)$/))) return 'Direction A = transverse, B = longitudinal (parallel to crankshaft)';
  if ((m = t.match(/^Richtung A = längs \(parallel KW\), B = quer$/))) return 'Direction A = longitudinal (parallel to crankshaft), B = transverse';
  if ((m = t.match(/^Zyl\. (.+)$/))) return `Cyl. ${m[1]}`;
  if ((m = t.match(/^(\d+) Feststellung(en)?$/))) return `${m[1]} finding${m[1] === '1' ? '' : 's'}`;
  if ((m = t.match(/^(.+) \((.+)\)$/)) && bfTrPart(m[1]) != null) { const inner = bfTrPart(m[2]); return `${bfTrPart(m[1])} (${inner == null ? m[2] : inner})`; }
  // Titel: „Mess- und Befundblatt X“, „Messblatt X“, „Befundblatt X“, „Befundbericht X“
  if ((m = t.match(/^(Mess- und Befundblatt|Messblatt|Befundblatt) (.+)$/))) {
    const rest = bfTrPart(m[2]);
    if (rest != null) return ({ 'Mess- und Befundblatt': 'Measurement and inspection sheet', 'Messblatt': 'Measurement sheet', 'Befundblatt': 'Inspection sheet' })[m[1]] + ' – ' + rest;
  }
  if ((m = t.match(/^Befundbericht (.+)$/))) return 'Inspection report ' + bfTr(m[1]); // z.B. „SR26/… · Blatt 1 von 7“
  // „A und B festgestellt“ / „A und B“
  if ((m = t.match(/^(.+) und (.+) festgestellt$/))) { const a = bfTr(m[1]), b = bfTr(m[2]); return `${a} and ${b} found`; }
  if ((m = t.match(/^(.+) und (.+)$/))) { const a = bfTrPart(m[1]), b = bfTrPart(m[2]); if (a != null && b != null) return `${a} and ${b}`; }
  // „Wert-Bezeichnung Zahl …“, z.B. „Nennmaß 170,000 mm“, „Toleranz 170,000 – 170,040 mm“, „Ovalität ≤ 0,030“
  if ((m = t.match(/^([A-Za-zÄÖÜäöüß. ]+?) ([≤<>≥]?\s?-?[\d.,][^:|·→]*)$/))) { const r = bfTrPart(m[1].trim()); if (r != null) return r + ' ' + m[2]; }
  // Zusammengesetzt aus zwei bekannten Teilen, z.B. „Gehäuse A quer“, „Endoskopie Zyl. A3“
  const words = /[:·|–,→]/.test(t) ? [] : t.split(' ');
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
    if (!Object.prototype.hasOwnProperty.call(BF_EN, a) && !/^Zyl\./.test(a)) continue;
    const ta = bfTrPart(a), tb = bfTrPart(b);
    if (ta != null && tb != null) return ta + ' ' + tb;
  }
  return null;
}

// Ganzen Textknoten übersetzen: zuerst komplett, dann nach Trennern zerlegt (· – : ,)
function bfTr(text) {
  const t = text.trim();
  if (!t) return text;
  const whole = bfTrPart(t);
  if (whole != null) return whole;
  for (const sep of [' · ', ' | ', ' – ', ': ', ', ', ' → ']) {
    if (!t.includes(sep)) continue;
    const parts = t.split(sep);
    const tr = parts.map(p => { const r = bfTrPart(p.trim()); return r == null ? (sep === ', ' ? null : bfTr(p)) : r; });
    if (sep === ', ' && tr.some(x => x == null)) continue; // Aufzählung nur, wenn alles bekannt ist
    return tr.map((x, i) => x == null ? parts[i] : x).join(sep);
  }
  return text;
}

// Zahlen und Datum ins englische Format
function bfEnNumbers(text) {
  return text
    .replace(/\b(\d{2})\.(\d{2})\.(\d{4})\b/g, (all, d, mo, y) => `${d} ${BF_MONTHS_EN[Number(mo) - 1] || mo} ${y}`)
    .replace(/(\d),(\d)/g, '$1.$2');
}

// Fertigen Druck-HTML übersetzen (nur Textknoten, Struktur bleibt)
function bfLocalize(html, lang) {
  if (lang !== 'en') return html;
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const walker = document.createTreeWalker(tpl.content, NodeFilter.SHOW_TEXT);
  const nodes = [];
  let n;
  while ((n = walker.nextNode())) nodes.push(n);
  nodes.forEach(node => {
    const raw = node.nodeValue;
    if (!/[A-Za-zÄÖÜäöü\d]/.test(raw)) return;
    const lead = raw.match(/^\s*/)[0], trail = raw.match(/\s*$/)[0];
    node.nodeValue = lead + bfEnNumbers(bfTr(raw.trim())) + trail;
  });
  return tpl.innerHTML;
}

// ---------- Sprache je Auftrag ----------
let zettelLangByOrder = {}; // Auftragsnummer (klein) → 'en', aus dem Stundennachweis gelesen

async function loadZettelLangs() {
  try {
    if (!indexedDB.databases || !(await indexedDB.databases()).some(d => d.name === 'zettel-job')) return;
    const db = await new Promise((res, rej) => { const r = indexedDB.open('zettel-job'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    if (!db.objectStoreNames.contains('store')) { db.close(); return; }
    const data = await new Promise((res, rej) => { const r = db.transaction('store', 'readonly').objectStore('store').get('appData'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    db.close();
    const map = {};
    ((data && data.jobs) || []).forEach(j => { if (j.orderNo && j.lang === 'en') map[String(j.orderNo).trim().toLowerCase()] = 'en'; });
    ((data && data.sheets) || []).forEach(s => { if (s.orderNo && s.lang === 'en') map[String(s.orderNo).trim().toLowerCase()] = 'en'; });
    zettelLangByOrder = map;
  } catch (e) { /* Stundennachweis nicht lesbar → Deutsch */ }
}

function orderPrintLang(order) {
  if (!order) return 'de';
  if (order.lang === 'en' || order.lang === 'de') return order.lang;
  return zettelLangByOrder[String(order.orderNo || '').trim().toLowerCase()] || 'de';
}

function orderLangSegHtml(order) {
  const cur = orderPrintLang(order);
  const fromZettel = !order.lang && cur === 'en';
  return `<div class="lang-row"><span>Sprache Ausdruck${fromZettel ? ' <small>(vom Stundennachweis)</small>' : ''}</span><div class="seg mini-seg">${[['de', 'Deutsch'], ['en', 'English']].map(([v, l]) =>
    `<button type="button" class="${cur === v ? 'on' : ''}" onclick="setOrderLang('${v}')">${l}</button>`).join('')}</div></div>`;
}

function setOrderLang(lang) {
  const order = getActiveOrder();
  if (!order) return;
  order.lang = lang === 'en' ? 'en' : 'de';
  touchOrder(order);
  saveData();
  renderOrder();
  showToast(lang === 'en' ? 'Ausdrucke dieses Auftrags auf Englisch' : 'Ausdrucke dieses Auftrags auf Deutsch');
}

Object.assign(window, { setOrderLang });
