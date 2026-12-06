# Änderungslog

## 2026-12-06 – Weiterentwicklung (Branch `weiterentwicklung-dez`)

### Behoben: Nach falschem Eintippen kam wieder Multiple Choice

- Ursache: `nextRound()` in `src/modes/groups.ts` schickte falsch getippte Karten über `startRounds()` zurück in eine Auswahlrunde.
- Jetzt: Falsch Getipptes (auch „Nicht gewusst“) kommt am Ende der Tipprunde **noch einmal zum Tippen**, neu gemischt.
- Erst nach **zwei Fehlern in Folge** beim Tippen kommt die Karte **einmal als Auswahl (Hilfe)**, danach wieder zum Tippen. Der Zähler beginnt nach der Hilfe von vorn. Die Hilfe zählt nicht für die Lernplanung.
- Karten ohne passende Auswahlantworten werden weiter getippt.
- Nach einer falschen Antwort stehen Lösung und Erklärung (`explain`) da; bei selbst bewerteten Karten steht die Erklärung jetzt schon beim Aufdecken unter der Lösung.
- Zwischenseiten: „Jetzt eintippen“, „Noch einmal eintippen“, „Kleine Hilfe: auswählen“, „Noch einmal auswählen“.
- Tests: `src/modes/groups.test.ts` (Ablauf, Hilfe, Zähler), `e2e/gruppen.spec.ts` (falsch – falsch – Hilfe – Tippen).

### Neu: Bedienung am Desktop mit der Tastatur

- Multiple Choice: **1–4** oder **A–D**. Richtig/Falsch: **R/F** oder **←/→** (auch 1/2). Selbst bewerten: **Leertaste/Enter** deckt auf, **J/N** = Gewusst/Nicht gewusst.
- Eintippen: Das Feld hat sofort den Fokus, **Enter** prüft, **Enter** noch einmal geht weiter.
- Behoben: Auf „Gruppe … geschafft“ hat **„Weiter mit Gruppe X“** den Fokus und reagiert auf Enter; ebenso der Button der Zwischenseiten („Jetzt eintippen“ usw.).
- Behoben: Bei sehr schnellem Tippen sah die Tastatursteuerung noch die vorige Frage (Handler wurde erst nach dem Zeichnen erneuert). Jetzt liest sie den aktuellen Stand über eine Ref, der Fokus wird per `useLayoutEffect` sofort gesetzt.
- **?** öffnet eine Übersicht aller Tastenkürzel (`src/ui/ShortcutHelp.tsx`). Der Hinweis darauf steht nur bei Maus/Tastatur, nicht auf dem Handy. Tab/Umschalt+Tab erreichen alle Buttons, der Fokus ist deutlich umrandet.
- Tests: `src/modes/keys.test.ts`, `e2e/tastatur.spec.ts` (eine ganze Gruppe nur mit der Tastatur).

### Neu: Fortschritt beim Lernen und Kapitelübersicht

- In jeder Runde: Art der Runde als Etikett (**Auswahl**, **Tippen**, **Wiederholung**, **Hilfe**) mit „3/10“, ein Balken für richtig (grün) und falsch (rot) und darunter „x beantwortet · y richtig“.
- Behoben: Auf dem Handy war der Titel („Auswahl 10/11“) abgeschnitten. Der Titel wird jetzt nie gekürzt, die Knöpfe rücken notfalls in eine zweite Zeile; der Punktestand steht unter dem Balken.
- Deck → **Lernen** öffnet die neue **Deck-Seite** (`src/ui/DeckHome.tsx`, ersetzt `Groups.tsx`): „62 von 97 Karten sicher · 8 heute fällig · Prüfung in 12 Tagen“ mit Balken, darunter je Kapitel Anzahl, Anteil gelernt/sicher, fällige Karten und Status **Neu / Noch üben / Gelernt**. Je Kapitel: **Lernen** (direkt starten), **Nur Fehler (n)**, bei gelernten Kapiteln **Wiederholen**.
- Kapitelreihenfolge aus dem neuen optionalen Feld `deck.chapters`, sonst nach der ersten Karte jedes Kapitels.
- Der bisherige Button **Lernen** (Karteikarten mit vier Bewertungen) heißt jetzt **Karteikarten**. Die alte Adresse `#/gruppen/…` führt zur Deck-Seite.

### Neu: Lernmodi

- Beim Start wählbar, Vorauswahl unter **Einstellungen → Lernmodus**; jeder Modus ist in der App mit einem Satz erklärt.
- **Langfristig lernen** (Standard): erst fällige Karten gemischt aus allen Kapiteln, nur abrufend; dann neue Karten kapitelweise in Gruppen (Auswahl → Tippen) bis zum Tageslimit. Mit **Prüfungstermin** werden die SM-2-Abstände begrenzt, damit jede Karte bis dahin mehrmals kommt; das Tageslimit für neue Karten steigt, falls sonst nicht alle drankämen. Am Tag vor der Prüfung (und am Prüfungstag): **Abschlusstest** mit allen Karten.
- **Schnelllernen**: alle Kapitel der Reihe nach in 10er-Gruppen, Auswahl → Tippen, Fehler sofort.
- **Nur Fehler und Schwachstellen**: zuletzt falsche oder seit 21 Tagen nicht gesehene Karten, gemischt, zum Eintippen.
- Lernstand je Karte zählt jetzt zusätzlich richtig/falsch und die letzte Antwort (`right`, `wrong`, `lastCorrect`, optional).
- Neu: `src/srs/exam.ts`, `src/srs/overview.ts`, `src/modes/sessions.ts`, `src/ui/DeckHome.tsx`, `src/ui/LearnRun.tsx`; Tests dazu sowie `e2e/lernmodi.spec.ts`.
- Test-Fix: „Backup wiederherstellen“ wartete nicht auf das Ende der Wiederherstellung und schlug deshalb manchmal fehl.

### Neu: Frage melden

- In jeder Lernansicht (Runden, Wiederholung, Karteikarten, Quiz) steht oben ein **Fähnchen „Frage melden“**. Der Dialog bietet die Gründe **Frage unklar**, **Antwort falsch**, **Falsche Antworten zu leicht**, **Doppelt**, **Sonstiges** und ein Textfeld.
- Gespeichert wird lokal mit Deck-ID, Karten-ID, Kartentext und Datum (neue Tabelle `reports`, Datenbank-Version 2; vorhandene Daten bleiben unverändert).
- In der Kartenübersicht sind gemeldete Karten mit **⚑ gemeldet** markiert, darunter stehen Grund und Anmerkung mit Button **Erledigt**; Filter **Nur gemeldete Karten**.
- Meldungen sind im Backup enthalten (ältere Backups ohne Meldungen lassen sich weiter einspielen) und werden beim Löschen des Decks mit gelöscht.
- Tests: `src/db/repo.test.ts`, `src/db/backup.test.ts`, `e2e/melden.spec.ts`.

### Neu: Deck mit Claude überarbeiten

- **Für Claude kopieren** (Zwischenablage; wenn die gesperrt ist, erscheint der Text zum Markieren) und **Für Claude als Datei speichern** – auf der Deck-Seite und unter Karten → Exportieren.
- Inhalt: gültiges `lernkarten-deck/v1` plus `anleitung` (7 Punkte: IDs behalten, neue IDs fortlaufend, Meldungen umsetzen, Lernstand nicht ändern, vollständiges Deck als ein Codeblock, Inhaltsregeln, Änderungsliste), `meldungen` (offene Meldungen) und `lernstand` (richtig/falsch, letzte Antwort, fällig, SM-2-Werte).
- **Antwort von Claude einfügen** in der Deckliste: Die App sucht das Deck im Codeblock, Text drumherum stört nicht.
- **Vorschau vor dem Aktualisieren:** „+5 neu, 12 geändert, 2 entfernt, Lernstand bleibt erhalten“, Hinweis auf entfernte Karten und in der App bearbeitete Karten, die überschrieben werden. Zwei Häkchen: Lernstand von Karten mit geänderter Antwort zurücksetzen (voreingestellt) und offene Meldungen als erledigt markieren (voreingestellt). Ändert sich nichts (dieselbe Datei noch einmal), entfällt die Vorschau.
- **Lernstand aus der Datei:** Wird nur übernommen, wenn er neuer ist als der auf dem Gerät. So lässt sich der Lernstand auch zwischen Geräten mitnehmen, ohne ihn zurückzudrehen.
- Behoben: Zwei übereinander offene Dialoge hatten dieselbe Titel-ID.
- Doku: `docs/SCHEMA.md` (Vorschau, Felder `anleitung`/`meldungen`/`lernstand`), `docs/CLAUDE-PROMPT-DECK-ERSTELLEN.md` (Abschnitt „Deck mit Claude überarbeiten“), README.
- Tests: `src/export/claude.test.ts`, `src/import/summary.test.ts`, `src/db/repo.test.ts`, `e2e/claude.spec.ts`.

### Neu: Hörmodus

- Deck-Seite → **Hören** (Adresse `#/hoeren/<deck-id>`): Frage vorlesen → Denkpause → Antwort vorlesen → nächste Karte. Bei MC nur Frage und richtige Antwort, bei Richtig/Falsch „Richtig.“/„Falsch.“, bei Lückentext „Lücke“ und danach der ganze Satz.
- Bedienung: Start/Pause, Zurück, Weiter, Nochmal; Leertaste und ← / → am Rechner; Media Session (Kopfhörer, Sperrbildschirm), soweit der Browser sie für Sprachausgabe anbietet. Bildschirm bleibt an (Wake Lock).
- Filter Kapitel und Nur Fehler; Einstellungen Denkpause 3–8 s (Standard 4), Tempo 0,6–1,6, Stimme (Standard: beste deutsche, Offline-Stimmen zuerst). Werden mit den übrigen Einstellungen gespeichert.
- Sprechtext (`src/listen/speech.ts`): Markdown und HTML entfernt; Kürzel ausgeschrieben (z. B., bzw., ca., LPH, NKL, KLED, GK, MBO, §, Abs. …); Großbuchstaben-Kürzel buchstabiert („KG“ → „K G“); Zahlen als deutsche Zahlwörter inkl. Dezimalkomma; Bereiche „2-4“ → „zwei bis vier“; Einheiten hinter Zahlen (kN/m², N/mm², W/(m²K), °C, % …); einfache LaTeX-Formeln (Brüche, Indizes, Quadrat, griechische Buchstaben, Operatoren); Datumsangaben bleiben stehen.
- Nur `window.speechSynthesis` – keine Audiodateien, keine Bibliothek, kein Online-Dienst. Fehlt eine deutsche Stimme: Hinweis „Android: Einstellungen → Sprachausgabe → Google-Sprachausgabe → Deutsch herunterladen“.
- **Bundle-Größe:** Der Hörmodus ist ein eigener Chunk, der erst beim Öffnen geladen wird (vom Service Worker trotzdem offline vorgehalten): `Listen-*.js` 15,4 kB (gzip 6,4 kB). Das Haupt-Bundle wächst um 0,9 kB (gzip 0,3 kB, 569,3 → 570,3 kB), das CSS um 0,6 kB.
- Tests: `src/listen/speech.test.ts`, `src/listen/narrator.test.ts`, `e2e/hoeren.spec.ts` (mit simulierter Sprachausgabe).

### Neu: Bilder verkleinern und „Was fehlt im Bild?“

- **Verkleinern beim Import:** Eingebettete Bilder (data-URIs im Deck-JSON) und mitgewählte Bilddateien werden auf höchstens 1200 px Kantenlänge gebracht und als WebP gespeichert, ohne WebP-Unterstützung als JPEG auf weißem Grund. Bisher wurde nur im Editor verkleinert (auf 1600 px) und nur bei Dateien über 300 kB. SVG und GIF bleiben unverändert. Der Import meldet, wie viele Bilder verkleinert wurden.
- **„Was fehlt im Bild?“:** Neues optionales Kartenfeld `imageHide` = `[x, y, Breite, Höhe]` in Prozent. Der Bereich ist beim Lernen (Karteikarten, Runden, Quiz) mit „?“ verdeckt und wird mit der Lösung aufgedeckt und umrandet. Im Editor als Feld unter dem Bild. Export und Re-Import nehmen das Feld mit; alte Decks ohne das Feld bleiben gültig.
- **Warnung bei vielen Bildern:** mehr als etwa jede 10. Karte mit Bild (und mehr als zwei Bilder) → Hinweis beim Import.
- Doku: Regel für Bilder in `docs/CLAUDE-PROMPT-DECK-ERSTELLEN.md` (Punkt 11), `docs/SCHEMA.md`, README.
- Tests: `src/import/imageSize.test.ts`, `src/import/images.test.ts`, `src/import/validation.test.ts`, `src/export/export.test.ts`, `e2e/bilder.spec.ts`.

### Geprüft (06.12.2026)

- `npm run lint` ohne Befund, `npm test`: 214 Tests bestanden (1 übersprungen), `npm run build` ohne Fehler, Playwright (Edge): 18 Tests bestanden.
- Screenshots Handy (390 × 780) und Desktop (1280 × 860): Deckliste, Deck-Seite, Lernrunde, Hörmodus – kein horizontales Scrollen, Kopfzeile in der Runde einzeilig.
- Hörmodus zusätzlich mit echter Sprachausgabe (Edge, Microsoft-Stimmen de-DE) ausprobiert: Frage → Denkpause → Antwort.
- Bundle: Haupt-JS 569,3 → 573,2 kB (gzip 181,3 → 182,8 kB) für Punkte 6–8 zusammen; Hörmodus als eigener Chunk 15,4 kB (gzip 6,4 kB).

### Bewertet, noch nicht gebaut: weitere Ideen

Aufwand: S = bis ein halber Tag, M = ein bis zwei Tage, L = mehr. Nutzen bezogen auf Maiks Lernen für die Technikerprüfung.

| Idee                            | Aufwand | Nutzen      | Bewertung                                                                                                                                                                                                                                                                                        |
| ------------------------------- | ------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Spickzettel-Ansicht pro Kapitel | S       | mittel      | Druckansicht gibt es schon; Filter auf ein Kapitel und kompaktes Layout (Frage – Antwort in einer Zeile). Gut als letzter Blick vor der Prüfung, aber passiv – ersetzt kein Abrufen.                                                                                                             |
| 10-Minuten-Tagesziel mit Serie  | S–M     | hoch        | Lernzeit lässt sich aus den Zeitstempeln der Antworten schätzen; Ziel und Serie auf der Deckliste. Eine echte tägliche **Erinnerung** geht ohne Server nicht verlässlich (Benachrichtigungen mit Zeitplan sind nicht standardisiert) – machbar ist ein Kalendereintrag (.ics) zum Herunterladen. |
| Sicherheit abfragen             | S–M     | mittel–hoch | Nach richtiger Antwort „sicher / geraten“. Geraten zählt wie knapp richtig (kürzerer Abstand). Deckt Zufallstreffer bei Multiple Choice auf. Ein Tipp mehr pro Karte – nur in den Runden, nicht im Wiederholen.                                                                                  |
| Eselsbrücke (Feld `mnemonic`)   | S       | mittel      | Optionales Feld, wird nach einer falschen Antwort gezeigt. Wenig Code (Feld, Editor, Export, Prompt). Nutzen vor allem bei Zahlen und Listen.                                                                                                                                                    |
| „Warum?“-Fragen                 | S       | hoch        | Überwiegend Inhalt: Regel im Claude-Prompt („zu jedem Kapitel einige Warum-Karten“); in der App reicht es, bei richtiger Antwort die Erklärung als „Warum?“ aufklappbar zu machen. Fördert Verständnis statt Auswendiglernen.                                                                    |
| Reihenfolge-Karten              | M–L     | hoch        | Neuer Kartentyp (z. B. Leistungsphasen, Bauablauf, Schichtaufbau). Braucht Sortier-Bedienung für Touch und Tastatur, Prüfung, Hörmodus-Text, Export. Lohnt sich, weil solche Fragen in der Prüfung häufig sind.                                                                                  |
| Erst raten, dann lernen         | S       | mittel      | Neue Karten zuerst einmal ohne Vorwissen raten lassen (Pretesting), dann normal lernen. Technisch klein (eine Runde vor „Auswahl“), bei Normwerten aber eher frustrierend – nur als abschaltbare Option.                                                                                         |
| Zuordnungs-Karten               | M–L     | mittel      | Neuer Kartentyp (Begriff ↔ Definition, Baustoff ↔ Kennwert) mit Antipp-Paaren. Vieles davon decken Multiple Choice mit guten falschen Antworten schon ab.                                                                                                                                        |

**Vorgeschlagene Reihenfolge:** 1. Spickzettel pro Kapitel → 2. Tagesziel mit Serie (+ .ics-Erinnerung) → 3. „Warum?“-Fragen und Eselsbrücke zusammen (beides Felder/Prompt) → 4. Sicherheit abfragen → 5. Reihenfolge-Karten → 6. Erst raten, dann lernen (als Option) → 7. Zuordnungs-Karten. Begründung: erst das, was wenig kostet und sofort vor der Prüfung hilft; die neuen Kartentypen zuletzt, weil sie jede Ansicht (Lernen, Quiz, Hören, Editor, Export) berühren.

## 2026-12-05 – Lernen in 10er-Gruppen und schwierigere Multiple Choice

### Neu: Lernen in Gruppen

- An jedem Deck gibt es den Button **10er-Gruppen**. Der bisherige Button **Lernen** (Karteikarten) bleibt unverändert.
- Das Deck wird in Gruppen von etwa 10 Karten geteilt (höchstens 12; 14 Karten ergeben 7 + 7). Haben Karten ein Feld `chapter`, werden Kapitel nicht gemischt.
- Runde 1: **Multiple Choice**. Falsche Karten kommen sofort noch einmal.
- Runde 2: dieselben Karten **eintippen**. Was falsch war, beginnt wieder bei Multiple Choice. _(Geändert am 06.12.2026, siehe oben.)_
- Lange Antworten (Sätze, Formeln, Listen) werden in Runde 2 nicht getippt: erst selbst formulieren, dann Lösung zeigen und „Gewusst / Nicht gewusst“ wählen.
- Richtig/Falsch-Karten sind nach Runde 1 fertig, Lückentexte kommen nur in Runde 2.
- Status je Gruppe: Neu, Noch üben, Gelernt, dazu die Zahl fälliger Karten.
- In die Lernplanung zählt das Eintippen bzw. die letzte Runde einer Karte, nicht die Auswahl allein. Das Tageslimit für neue Karten gilt hier nicht.

### Geändert: falsche Antworten bei Multiple Choice (Gruppen und Quiz)

- Nur noch Antworten gleicher Art: Zahl zu Zahl mit gleicher Einheit, Abkürzung zu Abkürzung, Begriff zu Begriff, Satz zu ähnlich langem Satz.
- Ähnliche Fragen und Antworten werden bevorzugt (z. B. Kostenschätzung / Kostenberechnung / Kostenfeststellung).
- Bei Zahlen und Kennungen werden notfalls Nachbarwerte erzeugt (25 % → 19 %, 31 %; DIN 276 → DIN 275, DIN 277).
- Gibt es keine zwei passenden Antworten, entfällt Multiple Choice für diese Karte, statt Unpassendes zu mischen.
- Neues optionales Kartenfeld `distractors`: eigene falsche Antworten haben Vorrang (auch im Karten-Editor).
- Unverändert: Karten vom Typ `mc` zeigen die Antworten aus der Deck-Datei.

### Geändert: Eintippen ist strenger

- Zahlen müssen exakt stimmen (Komma = Punkt, `1,30` = `1,3`, Tausenderpunkte egal), die Einheit gehört dazu.
- Tippfehler werden erst ab 6 Zeichen toleriert (vorher 4).
- Unterscheidende Zeichen sind nie ein Tippfehler: `DIN 276` ≠ `DIN 277`, `Zone II` ≠ `Zone III`.

### Neue Felder im Deck-Format

- `chapter` (Text) und `distractors` (Liste, bei `basic` und `typed`). Alte Decks funktionieren unverändert.
- Wer ein Deck mit `chapter` schon vorher importiert hat, importiert es einmal neu. Der Lernfortschritt bleibt erhalten.

### Geänderte Dateien

- Neu: `src/modes/groups.ts`, `src/modes/distractors.ts`, `src/modes/numbers.ts`, `src/ui/Groups.tsx` (mit Tests, `e2e/gruppen.spec.ts`)
- Angepasst: `src/modes/quiz.ts`, `src/modes/typed.ts`, `src/db/types.ts`, `src/import/validation.ts`, `src/export/deckJson.ts`, `src/ui/QuizRunner.tsx`, `CardEditor.tsx`, `DeckList.tsx`, `App.tsx`, `routes.ts`, `styles.css`, README und `docs/`

### Geprüft

- Unit-Tests, Lint, Formatprüfung und Build ohne Fehler.
- Browser-Tests: 10 von 11 bestanden. Der Test „Backup herunterladen und wiederherstellen“ schlägt auch ohne diese Änderungen fehl.

### Noch nicht umgesetzt

- Kapitelübersicht mit Reihenfolge aus `deck.chapters`.
- Einstellung „Strenge bei Tippfehlern“.
