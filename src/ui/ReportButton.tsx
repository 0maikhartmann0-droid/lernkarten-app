import { useState } from 'preact/hooks';
import { addReport } from '../db/repo';
import { REPORT_REASONS, type Card, type ReportReason } from '../db/types';
import { Modal } from './Modal';
import { useToast } from './toast';

/** Fähnchen in der Kopfzeile: meldet die aktuelle Karte. Gespeichert wird nur auf dem Gerät. */
export function ReportButton({ card }: { card: Card }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        class="icon-btn"
        type="button"
        aria-label="Frage melden"
        title="Frage melden – z. B. unklar oder Antwort falsch"
        onClick={() => setOpen(true)}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path
            d="M6 21V4M6 4h11l-2 4 2 4H6"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linejoin="round"
            stroke-linecap="round"
          />
        </svg>
      </button>
      {open && <ReportDialog card={card} onClose={() => setOpen(false)} />}
    </>
  );
}

function ReportDialog({ card, onClose }: { card: Card; onClose: () => void }) {
  const [reason, setReason] = useState<ReportReason>(REPORT_REASONS[0]);
  const [text, setText] = useState('');
  const notify = useToast();

  const submit = async (event: Event) => {
    event.preventDefault();
    await addReport(card, reason, text);
    onClose();
    notify('Frage gemeldet. Die Meldung geht beim Export „Für Claude“ mit.');
  };

  return (
    <Modal title="Frage melden" onClose={onClose}>
      <form onSubmit={submit} class="stack">
        <fieldset class="options-group">
          <legend>Was stimmt nicht?</legend>
          {REPORT_REASONS.map((r) => (
            <label key={r} class="option-card compact">
              <input
                type="radio"
                name="grund"
                value={r}
                checked={reason === r}
                onChange={() => setReason(r)}
              />
              <span>{r}</span>
            </label>
          ))}
        </fieldset>
        <label class="field wide">
          Anmerkung (optional)
          <textarea
            rows={3}
            value={text}
            placeholder="z. B. richtig wäre 1,35 statt 1,5"
            onInput={(e) => setText(e.currentTarget.value)}
          />
        </label>
        <div class="modal-actions">
          <button class="btn" type="button" onClick={onClose}>
            Abbrechen
          </button>
          <button class="btn primary" type="submit">
            Melden
          </button>
        </div>
      </form>
    </Modal>
  );
}
