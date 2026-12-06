import { describe, expect, it } from 'vitest';
import type { ImportPlan } from '../db/repo';
import { importSummary } from './summary';

const plan = (p: Partial<ImportPlan>): ImportPlan => ({
  deckExists: true,
  added: 0,
  updated: 0,
  changed: 0,
  answerChanged: [],
  removed: 0,
  editedLost: 0,
  learningAdopted: 0,
  openReports: 0,
  ...p,
});

describe('importSummary', () => {
  it('fasst neue, geänderte und entfernte Karten zusammen', () => {
    expect(importSummary(plan({ added: 5, changed: 12, removed: 2, updated: 90 }))).toBe(
      '+5 neu, 12 geändert, 2 entfernt, Lernstand bleibt erhalten',
    );
    expect(importSummary(plan({ updated: 90 }))).toBe(
      'keine Änderungen, Lernstand bleibt erhalten',
    );
  });
});
