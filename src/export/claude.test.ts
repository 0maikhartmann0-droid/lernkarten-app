import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../db/db';
import {
  addReport,
  applyImport,
  listCards,
  listReports,
  planImport,
  recordReview,
} from '../db/repo';
import { parseDeckJson, validateDeck } from '../import/validation';
import { claudeClipboardText, isoOfDay, toClaudeExport } from './claude';
import { dayNumber } from '../srs/day';

const NOW = new Date(2026, 11, 6, 9, 0);

async function seed() {
  const result = validateDeck({
    schema: 'lernkarten-deck/v1',
    deck: { id: 'statik', title: 'Statik', chapters: ['Lasten'] },
    cards: [
      { id: 'c1', type: 'typed', front: 'γG?', back: '1,35', chapter: 'Lasten' },
      { id: 'c2', type: 'typed', front: 'γQ?', back: '1,5', chapter: 'Lasten' },
      { id: 'c3', type: 'tf', front: 'Holz ist brennbar.', answer: true },
    ],
  });
  if (!result.ok) throw new Error(result.errors.join('\n'));
  await applyImport(result.value);
  const cards = await db.cards.toArray();
  const byId = new Map(cards.map((c) => [c.id, c]));
  await recordReview(byId.get('c1')!, 1, NOW);
  await recordReview(byId.get('c1')!, 3, NOW);
  await recordReview(byId.get('c2')!, 3, NOW);
  await addReport(byId.get('c2')!, 'Antwort falsch', 'Ist 1,50 gemeint?', NOW.getTime());
}

async function exported() {
  const { cards, states } = await listCards('statik');
  const deck = (await db.decks.get('statik'))!;
  return toClaudeExport(deck, cards, states, await listReports('statik'));
}

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('Export für Claude', () => {
  it('enthält Anleitung, vollständiges Deck, offene Meldungen und Lernstand', async () => {
    await seed();
    const data = await exported();
    expect(data.schema).toBe('lernkarten-deck/v1');
    expect(data.anleitung).toContain('Behalte die "id"');
    expect(data.deck).toMatchObject({ id: 'statik', chapters: ['Lasten'] });
    expect(data.cards.map((c) => c.id)).toEqual(['c1', 'c2', 'c3']);
    expect(data.meldungen).toEqual([
      {
        karte: 'c2',
        frage: 'γQ?',
        grund: 'Antwort falsch',
        text: 'Ist 1,50 gemeint?',
        datum: '2026-12-06',
      },
    ]);
    expect(data.lernstand.c1).toMatchObject({
      status: 'gelernt',
      richtig: 1,
      falsch: 1,
      letzteAntwort: 'richtig',
      faellig: isoOfDay(dayNumber(NOW) + 1),
    });
    expect(Object.keys(data.lernstand)).toEqual(['c1', 'c2']);
  });

  it('lässt sich als Text mit Codeblock kopieren und wieder einlesen', async () => {
    await seed();
    const text = claudeClipboardText(await exported());
    expect(text.startsWith('Anleitung für Claude')).toBe(true);
    const parsed = parseDeckJson(text);
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
    expect(parsed.value.cards).toHaveLength(3);
    expect(parsed.value.learning?.get('c1')).toMatchObject({ reps: 1, right: 1, wrong: 1 });
  });
});

describe('Re-Import der Antwort von Claude', () => {
  it('ersetzt Texte, behält Lernstand, meldet Änderungen und erledigt Meldungen', async () => {
    await seed();
    const before = await db.states.get('statik::c1');
    const data = await exported();
    // Claude: c2 korrigiert (Antwort geändert), c3 gestrichen, c4 neu; Text drumherum.
    const answer = {
      schema: data.schema,
      deck: data.deck,
      cards: [
        { ...data.cards[0], explain: 'ständige Last' },
        { ...data.cards[1], back: '1,50 (veränderlich)' },
        { id: 'c4', type: 'typed', front: 'kmod NKL 1, kurz?', back: '0,9' },
      ],
    };
    const reply = `Hier das Deck:\n\n\`\`\`json\n${JSON.stringify(answer)}\n\`\`\`\n\nGeändert: c2.`;
    const parsed = parseDeckJson(reply);
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'));

    const plan = await planImport(parsed.value);
    expect(plan).toMatchObject({
      added: 1,
      updated: 2,
      changed: 2,
      answerChanged: ['c2'],
      removed: 1,
      openReports: 1,
    });

    await applyImport(parsed.value, NOW.getTime(), { resetChanged: true, markReportsDone: true });
    expect(await db.states.get('statik::c1')).toEqual(before);
    expect(await db.states.get('statik::c2')).toBeUndefined();
    expect(await db.cards.get('statik::c3')).toBeUndefined();
    expect((await db.cards.get('statik::c4'))?.back).toBe('0,9');
    expect(await listReports('statik', true)).toEqual([]);
  });

  it('übernimmt neueren Lernstand aus der Datei, älteren nicht', async () => {
    await seed();
    const data = await exported();
    const later = new Date(NOW.getTime() + 3 * 86_400_000).toISOString();
    const earlier = new Date(NOW.getTime() - 3 * 86_400_000).toISOString();
    const file = {
      ...data,
      lernstand: {
        c1: { ...data.lernstand.c1, zuletzt: earlier, wiederholungen: 5 },
        c2: { ...data.lernstand.c2, zuletzt: later, wiederholungen: 4, richtig: 9 },
        c3: { ...data.lernstand.c2, zuletzt: later },
        c9: { kaputt: true },
      },
    };
    const parsed = validateDeck(file);
    if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
    expect((await planImport(parsed.value)).learningAdopted).toBe(2);
    await applyImport(parsed.value);
    expect((await db.states.get('statik::c1'))?.reps).toBe(1);
    expect(await db.states.get('statik::c2')).toMatchObject({ reps: 4, right: 9 });
    expect(await db.states.get('statik::c3')).toBeDefined();
  });

  it('warnt bei unvollständigem Lernstand, ohne den Import zu verhindern', () => {
    const parsed = validateDeck({
      schema: 'lernkarten-deck/v1',
      deck: { id: 'x', title: 'X' },
      cards: [{ id: 'a', type: 'basic', front: 'F', back: 'B' }],
      lernstand: { a: { status: 'gelernt' } },
    });
    expect(parsed.ok && parsed.value.warnings.join(' ')).toContain('"lernstand"');
  });
});
