import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { loadLearnData, type LearnData } from '../db/repo';
import type { Card } from '../db/types';
import { clozeBack, clozeFront } from '../modes/cloze';
import {
  Narrator,
  germanVoices,
  pickVoice,
  type NarratorState,
  type Speak,
} from '../listen/narrator';
import { spokenCard } from '../listen/speech';
import { NO_CHAPTER, chapterOf, chapterOrder, sortByChapter, weakCards } from '../srs/overview';
import { Rich } from './Rich';
import { deckHref } from './routes';
import { LISTEN_PAUSE, LISTEN_RATE, loadSettings, saveSettings, type Settings } from './settings';
import { useWakeLock } from './useWakeLock';

const ALL = '*';
const ANDROID_HINT =
  'Android: Einstellungen → Sprachausgabe → Google-Sprachausgabe → Deutsch herunterladen';

const PHASE_LABEL: Record<NarratorState['phase'], string> = {
  frage: 'Frage',
  pause: 'Denkpause …',
  antwort: 'Antwort',
  weiter: 'Antwort',
};

/** Was auf dem Bildschirm steht (der Sprechtext selbst ist fürs Ohr umformuliert). */
function shown(card: Card): { question: string; answer: string } {
  switch (card.type) {
    case 'cloze':
      return { question: clozeFront(card.front), answer: clozeBack(card.front) };
    case 'mc':
      return {
        question: card.front,
        answer: card.choices?.[typeof card.answer === 'number' ? card.answer : 0] ?? '',
      };
    case 'tf':
      return { question: card.front, answer: card.answer === true ? 'Richtig' : 'Falsch' };
    default:
      return { question: card.front, answer: card.back ?? '' };
  }
}

const synth: SpeechSynthesis | null =
  typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;

/** Stimmen des Geräts; manche Browser liefern sie erst nach "voiceschanged". */
function useVoices(): { voices: SpeechSynthesisVoice[]; ready: boolean } {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => synth?.getVoices() ?? []);
  const [ready, setReady] = useState(voices.length > 0);
  useEffect(() => {
    if (!synth) return;
    const load = () => {
      const list = synth.getVoices();
      setVoices(list);
      if (list.length > 0) setReady(true);
    };
    synth.addEventListener('voiceschanged', load);
    load();
    // Ohne Ereignis nach kurzer Zeit annehmen, dass es keine (weiteren) Stimmen gibt
    const timer = setTimeout(() => setReady(true), 1500);
    return () => {
      synth.removeEventListener('voiceschanged', load);
      clearTimeout(timer);
    };
  }, []);
  return { voices, ready };
}

/** Hörmodus: Karten werden mit der eingebauten Sprachausgabe vorgelesen – Frage, Pause, Antwort. */
export function Listen({ deckId }: { deckId: string }) {
  // Einmal laden: Während des Hörens ändert sich nichts, und ein Neuladen würde neu starten.
  const [data, setData] = useState<LearnData | null | undefined>(undefined);
  useEffect(() => {
    void loadLearnData(deckId).then((d) => setData(d ?? null));
  }, [deckId]);

  const [settings, setSettings] = useState<Settings>(loadSettings);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const change = (patch: Partial<Settings>) => {
    const next = { ...loadSettings(), ...patch };
    saveSettings(next);
    setSettings(next);
  };

  const [chapter, setChapter] = useState(ALL);
  const [onlyWeak, setOnlyWeak] = useState(false);
  const { voices, ready } = useVoices();
  const german = germanVoices(voices);

  const cards = useMemo(() => {
    if (!data) return [];
    let list = sortByChapter(data.deck, data.cards);
    if (chapter !== ALL) list = list.filter((c) => chapterOf(c) === chapter);
    if (onlyWeak) {
      const weak = new Set(weakCards(list, data.states, Date.now()).map((c) => c.key));
      list = list.filter((c) => weak.has(c.key));
    }
    return list;
  }, [data, chapter, onlyWeak]);

  const [state, setState] = useState<NarratorState>({
    index: 0,
    phase: 'frage',
    playing: false,
    finished: false,
  });
  const narrator = useRef<Narrator | null>(null);
  // Laufende Äußerung festhalten: Chrome vergisst sonst manchmal das Ende-Ereignis.
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(() => {
    if (!synth) return;
    const speak: Speak = (text, done) => {
      const u = new SpeechSynthesisUtterance(text);
      const voice = pickVoice(synth.getVoices(), settingsRef.current.listenVoice);
      u.lang = voice?.lang ?? 'de-DE';
      if (voice) u.voice = voice;
      u.rate = settingsRef.current.listenRate;
      let over = false;
      const finish = () => {
        if (over) return;
        over = true;
        done();
      };
      u.onend = finish;
      u.onerror = (event) => {
        if (event.error !== 'interrupted' && event.error !== 'canceled') finish();
      };
      utterance.current = u;
      synth.cancel();
      synth.speak(u);
      return () => {
        over = true;
        synth.cancel();
      };
    };
    const n = new Narrator({
      items: cards.map(spokenCard),
      speak,
      pauseMs: settingsRef.current.listenPause * 1000,
      onChange: setState,
    });
    narrator.current = n;
    setState(n.current);
    return () => n.dispose();
  }, [cards]);

  useEffect(() => {
    narrator.current?.setPause(settings.listenPause * 1000);
  }, [settings.listenPause]);

  useWakeLock(state.playing);

  // Bedienung über Kopfhörer, Sperrbildschirm und Benachrichtigung (wo der Browser das anbietet)
  const card = cards[state.index];
  useEffect(() => {
    const session = 'mediaSession' in navigator ? navigator.mediaSession : null;
    if (!session || !data) return;
    const actions: [MediaSessionAction, () => void][] = [
      ['play', () => narrator.current?.play()],
      ['pause', () => narrator.current?.pause()],
      ['stop', () => narrator.current?.pause()],
      ['nexttrack', () => narrator.current?.next()],
      ['previoustrack', () => narrator.current?.previous()],
    ];
    for (const [action, handler] of actions) {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // Aktion wird von diesem Browser nicht unterstützt
      }
    }
    return () => {
      for (const [action] of actions) {
        try {
          session.setActionHandler(action, null);
        } catch {
          // s. o.
        }
      }
      session.playbackState = 'none';
    };
  }, [data]);
  useEffect(() => {
    const session = 'mediaSession' in navigator ? navigator.mediaSession : null;
    if (!session || !data || typeof MediaMetadata === 'undefined') return;
    session.playbackState = state.playing ? 'playing' : 'paused';
    if (card) {
      session.metadata = new MediaMetadata({
        title: spokenCard(card).question.slice(0, 120),
        artist: data.deck.title,
        album: 'Lernkarten – Hören',
      });
    }
  }, [card, state.playing, data]);

  // Tastatur: Leertaste Start/Pause, Pfeile Zurück/Weiter
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, button, a, summary, dialog')) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === ' ') narrator.current?.toggle();
      else if (event.key === 'ArrowRight') narrator.current?.next();
      else if (event.key === 'ArrowLeft') narrator.current?.previous();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (data === undefined) return <p class="page muted">Lädt …</p>;
  if (data === null) {
    return (
      <section class="page">
        <h1>Deck nicht gefunden</h1>
        <a class="btn" href="#/">
          Zurück
        </a>
      </section>
    );
  }

  const chapters = chapterOrder(data.deck, data.cards);
  const withChapters = chapters.some((c) => c !== NO_CHAPTER);
  const weakCount = weakCards(
    chapter === ALL ? data.cards : data.cards.filter((c) => chapterOf(c) === chapter),
    data.states,
    Date.now(),
  ).length;
  const view = card && shown(card);
  const answerVisible = state.phase === 'antwort' || state.phase === 'weiter';

  return (
    <section class="page listen stack">
      <p class="eyebrow">{data.deck.title}</p>
      <h1>Hören</h1>
      <p class="muted">
        Frage – Denkpause – Antwort, vorgelesen von der Sprachausgabe des Geräts. Gut für Zugfahrt,
        Spaziergang oder Werkstatt.
      </p>

      {!synth && (
        <p class="notice error" role="alert">
          Dieser Browser hat keine Sprachausgabe. Bitte Chrome, Edge oder Safari verwenden.
        </p>
      )}
      {synth && ready && german.length === 0 && (
        <p class="notice" role="status">
          Auf diesem Gerät ist keine deutsche Stimme installiert – die Karten klingen dann englisch.{' '}
          {ANDROID_HINT}.
        </p>
      )}

      <div class="listen-filters">
        {withChapters && (
          <label class="field">
            Kapitel
            <select value={chapter} onChange={(e) => setChapter(e.currentTarget.value)}>
              <option value={ALL}>Alle Kapitel</option>
              {chapters.map((c) => (
                <option key={c} value={c}>
                  {c === NO_CHAPTER ? 'Ohne Kapitel' : c}
                </option>
              ))}
            </select>
          </label>
        )}
        <label class="check">
          <input
            type="checkbox"
            checked={onlyWeak}
            onChange={(e) => setOnlyWeak(e.currentTarget.checked)}
          />
          Nur Fehler ({weakCount})
        </label>
      </div>

      {cards.length === 0 || !view ? (
        <p class="notice">Keine Karten für diese Auswahl.</p>
      ) : (
        <>
          <div class="listen-card">
            <p class="muted small">
              Karte {state.index + 1} von {cards.length}
              {withChapters && chapterOf(card) !== NO_CHAPTER && ` · ${chapterOf(card)}`}
            </p>
            <Rich class="listen-question" text={view.question} />
            <p class="listen-phase" aria-live="polite">
              {state.finished ? 'Fertig – alle Karten gehört.' : PHASE_LABEL[state.phase]}
            </p>
            {answerVisible && !state.finished && <Rich class="listen-answer" text={view.answer} />}
          </div>
          <div class="listen-controls">
            <button
              class="btn"
              type="button"
              aria-label="Zurück"
              title="Vorige Karte (←)"
              onClick={() => narrator.current?.previous()}
            >
              ⏮ Zurück
            </button>
            <button
              class="btn primary big"
              type="button"
              disabled={!synth}
              onClick={() => narrator.current?.toggle()}
            >
              {state.playing ? '⏸ Pause' : state.finished ? '▶ Von vorn' : '▶ Start'}
            </button>
            <button
              class="btn"
              type="button"
              aria-label="Weiter"
              title="Nächste Karte (→)"
              onClick={() => narrator.current?.next()}
            >
              Weiter ⏭
            </button>
            <button
              class="btn"
              type="button"
              aria-label="Nochmal"
              title="Diese Karte noch einmal"
              disabled={!synth}
              onClick={() => narrator.current?.repeat()}
            >
              ↺ Nochmal
            </button>
          </div>
        </>
      )}

      <details class="listen-settings">
        <summary>Pause, Tempo, Stimme</summary>
        <label class="field wide">
          Denkpause: {settings.listenPause} s
          <input
            type="range"
            min={LISTEN_PAUSE.min}
            max={LISTEN_PAUSE.max}
            step={1}
            value={settings.listenPause}
            onInput={(e) => change({ listenPause: Number(e.currentTarget.value) })}
          />
        </label>
        <label class="field wide">
          Tempo: {settings.listenRate.toLocaleString('de-DE')}×
          <input
            type="range"
            min={LISTEN_RATE.min}
            max={LISTEN_RATE.max}
            step={0.1}
            value={settings.listenRate}
            onInput={(e) => change({ listenRate: Number(e.currentTarget.value) })}
          />
        </label>
        <label class="field wide">
          Stimme
          <select
            value={settings.listenVoice}
            onChange={(e) => change({ listenVoice: e.currentTarget.value })}
          >
            <option value="">Automatisch (beste deutsche Stimme)</option>
            {german.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name} ({v.lang}
                {v.localService ? '' : ', online'})
              </option>
            ))}
          </select>
        </label>
        <p class="muted small">
          Es wird nur die eingebaute Sprachausgabe genutzt – keine Audiodateien, kein Online-Dienst.
          Stimmen mit „online“ brauchen Netz; für offline eine Stimme ohne diesen Zusatz wählen.{' '}
          {ANDROID_HINT}.
        </p>
      </details>

      <p class="muted small">
        Tipp: Der Bildschirm bleibt beim Hören an. Wird das Handy gesperrt, hält Android die
        Sprachausgabe je nach Gerät an.
      </p>
      <a class="btn quiet" href={deckHref(deckId)}>
        Zurück zum Deck
      </a>
    </section>
  );
}
