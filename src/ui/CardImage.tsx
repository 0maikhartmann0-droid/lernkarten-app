import type { CardContent } from '../db/types';

/**
 * Bild einer Karte. Mit "imageHide" („Was fehlt im Bild?“) ist ein Bereich verdeckt, bis die
 * Lösung gezeigt wird; danach bleibt er markiert.
 */
export function CardImage({
  card,
  revealed,
}: {
  card: Pick<CardContent, 'image' | 'imageHide'>;
  revealed: boolean;
}) {
  if (!card.image?.startsWith('data:image/')) return null;
  const hide = card.imageHide;
  if (!hide) return <img class="card-image" src={card.image} alt="" />;
  const [x, y, w, h] = hide;
  return (
    <div class="card-image-wrap">
      <img class="card-image" src={card.image} alt="" />
      <span
        class={`image-hide ${revealed ? 'shown' : ''}`}
        style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` }}
        role="img"
        aria-label={revealed ? 'Aufgedeckter Bereich' : 'Verdeckter Bereich – was fehlt?'}
      >
        {revealed ? '' : '?'}
      </span>
    </div>
  );
}
