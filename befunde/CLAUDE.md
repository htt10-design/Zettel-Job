# Bereich Befunde (`befunde/`) der Service-App

Übernommen aus dem Repo htt10-design/befunde (Stand: Abgleich über PocketBase). Dateipfade unten relativ zu `befunde/`.
Manifest und Service Worker liegen in der Wurzel (`../manifest.json`, `../sw.js`, `register('../sw.js')`);
oben rechts `#btn-home` zur Startseite. Tests: `node tools/befunde/smoke-test.js`, `node tools/befunde/sync-test.js`
(aus der Wurzel). Server-Migration: `tools/pocketbase/pb_migrations/1763200000_befunde.js`.

Offline-fähige Single-Page-PWA für Mess- und Befundblätter an Motoren (Laufbuchsen, Kurbelwelle, Nockenwelle,
Endoskopie, Düsen, Seriennummern, allgemeine Durchsicht). Design, Aufbau und Konventionen wie **Zettel-Job**
(Schwester-App, später verknüpft). Kein Build-Schritt, keine Abhängigkeiten. Daten lokal (offline zuerst), optional Abgleich über den eigenen PocketBase-Server von Zettel-Job (12-sync). UI-Sprache und Kommentare: Deutsch.

## Aufbau

| Datei | Inhalt |
|---|---|
| 01-core | `appData` (settings, orders, specs), IndexedDB `befunde` (Stores `store` + `files` für Fotos), `showView`, Theme, Modal, Toast |
| 02-helpers | `escapeHtml`, Datum, Zahlen mit Komma (`parseNum`/`formatNum`), µm-Schnelleingabe (`expandQuick`), `formatOrderNo` (wie Zettel-Job), Motorpositionen (`positions`: cyl/main/rod/cam), Bewertungen (`RATINGS` ok/obs/bad), UI-Bausteine (`field`, `ratingSeg` …) |
| 03-types | **Alle Blattarten in `SHEET_TYPES`** (Gruppen `GROUPS`: allg, zyl, lb, kw, nw, zk = Zylinderkopf mit „Zylinderköpfe“ `head` (special, Paar Eingang/Ausgang), vt = Ventiltrieb mit „Kipphebelböcke“ `rocker`: Buchse ↔ Achse Ein-/Auslass je Zylinder, clearance) + Auswertung (`computeGrid/Points/Clearance`, `sheetAutoRating`) |
| 04-orders | Auftragsliste, Neuer Auftrag, Übernahme aus Zettel-Job (liest IndexedDB `zettel-job` nur lesend), Auftrag mit Motoren, Blatt hinzufügen (Modus mess/befund/beides, Pakete), `createSheet`; **Motor-Reiter** bei mehreren Motoren (`engineTabsHtml`, `currentEngineTab`/`setEngineTab`, nur Ansicht: je Auftrag im Speicher + localStorage `befunde.engineTab.<id>`): Blätter nur des gewählten Motors, „Blatt hinzufügen“/Pakete/Druckauswahl nehmen ihn automatisch; Farbe je Motor `engineTone`/`engineChip` (`.eng-t0…t3`, bewusst nicht Rot/Grün) auf Karten und im Blatt-Kopf |
| 05-editor | Blatt-Editor: `bindForm` (data-bind/data-set/data-tag, Event-Delegation), Messtabellen + `refreshMeasure`, Sichtbefund, Befunde & Fotos, Ergebnis, Blatt-Menü |
| 06-special | Endoskopie (SVG Draufsicht, KS links, A oben), **Druckprobe Einspritzdüsen** (immer als Paar `createNozzlePair`: `data.stage` 'in' Eingang / 'out' Ausgang; Düsenliste `data.nozzles` [{ k, label }] frei benennbar/Anzahl änderbar (`nozzleSetCount`, `nozzleRename`, `nozzleRemove`, Vorschlag `nozzleSuggest` Zylinder/1,2,3; ohne eigene Liste: vom Gegenstück, sonst Zylinder als Vorschlag `nozzleItems`), je Düse `rows[k] = { sn, p, result, note }`, Befund-Bausteine `nozzleChip`, `nozzleAllOk`; optional Förderbeginn `data.pump` Soll/Ist/Neu; leere Angaben/Werte kommen vom Gegenstück `nozzlePartner`/`nozzleField`/`nozzleSpec`; alte Felder p1/p2/spray/tight/chatter/action werden als Eingang gelesen; Druck „Messblatt Druckprobe – Eingang/Ausgang“ wie SDT-Vorlage), Seriennummern, Allgemeines Befundblatt, Ersatzteile/Bestellliste (`data.items[]` mit `status` order/open/ordered/none, `PART_STATUS`; **aus Befund bestellen**: Knopf „🛒 Teil bestellen“ an Befunden (`findings`) und an Sichtbefund-Positionen mit beobachten/n.i.O. (`orderPartBtnHtml` → Dialog `openOrderPart` → `confirmOrderPart`): Bauteil auf die Bestellliste desselben Motors, Blatt wird bei Bedarf angelegt, Fotos als Kopie (neue Datei), Verknüpfung `item.src` = `<sheetId>|finding|<findingId>` bzw. `|insp|<key>|<Pos>` (`partSrcKey`, `findLinkedPart`, Anzeige „aus Befund: …“ `partSrcHtml`)), Skizzen (`sketchSvg`: liner/fit/piston); **Zylinderköpfe** (`head`, Paar wie Druckprobe über `createNozzlePair(order, engine, 'head')`, Liste `data.heads`, `rows[k] = { h, vin, vout, dmg: 'ja'|'nein', note }`, Sollwerte `spec.hSoll/hTol` + Richtung per Knopf `spec.hTolDir` pm/minus/plus (`heightRange`, Anzeige `heightTolText`) und `vinSoll/voutSoll` (Bereich „0,8 – 1,2“ wird bewertet, `rangeFromText`), `headRows`, `headNoDamage`, Druck wahlweise `data.printStyle` 'sdt' = wie SDT-Papiervorlage (`headSdtPageHtml`, Standard, mind. 16 Zeilen, ohne Fußblock) oder 'std' = einheitliches Layout „Messblatt Zylinderkopf – Eingang/Ausgang“). Die nozzle*-Hilfen für Paar/Liste sind typunabhängig (`stageListKey`). Im Ausgangsblatt zeigt die Eingabe die Eingangswerte grau (Platzhalter + „E: …“/„Eingang: …“, `.in-val`, nur Editor, nicht im Druck) |
| 07-photos | Fotos verkleinern → Store `files`, im Blatt nur IDs in `photos`-Arrays; `collectPhotoIds` |
| 08-signature | Unterschrift (aus Zettel-Job übernommen) |
| 09-print | Druck A4 im Stil der SDT-Papierblätter: `printHeadHtml` (Logo mittig, Titel unterstrichen, zweisprachige Kopftabelle Auftraggeber/Auftrags-Nr./Neubau-Nr./Klassifikation · Motorfabrikat/Motortyp/Motornr./Leistung), `printFootBlock` (Bemerkung/Empfehlung, Messwerkzeug, Seitenzahl, Datum, Unterschrift, Sonstiges), Titel über `printDocTitle` („Messblatt Überstand Laufbuchse“), Deckblatt mit Handlungsbedarf (`sheetIssues`); **Bestelllisten aller Motoren zusammen** (`printAllParts` aus der Bestellliste, Druckauswahl „zusammenfassen“ → `printSheets(…, { mergeParts })`: gedachtes Blatt `combinedPartsSheet` mit `combined: true`, Bauteile mit `engine`, Spalte „Motor“, Kopf mit Angaben aller Motoren `mergedEngineHead` (unterschiedliche Werte je Motor untereinander, `td.multi`; gilt auch ohne Blatt für Befundbericht und Deckblatt bei mehreren Motoren), `combinedPartsPageHtml`; nichts gespeichert). Bestellliste und Seriennummern ohne Messwerkzeug-Zeile und ohne Bewertungskästchen im Fuß, auf dem Deckblatt ohne Bewertung (`sheetHasRating`) |
| 11-report | Zusammengefasster **Befundbericht** je Auftrag: Button am Auftrag → Dialog (Stand der Blätter, Zusammenfassung `reportSummary`, „Offene Punkte / fürs nächste Mal“ `reportOpen`, Empfehlung `reportAdvice`, Gesamtbewertung nur auf Wunsch `reportShowRating` + `reportRating` (`reportShowsRating`: ohne Einstellung nur, wenn früher eine Bewertung gewählt war), Optionen Fotos/Anlagen) → Druck ohne Abschnittsnummern: Zusammenfassung mit Überblick in Zahlen, „Durchgeführte Prüfungen und Feststellungen“ (je Motor gruppiert, bei jedem Motor gleiche Reihenfolge `reportSheets`: Seriennummern, Allgemeines Befundblatt, Katalog-Reihenfolge `SHEET_TYPES`, Bestellliste zuletzt, Eingang vor Ausgang – gilt auch für die Anlagen; Kurzfassung `sheetDigest`, Spalte Bewertung nur mit Gesamtbewertung), „Offene Punkte und Handlungsbedarf“ (`reportPoints`: Erforderlich = n.i.O. + zu bestellen, Offen / zu klären = Bestellliste klären/bestellt, Beobachten / beim nächsten Mal = beobachten; dazu „Fürs nächste Mal“), Empfehlung (nur wenn vorhanden), Fotodoku (Reihen zu je 4 Bildern, Überschrift bleibt mit der ersten Reihe zusammen – `printPhotosHtml(items, head)`), optional alle Blätter als Anlage. Seriennummern/Bestellliste werden nirgends bewertet (`sheetHasRating`, 09-print). **Berichtsansicht** in der App (`view-report`, `renderReportView`: gleiche HTML wie Druck, Papier per `transform: scale` auf Bildschirmbreite), `shareOrder` (Auftrag + Fotos als Datei teilen), Direktlink `#bericht=<Auftragsnr.>` / `#auftrag=…` (`openFromLink`) – für Zettel-Job |
| 12-sync | Abgleich mit PocketBase (gleicher Server/Benutzer wie Zettel-Job, eigene Collections `bf_items`/`bf_files`, Einrichtung `tools/pocketbase/`): Einträge `order:<id>` (Kopf ohne Blätter + `sheetIds`), `sheet:<id>` (+ `orderId`), `team:specs`, `team:settings` (Logo); Hash-Vergleich gegen `syncMeta`, neuerer Stand gewinnt (`updated`/`created`), Löschen als `deleted`, Fotos ↔ `bf_files`; Beispielaufträge (`demo`) bleiben lokal; „Anmeldung von Zettel-Job übernehmen“ liest dessen `syncConfig` nur lesend |
| 13-lang | **Englischer Druck je Auftrag**: Umschalter „Sprache Ausdruck“ im Auftrag (`orderLangSegHtml`, `setOrderLang` → `order.lang`); ohne eigene Einstellung gilt die Sprache des Stundennachweis-Auftrags/-Zettels mit gleicher Auftragsnummer (`loadZettelLangs`, nur lesend, Anzeige „vom Stundennachweis“; `orderPrintLang`). Übersetzt wird der fertige Druck-HTML (`bfLocalize`: Textknoten über Wörterbuch `BF_EN` + Regeln `bfTrPart`/`bfTr`, Zahlen/Datum `bfEnNumbers`) in `printSheets`, `printReport` und der Berichtsansicht. Neue Drucktexte → in `BF_EN` eintragen. Freitexte bleiben wie eingegeben, die App-Oberfläche bleibt deutsch |
| 14-orderdata | Kunde, Schiff und Motoren vom Stundennachweis übernehmen (`refreshFromZettel` beim Start, bei `visibilitychange`, nach „Neuer Auftrag“ und geänderter Auftragsnummer; liest `zettel-job` nur lesend, `zettelOrderInfo`: Auftrag, dann Zettel mit mehr Motoren/neueste zuerst). Eingaben im Auftrag bekommen Zeitstempel je Feld (`bfOdStamp` aus `onOrderChange`, `odT`), neuester Stand gewinnt (auch Korrekturen), ohne Zeitstempel nur leere Felder; Motoren über Kennung `eid` (vom Stundennachweis), Nummer, Bezeichnung, Position; bei leeren Motoren ist „MTU“ nur Vorgabe und wird ersetzt, Typ setzt Bauform/Zylinder (`guessLayout`). Beispielaufträge bleiben unberührt |
| 10-settings | Prüfer, Logo für den Kopf (`settings.logo`: null = SDT-Standard `img/sdt-logo.svg`, '' = ohne, sonst Data-URL), eigene Unterschrift, gemerkte Sollwerte, Sicherung/Import (mit Fotos; Laden mit Auswahl `chooseImportMode`: Zusammenführen `mergeBackupOrders` = neue Aufträge dazu, gleicher Auftrag → Blätter ergänzen, gleiche ID nur ersetzen wenn nachweislich neuer, oder Ersetzen), Beispielauftrag |

## Papier-Styles

Alle `.pr-*`-Regeln stehen außerhalb von `@media print` und gelten in `.paper-doc` (Druckbereich `#print-area` und Bildschirm `.paper-screen`). In `@media print` nur Seitenformat, Ausblenden der App, Seitenumbrüche.

## Datenmodell

- `order`: { id, orderNo, customer, vessel, newbuild, classification, location, contact, reason, date, status 'offen'|'fertig', engines[], sheets[], reportSummary, reportOpen, reportAdvice, reportShowRating, reportRating, reportPhotos, reportAttach }
- `engine`: { name, make, model, number, hours, power, rpm, layout 'V'|'R', cylinders, count 'KS'|'KGS' } – Motortyp „16V…“ setzt V/16.
- `sheet`: { id, type, mode 'beides'|'mess'|'befund'|null, engine (Index), date, subtitle, data{}, findings[], rating, summary, advice, signWorker, signCustomer }
- Messwerte: `sheet.data[cfg.key] = { spec, rows: { [Position]: { 'I_L': '170,012', … } }, count }` – Werte als Text mit Komma.
- Gemerkte Sollwerte: `appData.specs["mtu 16v 4000 m63"][typeId] = { [cfg.key]: spec }`.
- V-Motor: Zylinder A1…An/2, B1…; Grundlager n/2+1, Hublager n/2, NW-Lager n/2+1 (änderbar je Blatt).

## Neues Blatt ergänzen

Eintrag in `SHEET_TYPES` (03-types): `measure` (grid/points/clearance; points mit nur 1 Punkt = Einzelwert ohne Mittel/Streuung, `note: true` = Bemerkung je Zeile), `inspect` (Positionen + Befund-Chips),
`extra` (Zusatzangaben im Kopf), `printLabel` (Name im Drucktitel) – Editor, Auswertung und Druck kommen automatisch. Nur für ganz eigene Blätter
`special` + Funktionen in 06-special und `specialPrintHtml` (09-print).

## Konventionen

- Klassische `<script>`-Dateien, globaler Scope; aus `onclick` aufgerufene Funktionen über `Object.assign(window, …)`.
- Vor jedem Wechsel von Blatt/Auftrag/Ansicht `commitFocus()` (steckt in `showView`, `openSheet`, `openOrder`) – sonst landet ein spätes „change“ im neuen Blatt.
- Beim bloßen Anzeigen keine Daten anlegen/ändern (sonst hält der Abgleich es für eine Änderung); Änderungen setzen `sheet.updated`/`order.updated` (`touchSheet`/`touchOrder`).
- Benutzertext in `innerHTML` immer mit `escapeHtml()`. Datenmodell abwärtskompatibel halten (`normalizeData`).
- Neue Datei in `js/` → in `befunde/index.html` UND in `../sw.js` (Wurzel) `APP_SHELL_FILES`.
- **Bei jeder Änderung `CACHE_VERSION` in `../sw.js` (Wurzel) hochzählen.**

## Prüfen

```
for f in js/*.js; do node --check "$f"; done
node tools/befunde/smoke-test.js   # legt alle Blätter an, prüft Auswertung, Druck (PDF) → .smoke/
node tools/befunde/sync-test.js    # Handy, Büro und Tablet gleichen über einen nachgebauten PocketBase-Server ab
```
