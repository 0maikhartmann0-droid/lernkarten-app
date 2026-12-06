import { db } from './db';
import { sameContent } from '../export/deckJson';
import { parseCloze } from '../modes/cloze';
import { normalizeAnswer } from '../modes/typed';
import { slug } from './slug';
import {
  cardKey,
  type Card,
  type CardContent,
  type Deck,
  type Report,
  type ReportReason,
  type ReviewState,
  type StudyMode,
} from './types';
import type { ValidDeck } from '../import/validation';
import { dayNumber, isoDate } from '../srs/day';
import { capForExam, dayOfIso } from '../srs/exam';
import { buildQueue } from '../srs/queue';
import { newState, schedule, type Rating } from '../srs/sm2';
import { accuracy, streak } from '../srs/stats';

export interface ImportPlan {
  deckExists: boolean;
  added: number;
  /** Karten mit bekannter ID (Inhalt wird ersetzt, Lernstand bleibt) */
  updated: number;
  /** Davon mit tatsächlich geändertem Inhalt */
  changed: number;
  /** IDs der Karten, deren Antwort sich deutlich geändert hat – Lernstand evtl. zurücksetzen */
  answerChanged: string[];
  /** Karten, die im Gerät liegen, aber in der Datei fehlen – werden samt Fortschritt entfernt. */
  removed: number;
  /** In der App angelegte oder geänderte Karten, die der Import ersetzt oder entfernt */
  editedLost: number;
  /** Karten, deren Lernstand aus der Datei übernommen wird (neuer als der auf dem Gerät) */
  learningAdopted: number;
  /** Offene Meldungen zu diesem Deck */
  openReports: number;
}

export interface ImportOptions {
  /** Lernstand der Karten mit deutlich geänderter Antwort zurücksetzen */
  resetChanged?: boolean;
  /** Offene Meldungen des Decks als erledigt markieren */
  markReportsDone?: boolean;
}

/** Die Antwort einer Karte in vergleichbarer Form: gleiche Signatur = gleiche Antwort. */
export function answerSignature(card: CardContent): string {
  switch (card.type) {
    case 'basic':
    case 'typed':
      return `a:${normalizeAnswer(card.back ?? '')}`;
    case 'mc':
      return `a:${normalizeAnswer(typeof card.answer === 'number' ? (card.choices?.[card.answer] ?? '') : '')}`;
    case 'tf':
      return `tf:${String(card.answer)}`;
    case 'cloze':
      return `c:${parseCloze(card.front)
        .flatMap((s) => (s.kind === 'cloze' ? [normalizeAnswer(s.answer)] : []))
        .join('|')}`;
  }
}

/** Soll der Lernstand aus der Datei den auf dem Gerät ersetzen? Nur wenn er neuer ist. */
const adopt = (file: { lastReview: number } | undefined, device: ReviewState | undefined) =>
  file !== undefined && (device === undefined || file.lastReview > device.lastReview);

export async function planImport(valid: ValidDeck): Promise<ImportPlan> {
  const deckId = valid.deck.id;
  const [existing, deck, states, openReports] = await Promise.all([
    db.cards.where('deckId').equals(deckId).toArray(),
    db.decks.get(deckId),
    db.states.where('deckId').equals(deckId).toArray(),
    db.reports
      .where('deckId')
      .equals(deckId)
      .filter((r) => r.done === undefined)
      .count(),
  ]);
  const deckExists = deck !== undefined;
  const incoming = new Map(valid.cards.map((c) => [cardKey(deckId, c.id), c]));
  const kept = existing.filter((c) => incoming.has(c.key));
  const updated = kept.length;
  const changed = kept.filter((c) => !sameContent(c, incoming.get(c.key)!)).length;
  const answerChanged = kept
    .filter((c) => answerSignature(c) !== answerSignature(incoming.get(c.key)!))
    .map((c) => c.id);
  const deviceStates = new Map(states.map((s) => [s.cardKey, s]));
  const learningAdopted = valid.cards.filter((c) =>
    adopt(valid.learning?.get(c.id), deviceStates.get(cardKey(deckId, c.id))),
  ).length;
  // Eine App-Änderung geht nur verloren, wenn die Datei etwas anderes enthält – z. B. nicht,
  // wenn die Datei gerade aus der App exportiert wurde.
  const lost = (c: Card) => {
    if (c.editedAt === undefined) return false;
    const file = incoming.get(c.key);
    return !file || !sameContent(c, file);
  };
  return {
    deckExists,
    added: incoming.size - updated,
    updated,
    changed,
    answerChanged,
    removed: existing.length - updated,
    editedLost: existing.filter(lost).length,
    learningAdopted,
    openReports,
  };
}

/** Legt das Deck an oder aktualisiert es. Lernstände bestehender Karten-IDs bleiben erhalten. */
export async function applyImport(
  valid: ValidDeck,
  now = Date.now(),
  options: ImportOptions = {},
): Promise<ImportPlan> {
  const deckId = valid.deck.id;
  return db.transaction('rw', [db.decks, db.cards, db.states, db.reports], async () => {
    const plan = await planImport(valid);
    const old = await db.decks.get(deckId);
    const deck: Deck = {
      ...valid.deck,
      title: old?.renamed ? old.title : valid.deck.title,
      importedAt: old?.importedAt ?? now,
      updatedAt: now,
    };
    if (old?.renamed) deck.renamed = true;
    // Der Prüfungstermin gehört dem Gerät, nicht der Datei.
    if (old?.examDate) deck.examDate = old.examDate;
    await db.decks.put(deck);

    const cards: Card[] = valid.cards.map((content, order) => ({
      ...content,
      key: cardKey(deckId, content.id),
      deckId,
      order,
    }));
    const incoming = new Set(cards.map((c) => c.key));
    const existing = await db.cards.where('deckId').equals(deckId).primaryKeys();
    const stale = existing.filter((key) => !incoming.has(key));
    await db.cards.bulkDelete(stale);
    await db.states.bulkDelete(stale);
    await db.cards.bulkPut(cards);

    // Lernstand: deutlich geänderte Antworten auf Wunsch zurücksetzen, sonst Neueres aus der Datei übernehmen.
    const reset = new Set(options.resetChanged ? plan.answerChanged : []);
    await db.states.bulkDelete([...reset].map((id) => cardKey(deckId, id)));
    if (valid.learning) {
      const device = new Map(
        (await db.states.where('deckId').equals(deckId).toArray()).map((s) => [s.cardKey, s]),
      );
      const adopted: ReviewState[] = [];
      for (const card of cards) {
        const file = valid.learning.get(card.id);
        if (!file || reset.has(card.id) || !adopt(file, device.get(card.key))) continue;
        adopted.push({ ...file, cardKey: card.key, deckId });
      }
      await db.states.bulkPut(adopted);
    }
    if (options.markReportsDone) await markReportsDone(deckId, now);
    return plan;
  });
}

/** Prüfungstermin setzen (JJJJ-MM-TT) oder mit undefined entfernen. */
export async function setExamDate(deckId: string, date: string | undefined): Promise<void> {
  const deck = await db.decks.get(deckId);
  if (!deck) return;
  const next: Deck = { ...deck };
  if (date) next.examDate = date;
  else delete next.examDate;
  await db.decks.put(next);
}

export interface LearnData {
  deck: Deck;
  cards: Card[];
  states: Map<string, ReviewState>;
  /** Heute begonnene neue Karten */
  newToday: number;
}

/** Alles, was die Deck-Übersicht und die Lernmodi brauchen. */
export async function loadLearnData(
  deckId: string,
  now: Date = new Date(),
): Promise<LearnData | undefined> {
  const deck = await db.decks.get(deckId);
  if (!deck) return undefined;
  const [cards, states, logsToday] = await Promise.all([
    db.cards.where('deckId').equals(deckId).sortBy('order'),
    db.states.where('deckId').equals(deckId).toArray(),
    db.logs
      .where('[deckId+day]')
      .equals([deckId, dayNumber(now)])
      .toArray(),
  ]);
  return {
    deck,
    cards,
    states: new Map(states.map((s) => [s.cardKey, s])),
    newToday: logsToday.filter((l) => l.wasNew).length,
  };
}

export async function renameDeck(deckId: string, title: string): Promise<void> {
  await db.decks.update(deckId, { title: title.trim(), renamed: true, updatedAt: Date.now() });
}

export async function deleteDeck(deckId: string): Promise<void> {
  await db.transaction('rw', [db.decks, db.cards, db.states, db.logs, db.reports], async () => {
    await db.reports.where('deckId').equals(deckId).delete();
    await db.cards.where('deckId').equals(deckId).delete();
    await db.states.where('deckId').equals(deckId).delete();
    await db.logs.where('deckId').equals(deckId).delete();
    await db.decks.delete(deckId);
  });
}

export async function recordReview(
  card: Card,
  rating: Rating,
  now: Date = new Date(),
  mode: StudyMode = 'karteikarten',
): Promise<ReviewState> {
  const today = dayNumber(now);
  return db.transaction('rw', db.decks, db.states, db.logs, async () => {
    const [prev, deck] = await Promise.all([db.states.get(card.key), db.decks.get(card.deckId)]);
    const exam = deck?.examDate ? dayOfIso(deck.examDate) : undefined;
    const next = capForExam(schedule(prev ?? newState(today), rating, today), today, exam);
    const correct = rating > 1;
    const state: ReviewState = {
      ...next,
      cardKey: card.key,
      deckId: card.deckId,
      lastReview: now.getTime(),
      right: (prev?.right ?? 0) + (correct ? 1 : 0),
      wrong: (prev?.wrong ?? 0) + (correct ? 0 : 1),
      lastCorrect: correct,
    };
    await db.states.put(state);
    await db.logs.add({
      cardKey: card.key,
      deckId: card.deckId,
      ts: now.getTime(),
      day: today,
      rating,
      wasNew: prev === undefined,
      intervalBefore: prev?.interval ?? 0,
      intervalAfter: next.interval,
      ease: next.ease,
      mode,
    });
    return state;
  });
}

export interface Limits {
  newPerDay: number;
  reviewsPerDay: number;
}

export interface Session {
  deck: Deck;
  cards: Map<string, Card>;
  states: Map<string, ReviewState>;
  queue: string[];
  waitingNew: number;
  waitingReview: number;
}

/** Stellt die heutige Lernsitzung zusammen. extraNew erlaubt neue Karten über das Tageslimit hinaus. */
export async function loadSession(
  deckId: string,
  limits: Limits,
  now: Date = new Date(),
  extraNew = 0,
): Promise<Session | undefined> {
  const deck = await db.decks.get(deckId);
  if (!deck) return undefined;
  const today = dayNumber(now);
  const [cardList, stateList, logsToday] = await Promise.all([
    db.cards.where('deckId').equals(deckId).sortBy('order'),
    db.states.where('deckId').equals(deckId).toArray(),
    db.logs.where('[deckId+day]').equals([deckId, today]).toArray(),
  ]);
  const cards = new Map(cardList.map((c) => [c.key, c]));
  // Lernstände ohne Karte kann es nach einem Re-Import nicht geben, aber die Queue soll nie ins Leere zeigen.
  const states = new Map(stateList.filter((s) => cards.has(s.cardKey)).map((s) => [s.cardKey, s]));

  const newDone = logsToday.filter((l) => l.wasNew).length;
  const reviewsDone = new Set(
    logsToday.filter((l) => !l.wasNew && l.intervalBefore > 0).map((l) => l.cardKey),
  ).size;

  const queue = buildQueue({
    order: cardList.map((c) => c.key),
    states,
    today,
    newSlots: Math.max(0, limits.newPerDay - newDone) + extraNew,
    reviewSlots: limits.reviewsPerDay - reviewsDone,
  });

  return {
    deck,
    cards,
    states,
    queue: [...queue.learning, ...queue.review, ...queue.fresh],
    waitingNew: queue.waitingNew,
    waitingReview: queue.waitingReview,
  };
}

export interface DeckSummary {
  deck: Deck;
  total: number;
  due: number;
  fresh: number;
}

export async function deckSummaries(now: Date = new Date()): Promise<DeckSummary[]> {
  const today = dayNumber(now);
  const decks = await db.decks.toArray();
  const summaries = await Promise.all(
    decks.map(async (deck) => {
      const [total, states] = await Promise.all([
        db.cards.where('deckId').equals(deck.id).count(),
        db.states.where('deckId').equals(deck.id).toArray(),
      ]);
      return {
        deck,
        total,
        due: states.filter((s) => s.due <= today).length,
        fresh: Math.max(0, total - states.length),
      };
    }),
  );
  return summaries.sort(
    (a, b) =>
      a.deck.subject.localeCompare(b.deck.subject, 'de') ||
      a.deck.title.localeCompare(b.deck.title, 'de'),
  );
}

export interface DeckStats {
  deck: Deck;
  total: number;
  due: number;
  fresh: number;
  /** Karten, die mindestens einmal bewertet wurden */
  learned: number;
  /** Karten mit einem Abstand von mindestens 21 Tagen */
  mature: number;
  reviewsToday: number;
  reviewsTotal: number;
  accuracyAll: number | null;
  accuracy7: number | null;
  streak: number;
  lastReview: number | null;
}

export async function deckStats(
  deckId: string,
  now: Date = new Date(),
): Promise<DeckStats | undefined> {
  const deck = await db.decks.get(deckId);
  if (!deck) return undefined;
  const today = dayNumber(now);
  const [total, states, logs] = await Promise.all([
    db.cards.where('deckId').equals(deckId).count(),
    db.states.where('deckId').equals(deckId).toArray(),
    db.logs.where('deckId').equals(deckId).toArray(),
  ]);
  const lastWeek = logs.filter((l) => l.day > today - 7);
  return {
    deck,
    total,
    due: states.filter((s) => s.due <= today).length,
    fresh: Math.max(0, total - states.length),
    learned: states.length,
    mature: states.filter((s) => s.interval >= 21).length,
    reviewsToday: logs.filter((l) => l.day === today).length,
    reviewsTotal: logs.length,
    accuracyAll: accuracy(logs.map((l) => l.rating)),
    accuracy7: accuracy(lastWeek.map((l) => l.rating)),
    streak: streak(
      logs.map((l) => l.day),
      today,
    ),
    lastReview: logs.reduce<number | null>(
      (max, l) => (max === null || l.ts > max ? l.ts : max),
      null,
    ),
  };
}

export type QuizScope =
  | { kind: 'deck'; deckId: string }
  | { kind: 'subject'; subject: string }
  | { kind: 'tag'; tag: string }
  | { kind: 'all' };

export interface QuizCatalog {
  decks: Deck[];
  subjects: string[];
  tags: string[];
}

/** Was sich als Quiz-Bereich auswählen lässt. */
export async function quizCatalog(): Promise<QuizCatalog> {
  const [decks, cards] = await Promise.all([db.decks.toArray(), db.cards.toArray()]);
  const sorted = (values: Iterable<string>) =>
    [...new Set(values)].filter((v) => v !== '').sort((a, b) => a.localeCompare(b, 'de'));
  return {
    decks: decks.sort((a, b) => a.title.localeCompare(b.title, 'de')),
    subjects: sorted(decks.map((d) => d.subject)),
    tags: sorted(cards.flatMap((c) => c.tags)),
  };
}

export async function loadQuizCards(scope: QuizScope): Promise<Card[]> {
  switch (scope.kind) {
    case 'deck':
      return db.cards.where('deckId').equals(scope.deckId).toArray();
    case 'subject': {
      const deckIds = (await db.decks.toArray())
        .filter((d) => d.subject === scope.subject)
        .map((d) => d.id);
      return db.cards.where('deckId').anyOf(deckIds).toArray();
    }
    case 'tag':
      return db.cards.filter((c) => c.tags.includes(scope.tag)).toArray();
    case 'all':
      return db.cards.toArray();
  }
}

/**
 * Überträgt eine Quiz-Antwort in die Lernplanung. Falsch heißt "Nochmal". Richtig zählt als "Gut",
 * aber nur für neue oder heute fällige Karten – sonst würde ein Quiz zwischendurch die Abstände
 * aufblähen. Gibt zurück, ob die Planung geändert wurde.
 */
export async function recordQuizAnswer(
  card: Card,
  correct: boolean,
  now: Date = new Date(),
): Promise<boolean> {
  if (correct) {
    const state = await db.states.get(card.key);
    if (state && state.due > dayNumber(now)) return false;
  }
  await recordReview(card, correct ? 3 : 1, now, 'quiz');
  return true;
}

export interface CardList {
  cards: Card[];
  states: Map<string, ReviewState>;
  decks: Map<string, Deck>;
  /** Offene Meldungen je Karte */
  reports: Map<string, Report[]>;
}

/** Karten eines Decks oder aller Decks samt Lernstand – für Suche und Bearbeiten. */
export async function listCards(deckId?: string): Promise<CardList> {
  const [cards, states, decks, reports] = await Promise.all([
    deckId ? db.cards.where('deckId').equals(deckId).sortBy('order') : db.cards.toArray(),
    deckId ? db.states.where('deckId').equals(deckId).toArray() : db.states.toArray(),
    db.decks.toArray(),
    deckId ? db.reports.where('deckId').equals(deckId).toArray() : db.reports.toArray(),
  ]);
  const open = new Map<string, Report[]>();
  for (const r of reports.filter((r) => r.done === undefined)) {
    open.set(r.cardKey, [...(open.get(r.cardKey) ?? []), r]);
  }
  return {
    cards,
    states: new Map(states.map((s) => [s.cardKey, s])),
    decks: new Map(decks.map((d) => [d.id, d])),
    reports: open,
  };
}

/** Meldet eine Karte („Frage melden“). */
export async function addReport(
  card: Card,
  reason: ReportReason,
  text: string,
  now = Date.now(),
): Promise<number> {
  return db.reports.add({
    deckId: card.deckId,
    cardId: card.id,
    cardKey: card.key,
    front: card.front,
    reason,
    text: text.trim(),
    created: now,
  });
}

/** Meldungen eines Decks, neueste zuerst; ohne erledigte, wenn open gesetzt ist. */
export async function listReports(deckId: string, open = false): Promise<Report[]> {
  const all = await db.reports.where('deckId').equals(deckId).toArray();
  return all.filter((r) => !open || r.done === undefined).sort((a, b) => b.created - a.created);
}

/** Markiert alle offenen Meldungen eines Decks als erledigt. Gibt die Anzahl zurück. */
export async function markReportsDone(deckId: string, now = Date.now()): Promise<number> {
  return db.reports
    .where('deckId')
    .equals(deckId)
    .filter((r) => r.done === undefined)
    .modify({ done: now });
}

export async function markReportDone(id: number, now = Date.now()): Promise<void> {
  await db.reports.update(id, { done: now });
}

export async function deleteReport(id: number): Promise<void> {
  await db.reports.delete(id);
}

function newCardId(): string {
  return `app-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Speichert eine in der App bearbeitete oder neue Karte. Der Lernstand bleibt erhalten. */
export async function saveCard(
  deckId: string,
  content: Omit<CardContent, 'id'>,
  existingKey?: string,
  now = Date.now(),
): Promise<Card> {
  return db.transaction('rw', db.cards, db.decks, async () => {
    const existing = existingKey ? await db.cards.get(existingKey) : undefined;
    let card: Card;
    if (existing) {
      card = {
        ...content,
        id: existing.id,
        key: existing.key,
        deckId,
        order: existing.order,
        editedAt: now,
      };
    } else {
      const id = newCardId();
      const last = await db.cards.where('deckId').equals(deckId).sortBy('order');
      const order = (last.at(-1)?.order ?? -1) + 1;
      card = { ...content, id, key: cardKey(deckId, id), deckId, order, editedAt: now };
    }
    await db.cards.put(card);
    await db.decks.update(deckId, { updatedAt: now });
    return card;
  });
}

/** Löscht eine Karte samt Lernstand. Das Protokoll bleibt für Statistik und Streak erhalten. */
export async function deleteCard(key: string): Promise<void> {
  await db.transaction('rw', db.cards, db.states, async () => {
    await db.cards.delete(key);
    await db.states.delete(key);
  });
}

/** Legt ein leeres Deck an, z. B. um Karten direkt in der App zu schreiben. */
export async function createDeck(
  title: string,
  subject: string,
  now: Date = new Date(),
): Promise<Deck> {
  const base = slug(title);
  let id = base;
  while (await db.decks.get(id)) id = `${base}-${Math.random().toString(36).slice(2, 6)}`;
  const deck: Deck = {
    id,
    title: title.trim(),
    subject: subject.trim(),
    created: isoDate(now),
    importedAt: now.getTime(),
    updatedAt: now.getTime(),
  };
  await db.decks.add(deck);
  return deck;
}
