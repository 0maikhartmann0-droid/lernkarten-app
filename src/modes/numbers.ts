// Zahlen mit Einheit erkennen – für den strengen Vergleich beim Eintippen und für falsche
// Antworten beim Multiple Choice.

export interface Quantity {
  /** Zusatz vor der Zahl, z. B. "ca." oder "≥" */
  prefix: string;
  /** Die Zahl genau so, wie sie im Text steht */
  raw: string;
  /** Deutsche Lesart zuerst; "1.350" kann auch 1,35 heißen */
  values: number[];
  /** Alles hinter der Zahl, z. B. "N/mm²"; leer, wenn ohne Einheit */
  unit: string;
}

const PREFIX =
  /^(ca\.|circa|etwa|rund|mind\.|mindestens|max\.|maximal|höchstens|bis zu|ab|≈|~|≥|≤|>=|<=|>|<)\s*/i;
const NUMBER = /^[+-]?(?:\d{1,3}(?:[ \u00a0]\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)*|[.,]\d+)/;

/** Entfernt Markdown- und einfache LaTeX-Auszeichnung, ohne den Inhalt zu ändern. */
export function plainText(text: string): string {
  return text
    .replace(/\\[,;:]/g, ' ')
    .replace(/\\%/g, '%')
    .replace(/[$*_`]/g, '')
    .trim();
}

/** undefined, wenn der Text nicht "eine Zahl, ggf. mit Einheit" ist. */
export function parseQuantity(text: string): Quantity | undefined {
  let rest = plainText(text).replace(/(?<=[^.])\.$/, '');
  const prefix = PREFIX.exec(rest)?.[1] ?? '';
  rest = rest.slice(PREFIX.exec(rest)?.[0].length ?? 0);
  const raw = NUMBER.exec(rest)?.[0];
  if (!raw) return undefined;
  const unit = rest.slice(raw.length).trim();
  // "1 bis 3", "3 × 4" oder ganze Sätze sind keine einzelne Größe.
  if (unit.length > 15 || /(^|\s)\d/.test(unit) || unit.split(/\s+/).length > 2) return undefined;
  if (/^[-–:/x×+]\s*\d/.test(unit)) return undefined;
  return { prefix, raw, values: readNumber(raw), unit };
}

function readNumber(raw: string): number[] {
  const text = raw.replace(/[ \u00a0]/g, '');
  const dot = text.lastIndexOf('.');
  const comma = text.lastIndexOf(',');
  const asDecimal = (sep: '.' | ',') =>
    Number(text.replace(sep === ',' ? /\./g : /,/g, '').replace(',', '.'));
  const asThousands = () => Number(text.replace(/[.,]/g, ''));
  if (dot !== -1 && comma !== -1) return [asDecimal(dot > comma ? '.' : ',')];
  if (comma !== -1) return [text.indexOf(',') === comma ? asDecimal(',') : asThousands()];
  if (dot !== -1) {
    const grouped = /^[+-]?[1-9]\d{0,2}(\.\d{3})+$/.test(text);
    const single = text.indexOf('.') === dot;
    if (!grouped) return [Number(text)];
    return single ? [asThousands(), Number(text)] : [asThousands()];
  }
  return [Number(text)];
}

export function sameNumber(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
}

/** Einheiten in vergleichbarer Form: "N/mm²" = "n/mm2", "Euro" = "€", "Prozent" = "%" */
export function normalizeUnit(unit: string): string {
  return unit
    .normalize('NFKC')
    .toLocaleLowerCase('de-DE')
    .replace(/\\cdot|[·⋅*\s.^]/g, '')
    .replace(/prozent/g, '%')
    .replace(/euro|eur/g, '€');
}
