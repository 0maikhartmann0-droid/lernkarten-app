import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { loadLearnData, setExamDate, type LearnData } from '../db/repo';
import {
  LEARN_MODES,
  finalTest,
  nextBlock,
  waitingNew,
  type Block,
  type LearnContext,
  type LearnMode,
} from '../modes/sessions';
import { shuffle } from '../modes/quiz';
import { dayNumber } from '../srs/day';
import { dayOfIso, examText } from '../srs/exam';
import { deckOverview, overviewLine, type ChapterInfo } from '../srs/overview';
import { ClaudeExport } from './ClaudeExport';
import { LearnRun, type BlockResult } from './LearnRun';
import { cardsHref, listenHref, studyHref } from './routes';
import { loadSettings } from './settings';
import { useLive } from './useLive';

/** Zusätzliche neue Karten über das Tageslimit hinaus, auf Knopfdruck */
const EXTRA_NEW = 10;

interface Scope {
  mode: LearnMode;
  chapter?: string;
  /** Ein einzelner Block ohne Fortsetzung: Abschlusstest oder Kapitel wiederholen */
  single?: 'abschluss' | 'kapitel';
}

interface Running {
  scope: Scope;
  block: Block;
}

interface Finished {
  scope: Scope;
  result: BlockResult;
  next: Block | null;
  /** Neue Karten, die wegen des Tageslimits warten */
  waiting: number;
}

function context(data: LearnData, chapter?: string, extraNew = 0): LearnContext {
  const now = new Date();
  const ctx: LearnContext = {
    deck: data.deck,
    cards: data.cards,
    states: data.states,
    today: dayNumber(now),
    now: now.getTime(),
    newToday: data.newToday,
    newPerDay: loadSettings().newPerDay,
    extraNew,
    random: Math.random,
  };
  const exam = data.deck.examDate ? dayOfIso(data.deck.examDate) : undefined;
  if (exam !== undefined) ctx.examDay = exam;
  if (chapter !== undefined) ctx.chapter = chapter;
  return ctx;
}

/** Deck-Seite: Überblick, Lernmodus, Prüfungstermin und Kapitel – und von hier aus lernen. */
export function DeckHome({ deckId }: { deckId: string }) {
  // null = Deck nicht gefunden, undefined = lädt noch
  const data = useLive(async () => (await loadLearnData(deckId)) ?? null, [deckId]);
  const [mode, setMode] = useState<LearnMode>(() => loadSettings().learnMode);
  const [running, setRunning] = useState<Running | null>(null);
  const [finished, setFinished] = useState<Finished | null>(null);
  const [nothing, setNothing] = useState<string | null>(null);
  const mainButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    mainButton.current?.focus();
  }, [finished]);

  if (data === undefined) return <p class="page muted">Lädt …</p>;
  if (data === null || data.cards.length === 0) {
    return (
      <section class="page">
        <h1>{data ? 'Dieses Deck hat noch keine Karten' : 'Deck nicht gefunden'}</h1>
        <a class="btn" href="#/">
          Zurück
        </a>
      </section>
    );
  }

  const begin = (scope: Scope, block: Block | null) => {
    window.scrollTo(0, 0);
    setFinished(null);
    if (!block) {
      setNothing(
        scope.mode === 'fehler'
          ? 'Keine Fehler oder Schwachstellen – gut so.'
          : 'Für heute ist nichts mehr dran.',
      );
      return;
    }
    setNothing(null);
    setRunning({ scope, block });
  };

  const start = (scope: Scope, extraNew = 0) =>
    begin(scope, nextBlock(scope.mode, context(data, scope.chapter, extraNew)));

  // Nach einem Block frisch laden: Die Antworten stehen jetzt in der Datenbank.
  const done = async (result: BlockResult) => {
    const scope = running!.scope;
    setRunning(null);
    const fresh = await loadLearnData(deckId);
    const ctx = fresh && context(fresh, scope.chapter);
    window.scrollTo(0, 0);
    setFinished({
      scope,
      result,
      next: ctx && !scope.single ? nextBlock(scope.mode, ctx) : null,
      waiting: ctx && scope.mode === 'langfristig' ? waitingNew(ctx) : 0,
    });
  };

  if (running) {
    return (
      <LearnRun
        key={`${running.block.title}-${running.block.cards[0]?.key}`}
        block={running.block}
        deckCards={data.cards}
        onDone={done}
        onQuit={() => setRunning(null)}
      />
    );
  }

  if (finished) {
    const { result, next, scope } = finished;
    const total = result.block.cards.length;
    return (
      <section class="page stack">
        <p class="eyebrow">{data.deck.title}</p>
        <h1>{result.block.title} geschafft</h1>
        <p>
          {total === 1 ? '1 Karte' : `${total} Karten`}
          {result.missed === 0
            ? ', alles auf Anhieb richtig.'
            : `, davon ${result.missed} erst im zweiten Anlauf.`}
        </p>
        {next ? (
          <button
            ref={mainButton}
            class="btn primary big"
            type="button"
            onClick={() => begin(scope, next)}
          >
            {next.group ? `Weiter mit Gruppe ${next.group}` : `Weiter: ${next.title}`}
          </button>
        ) : (
          <p class="notice">
            {scope.single === 'abschluss'
              ? 'Abschlusstest beendet. Viel Erfolg in der Prüfung!'
              : scope.single === 'kapitel'
                ? 'Kapitel wiederholt.'
                : scope.mode === 'fehler'
                  ? 'Keine Fehler mehr offen.'
                  : scope.mode === 'schnell'
                    ? 'Alle Gruppen gelernt.'
                    : 'Für heute geschafft – morgen geht es mit den fälligen Karten weiter.'}
          </p>
        )}
        {!next && finished.waiting > 0 && (
          <button
            ref={mainButton}
            class="btn"
            type="button"
            onClick={() => start(scope, EXTRA_NEW)}
          >
            {Math.min(EXTRA_NEW, finished.waiting)} weitere neue Karten lernen
          </button>
        )}
        <button class="btn" type="button" onClick={() => setFinished(null)}>
          Zur Übersicht
        </button>
      </section>
    );
  }

  const now = new Date();
  const today = dayNumber(now);
  const examDay = data.deck.examDate ? dayOfIso(data.deck.examDate) : undefined;
  const overview = deckOverview(data.deck, data.cards, data.states, today, now.getTime());
  const final = finalTest(context(data));
  const info = LEARN_MODES.find((m) => m.mode === mode)!;

  return (
    <section class="page deck-home">
      <p class="eyebrow">{data.deck.subject || 'Deck'}</p>
      <h1>{data.deck.title}</h1>
      <p class="overview-line">{overviewLine(overview, examText(today, examDay))}</p>
      <Bar learned={overview.learned} safe={overview.safe} total={overview.total} />

      {final && (
        <div class="notice final-test">
          <strong>Abschlusstest</strong>
          <p>
            Alle {final.cards.length} Karten einmal gemischt zum Abrufen – zum Abhaken vor der
            Prüfung.
          </p>
          <button
            class="btn primary"
            type="button"
            onClick={() => begin({ mode: 'langfristig', single: 'abschluss' }, final)}
          >
            Abschlusstest starten
          </button>
        </div>
      )}

      <fieldset class="options-group learn-modes">
        <legend>Lernmodus</legend>
        {LEARN_MODES.map((m) => (
          <label key={m.mode} class="option-card">
            <input
              type="radio"
              name="lernmodus"
              value={m.mode}
              checked={mode === m.mode}
              onChange={() => setMode(m.mode)}
            />
            <span>
              <strong>{m.label}</strong>
              <small>{m.info}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <button class="btn primary big" type="button" onClick={() => start({ mode })}>
        {info.label}: starten
      </button>
      {nothing && (
        <p class="notice" role="status">
          {nothing}
          {mode === 'langfristig' && overview.fresh > 0 && (
            <>
              {' '}
              <button class="btn quiet" type="button" onClick={() => start({ mode }, EXTRA_NEW)}>
                Trotzdem {Math.min(EXTRA_NEW, overview.fresh)} neue Karten lernen
              </button>
            </>
          )}
        </p>
      )}

      <ExamDate deckId={deckId} value={data.deck.examDate} />

      <h2 class="section-title">{overview.withChapters ? 'Kapitel' : 'Karten'}</h2>
      <ul class="chapters">
        {overview.chapters.map((chapter) => (
          <ChapterRow
            key={chapter.name}
            chapter={chapter}
            onLearn={() => start({ mode: 'schnell', chapter: chapter.name })}
            onReview={() =>
              begin(
                { mode: 'schnell', chapter: chapter.name, single: 'kapitel' },
                {
                  kind: 'wiederholen',
                  title: `Wiederholung · ${chapter.label}`,
                  cards: shuffle(chapter.cards, Math.random),
                },
              )
            }
            onWeak={() => start({ mode: 'fehler', chapter: chapter.name })}
          />
        ))}
      </ul>

      <div class="toolbar">
        <a class="btn" href={studyHref(deckId)}>
          Karteikarten
        </a>
        <a class="btn" href={listenHref(deckId)}>
          Hören
        </a>
        <a class="btn" href={cardsHref(deckId)}>
          Karten ansehen
        </a>
        <ClaudeExport deck={data.deck} />
        <a class="btn quiet" href="#/">
          Zurück zu den Decks
        </a>
      </div>
    </section>
  );
}

function Bar({ learned, safe, total }: { learned: number; safe: number; total: number }) {
  const pct = (n: number) => `${total === 0 ? 0 : (n / total) * 100}%`;
  return (
    <div
      class="share-bar"
      role="img"
      aria-label={`${learned} von ${total} gelernt, davon ${safe} sicher`}
    >
      <span class="share-learned" style={{ width: pct(learned) }} />
      <span class="share-safe" style={{ width: pct(safe) }} />
    </div>
  );
}

interface RowProps {
  chapter: ChapterInfo;
  onLearn: () => void;
  onReview: () => void;
  onWeak: () => void;
}

function ChapterRow({ chapter, onLearn, onReview, onWeak }: RowProps) {
  const learnedAll = chapter.status === 'Gelernt';
  return (
    <li class="chapter">
      <div class="chapter-head">
        <h3>{chapter.label}</h3>
        <span
          class={`status status-${chapter.status === 'Neu' ? 'neu' : learnedAll ? 'ok' : 'open'}`}
        >
          {chapter.status}
        </span>
      </div>
      <Bar learned={chapter.learned} safe={chapter.safe} total={chapter.total} />
      <div class="chapter-foot">
        <p class="muted small">
          {chapter.total} Karten · {chapter.learned} gelernt
          {chapter.due > 0 && ` · ${chapter.due} fällig`}
        </p>
        <div class="chapter-actions">
          <button
            class="btn"
            type="button"
            aria-label={`${chapter.label} ${learnedAll ? 'wiederholen' : 'lernen'}`}
            onClick={learnedAll ? onReview : onLearn}
          >
            {learnedAll ? 'Wiederholen' : 'Lernen'}
          </button>
          {chapter.weak > 0 && (
            <button
              class="btn"
              type="button"
              aria-label={`Nur Fehler aus ${chapter.label} (${chapter.weak})`}
              onClick={onWeak}
            >
              Nur Fehler ({chapter.weak})
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

function ExamDate({ deckId, value }: { deckId: string; value: string | undefined }) {
  return (
    <details class="exam" open={value !== undefined}>
      <summary>Prüfungstermin{value ? `: ${value.split('-').reverse().join('.')}` : ''}</summary>
      <p class="muted small">
        Mit Termin plant „Langfristig lernen“ die Abstände so, dass jede Karte bis dahin mehrmals
        drankommt. Am Tag davor gibt es einen Abschlusstest.
      </p>
      <div class="exam-row">
        <label class="field">
          Datum
          <input
            type="date"
            value={value ?? ''}
            onChange={(e) => void setExamDate(deckId, e.currentTarget.value || undefined)}
          />
        </label>
        {value && (
          <button
            class="btn quiet"
            type="button"
            onClick={() => void setExamDate(deckId, undefined)}
          >
            Termin entfernen
          </button>
        )}
      </div>
    </details>
  );
}
