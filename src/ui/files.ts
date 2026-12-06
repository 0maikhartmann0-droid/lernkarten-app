// Dateien lesen und speichern im Browser: Bilder verkleinern, Downloads und Teilen.

import { dataUriType, fitSize, isRasterType, needsShrink } from '../import/imageSize';

export function isImageFile(file: File): boolean {
  return file.type.startsWith('image/') || /.(png|jpe?g|gif|webp|svg|avif)$/i.test(file.name);
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Datei nicht lesbar'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Verkleinert ein Rasterbild auf höchstens 1200 px Kantenlänge als WebP (Transparenz bleibt),
 * ohne WebP-Unterstützung als JPEG auf weißem Grund. null = nicht nötig oder nicht möglich.
 */
async function shrinkBlob(
  blob: Blob,
  type: string,
): Promise<{ uri: string; oversized: boolean } | null> {
  const bitmap = await createImageBitmap(blob);
  try {
    const size = { type, bytes: blob.size, width: bitmap.width, height: bitmap.height };
    if (!needsShrink(size)) return null;
    const { width, height } = fitSize(bitmap.width, bitmap.height);
    const oversized = width < bitmap.width;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, width, height);
    const webp = canvas.toDataURL('image/webp', 0.82);
    if (webp.startsWith('data:image/webp')) return { uri: webp, oversized };
    context.globalCompositeOperation = 'destination-over';
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    return { uri: canvas.toDataURL('image/jpeg', 0.85), oversized };
  } finally {
    bitmap.close();
  }
}

/** Bilddatei → data-URI; große Fotos werden dabei verkleinert, damit der Gerätespeicher reicht. */
export async function imageToDataUri(file: File): Promise<string> {
  if (isRasterType(file.type)) {
    try {
      const small = await shrinkBlob(file, file.type);
      if (small) return small.uri;
    } catch {
      // Nicht dekodierbar – dann unverändert übernehmen
    }
  }
  return readAsDataUrl(file);
}

/** Wie imageToDataUri, für Bilder, die schon als data-URI im Deck-JSON stehen. */
export async function shrinkDataUri(uri: string): Promise<string> {
  const type = dataUriType(uri);
  if (!isRasterType(type)) return uri;
  try {
    const blob = await (await fetch(uri)).blob();
    const small = await shrinkBlob(blob, type);
    // Zu große Abmessungen immer verkleinern, sonst nur, wenn die Datei dadurch kleiner wird
    return small && (small.oversized || small.uri.length < uri.length) ? small.uri : uri;
  } catch {
    return uri;
  }
}

export function downloadFile(name: string, content: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Teilen-Menü des Geräts (z. B. an OneDrive oder per E-Mail) – nur, wo der Browser Dateien teilen kann. */
export function canShareFiles(): boolean {
  try {
    const probe = new File(['{}'], 'probe.json', { type: 'application/json' });
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export async function shareFile(
  name: string,
  content: string,
  type = 'application/json',
): Promise<boolean> {
  const file = new File([content], name, { type });
  try {
    await navigator.share({ files: [file], title: name });
    return true;
  } catch {
    // Abgebrochen oder nicht erlaubt
    return false;
  }
}
