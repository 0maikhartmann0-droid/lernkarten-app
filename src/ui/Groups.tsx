import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { listCards, recordQuizAnswer } from '../db/repo';
import type { Card } from '../db/types';
import {
  countsForSchedule,
  groupStatus,
  nextRound,
  planItem,
  roundQuestions,
  splitIntoGroups,
  startRounds,
  type Group,
  type Round,
} from '../modes/groups';
import type { Question } from '../modes/quiz';
import { dayNumber } from '../srs/day';
import { QuizRunner, type QuizAnswer } from './QuizRunner';
import { loadSettings } from './settings';
import { useLive } from './useLive';

interface Run {
  group: Group;
  /** Vorige Runde, für den Text der Zwischenseite */
  previous: Round | null;
  /** Zählt die Runden, damit jede frisch beginnt */
  step: number;
  round: Round;
  questions: Question[];
  /** Zwischenseite vor der Runde */
  intro: boolean;
  /** Karten, die mindestens einmal falsch waren */
  missed: Set<string>;
}

// Kurz halten: Oben ist auf dem Handy nur wenig Platz.
const STAGE_LABEL = { auswahl: 'Auswahl', tippen: 'Tippen', hilfe: 'Hilfe' } as const;

/** Überschrift und Hinweis der Zwischenseite vor einer Runde. */
function introText(round: Round, previous: Round): { title: string; hint: string } {
  if (round.stage === 'hilfe')
    return {
      title: 'Kleine Hilfe: auswählen',
      hint: 'zweimal falsch getippt – danach tippst du sie wieder ein',
    };
  if (round.stage === 'auswahl')
    return { title: 'Noch einmal auswählen', hint: 'die waren noch nicht richtig' };
  if (previous.stage === 'auswahl')
    return { title: 'Jetzt eintippen', hint: 'dieselben Karten, ohne Auswahl' };
  return { title: 'Noch einmal eintippen', hint: 'die waren noch nicht richtig' };
}

/** Gruppenübersicht → Auswahlrunde → Tipprunde → nächste Gruppe. */
export function Groups({ deckId }: { deckId: string }) {
  const data = useLive(() => listCards(deckId), [deckId]);
  const [run, setRun] = useState<Run | null>(null);
  const [done, setDone] = useState<{ group: Group; missed: number } | null>(null);
  // Zwischen- und Schlussseite: Der Hauptbutton bekommt den Fokus, Enter geht also weiter.
  const mainButton = useRef<HTMLButtonElement>(null);
  const screen = run ? (run.intro ? `intro-${run.step}` : 'quiz') : done ? 'done' : 'list';
  useLayoutEffect(() => {
    mainButton.current?.focus();
  }, [screen]);

  if (!data) return <p class="page muted">Lädt …</p>;
  const deck = data.decks.get(deckId);
  if (!deck || data.cards.length === 0) {
    return (
      <section class="page">
        <h1>{deck ? 'Dieses Deck hat noch keine Karten' : 'Deck nicht gefunden'}</h1>
        <a class="btn" href="#/">
          Zurück
        </a>
      </section>
    );
  }

  const today = dayNumber(new Date());
  const groups = splitIntoGroups(data.cards);
  const overview = groups.map((group) => ({
    group,
    ...groupStatus(group, data.states, today),
  }));
  const next = overview.find((o) => o.status !== 'Gelernt')?.group;

  const start = (group: Group) => {
    const items = group.cards.map((card: Card) => planItem(card, data.cards, Math.random));
    const round = startRounds(items);
    if (!round) return;
    window.scrollTo(0, 0);
    setDone(null);
    setRun({
      group,
      step: 0,
      previous: null,
      round,
      questions: roundQuestions(round, Math.random),
      intro: false,
      missed: new Set(),
    });
  };

  const finishRound = (current: Run, answers: QuizAnswer[]) => {
    window.scrollTo(0, 0);
    const wrong = new Set(answers.filter((a) => !a.correct).map((a) => a.question.card.key));
    const missed = new Set([...current.missed, ...wrong]);
    const round = nextRound(current.round, wrong);
    if (!round) {
      setRun(null);
      setDone({ group: current.group, missed: missed.size });
      return;
    }
    setRun({
      ...current,
      step: current.step + 1,
      previous: current.round,
      round,
      questions: roundQuestions(round, Math.random),
      intro: true,
      missed,
    });
  };

  if (run && !run.intro) {
    return (
      <QuizRunner
        key={`${run.group.number}-${run.step}`}
        questions={run.questions}
        seconds={0}
        typoTolerance={loadSettings().typoTolerance}
        title={(i, total) => `${STAGE_LABEL[run.round.stage]} ${i + 1}/${total}`}
        finishLabel="Weiter"
        selfHint={
          run.round.stage === 'tippen'
            ? 'Längere Antwort: erst selbst formulieren, dann vergleichen.'
            : undefined
        }
        record={(card, correct) =>
          countsForSchedule(run.round, card.key)
            ? recordQuizAnswer(card, correct)
            : Promise.resolve(false)
        }
        onQuit={() => setRun(null)}
        onFinish={(answers) => finishRound(run, answers)}
      />
    );
  }

  if (run) {
    const count = run.questions.length;
    const intro = introText(run.round, run.previous ?? run.round);
    return (
      <section class="page stack">
        <p class="eyebrow">Gruppe {run.group.number}</p>
        <h1>{intro.title}</h1>
        <p>
          {count === 1 ? '1 Frage' : `${count} Fragen`} – {intro.hint}
        </p>
        <button
          ref={mainButton}
          class="btn primary big"
          type="button"
          onClick={() => setRun({ ...run, intro: false })}
        >
          Weiter
        </button>
        <button class="btn quiet" type="button" onClick={() => setRun(null)}>
          Beenden
        </button>
      </section>
    );
  }

  if (done) {
    const following = groups.find((g) => g.number === done.group.number + 1);
    return (
      <section class="page stack">
        <p class="eyebrow">{deck.title}</p>
        <h1>Gruppe {done.group.number} geschafft</h1>
        <p>
          {done.group.cards.length} Karten
          {done.missed === 0
            ? ', alles auf Anhieb richtig.'
            : `, davon ${done.missed} erst im zweiten Anlauf.`}
        </p>
        {following && (
          <button
            ref={mainButton}
            class="btn primary big"
            type="button"
            onClick={() => start(following)}
          >
            Weiter mit Gruppe {following.number}
          </button>
        )}
        <button class="btn" type="button" onClick={() => setDone(null)}>
          Zur Gruppenübersicht
        </button>
      </section>
    );
  }

  return (
    <section class="page">
      <p class="eyebrow">{deck.title}</p>
      <h1>Lernen in Gruppen</h1>
      <p class="muted">
        Jede Gruppe läuft erst als Multiple Choice, danach tippst du dieselben Antworten ein.
      </p>
      {next && (
        <button class="btn primary big" type="button" onClick={() => start(next)}>
          Weiter mit Gruppe {next.number}
        </button>
      )}
      <ul class="groups">
        {overview.map(({ group, status, due }) => (
          <li key={group.number} class="deck group">
            <div>
              <h2>Gruppe {group.number}</h2>
              {group.chapter && <p class="group-chapter">{group.chapter}</p>}
              <p class="muted small">
                {group.cards.length} Karten · {status}
                {due > 0 && ` · ${due} fällig`}
              </p>
            </div>
            <button
              class="btn"
              type="button"
              aria-label={`Gruppe ${group.number} ${status === 'Neu' ? 'starten' : 'wiederholen'}`}
              onClick={() => start(group)}
            >
              {status === 'Neu' ? 'Starten' : 'Wiederholen'}
            </button>
          </li>
        ))}
      </ul>
      <a class="btn quiet" href="#/">
        Zurück zu den Decks
      </a>
    </section>
  );
}
