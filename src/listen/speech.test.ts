import { describe, expect, it } from 'vitest';
import type { Card } from '../db/types';
import { numberWords, speechText, spokenCard, spokenNumber, spokenTex } from './speech';

const card = (c: Partial<Card>): Card => ({
  key: 'd::c1',
  deckId: 'd',
  id: 'c1',
  order: 0,
  type: 'basic',
  front: '',
  tags: [],
  ...c,
});

describe('Zahlwörter', () => {
  it('liest ganze Zahlen deutsch', () => {
    expect(numberWords(0)).toBe('null');
    expect(numberWords(1)).toBe('eins');
    expect(numberWords(21)).toBe('einundzwanzig');
    expect(numberWords(300)).toBe('dreihundert');
    expect(numberWords(101)).toBe('einhunderteins');
    expect(numberWords(1000)).toBe('eintausend');
    expect(numberWords(2026)).toBe('zweitausendsechsundzwanzig');
    expect(numberWords(12500)).toBe('zwölftausendfünfhundert');
    expect(numberWords(1_000_000)).toBe('eine Million');
  });

  it('liest Dezimalzahlen, Tausenderpunkte und Vorzeichen', () => {
    expect(spokenNumber('1,35')).toBe('eins Komma drei fünf');
    expect(spokenNumber('0,5')).toBe('null Komma fünf');
    expect(spokenNumber('1.000')).toBe('eintausend');
    expect(spokenNumber('-5')).toBe('minus fünf');
  });
});

describe('Sprechtext', () => {
  it('erfüllt die Beispiele aus dem Auftrag', () => {
    expect(speechText('KG 300')).toBe('K G dreihundert');
    expect(speechText('LPH 2-4')).toBe('Leistungsphase zwei bis vier');
  });

  it('entfernt Markdown', () => {
    expect(speechText('**Wichtig:** das _ist_ `so`')).toBe('Wichtig: das ist so');
    expect(speechText('# Titel\n- erstens\n- zweitens')).toBe('Titel. erstens. zweitens');
    expect(speechText('Siehe [Norm](https://x.de) ![Bild](a.png)')).toBe('Siehe Norm');
    expect(speechText('Frage?\nAntwort')).toBe('Frage? Antwort');
    expect(speechText('<b>fett</b>')).toBe('fett');
  });

  it('löst Kürzel auf', () => {
    expect(speechText('z. B. Holz bzw. Beton')).toBe('zum Beispiel Holz beziehungsweise Beton');
    expect(speechText('NKL 1, KLED mittel')).toBe(
      'Nutzungsklasse eins, Klasse der Lasteinwirkungsdauer mittel',
    );
    expect(speechText('§ 2 Abs. 3 MBO')).toBe('Paragraf zwei Absatz drei Musterbauordnung');
    expect(speechText('F30, EI 90, C24')).toBe('F dreißig, E I neunzig, C vierundzwanzig');
    expect(speechText('nach DIN 4109')).toBe('nach Din viertausendeinhundertneun');
  });

  it('liest Einheiten hinter Zahlen aus, aber nicht in Wörtern', () => {
    expect(speechText('5 kN/m²')).toBe('fünf Kilonewton pro Quadratmeter');
    expect(speechText('24 N/mm²')).toBe('vierundzwanzig Newton pro Quadratmillimeter');
    expect(speechText('U ≤ 0,24 W/(m²K)')).toBe(
      'U kleiner gleich null Komma zwei vier Watt pro Quadratmeter Kelvin',
    );
    expect(speechText('20 °C und 50 %')).toBe('zwanzig Grad Celsius und fünfzig Prozent');
    expect(speechText('3 m hoch, mit Moment')).toBe('drei Meter hoch, mit Moment');
  });

  it('liest einfache Formeln', () => {
    expect(spokenTex('\\frac{l}{300}').replace(/\s+/g, ' ').trim()).toBe('l durch 300');
    expect(speechText('$\\lambda = 0{,}13$')).toBe('Lambda gleich null Komma eins drei');
    expect(speechText('$R_T = \\frac{1}{U}$')).toBe('R T gleich eins durch U');
    expect(speechText('$\\gamma_G \\cdot G_k$')).toBe('Gamma G mal G k');
    expect(speechText('$A = b^2$')).toBe('A gleich b Quadrat');
  });

  it('lässt Datumsangaben stehen', () => {
    expect(speechText('Prüfung am 12.03.2027')).toBe('Prüfung am 12.03.2027');
  });

  it('macht aus Schrägstrichen zwischen Wörtern "oder"', () => {
    expect(speechText('Holz/Beton')).toBe('Holz oder Beton');
  });
});

describe('Karte als Sprechtext', () => {
  it('basic und typed: Rückseite', () => {
    expect(spokenCard(card({ front: 'Teilsicherheitsbeiwert ständig?', back: '1,35' }))).toEqual({
      key: 'd::c1',
      question: 'Teilsicherheitsbeiwert ständig?',
      answer: 'eins Komma drei fünf',
    });
  });

  it('Multiple Choice: nur die richtige Antwort', () => {
    const spoken = spokenCard(
      card({ type: 'mc', front: 'Welche KG?', choices: ['KG 200', 'KG 300', 'KG 400'], answer: 1 }),
    );
    expect(spoken.question).toBe('Welche K G?');
    expect(spoken.answer).toBe('K G dreihundert');
  });

  it('Richtig/Falsch', () => {
    expect(spokenCard(card({ type: 'tf', front: 'Holz brennt.', answer: true })).answer).toBe(
      'Richtig.',
    );
    expect(spokenCard(card({ type: 'tf', front: 'Stahl brennt.', answer: false })).answer).toBe(
      'Falsch.',
    );
  });

  it('Lückentext: Frage mit "Lücke", Antwort als ganzer Satz', () => {
    const spoken = spokenCard(
      card({ type: 'cloze', front: 'Holz hat die Rohdichte {{c1::500 kg/m³}}.' }),
    );
    expect(spoken.question).toBe('Holz hat die Rohdichte Lücke.');
    expect(spoken.answer).toBe('Holz hat die Rohdichte fünfhundert Kilogramm pro Kubikmeter.');
  });
});
