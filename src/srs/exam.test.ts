import { describe, expect, it } from 'vitest';
import { capForExam, dayOfIso, examText, isFinalTestDay, newPerDayForExam } from './exam';
import { dayNumber } from './day';

const state = (interval: number, today: number) => ({
  ease: 2.5,
  interval,
  due: today + interval,
  reps: 2,
  lapses: 0,
});

describe('Prüfungstermin', () => {
  it('liest ein Datum als lokale Tagesnummer', () => {
    expect(dayOfIso('2026-12-18')).toBe(dayNumber(new Date(2026, 11, 18, 9)));
    expect(dayOfIso('18.12.2026')).toBeUndefined();
  });

  it('begrenzt Abstände, damit eine Karte vor der Prüfung mehrmals kommt', () => {
    const today = 100;
    const exam = 120; // letzter Wiederholungstag 118, noch 18 Tage → höchstens 6 Tage Abstand
    expect(capForExam(state(15, today), today, exam)).toMatchObject({ interval: 6, due: 106 });
    expect(capForExam(state(4, today), today, exam).interval).toBe(4);
    // kurz vor der Prüfung: täglich
    expect(capForExam(state(10, 117), 117, exam)).toMatchObject({ interval: 1, due: 118 });
  });

  it('lässt ohne Prüfung, nach dem letzten Wiederholungstag und bei „Nochmal“ alles, wie es ist', () => {
    expect(capForExam(state(15, 100), 100).interval).toBe(15);
    expect(capForExam(state(15, 119), 119, 120).interval).toBe(15);
    expect(capForExam(state(0, 100), 100, 120).interval).toBe(0);
  });

  it('verteilt neue Karten so, dass bis zur Prüfung alle drankommen', () => {
    expect(newPerDayForExam(20, 300, 100, 112)).toBe(28); // 11 Lerntage bis einschließlich Tag 110
    expect(newPerDayForExam(20, 50, 100, 112)).toBe(20);
    expect(newPerDayForExam(20, 300, 100)).toBe(20);
  });

  it('kennt den Tag des Abschlusstests und beschreibt die Restzeit', () => {
    expect([119, 120, 118, 121].map((d) => isFinalTestDay(d, 120))).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(examText(108, 120)).toBe('Prüfung in 12 Tagen');
    expect(examText(119, 120)).toBe('Prüfung morgen');
    expect(examText(120, 120)).toBe('Prüfung heute');
    expect(examText(121, 120)).toBeUndefined();
  });
});
