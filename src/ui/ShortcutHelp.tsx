import { useEffect, useState } from 'preact/hooks';
import { Modal } from './Modal';

const SHORTCUTS: readonly (readonly [string, string])[] = [
  ['Tab / Umschalt+Tab', 'zum nächsten / vorigen Bedienelement'],
  ['Enter / Leertaste', 'fokussierten Button auslösen'],
  ['1–4 oder A–D', 'Antwort bei Multiple Choice wählen'],
  ['R / F oder ← / →', 'Richtig / Falsch'],
  ['Leertaste', 'Lösung aufdecken (selbst bewerten, Karteikarten)'],
  ['J / N', 'Gewusst / Nicht gewusst'],
  ['Enter', 'eingetippte Antwort prüfen, danach Weiter'],
  ['1–4', 'Karteikarte bewerten (Nochmal … Leicht)'],
  ['Leertaste, ← / →', 'Hören: Start/Pause, vorige / nächste Karte'],
  ['?', 'diese Hilfe öffnen'],
  ['Esc', 'Dialog schließen'],
];

/** Tastenhilfe: „?“ öffnet sie überall außer in Eingabefeldern. Auf dem Handy gibt es keine Taste dafür. */
export function ShortcutHelp() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '?' || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable], dialog')) return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!open) return null;
  return (
    <Modal title="Tastenkürzel" onClose={() => setOpen(false)}>
      <table class="shortcuts">
        <tbody>
          {SHORTCUTS.map(([keys, action]) => (
            <tr key={keys + action}>
              <th scope="row">
                <kbd>{keys}</kbd>
              </th>
              <td>{action}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div class="modal-actions">
        <button class="btn primary" type="button" autofocus onClick={() => setOpen(false)}>
          Schließen
        </button>
      </div>
    </Modal>
  );
}
