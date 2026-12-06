import { describe, expect, it } from 'vitest';
import { Narrator, germanVoices, pickVoice, type NarratorState, type Timers } from './narrator';

const items = [
  { key: 'a', question: 'Frage A', answer: 'Antwort A' },
  { key: 'b', question: 'Frage B', answer: 'Antwort B' },
];

/** Sprachausgabe und Zeitgeber zum Weiterschalten von Hand. */
function setup(list = items) {
  const log: string[] = [];
  let speaking: (() => void) | null = null;
  let timer: { fn: () => void; ms: number } | null = null;
  const timers: Timers = {
    set: (fn, ms) => {
      timer = { fn, ms };
      log.push(`warten ${ms}`);
      return 1;
    },
    clear: () => {
      timer = null;
    },
  };
  const states: NarratorState[] = [];
  const narrator = new Narrator({
    items: list,
    pauseMs: 4000,
    gapMs: 1000,
    timers,
    speak: (text, done) => {
      log.push(`sagt ${text}`);
      speaking = done;
      return () => {
        speaking = null;
        log.push('abgebrochen');
      };
    },
    onChange: (s) => states.push(s),
  });
  return {
    narrator,
    log,
    states,
    /** Aktuellen Satz zu Ende sprechen bzw. Zeitgeber ablaufen lassen */
    finish() {
      if (speaking) {
        const done = speaking;
        speaking = null;
        done();
      } else if (timer) {
        const t = timer;
        timer = null;
        t.fn();
      }
    },
  };
}

describe('Narrator', () => {
  it('liest Frage, wartet die Pause, liest Antwort, dann die nächste Karte', () => {
    const t = setup();
    t.narrator.play();
    for (let i = 0; i < 8; i++) t.finish();
    expect(t.log).toEqual([
      'sagt Frage A',
      'warten 4000',
      'sagt Antwort A',
      'warten 1000',
      'sagt Frage B',
      'warten 4000',
      'sagt Antwort B',
      'warten 1000',
    ]);
    expect(t.narrator.current).toMatchObject({ playing: false, finished: true });
  });

  it('Pause hält an, Start setzt den Satz von vorn fort', () => {
    const t = setup();
    t.narrator.play();
    t.narrator.pause();
    expect(t.log).toEqual(['sagt Frage A', 'abgebrochen']);
    t.narrator.play();
    expect(t.log.at(-1)).toBe('sagt Frage A');
  });

  it('Weiter, Zurück und Nochmal springen zur Frage', () => {
    const t = setup();
    t.narrator.play();
    t.finish(); // Frage A fertig → Pause
    t.narrator.next();
    expect(t.log.at(-1)).toBe('sagt Frage B');
    t.narrator.previous();
    expect(t.log.at(-1)).toBe('sagt Frage A');
    t.finish();
    t.finish(); // Antwort A wird gesprochen
    t.narrator.repeat();
    expect(t.log.at(-1)).toBe('sagt Frage A');
    expect(t.narrator.current).toMatchObject({ index: 0, phase: 'frage', playing: true });
  });

  it('ignoriert das Ende eines abgebrochenen Satzes', () => {
    let late: (() => void) | undefined;
    const spoken: string[] = [];
    const narrator = new Narrator({
      items,
      pauseMs: 4000,
      timers: { set: () => 1, clear: () => {} },
      speak: (text, done) => {
        spoken.push(text);
        late = done;
        return () => {};
      },
    });
    narrator.play();
    const stale = late!;
    narrator.next();
    stale(); // Ende von "Frage A" kommt erst nach dem Sprung
    expect(narrator.current).toMatchObject({ index: 1, phase: 'frage' });
  });

  it('springt im Halt nur, ohne zu sprechen', () => {
    const t = setup();
    t.narrator.next();
    expect(t.log).toEqual([]);
    expect(t.narrator.current.index).toBe(1);
  });

  it('beginnt nach dem Ende wieder bei der ersten Karte', () => {
    const t = setup([items[0]!]);
    t.narrator.play();
    for (let i = 0; i < 4; i++) t.finish();
    expect(t.narrator.current.finished).toBe(true);
    t.narrator.play();
    expect(t.narrator.current).toMatchObject({ index: 0, playing: true, finished: false });
  });
});

describe('Stimmen', () => {
  const voice = (lang: string, name: string, localService = true) => ({
    lang,
    name,
    voiceURI: name,
    localService,
    default: false,
  });
  const voices = [
    voice('en-US', 'Samantha'),
    voice('de-AT', 'Michael'),
    voice('de-DE', 'Google Deutsch', false),
    voice('de-DE', 'Anna'),
  ];

  it('filtert deutsche Stimmen, de-DE und offline zuerst', () => {
    expect(germanVoices(voices).map((v) => v.name)).toEqual(['Anna', 'Google Deutsch', 'Michael']);
  });

  it('nimmt die gewählte Stimme, sonst die beste deutsche', () => {
    expect(pickVoice(voices, 'Michael')?.name).toBe('Michael');
    expect(pickVoice(voices, '')?.name).toBe('Anna');
    expect(pickVoice([voice('en-US', 'Samantha')], '')).toBeUndefined();
  });
});
