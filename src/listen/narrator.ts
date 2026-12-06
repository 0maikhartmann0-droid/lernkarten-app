// Ablauf des Hörmodus: Frage vorlesen → Pause → Antwort vorlesen → kurze Lücke → nächste Karte.
// Die eigentliche Sprachausgabe und die Zeitgeber werden hineingereicht, damit sich der Ablauf
// ohne Browser testen lässt.
import type { SpokenCard } from './speech';

export type Phase = 'frage' | 'pause' | 'antwort' | 'weiter';

/** Spricht einen Text, ruft done() am Ende auf und gibt eine Abbruchfunktion zurück. */
export type Speak = (text: string, done: () => void) => () => void;

export interface Timers {
  set: (fn: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

export interface NarratorState {
  index: number;
  phase: Phase;
  playing: boolean;
  /** Alle Karten einmal durchgehört */
  finished: boolean;
}

export interface NarratorOptions {
  items: readonly SpokenCard[];
  speak: Speak;
  /** Denkpause zwischen Frage und Antwort */
  pauseMs: number;
  /** Lücke nach der Antwort, bevor die nächste Frage kommt */
  gapMs?: number;
  timers?: Timers;
  onChange?: (state: NarratorState) => void;
}

const DEFAULT_TIMERS: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export class Narrator {
  private readonly items: readonly SpokenCard[];
  private readonly speak: Speak;
  private readonly timers: Timers;
  private readonly gapMs: number;
  private readonly onChange: (state: NarratorState) => void;
  private pauseMs: number;
  private state: NarratorState = { index: 0, phase: 'frage', playing: false, finished: false };
  /** Jeder Schritt bekommt eine Nummer; Rückrufe alter Schritte werden ignoriert. */
  private step = 0;
  private stop: () => void = () => {};

  constructor(options: NarratorOptions) {
    this.items = options.items;
    this.speak = options.speak;
    this.timers = options.timers ?? DEFAULT_TIMERS;
    this.pauseMs = options.pauseMs;
    this.gapMs = options.gapMs ?? 1200;
    this.onChange = options.onChange ?? (() => {});
  }

  get current(): NarratorState {
    return this.state;
  }

  setPause(ms: number): void {
    this.pauseMs = ms;
  }

  play(): void {
    if (this.items.length === 0) return;
    if (this.state.finished)
      this.state = { ...this.state, index: 0, phase: 'frage', finished: false };
    // Mitten im Vorlesen angehalten: den Satz von vorn beginnen
    this.update({ playing: true });
    this.run();
  }

  pause(): void {
    this.halt();
    this.update({ playing: false });
  }

  toggle(): void {
    if (this.state.playing) this.pause();
    else this.play();
  }

  next(): void {
    this.jump(Math.min(this.items.length - 1, this.state.index + 1));
  }

  previous(): void {
    this.jump(Math.max(0, this.state.index - 1));
  }

  /** Aktuelle Karte noch einmal von der Frage an */
  repeat(): void {
    this.halt();
    this.update({ phase: 'frage', playing: true, finished: false });
    this.run();
  }

  dispose(): void {
    this.halt();
    this.state = { ...this.state, playing: false };
  }

  private jump(index: number): void {
    this.halt();
    this.update({ index, phase: 'frage', finished: false });
    if (this.state.playing) this.run();
  }

  private halt(): void {
    this.step++;
    this.stop();
    this.stop = () => {};
  }

  private update(change: Partial<NarratorState>): void {
    this.state = { ...this.state, ...change };
    this.onChange(this.state);
  }

  private run(): void {
    const step = ++this.step;
    const then = (fn: () => void) => () => {
      if (step === this.step) fn();
    };
    const item = this.items[this.state.index];
    if (!item) return;
    switch (this.state.phase) {
      case 'frage':
        this.say(
          item.question,
          then(() => this.goTo('pause')),
        );
        break;
      case 'pause':
        this.wait(
          this.pauseMs,
          then(() => this.goTo('antwort')),
        );
        break;
      case 'antwort':
        this.say(
          item.answer,
          then(() => this.goTo('weiter')),
        );
        break;
      case 'weiter':
        this.wait(
          this.gapMs,
          then(() => this.advance()),
        );
        break;
    }
  }

  private say(text: string, done: () => void): void {
    if (text.trim() === '') {
      this.wait(0, done);
      return;
    }
    this.stop = this.speak(text, done);
  }

  private wait(ms: number, done: () => void): void {
    const handle = this.timers.set(done, ms);
    this.stop = () => this.timers.clear(handle);
  }

  private goTo(phase: Phase): void {
    this.update({ phase });
    this.run();
  }

  private advance(): void {
    if (this.state.index + 1 >= this.items.length) {
      this.stop = () => {};
      this.update({ phase: 'frage', playing: false, finished: true });
      return;
    }
    this.update({ index: this.state.index + 1, phase: 'frage' });
    this.run();
  }
}

export interface VoiceLike {
  lang: string;
  name: string;
  voiceURI: string;
  localService: boolean;
  default: boolean;
}

/** Deutsche Stimmen, de-DE und Offline-Stimmen zuerst. */
export function germanVoices<V extends VoiceLike>(voices: readonly V[]): V[] {
  const score = (v: V) =>
    (v.lang.replace('_', '-').toLowerCase() === 'de-de' ? 0 : 1) * 2 + (v.localService ? 0 : 1);
  return voices
    .filter((v) => /^de([-_]|$)/i.test(v.lang))
    .sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name, 'de'));
}

/** Gewählte Stimme, sonst die beste deutsche; undefined = Gerätestandard. */
export function pickVoice<V extends VoiceLike>(voices: readonly V[], uri: string): V | undefined {
  const german = germanVoices(voices);
  return german.find((v) => v.voiceURI === uri) ?? german[0];
}
