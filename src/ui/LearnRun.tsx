import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { recordQuizAnswer } from '../db/repo';
import type { Card } from '../db/types';
import {
  countsForSchedule,
  nextRound,
  planItem,
  roundLabel,
  roundQuestions,
  startRetrieval,
  startRounds,
  type Round,
} from '../modes/groups';
import type { Question } from '../modes/quiz';
import type { Block } from '../modes/sessions';
import { QuizRunner, type QuizAnswer } from './QuizRunner';
import { loadSettings } from './settings';

export interface BlockResult {
  block: Block;
  /** Karten, die mindestens einmal falsch waren */
  missed: number;
}

interface Run {
  /** Zählt die Runden, damit jede frisch beginnt */
  step: number;
  previous: Round | null;
  round: Round;
  questions: Question[];
  /** Zwischenseite vor der Runde */
  intro: boolean;
  missed: Set<string>;
}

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

function firstRun(block: Block, deckCards: readonly Card[]): Run | null {
  const items = block.cards.map((card) => planItem(card, deckCards, Math.random));
  const round = block.kind === 'lernen' ? startRounds(items) : startRetrieval(items);
  if (!round) return null;
  return {
    step: 0,
    previous: null,
    round,
    questions: roundQuestions(round, Math.random),
    intro: false,
    missed: new Set(),
  };
}

interface Props {
  block: Block;
  /** Alle Karten des Decks – Quelle für die falschen Antworten bei Multiple Choice */
  deckCards: readonly Card[];
  onDone: (result: BlockResult) => void;
  onQuit: () => void;
}

/** Ein Block: Auswahl → Tippen (lernen) bzw. gleich Abrufen (wiederholen), Fehler bis alles sitzt. */
export function LearnRun({ block, deckCards, onDone, onQuit }: Props) {
  const initial = useMemo(() => firstRun(block, deckCards), [block, deckCards]);
  const [run, setRun] = useState<Run | null>(initial);
  const mainButton = useRef<HTMLButtonElement>(null);
  const intro = run?.intro ? run.step : -1;
  useLayoutEffect(() => {
    mainButton.current?.focus();
  }, [intro]);

  if (!run) {
    return (
      <section class="page stack">
        <h1>Hier gibt es nichts abzufragen</h1>
        <button class="btn" type="button" onClick={onQuit}>
          Zurück
        </button>
      </section>
    );
  }

  const finishRound = (answers: QuizAnswer[]) => {
    window.scrollTo(0, 0);
    const wrong = new Set(answers.filter((a) => !a.correct).map((a) => a.question.card.key));
    const missed = new Set([...run.missed, ...wrong]);
    const round = nextRound(run.round, wrong);
    if (!round) {
      onDone({ block, missed: missed.size });
      return;
    }
    setRun({
      step: run.step + 1,
      previous: run.round,
      round,
      questions: roundQuestions(round, Math.random),
      intro: true,
      missed,
    });
  };

  if (!run.intro) {
    return (
      <QuizRunner
        key={run.step}
        questions={run.questions}
        seconds={0}
        typoTolerance={loadSettings().typoTolerance}
        stage={roundLabel(run.round)}
        heading={block.title}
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
        onQuit={onQuit}
        onFinish={finishRound}
      />
    );
  }

  const count = run.questions.length;
  const text = introText(run.round, run.previous ?? run.round);
  return (
    <section class="page stack">
      <p class="eyebrow">{block.title}</p>
      <h1>{text.title}</h1>
      <p>
        {count === 1 ? '1 Frage' : `${count} Fragen`} – {text.hint}
      </p>
      <button
        ref={mainButton}
        class="btn primary big"
        type="button"
        onClick={() => setRun({ ...run, intro: false })}
      >
        Weiter
      </button>
      <button class="btn quiet" type="button" onClick={onQuit}>
        Beenden
      </button>
    </section>
  );
}
