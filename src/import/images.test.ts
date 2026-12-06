import { describe, expect, it } from 'vitest';
import type { CardContent } from '../db/types';
import { imageName, resolveImages, shrinkCardImages } from './images';

describe('Bilder beim Import', () => {
  it('vergleicht nur den Dateinamen', () => {
    expect(imageName('bilder/Abb%201.PNG?v=2')).toBe('abb 1.png');
    expect(imageName('C:\\Lernen\\folie12.jpg')).toBe('folie12.jpg');
  });

  it('ersetzt gefundene Bilder und meldet fehlende', () => {
    const base = { type: 'basic' as const, front: 'F', back: 'A', tags: [] };
    const cards: CardContent[] = [
      { ...base, id: 'a', image: 'bilder/stoss.png' },
      { ...base, id: 'b', image: 'fehlt.png' },
      { ...base, id: 'c', image: 'data:image/png;base64,AAA' },
      { ...base, id: 'd', tags: [] },
    ];
    const result = resolveImages(cards, new Map([['stoss.png', 'data:image/png;base64,XYZ']]));
    expect(result.cards.map((c) => c.image)).toEqual([
      'data:image/png;base64,XYZ',
      'fehlt.png',
      'data:image/png;base64,AAA',
      undefined,
    ]);
    expect(result.missing).toEqual([{ cardId: 'b', path: 'fehlt.png' }]);
  });
});

describe('Bilder verkleinern beim Import', () => {
  const card = (id: string, image?: string) => ({ id, image });

  it('verarbeitet nur eingebettete Bilder und gleiche Bilder nur einmal', async () => {
    const calls: string[] = [];
    const big = 'data:image/png;base64,GROSS';
    const { cards, shrunk } = await shrinkCardImages(
      [card('a', big), card('b', big), card('c', 'bilder/x.png'), card('d')],
      async (uri) => {
        calls.push(uri);
        return 'data:image/webp;base64,KLEIN';
      },
    );
    expect(calls).toEqual([big]);
    expect(shrunk).toBe(2);
    expect(cards.map((c) => c.image)).toEqual([
      'data:image/webp;base64,KLEIN',
      'data:image/webp;base64,KLEIN',
      'bilder/x.png',
      undefined,
    ]);
  });

  it('lässt das Bild bei einem Fehler unverändert', async () => {
    const uri = 'data:image/jpeg;base64,KAPUTT';
    const { cards, shrunk } = await shrinkCardImages([card('a', uri)], () =>
      Promise.reject(new Error('nicht dekodierbar')),
    );
    expect(cards[0]!.image).toBe(uri);
    expect(shrunk).toBe(0);
  });
});
