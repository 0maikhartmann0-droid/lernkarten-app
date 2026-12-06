// Regeln für Bilder beim Import und im Editor – reine Funktionen, das Verkleinern selbst
// (Canvas) steckt in ui/files.ts.

/** Längste Seite nach dem Verkleinern */
export const MAX_IMAGE_SIDE = 1200;
/** Kleinere Dateien bleiben unverändert, wenn sie auch die Seitenlänge einhalten */
export const MAX_IMAGE_BYTES = 250_000;

/** Zielgröße: längste Seite höchstens max, Seitenverhältnis bleibt. */
export function fitSize(
  width: number,
  height: number,
  max: number = MAX_IMAGE_SIDE,
): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height, 1));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Vektorgrafiken und Animationen nicht anfassen. */
export function isRasterType(type: string): boolean {
  return /^image\/(png|jpe?g|webp|bmp|avif)$/i.test(type);
}

export function needsShrink(image: {
  type: string;
  bytes: number;
  width: number;
  height: number;
}): boolean {
  if (!isRasterType(image.type)) return false;
  return Math.max(image.width, image.height) > MAX_IMAGE_SIDE || image.bytes > MAX_IMAGE_BYTES;
}

/** Ungefähre Größe einer data-URI in Bytes (Base64 → Binär). */
export function dataUriBytes(uri: string): number {
  const comma = uri.indexOf(',');
  const payload = comma === -1 ? uri : uri.slice(comma + 1);
  return /;base64,/.test(uri.slice(0, comma + 1))
    ? Math.floor((payload.length * 3) / 4)
    : payload.length;
}

export function dataUriType(uri: string): string {
  return /^data:([^;,]+)/.exec(uri)?.[1]?.toLowerCase() ?? '';
}

/** Ab wie vielen Bildern die Import-Warnung kommt: mehr als etwa jede 10. Karte */
export function tooManyImages(withImage: number, total: number): boolean {
  return withImage > 2 && withImage > Math.ceil(total / 10);
}
