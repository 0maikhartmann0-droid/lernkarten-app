import type { FunctionComponent } from 'preact';
import { useEffect, useState } from 'preact/hooks';

type Props = { deckId: string };

let loaded: FunctionComponent<Props> | null = null;

/**
 * Der Hörmodus liegt in einem eigenen Chunk, damit die App beim Start nicht größer wird.
 * Der Service Worker legt den Chunk trotzdem mit in den Offline-Speicher.
 */
export function LazyListen(props: Props) {
  const [Listen, setListen] = useState(() => loaded);
  useEffect(() => {
    if (Listen) return;
    void import('./Listen').then((module) => {
      loaded = module.Listen;
      setListen(() => module.Listen);
    });
  }, [Listen]);
  return Listen ? <Listen {...props} /> : <p class="page muted">Lädt …</p>;
}
