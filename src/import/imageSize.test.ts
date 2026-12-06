import { describe, expect, it } from 'vitest';
import {
  dataUriBytes,
  dataUriType,
  fitSize,
  isRasterType,
  needsShrink,
  tooManyImages,
} from './imageSize';

describe('Bildgröße', () => {
  it('begrenzt die längste Seite auf 1200 px und behält das Seitenverhältnis', () => {
    expect(fitSize(4000, 3000)).toEqual({ width: 1200, height: 900 });
    expect(fitSize(1000, 3000)).toEqual({ width: 400, height: 1200 });
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it('verkleinert nur Rasterbilder, die zu groß oder zu schwer sind', () => {
    const photo = { type: 'image/jpeg', bytes: 100_000, width: 4000, height: 3000 };
    expect(needsShrink(photo)).toBe(true);
    expect(needsShrink({ ...photo, width: 1200, height: 900 })).toBe(false);
    expect(needsShrink({ ...photo, width: 1000, height: 800, bytes: 900_000 })).toBe(true);
    expect(needsShrink({ ...photo, type: 'image/svg+xml' })).toBe(false);
    expect(needsShrink({ ...photo, type: 'image/gif' })).toBe(false);
    expect(isRasterType('image/png')).toBe(true);
  });

  it('liest Typ und Größe einer data-URI', () => {
    const uri = `data:image/png;base64,${'A'.repeat(400)}`;
    expect(dataUriType(uri)).toBe('image/png');
    expect(dataUriBytes(uri)).toBe(300);
  });

  it('warnt ab mehr als etwa jeder 10. Karte mit Bild', () => {
    expect(tooManyImages(2, 10)).toBe(false);
    expect(tooManyImages(10, 100)).toBe(false);
    expect(tooManyImages(11, 100)).toBe(true);
    expect(tooManyImages(3, 10)).toBe(true);
  });
});
