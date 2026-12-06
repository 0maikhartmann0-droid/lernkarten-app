import { useState } from 'preact/hooks';
import { listCards, listReports } from '../db/repo';
import type { Deck } from '../db/types';
import { claudeClipboardText, claudeFileName, toClaudeExport } from '../export/claude';
import { downloadFile } from './files';
import { Modal } from './Modal';
import { useToast } from './toast';

async function build(deck: Deck) {
  const [{ cards, states }, reports] = await Promise.all([
    listCards(deck.id),
    listReports(deck.id),
  ]);
  return toClaudeExport(deck, cards, states, reports);
}

/** Buttons „Für Claude kopieren“ und „Für Claude als Datei speichern“. */
export function ClaudeExport({ deck }: { deck: Deck }) {
  const notify = useToast();
  // Ohne Zugriff auf die Zwischenablage (z. B. ohne HTTPS) zum Selbst-Kopieren anzeigen
  const [fallback, setFallback] = useState<string | null>(null);

  const copy = async () => {
    const data = await build(deck);
    const text = claudeClipboardText(data);
    try {
      await navigator.clipboard.writeText(text);
      notify(
        `Für Claude kopiert: ${data.cards.length} Karten, ${data.meldungen.length} Meldung(en). In einen Claude-Chat einfügen.`,
      );
    } catch {
      setFallback(text);
    }
  };

  const save = async () => {
    const data = await build(deck);
    const name = claudeFileName(deck);
    downloadFile(name, JSON.stringify(data, null, 2));
    notify(`Gespeichert: ${name} – im Claude-Chat anhängen.`);
  };

  return (
    <>
      <button class="btn" type="button" onClick={() => void copy()}>
        Für Claude kopieren
      </button>
      <button class="btn" type="button" onClick={() => void save()}>
        Für Claude als Datei speichern
      </button>
      {fallback !== null && (
        <Modal title="Für Claude kopieren" onClose={() => setFallback(null)}>
          <p class="muted small">
            Die Zwischenablage ist hier nicht erreichbar. Text markieren (Strg+A) und kopieren.
          </p>
          <textarea
            class="copy-box"
            rows={10}
            readOnly
            value={fallback}
            onFocus={(e) => e.currentTarget.select()}
          />
          <div class="modal-actions">
            <button class="btn primary" type="button" onClick={() => setFallback(null)}>
              Fertig
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
