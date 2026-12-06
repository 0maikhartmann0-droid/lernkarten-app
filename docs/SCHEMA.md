# Deck-Format `lernkarten-deck/v1`

Ein Deck ist eine einzelne JSON-Datei (UTF-8, Endung `.json`). Eine vollständige Beispieldatei liegt unter [`examples/beispiel-bauphysik.json`](../examples/beispiel-bauphysik.json).

## Aufbau

```json
{
  "schema": "lernkarten-deck/v1",
  "deck": {
    "id": "bauphysik-schallschutz",
    "title": "Bauphysik – Schallschutz",
    "subject": "Bauphysik",
    "created": "2026-10-13",
    "source": "Lernfortschritt - Bauphysik.md, Abschnitt 2026-10-13",
    "chapters": ["Grundlagen", "Luftschall", "Trittschall"]
  },
  "cards": [{ "id": "c001", "type": "basic", "front": "Frage?", "back": "Antwort." }]
}
```

| Feld            | Pflicht | Bedeutung                                                                                |
| --------------- | ------- | ---------------------------------------------------------------------------------------- |
| `schema`        | ja      | Immer genau `"lernkarten-deck/v1"`.                                                      |
| `deck.id`       | ja      | Eindeutiger, dauerhafter Name des Decks. Gleiche `id` = dasselbe Deck (siehe Re-Import). |
| `deck.title`    | ja      | Anzeigename.                                                                             |
| `deck.subject`  | nein    | Fach, z. B. `"Bauphysik"`. Sortiert die Deckliste.                                       |
| `deck.created`  | nein    | Datum `JJJJ-MM-TT`. Fehlt es, wird das Importdatum eingetragen.                          |
| `deck.source`   | nein    | Woher die Inhalte stammen.                                                               |
| `deck.chapters` | nein    | Kapitelnamen in Lernreihenfolge, passend zu `chapter` an den Karten (seit 06.12.2026).   |
| `cards`         | ja      | Liste mit mindestens einer Karte.                                                        |

## Kartentypen

Jede Karte braucht `type` und `front`. Was dazukommt, hängt vom Typ ab:

| `type`  | Pflichtfelder                        | Beschreibung                                                                       |
| ------- | ------------------------------------ | ---------------------------------------------------------------------------------- |
| `basic` | `front`, `back`                      | Klassische Karteikarte: Frage vorn, Antwort hinten.                                |
| `mc`    | `front`, `choices` (≥ 2), `answer`   | Multiple Choice. `answer` ist der **Index** der richtigen Antwort, gezählt ab `0`. |
| `tf`    | `front`, `answer` (`true` / `false`) | Richtig/Falsch-Aussage. `answer` ohne Anführungszeichen.                           |
| `cloze` | `front` mit mindestens einer Lücke   | Lückentext: `{{c1::Antwort}}` oder mit Hinweis `{{c1::Antwort::Hinweis}}`.         |
| `typed` | `front`, `back`                      | Freitext: `back` ist die einzutippende Antwort (kurz halten).                      |

### Optionale Felder für alle Typen

| Feld      | Bedeutung                                                                                                                                                                                  |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`      | Eindeutig innerhalb des Decks, z. B. `"c001"`. **Dringend empfohlen** – daran hängt der Lernfortschritt.                                                                                   |
| `tags`    | Liste von Schlagwörtern, z. B. `["schallschutz", "luftschall"]`.                                                                                                                           |
| `source`  | Quelle der einzelnen Karte, z. B. `"Folie 12"`. Wird unter der Antwort angezeigt.                                                                                                          |
| `explain` | Erklärung, die nach dem Aufdecken unter der Antwort steht.                                                                                                                                 |
| `image`   | Bild als `data:image/…`-URI oder relativer Pfad (`"bilder/abb1.png"`). Bei Pfaden die Bilddateien beim Import zusammen mit der JSON-Datei auswählen – zugeordnet wird über den Dateinamen. |

**Bilder** nur mit klarem Lerngewinn (Skizze, Detail, Bauteil erkennen), höchstens etwa jede 10. Karte – bei mehr warnt der Import. Beim Import werden Rasterbilder (PNG, JPEG, WebP) auf höchstens **1200 px** Kantenlänge verkleinert und als WebP gespeichert (ohne WebP-Unterstützung als JPEG); SVG und GIF bleiben unverändert.

**„Was fehlt im Bild?“** (seit 06.12.2026): Mit `imageHide` wird ein Bereich des Bildes verdeckt, bis die Lösung gezeigt wird. Angabe `[x, y, Breite, Höhe]` in Prozent der Bildgröße, gemessen von links oben; nur zusammen mit `image`.

```json
{
  "id": "c040",
  "type": "basic",
  "front": "Was fehlt im Bild? (Anschluss Pfette–Sparren)",
  "back": "Sparrenpfettenanker",
  "image": "bilder/pfette.png",
  "imageHide": [42, 30, 20, 18]
}
```

Zwei weitere optionale Felder steuern das Lernen:

- `chapter`: Kapitelname, z. B. `"HOAI"`. Die Deck-Seite zeigt je Kapitel Fortschritt und Status; beim Lernen in 10er-Gruppen werden Kapitel nicht gemischt. Die Reihenfolge legt `deck.chapters` fest; Kapitel, die dort fehlen, folgen in der Reihenfolge ihrer ersten Karte, Karten ohne Kapitel zuletzt.
- `distractors`: nur bei `basic` und `typed`. Liste falscher Antworten für Multiple Choice, am besten drei, in Art und Länge wie `back`. Ab zwei Einträgen nutzt die App nur diese; sonst sucht sie ähnliche Antworten aus dem Deck.

```json
{
  "id": "c010",
  "type": "typed",
  "front": "Welche Norm gliedert die Kosten im Bauwesen?",
  "back": "DIN 276",
  "distractors": ["DIN 277", "DIN 18960", "DIN 1356"],
  "chapter": "Kosten"
}
```

Unbekannte Felder werden ignoriert.

## Text, Markdown und Formeln

`front`, `back`, `explain` und die `choices` dürfen Markdown enthalten (fett, Listen, Tabellen, Zeilenumbrüche mit `\n`).

Formeln stehen in LaTeX und werden mit KaTeX gesetzt:

- im Fließtext: `$R = \\frac{d}{\\lambda}$`
- abgesetzt: `$$U = \\frac{1}{R_T}$$`

Wichtig in JSON: Jeder Backslash muss **doppelt** geschrieben werden (`\\frac`, `\\lambda`, `\\cdot`). Ein einzelnes Dollarzeichen als Währung schreibt man `\\$`.

Bei Lückentext darf eine Formel **in** der Lücke stehen (`{{c1::$\\mu \\cdot d$}}`), aber eine Lücke nicht mitten in einer Formel. Im Quiz lassen sich solche Lücken nicht eintippen – die Karte wird dort aufgedeckt und selbst bewertet.

## Freitext (Quiz und Tipprunde)

Bei `typed`-Karten und Lücken vergleicht die App so: Groß-/Kleinschreibung, Leerzeichen, `**` und `_`, ein Schlusspunkt sowie ae/oe/ue/ss statt ä/ö/ü/ß spielen keine Rolle; ein Tippfehler wird ab 6 Zeichen toleriert, nie bei Ziffern, römischen Zahlen oder Einzelbuchstaben. Zahlen müssen exakt stimmen (Komma oder Punkt, `1,30` = `1,3`), samt Einheit, falls `back` eine enthält. `back` sollte deshalb **nur die Antwort** enthalten – ein Wort, ein Formelzeichen oder eine Zahl mit Einheit, ohne Erklärung in Klammern. Erklärungen gehören in `explain`.

## IDs und Re-Import

Wird eine Datei mit einer `deck.id` importiert, die es schon gibt, **aktualisiert** die App das Deck:

- Karten mit bekannter `id`: Inhalt wird ersetzt, der **Lernfortschritt bleibt erhalten**.
- Karten mit neuer `id`: kommen als neue Karten dazu.
- Karten, die in der neuen Datei **fehlen**: werden samt Lernfortschritt entfernt. Die App fragt vorher nach.

Daraus folgt: Eine einmal vergebene `id` nicht mehr ändern und nicht für eine andere Frage wiederverwenden.

Seit 06.12.2026 zeigt die App beim Aktualisieren vorher eine **Vorschau** („+5 neu, 12 geändert, 2 entfernt, Lernstand bleibt erhalten“). Bei Karten, deren **Antwort** sich geändert hat (`back`, `answer`, `choices`/`correct`, Lücken), kann der Lernstand zurückgesetzt werden – voreingestellt, weil die alte Antwort gelernt wurde.

### Zusatzfelder aus dem Export „Für Claude“ (optional)

Der Export **Für Claude** schreibt drei zusätzliche Felder auf oberster Ebene. Beim normalen Import werden sie ignoriert oder (`lernstand`) ausgewertet; eine Datei ohne sie bleibt gültig.

| Feld        | Bedeutung                                                                                                                                                                                                                                                                                                                                             |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `anleitung` | Text mit der Anleitung für Claude. Wird beim Import ignoriert.                                                                                                                                                                                                                                                                                        |
| `meldungen` | Offene Meldungen: `[{ "karte": "c012", "frage": "…", "grund": "Antwort falsch", "text": "…", "datum": "2026-12-06" }]`. Wird beim Import ignoriert.                                                                                                                                                                                                   |
| `lernstand` | Objekt Karten-ID → `{ status, richtig, falsch, letzteAntwort, zuletzt, faellig, abstand, leichtigkeit, wiederholungen, vergessen }`. Beim Import übernimmt die App einen Eintrag nur, wenn `zuletzt` **neuer** ist als der Stand auf dem Gerät (z. B. Datei von einem anderen Gerät). Kaputte Einträge erzeugen eine Warnung und werden übersprungen. |

Karten ohne `id` bekommen eine ID, die aus Typ und Fragetext abgeleitet wird. Das funktioniert, solange die Frage unverändert bleibt; nach einer Änderung am Fragetext gilt die Karte als neu.

## Andere Formate

Neben `lernkarten-deck/v1` liest die App Textdateien aus Anki und Quizlet (siehe README, „Import aus Anki oder Quizlet“): eine Karte pro Zeile, `Vorderseite<TAB>Rückseite<TAB>Tags`. Daraus entsteht ein normales Deck in diesem Format, das sich anschließend als JSON exportieren lässt.

## Fehlermeldungen beim Import

Die App prüft die ganze Datei und listet alle Fehler auf einmal, jeweils mit Kartennummer (Position in `cards`, ab 1) und `id`:

```
Karte 2 (id "c002"): Feld "back" (Antwort) fehlt oder ist leer – Pflicht bei Typ "basic".
Karte 5 (id "c005"): Feld "answer" muss der Index der richtigen Antwort sein (0 = erste Antwort, höchstens 3). Gefunden: 4.
```

Ist die Datei kein gültiges JSON, nennt die Meldung Zeile und Spalte. Solange ein Fehler besteht, wird nichts importiert.
