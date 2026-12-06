// Export „Für Claude“: Deck, Meldungen und Lernstand in einer Datei bzw. einem Text, den Claude
// überarbeitet und als vollständiges lernkarten-deck/v1 zurückgibt. Der Re-Import liest den
// Abschnitt "lernstand" wieder ein (siehe validation.ts, readLearning).
import type { Card, Deck, Report, ReviewState } from '../db/types';
import { isoDate } from '../srs/day';
import { slug } from '../db/slug';
import { toDeckFile } from './deckJson';

/** Lernstand einer Karte, wie er in der Datei steht (deutsche Feldnamen für Claude und Mensch). */
export interface LearningEntry {
  /** gelernt = zuletzt richtig, sicher = mind. zweimal in Folge richtig, falsch = zuletzt falsch */
  status: 'falsch' | 'gelernt' | 'sicher';
  richtig: number;
  falsch: number;
  letzteAntwort: 'richtig' | 'falsch';
  /** Zeitpunkt der letzten Abfrage (ISO) */
  zuletzt: string;
  /** Fällig am (JJJJ-MM-TT) */
  faellig: string;
  /** SM-2: Abstand in Tagen, Leichtigkeitsfaktor, Wiederholungen in Folge, Vergessen */
  abstand: number;
  leichtigkeit: number;
  wiederholungen: number;
  vergessen: number;
}

export interface ReportEntry {
  karte: string;
  frage: string;
  grund: string;
  text: string;
  datum: string;
}

const DAY = 86_400_000;

/** Tagesnummer → JJJJ-MM-TT (lokal). */
export function isoOfDay(day: number): string {
  const utc = new Date(day * DAY);
  return isoDate(new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate(), 12));
}

export function learningEntry(state: ReviewState): LearningEntry {
  const correct = state.lastCorrect ?? state.reps > 0;
  return {
    status: state.reps === 0 ? 'falsch' : state.reps >= 2 ? 'sicher' : 'gelernt',
    richtig: state.right ?? 0,
    falsch: state.wrong ?? 0,
    letzteAntwort: correct ? 'richtig' : 'falsch',
    zuletzt: new Date(state.lastReview).toISOString(),
    faellig: isoOfDay(state.due),
    abstand: state.interval,
    leichtigkeit: state.ease,
    wiederholungen: state.reps,
    vergessen: state.lapses,
  };
}

export const CLAUDE_INSTRUCTIONS = `Anleitung für Claude: Überarbeite dieses Lernkarten-Deck.

1. Behalte die "id" jeder vorhandenen Karte unverändert – an ihr hängt mein Lernstand. Eine ID nie für eine andere Frage verwenden.
2. Neue Karten bekommen neue, noch nicht vergebene IDs (fortlaufend im Stil der vorhandenen, z. B. "c082").
3. Setze die Meldungen in "meldungen" um ("karte" ist die ID). Unklare Fragen präzisieren, falsche Antworten korrigieren, zu leichte falsche Antworten durch plausiblere ersetzen ("distractors" bzw. "choices"), Doppeltes zusammenführen oder eine Karte streichen.
4. Nutze "lernstand": Karten mit vielen Fehlern prüfen (Frage eindeutig? Antwort kurz? "explain" hilfreich?). Lernstand nicht erfinden oder ändern.
5. Gib das VOLLSTÄNDIGE Deck im Format "lernkarten-deck/v1" zurück – alle Karten, nicht nur geänderte – als einen einzigen JSON-Codeblock. "deck.id" bleibt gleich. "lernstand" darfst du unverändert mitgeben oder weglassen, "meldungen" und "anleitung" bitte weglassen.
6. Regeln wie beim Erstellen: pro Karte ein Fakt; "back" bei "typed" nur die Antwort (Wort, Zahl, Formelzeichen); Erklärungen in "explain"; Formeln in LaTeX mit doppelten Backslashes; Bilder nur mit klarem Lerngewinn.
7. Schreib unter den Codeblock eine kurze Liste, was du geändert hast (neu, geändert, gestrichen).`;

export interface ClaudeExport {
  schema: string;
  anleitung: string;
  deck: Record<string, unknown>;
  cards: Record<string, unknown>[];
  meldungen: ReportEntry[];
  lernstand: Record<string, LearningEntry>;
}

export function toClaudeExport(
  deck: Deck,
  cards: readonly Card[],
  states: ReadonlyMap<string, ReviewState>,
  reports: readonly Report[],
): ClaudeExport {
  const file = toDeckFile(deck, cards);
  const lernstand: Record<string, LearningEntry> = {};
  for (const card of [...cards].sort((a, b) => a.order - b.order)) {
    const state = states.get(card.key);
    if (state) lernstand[card.id] = learningEntry(state);
  }
  return {
    schema: file.schema,
    anleitung: CLAUDE_INSTRUCTIONS,
    deck: file.deck,
    cards: file.cards,
    meldungen: reports
      .filter((r) => r.done === undefined)
      .sort((a, b) => a.created - b.created)
      .map((r) => ({
        karte: r.cardId,
        frage: r.front,
        grund: r.reason,
        text: r.text,
        datum: isoDate(new Date(r.created)),
      })),
    lernstand,
  };
}

/** Zum Einfügen in einen Chat: Anleitung als Text, darunter die Datei als JSON-Codeblock. */
export function claudeClipboardText(data: ClaudeExport): string {
  const json: Omit<ClaudeExport, 'anleitung'> & { anleitung?: string } = { ...data };
  delete json.anleitung;
  const counts = `Das Deck hat ${data.cards.length} Karten, ${data.meldungen.length} offene Meldung(en) und Lernstand zu ${Object.keys(data.lernstand).length} Karten.`;
  return `${data.anleitung}\n\n${counts}\n\n\`\`\`json\n${JSON.stringify(json, null, 2)}\n\`\`\`\n`;
}

export function claudeFileName(deck: Deck, now: Date = new Date()): string {
  return `${slug(deck.title)}-fuer-claude-${isoDate(now)}.json`;
}
